import { createRoute, z } from '@hono/zod-openapi';
import { getDb, type Database } from '../db';
import { authMiddleware, adminOnly } from '../middleware/auth';
import { COLLECTION_SORTS, uniqueSlug } from '../lib/catalog';
import { FIELDS, refillCollection, type RuleOp } from '../lib/collections';
import { createRouter, jsonBody, jsonOk, pathParam, secured } from '../lib/router';
import { ApiError, now, uuid } from '../types';

const app = createRouter();
app.use('*', authMiddleware);

const Condition = z
  .object({
    field: z.enum(Object.keys(FIELDS) as [keyof typeof FIELDS]),
    op: z.enum(['contains', 'not_contains', 'is', 'is_not', 'less_than', 'more_than']),
    value: z.string().trim().min(1, 'Fill in every condition').max(200).openapi({ description: 'Paise for price. `true` or `false` for on_sale and in_stock' }),
  })
  .superRefine(({ field, op, value }, ctx) => {
    const wrong = (message: string) => ctx.addIssue({ code: 'custom', message });
    if (!(FIELDS[field] as readonly RuleOp[]).includes(op)) wrong(`${field} cannot be compared with ${op}`);
    if (field === 'price' && !/^\d{1,12}$/.test(value)) wrong('Enter a price');
    if ((field === 'on_sale' || field === 'in_stock') && !/^(true|false)$/.test(value)) wrong('Choose yes or no');
  });

const Body = z.object({
  name: z.string().trim().min(1).max(80),
  slug: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  image_url: z.string().url().regex(/^https?:/i, 'Must be a web address').nullable().optional(),
  parent_id: z.string().nullable().optional(),
  position: z.number().int().optional(),
  rules: z
    .object({ match: z.enum(['all', 'any']), conditions: z.array(Condition).min(1, 'Add at least one condition').max(30) })
    .nullable()
    .optional()
    .openapi({ description: 'Fills the collection by itself. Null means that products are added by hand' }),
  sort: z.enum(COLLECTION_SORTS).optional().openapi({ description: 'The order of its products' }),
  in_menu: z.boolean().optional(),
  seo_title: z.string().trim().max(120).nullable().optional(),
  seo_description: z.string().trim().max(320).nullable().optional(),
});

/** `product_count` covers what shoppers can see, those of the collections inside included. */
export async function listCategories(db: Database, admin = false) {
  const rows = await db.query<any>(
    `WITH RECURSIVE tree(root, id) AS (
       SELECT id, id FROM categories
       UNION SELECT tree.root, c.id FROM categories c JOIN tree ON c.parent_id = tree.id
     )
     SELECT c.id, c.slug, c.name, c.description, c.image_url, c.parent_id, c.position,
       c.rules, c.sort, c.in_menu, c.seo_title, c.seo_description,
       (SELECT COUNT(DISTINCT p.id) FROM tree
        JOIN product_categories pc ON pc.category_id = tree.id
        JOIN products p ON p.id = pc.product_id AND p.status = 'active' AND p.unlisted = 0
        WHERE tree.root = c.id AND EXISTS (
          SELECT 1 FROM variants v WHERE v.product_id = p.id AND v.status = 'active')) AS product_count,
       COALESCE(c.image_url, (SELECT json_extract(p.images, '$[0]') FROM tree
        JOIN product_categories pc ON pc.category_id = tree.id
        JOIN products p ON p.id = pc.product_id AND p.status = 'active' AND p.unlisted = 0
        WHERE tree.root = c.id AND json_array_length(p.images) > 0
        ORDER BY COALESCE(pc.position, 1e9), p.created_at DESC LIMIT 1)) AS cover_url
     FROM categories c ORDER BY c.position, c.name`
  );
  return rows.map(({ rules, in_menu, ...c }) => ({
    ...c,
    in_menu: in_menu === 1,
    // Shoppers do not need to know how a collection is made.
    ...(admin && { rules: rules ? JSON.parse(rules) : null }),
  }));
}

async function find(db: Database, id: string) {
  const category = (await listCategories(db, true)).find((c) => c.id === id);
  if (!category) throw ApiError.notFound('Collection not found');
  return category;
}

async function checkParent(db: Database, id: string, parentId: string | null | undefined) {
  if (!parentId) return;
  const parents = new Map((await listCategories(db)).map((c) => [c.id, c.parent_id]));
  if (!parents.has(parentId)) throw ApiError.invalidRequest('Parent collection not found');
  for (let at: string | null | undefined = parentId; at; at = parents.get(at)) {
    if (at === id) throw ApiError.invalidRequest('A collection cannot be inside itself');
  }
}

const meta = { tags: ['Collections'], security: secured };

app.openapi(
  createRoute({ ...meta, method: 'get', path: '/', summary: 'List collections', responses: jsonOk('Collections') }),
  async (c) => c.json({ items: await listCategories(getDb(c.var.db), c.var.auth.role === 'admin') }, 200)
);

app.openapi(
  createRoute({
    ...meta,
    method: 'post',
    path: '/',
    summary: 'Create collection',
    middleware: [adminOnly] as const,
    request: { body: jsonBody(Body) },
    responses: jsonOk('Collection'),
  }),
  async (c) => {
    const body = c.req.valid('json');
    const db = getDb(c.var.db);
    const id = uuid();
    await checkParent(db, id, body.parent_id);
    const sql = `INSERT INTO categories
         (id, slug, name, description, image_url, parent_id, position, created_at, rules, sort, in_menu, seo_title, seo_description)
       VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, (SELECT COALESCE(MAX(position), 0) + 1 FROM categories)), ?, ?, ?, ?, ?, ?)`;
    await db.batch([
      {
        sql,
        params: [
          id,
          await uniqueSlug(db, 'categories', body.slug || body.name),
          body.name,
          body.description || null,
          body.image_url ?? null,
          body.parent_id ?? null,
          body.position ?? null,
          now(),
          body.rules ? JSON.stringify(body.rules) : null,
          body.sort ?? 'newest',
          body.in_menu === false ? 0 : 1,
          body.seo_title || null,
          body.seo_description || null,
        ],
      },
      ...refillCollection(id),
    ]);
    return c.json(await find(db, id), 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'patch',
    path: '/{id}',
    summary: 'Update collection',
    middleware: [adminOnly] as const,
    request: { params: pathParam('id'), body: jsonBody(Body.partial()) },
    responses: jsonOk('Collection'),
  }),
  async (c) => {
    const { id } = c.req.valid('param');
    const { slug, rules, in_menu, ...body } = c.req.valid('json');
    const db = getDb(c.var.db);
    const before = await find(db, id);
    await checkParent(db, id, body.parent_id);
    const changes = Object.entries({
      ...body,
      ...(rules !== undefined && { rules: rules && JSON.stringify(rules) }),
      ...(in_menu !== undefined && { in_menu: in_menu ? 1 : 0 }),
      ...(slug && { slug: await uniqueSlug(db, 'categories', slug, id) }),
    }).filter(([, value]) => value !== undefined);
    if (changes.length) {
      await db.batch([
        {
          sql: `UPDATE categories SET ${changes.map(([name]) => `${name} = ?`).join(', ')} WHERE id = ?`,
          params: [...changes.map(([, value]) => value), id],
        },
        // Someone who goes back to choosing by hand starts with what the rules had found.
        ...(rules && JSON.stringify(rules) !== JSON.stringify(before.rules) ? refillCollection(id) : []),
      ]);
    }
    return c.json(await find(db, id), 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'delete',
    path: '/{id}',
    summary: 'Delete collection',
    description: 'Its products are kept. The collections inside it move up one level.',
    middleware: [adminOnly] as const,
    request: { params: pathParam('id') },
    responses: jsonOk('Deleted'),
  }),
  async (c) => {
    const { id } = c.req.valid('param');
    const db = getDb(c.var.db);
    const category = await find(db, id);
    await db.batch([
      { sql: `UPDATE categories SET parent_id = ? WHERE parent_id = ?`, params: [category.parent_id, id] },
      { sql: `DELETE FROM product_categories WHERE category_id = ?`, params: [id] },
      { sql: `DELETE FROM categories WHERE id = ?`, params: [id] },
    ]);
    return c.json({ deleted: true }, 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'get',
    path: '/{id}/products',
    summary: 'List the products that are in a collection itself',
    description: 'In the order made by hand, whatever their status.',
    middleware: [adminOnly] as const,
    request: { params: pathParam('id') },
    responses: jsonOk('Products'),
  }),
  async (c) => {
    const { id } = c.req.valid('param');
    const db = getDb(c.var.db);
    await find(db, id);
    const items = await db.query(
      `SELECT p.id, p.title, json_extract(p.images, '$[0]') AS image_url,
         CASE WHEN p.archived = 1 THEN 'archived' WHEN p.unlisted = 1 AND p.status = 'active' THEN 'unlisted' ELSE p.status END AS status
       FROM product_categories pc JOIN products p ON p.id = pc.product_id
       WHERE pc.category_id = ? ORDER BY COALESCE(pc.position, 1e9), p.created_at DESC, p.id`,
      [id]
    );
    return c.json({ items }, 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'put',
    path: '/{id}/products',
    summary: 'Set the products of a collection, and their order',
    description: 'A collection with rules keeps its products, and only takes the order.',
    middleware: [adminOnly] as const,
    request: { params: pathParam('id'), body: jsonBody(z.object({ product_ids: z.array(z.string()).max(5000) })) },
    responses: jsonOk('How many products it has'),
  }),
  async (c) => {
    const { id } = c.req.valid('param');
    const db = getDb(c.var.db);
    const { rules } = await find(db, id);
    const ids = [...new Set(c.req.valid('json').product_ids)];
    const list = JSON.stringify(ids);
    if (!rules) {
      const [{ n }] = await db.query<{ n: number }>(`SELECT COUNT(*) AS n FROM products WHERE id IN (SELECT value FROM json_each(?))`, [list]);
      if (n !== ids.length) throw ApiError.notFound('One of these products does not exist any more. Reload the page.');
    }
    await db.batch([
      ...(rules
        ? []
        : [
            { sql: `DELETE FROM product_categories WHERE category_id = ? AND product_id NOT IN (SELECT value FROM json_each(?))`, params: [id, list] },
            { sql: `INSERT OR IGNORE INTO product_categories (product_id, category_id) SELECT value, ? FROM json_each(?)`, params: [id, list] },
          ]),
      {
        sql: `UPDATE product_categories SET position = (SELECT key FROM json_each(?) WHERE value = product_id) WHERE category_id = ?`,
        params: [list, id],
      },
    ]);
    const [{ n }] = await db.query<{ n: number }>(`SELECT COUNT(*) AS n FROM product_categories WHERE category_id = ?`, [id]);
    return c.json({ products: n }, 200);
  }
);

export { app as categories };
