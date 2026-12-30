import { createRoute, z } from '@hono/zod-openapi';
import type { Context } from 'hono';
import { getDb, type Database } from '../db';
import { authMiddleware, adminOnly } from '../middleware/auth';
import { ApiError, uuid, now, type HonoEnv } from '../types';
import { findProducts, formatProducts, formatStaffVariant } from '../lib/catalog';
import { deleteProduct, removeVariants, renameSku, saveProduct, variantColumns } from '../lib/product-save';
import { getSettings } from '../lib/settings';
import { places } from '../lib/stock';
import { exportProducts, importProducts } from '../lib/product-csv';
import { createRouter, jsonBody, jsonOk, pathParam, secured } from '../lib/router';
import {
  IdParam,
  ProductResponse,
  ProductListResponse,
  CreateProductBody,
  UpdateProductBody,
  ProductQuery,
  VariantResponse,
  CreateVariantBody,
  UpdateVariantBody,
  ErrorResponse,
  DeletedResponse,
} from '../schemas';

const VariantIdParam = z.object({
  id: z.string().uuid().openapi({ param: { name: 'id', in: 'path' } }),
  variantId: z.string().uuid().openapi({ param: { name: 'variantId', in: 'path' } }),
});

const app = createRouter();

app.use('*', authMiddleware);

const listProducts = createRoute({
  method: 'get',
  path: '/',
  tags: ['Products'],
  summary: 'Search and list products',
  description: 'Public keys only see active products. q searches titles, descriptions, tags, collections and SKUs.',
  security: secured,
  request: { query: ProductQuery },
  responses: {
    200: { content: { 'application/json': { schema: ProductListResponse } }, description: 'List of products' },
  },
});

app.openapi(listProducts, async (c) => {
  const query = c.req.valid('query');
  const offset = Number(query.cursor ?? 0);
  if (!Number.isSafeInteger(offset) || offset < 0) throw ApiError.invalidRequest('Invalid cursor');
  const limit = Math.min(Math.max(parseInt(query.limit || '20') || 20, 1), 100);

  const { items, total, sort } = await findProducts(
    getDb(c.var.db),
    {
      q: query.q,
      category: query.category,
      tag: query.tag,
      vendor: query.vendor,
      type: query.type,
      status: query.status,
      minPrice: query.min_price,
      maxPrice: query.max_price,
      inStock: query.in_stock === 'true',
      onSale: query.on_sale === 'true',
      sort: query.sort,
      limit,
      offset,
    },
    c.var.auth.role === 'admin'
  );
  const next = offset + items.length;
  const hasMore = next < total;
  return c.json(
    { items, total, sort, pagination: { has_more: hasMore, next_cursor: hasMore ? String(next) : null } },
    200
  );
});

const exportCsv = createRoute({
  method: 'get',
  path: '/export',
  tags: ['Products'],
  summary: 'Export products as CSV',
  security: secured,
  middleware: [adminOnly] as const,
  responses: { 200: { description: 'CSV in the Shopify product format' } },
});

app.openapi(exportCsv, async (c) =>
  c.body(await exportProducts(getDb(c.var.db)), 200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="products.csv"',
  })
);

const importCsv = createRoute({
  method: 'post',
  path: '/import',
  tags: ['Products'],
  summary: 'Import products from CSV',
  description:
    'Send { "csv": "..." } in the Shopify product format, with optional HSN Code and GST Rate columns. Products with an existing handle are updated. Stock is only set for new variants.',
  security: secured,
  middleware: [adminOnly] as const,
  request: { body: jsonBody(z.object({ csv: z.string().min(1).max(5_000_000) })) },
  responses: jsonOk('How many products were created and updated'),
});

app.openapi(importCsv, async (c) =>
  c.json(await importProducts(getDb(c.var.db), c.req.valid('json').csv), 200)
);

async function loadProduct(db: Database, idOrSlug: string, admin = true) {
  const rows = await db.query<any>(
    `SELECT * FROM products WHERE (id = ? OR slug = ?) ${admin ? '' : `AND status = 'active'`}`,
    [idOrSlug, idOrSlug]
  );
  const [product] = await formatProducts(db, rows, admin);
  if (!product) throw ApiError.notFound('Product not found');
  if (!admin) return product;
  const levels = await db.query<{ sku: string; on_hand: number }>(
    `SELECT i.sku, i.on_hand FROM inventory i JOIN variants v ON v.sku = i.sku WHERE v.product_id = ?`,
    [product.id]
  );
  const spread = await places(db, levels);
  const bySku = new Map(levels.map((l) => [l.sku, l]));
  return { ...product, variants: product.variants.map((v) => ({ ...v, locations: spread(bySku.get(v.sku) ?? { sku: v.sku, on_hand: 0 }) })) };
}

/** Who did it, for the history of the stock. */
const actorOf = (c: Context<HonoEnv>) => c.var.auth.staff?.name ?? 'API key';

app.openapi(
  createRoute({
    method: 'get',
    path: '/facets',
    tags: ['Products'],
    summary: 'The vendors, types, tags and options in use, and the GST rate of the store',
    security: secured,
    middleware: [adminOnly] as const,
    responses: jsonOk('Lists to choose from'),
  }),
  async (c) => {
    const db = getDb(c.var.db);
    const names = async (sql: string) => (await db.query<{ name: string }>(`${sql} ORDER BY name COLLATE NOCASE LIMIT 500`)).map((r) => r.name);
    const [vendors, types, tags, options] = await Promise.all([
      names(`SELECT DISTINCT vendor AS name FROM products WHERE vendor IS NOT NULL`),
      names(`SELECT DISTINCT product_type AS name FROM products WHERE product_type IS NOT NULL`),
      names(`SELECT DISTINCT value AS name FROM products, json_each(COALESCE(tags, '[]'))`),
      names(`SELECT DISTINCT value AS name FROM products, json_each(COALESCE(option_names, '[]'))`),
    ]);
    const { gst_rate_percent } = await getSettings(db);
    return c.json({ vendors, types, tags, options, gst_rate_percent }, 200);
  }
);

const BulkBody = z.object({
  ids: z.array(z.string().uuid()).min(1).max(250),
  action: z.enum(['active', 'draft', 'unlisted', 'archived', 'delete', 'add_tags', 'remove_tags', 'add_category', 'remove_category', 'vendor', 'type']),
  value: z.string().trim().max(1000).optional().openapi({ description: 'Tags separated by commas, a category ID, a vendor or a type' }),
});
app.openapi(
  createRoute({
    method: 'post',
    path: '/bulk',
    tags: ['Products'],
    summary: 'Change several products at once',
    security: secured,
    middleware: [adminOnly] as const,
    request: { body: jsonBody(BulkBody) },
    responses: jsonOk('How many were changed, and which could not be deleted because they were ordered'),
  }),
  async (c) => {
    const { ids, action, value = '' } = c.req.valid('json');
    const db = getDb(c.var.db);
    const products = await db.query<{ id: string; title: string; tags: string | null }>(
      `SELECT id, title, tags FROM products WHERE id IN (SELECT value FROM json_each(?))`,
      [JSON.stringify(ids)]
    );
    const kept: string[] = [];
    const all = JSON.stringify(products.map((p) => p.id));
    if (action === 'delete') {
      for (const { id, title } of products) {
        const files = await deleteProduct(db, id);
        if (!files) kept.push(title);
        else if (files.length && c.env.IMAGES) await c.env.IMAGES.delete(files);
      }
    } else if (action === 'add_tags' || action === 'remove_tags') {
      const tags = value.split(',').map((t) => t.trim().slice(0, 60)).filter(Boolean);
      if (!tags.length) throw ApiError.invalidRequest('Enter at least one tag');
      const chosen = new Set(tags.map((t) => t.toLowerCase()));
      await db.batch(
        products.map((p) => {
          const others = (JSON.parse(p.tags || '[]') as string[]).filter((t) => !chosen.has(t.toLowerCase()));
          return { sql: `UPDATE products SET tags = ? WHERE id = ?`, params: [JSON.stringify(action === 'add_tags' ? [...others, ...tags] : others), p.id] };
        })
      );
    } else if (action === 'add_category' || action === 'remove_category') {
      const [category] = await db.query<{ rules: string | null }>(`SELECT rules FROM categories WHERE id = ?`, [value]);
      if (!category) throw ApiError.notFound('Collection not found');
      if (category.rules) throw ApiError.invalidRequest('This collection fills itself by its rules');
      await db.run(
        action === 'add_category'
          ? `INSERT OR IGNORE INTO product_categories (category_id, product_id) SELECT ?, value FROM json_each(?)`
          : `DELETE FROM product_categories WHERE category_id = ? AND product_id IN (SELECT value FROM json_each(?))`,
        [value, all]
      );
    } else if (action === 'vendor' || action === 'type') {
      await db.run(`UPDATE products SET ${action === 'vendor' ? 'vendor' : 'product_type'} = ? WHERE id IN (SELECT value FROM json_each(?))`, [
        value.slice(0, 120) || null,
        all,
      ]);
    } else {
      for (const { id } of products) await saveProduct(db, id, { status: action }, actorOf(c));
    }
    return c.json({ changed: products.length - kept.length, kept }, 200);
  }
);

app.openapi(
  createRoute({
    method: 'post',
    path: '/{id}/duplicate',
    tags: ['Products'],
    summary: 'Copy a product',
    description: 'The copy is a draft without stock, with new SKUs and no barcodes.',
    security: secured,
    middleware: [adminOnly] as const,
    request: { params: IdParam, body: jsonBody(z.object({ title: z.string().trim().min(1).max(200), images: z.boolean().optional() })) },
    responses: jsonOk('The new product'),
  }),
  async (c) => {
    const { title, images = true } = c.req.valid('json');
    const db = getDb(c.var.db);
    const p = await loadProduct(db, c.req.valid('param').id);
    const id = await saveProduct(
      db,
      null,
      {
        title,
        status: 'draft',
        ...(p.description_html ? { description_html: p.description_html } : { description: p.description }),
        kind: p.kind,
        vendor: p.vendor,
        product_type: p.product_type,
        country_of_origin: p.country_of_origin,
        details: p.details,
        option_names: p.option_names,
        images: images ? p.images : [],
        tags: p.tags,
        category_ids: p.categories.map((x) => x.id),
        hsn_code: p.hsn_code,
        gst_rate_percent: p.gst_rate_percent,
        variants: p.variants.map(({ id: _id, sku: _sku, barcode: _barcode, image_url, ...v }) => ({ ...v, image_url: images ? image_url : null })),
      },
      actorOf(c)
    );
    return c.json(await loadProduct(db, id), 200);
  }
);

const getProduct = createRoute({
  method: 'get',
  path: '/{id}',
  tags: ['Products'],
  summary: 'Get product by ID or slug',
  security: secured,
  request: { params: pathParam('id') },
  responses: {
    200: { content: { 'application/json': { schema: ProductResponse } }, description: 'Product details' },
    404: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Not found' },
  },
});

app.openapi(getProduct, async (c) =>
  c.json(
    await loadProduct(getDb(c.var.db), c.req.valid('param').id, c.var.auth.role === 'admin'),
    200
  )
);

const createProduct = createRoute({
  method: 'post',
  path: '/',
  tags: ['Products'],
  summary: 'Create product',
  security: secured,
  middleware: [adminOnly] as const,
  request: { body: { content: { 'application/json': { schema: CreateProductBody } } } },
  responses: {
    201: { content: { 'application/json': { schema: ProductResponse } }, description: 'Product created' },
    400: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Invalid request' },
  },
});

app.openapi(createProduct, async (c) => {
  const db = getDb(c.var.db);
  const id = await saveProduct(db, null, c.req.valid('json'), actorOf(c));
  return c.json(await loadProduct(db, id), 201);
});

const updateProduct = createRoute({
  method: 'patch',
  path: '/{id}',
  tags: ['Products'],
  summary: 'Update product',
  security: secured,
  middleware: [adminOnly] as const,
  request: {
    params: IdParam,
    body: { content: { 'application/json': { schema: UpdateProductBody } } },
  },
  responses: {
    200: { content: { 'application/json': { schema: ProductResponse } }, description: 'Product updated' },
    404: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Not found' },
  },
});

app.openapi(updateProduct, async (c) => {
  const db = getDb(c.var.db);
  const id = await saveProduct(db, c.req.valid('param').id, c.req.valid('json'), actorOf(c));
  return c.json(await loadProduct(db, id), 200);
});

const removeProduct = createRoute({
  method: 'delete',
  path: '/{id}',
  tags: ['Products'],
  summary: 'Delete product',
  security: [{ bearerAuth: [] }],
  middleware: [adminOnly] as const,
  request: { params: IdParam },
  responses: {
    200: { content: { 'application/json': { schema: DeletedResponse } }, description: 'Product deleted' },
    404: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Not found' },
    409: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Cannot delete' },
  },
});

app.openapi(removeProduct, async (c) => {
  const { id } = c.req.valid('param');
  const db = getDb(c.var.db);
  const [product] = await db.query(`SELECT id FROM products WHERE id = ?`, [id]);
  if (!product) throw ApiError.notFound('Product not found');
  const files = await deleteProduct(db, id);
  if (!files) throw ApiError.conflict('This product was ordered, so it cannot be deleted. Archive it instead.');
  if (files.length && c.env.IMAGES) await c.env.IMAGES.delete(files);
  return c.json({ deleted: true as const }, 200);
});

async function loadVariant(db: Database, id: string) {
  const [variant] = await db.query<any>(
    `SELECT v.*, i.on_hand - i.reserved AS available, i.sell_when_empty, i.tracked, i.unavailable
     FROM variants v LEFT JOIN inventory i ON i.sku = v.sku WHERE v.id = ?`,
    [id]
  );
  return formatStaffVariant(variant);
}

const createVariant = createRoute({
  method: 'post',
  path: '/{id}/variants',
  tags: ['Products'],
  summary: 'Add variant to product',
  security: [{ bearerAuth: [] }],
  middleware: [adminOnly] as const,
  request: {
    params: IdParam,
    body: { content: { 'application/json': { schema: CreateVariantBody } } },
  },
  responses: {
    201: { content: { 'application/json': { schema: VariantResponse } }, description: 'Variant created' },
    404: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Product not found' },
    409: { content: { 'application/json': { schema: ErrorResponse } }, description: 'SKU already exists' },
  },
});

app.openapi(createVariant, async (c) => {
  const { id: productId } = c.req.valid('param');
  const { sku, title, ...line } = c.req.valid('json');
  const db = getDb(c.var.db);

  const [product] = await db.query<any>(`SELECT * FROM products WHERE id = ?`, [productId]);
  if (!product) throw ApiError.notFound('Product not found');

  const [existingSku] = await db.query<any>(`SELECT * FROM variants WHERE sku = ?`, [sku]);
  if (existingSku) throw ApiError.conflict(`SKU ${sku} already exists`);

  const id = uuid();
  const timestamp = now();
  const { variant, inventory } = variantColumns(line, product.kind === 'physical');
  const columns = Object.entries({ id, product_id: productId, sku, title, created_at: timestamp, ...variant, weight_g: line.weight_g ?? 0 }).filter(
    ([, value]) => value !== undefined
  );
  await db.batch([
    {
      sql: `INSERT INTO variants (${columns.map(([name]) => name).join(', ')}, position)
            VALUES (${columns.map(() => '?').join(', ')}, (SELECT COALESCE(MAX(position), -1) + 1 FROM variants WHERE product_id = ?))`,
      params: [...columns.map(([, value]) => value), productId],
    },
    {
      sql: `INSERT INTO inventory (id, sku, tracked, sell_when_empty, updated_at) VALUES (?, ?, ?, ?, ?)`,
      params: [uuid(), sku, inventory.tracked ?? 1, inventory.sell_when_empty ?? 0, timestamp],
    },
  ]);
  return c.json(await loadVariant(db, id), 201);
});

const updateVariant = createRoute({
  method: 'patch',
  path: '/{id}/variants/{variantId}',
  tags: ['Products'],
  summary: 'Update variant',
  security: [{ bearerAuth: [] }],
  middleware: [adminOnly] as const,
  request: {
    params: VariantIdParam,
    body: { content: { 'application/json': { schema: UpdateVariantBody } } },
  },
  responses: {
    200: { content: { 'application/json': { schema: VariantResponse } }, description: 'Variant updated' },
    404: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Not found' },
    409: { content: { 'application/json': { schema: ErrorResponse } }, description: 'SKU already exists' },
  },
});

app.openapi(updateVariant, async (c) => {
  const { id: productId, variantId } = c.req.valid('param');
  const body = c.req.valid('json');
  const db = getDb(c.var.db);

  const [existing] = await db.query<any>(
    `SELECT * FROM variants WHERE id = ? AND product_id = ?`,
    [variantId, productId]
  );
  if (!existing) throw ApiError.notFound('Variant not found');

  if (body.sku !== undefined && body.sku !== existing.sku) {
    const [existingSku] = await db.query<any>(`SELECT * FROM variants WHERE sku = ? AND id != ?`, [body.sku, variantId]);
    if (existingSku) throw ApiError.conflict(`SKU ${body.sku} already exists`);
    await db.batch(renameSku(existing.sku, body.sku));
  }
  const [{ kind }] = await db.query<{ kind: string }>(`SELECT kind FROM products WHERE id = ?`, [productId]);
  const { variant, inventory } = variantColumns(body, kind === 'physical');
  for (const [table, columns] of [['variants', { ...variant, title: body.title }], ['inventory', inventory]] as const) {
    const changes = Object.entries(columns).filter(([, value]) => value !== undefined);
    if (!changes.length) continue;
    await db.run(`UPDATE ${table} SET ${changes.map(([name]) => `${name} = ?`).join(', ')} WHERE sku = ?`, [
      ...changes.map(([, value]) => value),
      body.sku ?? existing.sku,
    ]);
  }

  return c.json(await loadVariant(db, variantId), 200);
});

const deleteVariant = createRoute({
  method: 'delete',
  path: '/{id}/variants/{variantId}',
  tags: ['Products'],
  summary: 'Delete variant',
  security: [{ bearerAuth: [] }],
  middleware: [adminOnly] as const,
  request: { params: VariantIdParam },
  responses: {
    200: { content: { 'application/json': { schema: DeletedResponse } }, description: 'Variant deleted' },
    404: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Not found' },
    409: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Cannot delete' },
  },
});

app.openapi(deleteVariant, async (c) => {
  const { id: productId, variantId } = c.req.valid('param');
  const db = getDb(c.var.db);

  const [variant] = await db.query<any>(
    `SELECT * FROM variants WHERE id = ? AND product_id = ?`,
    [variantId, productId]
  );
  if (!variant) throw ApiError.notFound('Variant not found');

  await db.batch(await removeVariants(db, [variant.sku]));

  return c.json({ deleted: true as const }, 200);
});

export { app as catalog };
