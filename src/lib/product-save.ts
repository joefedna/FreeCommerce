import type { z } from '@hono/zod-openapi';
import type { Database, Statement } from '../db';
import type { CreateProductBody, UpdateProductBody, VariantLine } from '../schemas';
import { ApiError, now, uuid } from '../types';
import { uniqueSlug } from './catalog';
import { description } from './rich-text';
import { changeStock } from './stock';

// A product with its options, variants and stock is saved in one transaction.

type Body = z.infer<typeof UpdateProductBody>;
type Line = z.infer<typeof VariantLine>;

const skuPart = (text: string) =>
  text
    .toUpperCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');

/** The columns of a status. See ADDED_COLUMNS in do.ts. */
export const statusColumns = (status: NonNullable<Body['status']>) => ({
  status: status === 'active' || status === 'unlisted' ? 'active' : 'draft',
  archived: Number(status === 'archived'),
  unlisted: Number(status === 'unlisted'),
});

/** Turns what was sent into columns. What was left out stays as it is. */
function productColumns(body: Body): Record<string, unknown> {
  const { status, publish_at } = body;
  if (publish_at && status !== 'draft') throw ApiError.invalidRequest('Only a draft can be published later', { field: 'publish_at' });
  return {
    title: body.title,
    ...(body.description !== undefined && { description: body.description, description_html: null }),
    ...(body.description_html !== undefined && description(body.description_html)),
    ...(status && { ...statusColumns(status), publish_at: null }),
    ...(publish_at && { publish_at: new Date(publish_at).toISOString() }),
    vendor: body.vendor === '' ? null : body.vendor,
    product_type: body.product_type === '' ? null : body.product_type,
    country_of_origin: body.country_of_origin === '' ? null : body.country_of_origin,
    details: body.details && JSON.stringify(body.details),
    images: body.images && JSON.stringify([...new Set(body.images)]),
    tags: body.tags && JSON.stringify([...new Set(body.tags)]),
    kind: body.kind,
    option_names: body.option_names && JSON.stringify(body.option_names),
    hsn_code: body.hsn_code,
    gst_rate_percent: body.gst_rate_percent,
    seo_title: body.seo_title,
    seo_description: body.seo_description,
  };
}

const update = (table: string, columns: Record<string, unknown>, where: string, ...params: unknown[]): Statement[] => {
  const changes = Object.entries(columns).filter(([, value]) => value !== undefined);
  if (!changes.length) return [];
  return [
    {
      sql: `UPDATE ${table} SET ${changes.map(([name]) => `${name} = ?`).join(', ')} WHERE ${where}`,
      params: [...changes.map(([, value]) => value), ...params],
    },
  ];
};

/** What a variant and its stock store, out of what the API takes. */
export function variantColumns(line: Partial<Line>, physical: boolean) {
  const untracked = !physical || line.tracked === false;
  return {
    variant: {
      price_cents: line.price_cents,
      compare_at_cents: line.compare_at_cents,
      cost_cents: line.cost_cents,
      barcode: line.barcode === '' ? null : line.barcode,
      image_url: line.image_url,
      weight_g: line.weight_g,
      option_values: line.option_values && JSON.stringify(line.option_values),
      unit_price: line.unit_price === undefined ? undefined : line.unit_price && JSON.stringify(line.unit_price),
    },
    inventory: {
      tracked: physical ? line.tracked === undefined ? undefined : Number(line.tracked) : 0,
      sell_when_empty: untracked ? 1 : line.sell_when_empty === undefined ? undefined : Number(line.sell_when_empty),
    },
  };
}

/** Everything that refers to a variant by its SKU moves along. */
export const renameSku = (from: string, to: string): Statement[] =>
  ['variants', 'inventory', 'location_stock', 'inventory_logs'].map((table) => ({
    sql: `UPDATE ${table} SET sku = ? WHERE sku = ?`,
    params: [to, from],
  }));

const forget = (sku: string): Statement[] =>
  ['location_stock', 'inventory', 'inventory_logs', 'variants'].map((table) => ({ sql: `DELETE FROM ${table} WHERE sku = ?`, params: [sku] }));

/** SKUs that are part of an order or a checkout that is still open. */
async function inUse(db: Database, skus: string[]): Promise<Set<string>> {
  const rows = await db.query<{ sku: string }>(
    `SELECT value AS sku FROM json_each(?1) WHERE EXISTS (SELECT 1 FROM order_items WHERE sku = value)
       OR EXISTS (SELECT 1 FROM inventory WHERE sku = value AND reserved > 0)`,
    [JSON.stringify(skus)]
  );
  return new Set(rows.map((r) => r.sku));
}

/**
 * Takes variants away. Orders and returns still need those that were sold, so these are only
 * hidden, and come back when the same SKU is added again.
 */
export async function removeVariants(db: Database, skus: string[]): Promise<Statement[]> {
  const used = await inUse(db, skus);
  return skus.flatMap((sku) => (used.has(sku) ? [{ sql: `UPDATE variants SET status = 'draft' WHERE sku = ?`, params: [sku] }] : forget(sku)));
}

async function variantStatements(
  db: Database,
  product: { id: string; slug: string; kind: string; option_names: string[] },
  lines: Line[],
  actor: string
): Promise<Statement[]> {
  const { id: productId, option_names: names } = product;
  const physical = product.kind === 'physical';
  const saved = await db.query<{ id: string; sku: string; status: string }>(`SELECT id, sku, status FROM variants WHERE product_id = ?`, [productId]);

  const combinations = new Set<string>();
  const entries = lines.map((line) => {
    const values = line.option_values ?? [];
    if (values.length !== names.length) throw ApiError.invalidRequest('Each variant needs one value for every option', { field: 'variants' });
    const title = names.length ? values.join(' / ') : line.title || 'Default';
    const key = title.toLowerCase();
    if (combinations.has(key)) throw ApiError.invalidRequest(`${title} is there twice`, { field: 'variants' });
    combinations.add(key);
    const before = line.id ? saved.find((v) => v.id === line.id) : undefined;
    if (line.id && !before) throw ApiError.notFound('Variant not found. Reload the page and try again.');
    return { line, title, values, before, id: before?.id ?? '', sku: line.sku || before?.sku || '' };
  });

  // SKUs that were typed come first, and the others are made around them.
  const taken = new Set<string>();
  for (const { sku } of entries) {
    if (!sku) continue;
    if (taken.has(sku)) throw ApiError.conflict(`Two variants have the SKU ${sku}`);
    taken.add(sku);
  }
  const elsewhere = async (skus: string[]) =>
    new Set(
      (
        await db.query<{ sku: string }>(`SELECT sku FROM variants WHERE product_id != ? AND sku IN (SELECT value FROM json_each(?))`, [
          productId,
          JSON.stringify(skus),
        ])
      ).map((r) => r.sku)
    );
  const [conflict] = await elsewhere([...taken]);
  if (conflict) throw ApiError.conflict(`Another product has the SKU ${conflict}`);
  const wanted = entries.filter((e) => !e.sku).map((e) => {
    const base = [skuPart(product.slug).slice(0, 40), ...(e.title === 'Default' ? [] : [e.title])].map(skuPart).filter(Boolean).join('-').slice(0, 90);
    return { entry: e, base: base || 'ITEM' };
  });
  if (wanted.length) {
    const others = await elsewhere(wanted.flatMap(({ base }) => Array.from({ length: 20 }, (_, n) => (n ? `${base}-${n + 1}` : base))));
    for (const { entry, base } of wanted) {
      let sku = base;
      for (let n = 2; taken.has(sku) || others.has(sku); n++) sku = `${base}-${n}`;
      taken.add(sku);
      entry.sku = sku;
    }
  }
  // One that was taken away earlier comes back with its history.
  for (const e of entries) {
    if (e.before) continue;
    const hidden = saved.find((v) => v.sku === e.sku && !entries.some((o) => o.id === v.id));
    if (hidden) Object.assign(e, { before: hidden, id: hidden.id });
  }

  const own = new Set(entries.map((e) => e.id));
  // A SKU can move from a variant that goes away, unless an order still needs it there.
  const skus = new Set(entries.map((e) => e.sku));
  const clashes = saved.filter((v) => skus.has(v.sku) && !own.has(v.id)).map((v) => v.sku);
  const [sold] = await inUse(db, clashes);
  if (sold) throw ApiError.conflict(`The SKU ${sold} belongs to a variant that was sold. Choose another one.`);

  const gone = saved.filter((v) => !own.has(v.id) && (v.status === 'active' || clashes.includes(v.sku))).map((v) => v.sku);
  const statements = await removeVariants(db, gone);

  // Two variants can swap their SKUs, so all of them step aside first.
  const renamed = entries.filter((e) => e.before && e.before.sku !== e.sku);
  for (const e of renamed) statements.push(...renameSku(e.before!.sku, `~${e.id}`));
  for (const e of renamed) statements.push(...renameSku(`~${e.id}`, e.sku));

  const time = now();
  entries.forEach((e, position) => {
    const { variant, inventory } = variantColumns({ ...e.line, option_values: e.values }, physical);
    if (e.before) {
      statements.push(
        ...update('variants', { ...variant, title: e.title, position, status: 'active' }, 'id = ?', e.id),
        ...update('inventory', inventory, 'sku = ?', e.sku)
      );
    } else {
      const columns = { id: uuid(), product_id: productId, sku: e.sku, title: e.title, position, created_at: time, ...variant, weight_g: variant.weight_g ?? 0 };
      const given = Object.entries(columns).filter(([, value]) => value !== undefined);
      statements.push(
        {
          sql: `INSERT INTO variants (${given.map(([name]) => name).join(', ')}) VALUES (${given.map(() => '?').join(', ')})`,
          params: given.map(([, value]) => value),
        },
        {
          sql: `INSERT INTO inventory (id, sku, tracked, sell_when_empty, updated_at) VALUES (?, ?, ?, ?, ?)`,
          params: [uuid(), e.sku, inventory.tracked ?? 1, inventory.sell_when_empty ?? 0, time],
        }
      );
    }
    for (const { location_id, change } of physical ? (e.line.stock ?? []) : []) {
      if (change) statements.push(...changeStock({ sku: e.sku, change, locationId: location_id, reason: e.before ? 'correction' : 'restock', actor }));
    }
  });
  return statements;
}

/** Makes a product, or changes the one with this ID. Returns its ID. */
export async function saveProduct(
  db: Database,
  id: string | null,
  body: Body | z.infer<typeof CreateProductBody>,
  actor: string
): Promise<string> {
  const [before] = id ? await db.query<any>(`SELECT id, slug, kind, option_names FROM products WHERE id = ?`, [id]) : [];
  if (id && !before) throw ApiError.notFound('Product not found');
  const productId = id ?? uuid();

  const names = body.option_names;
  if (names && new Set(names.map((n) => n.toLowerCase())).size !== names.length) {
    throw ApiError.invalidRequest('Give each option a different name', { field: 'option_names' });
  }
  if (body.category_ids?.length) {
    const [{ n }] = await db.query<{ n: number }>(`SELECT COUNT(*) AS n FROM categories WHERE id IN (SELECT value FROM json_each(?))`, [
      JSON.stringify(body.category_ids),
    ]);
    if (n !== new Set(body.category_ids).size) throw ApiError.invalidRequest('Unknown category');
  }
  const locations = [...new Set((body.variants ?? []).flatMap((v) => (v.stock ?? []).map((s) => s.location_id)).filter((l) => l !== null))];
  if (locations.length) {
    const [{ n }] = await db.query<{ n: number }>(`SELECT COUNT(*) AS n FROM locations WHERE id IN (SELECT value FROM json_each(?))`, [JSON.stringify(locations)]);
    if (n !== locations.length) throw ApiError.notFound('Location not found');
  }

  const slug = before && !body.slug ? (before.slug as string) : await uniqueSlug(db, 'products', body.slug || body.title!, productId);
  const statements: Statement[] = [];
  if (!before) {
    statements.push({
      sql: `INSERT INTO products (id, slug, title, status, created_at) VALUES (?, ?, ?, 'active', ?)`,
      params: [productId, slug, body.title, now()],
    });
  }
  statements.push(...update('products', { ...productColumns(body), slug }, 'id = ?', productId));
  if (body.category_ids) {
    statements.push(
      // Collections with rules fill themselves. In the others, a product that stays keeps its place.
      {
        sql: `DELETE FROM product_categories WHERE product_id = ? AND category_id IN (SELECT id FROM categories WHERE rules IS NULL)
                AND category_id NOT IN (SELECT value FROM json_each(?))`,
        params: [productId, JSON.stringify(body.category_ids)],
      },
      {
        sql: `INSERT OR IGNORE INTO product_categories (product_id, category_id)
              SELECT ?, id FROM categories WHERE rules IS NULL AND id IN (SELECT value FROM json_each(?))`,
        params: [productId, JSON.stringify(body.category_ids)],
      }
    );
  }
  if (body.kind && body.kind !== 'physical') {
    // Downloads and gift cards never run out.
    statements.push({
      sql: `UPDATE inventory SET sell_when_empty = 1, tracked = 0 WHERE sku IN (SELECT sku FROM variants WHERE product_id = ?)`,
      params: [productId],
    });
  } else if (body.kind && before && before.kind !== 'physical') {
    statements.push({
      sql: `UPDATE inventory SET sell_when_empty = 0, tracked = 1 WHERE sku IN (SELECT sku FROM variants WHERE product_id = ?)`,
      params: [productId],
    });
  }
  if (body.variants) {
    const product = {
      id: productId,
      slug,
      kind: body.kind ?? before?.kind ?? 'physical',
      option_names: names ?? JSON.parse(before?.option_names || '[]'),
    };
    statements.push(...(await variantStatements(db, product, body.variants, actor)));
  }
  const { failed } = await db.batch(statements);
  if (failed !== null) throw ApiError.conflict('Some stock was sold in the meantime, so there is less than you took away. Reload the page and try again.');
  if (body.status) await db.publishDue();
  return productId;
}

/** Deletes a product, unless it was ordered. Returns the names of its files, which are in another place. */
export async function deleteProduct(db: Database, id: string): Promise<string[] | null> {
  const variants = await db.query<{ sku: string }>(`SELECT sku FROM variants WHERE product_id = ?`, [id]);
  const skus = variants.map((v) => v.sku);
  if ((await inUse(db, skus)).size) return null;
  const files = await db.query<{ id: string }>(`SELECT id FROM files WHERE product_id = ?`, [id]);
  await db.batch([
    ...skus.flatMap(forget),
    ...['files', 'product_categories', 'reviews'].map((table) => ({ sql: `DELETE FROM ${table} WHERE product_id = ?`, params: [id] })),
    { sql: `DELETE FROM products WHERE id = ?`, params: [id] },
  ]);
  return files.map((f) => `files/${f.id}`);
}
