import { createRoute, z } from '@hono/zod-openapi';
import { getDb, type Database, type Statement } from '../db';
import { createRouter, jsonBody, jsonOk, pathParam, secured } from '../lib/router';
import { changeStock } from '../lib/stock';
import { adminOnly, authMiddleware } from '../middleware/auth';
import { ApiError, now, uuid } from '../types';

// What the store orders from its suppliers. The status goes from draft to ordered, then to received
// once everything came, or to closed when the rest will not come.

const app = createRouter();
app.use('*', authMiddleware);

const guarded = { tags: ['Purchase orders'], security: secured, middleware: [adminOnly] as [typeof adminOnly] };
const IdParam = pathParam('id');

const Body = z.object({
  supplier: z.string().trim().max(120).default(''),
  reference: z.string().trim().max(120).default('').openapi({ description: 'The number the supplier uses' }),
  note: z.string().trim().max(2000).default(''),
  location_id: z.string().nullable().default(null).openapi({ description: 'Where it will arrive. Null is the main location' }),
  expected_at: z.string().date().nullable().default(null),
  items: z
    .array(z.object({ variant_id: z.string(), qty: z.number().int().min(1).max(1_000_000), cost_cents: z.number().int().min(0).default(0) }))
    .max(500)
    .default([]),
});

async function load(db: Database, id: string) {
  const [order] = await db.query<any>(
    `SELECT o.*, l.name AS location FROM purchase_orders o LEFT JOIN locations l ON l.id = o.location_id WHERE o.id = ?`,
    [id]
  );
  if (!order) throw ApiError.notFound('Purchase order not found');
  const items = await db.query<any>(
    `SELECT i.id, i.variant_id, i.title, i.qty, i.received, i.rejected, i.cost_cents, v.sku,
       COALESCE(v.image_url, json_extract(p.images, '$[0]')) AS image_url
     FROM purchase_order_items i LEFT JOIN variants v ON v.id = i.variant_id LEFT JOIN products p ON p.id = v.product_id
     WHERE i.purchase_order_id = ? ORDER BY i.position`,
    [id]
  );
  return { ...order, items, total_cents: items.reduce((sum, i) => sum + i.qty * i.cost_cents, 0) };
}

async function check(db: Database, body: z.infer<typeof Body>) {
  if (body.location_id) {
    const [place] = await db.query(`SELECT id FROM locations WHERE id = ?`, [body.location_id]);
    if (!place) throw ApiError.notFound('Location not found');
  }
  const ids = body.items.map((i) => i.variant_id);
  if (new Set(ids).size !== ids.length) throw ApiError.invalidRequest('Each variant can be there once');
  const rows = await db.query<any>(
    `SELECT v.id, p.title AS product, v.title FROM variants v JOIN products p ON p.id = v.product_id WHERE v.id IN (SELECT value FROM json_each(?))`,
    [JSON.stringify(ids)]
  );
  const titles = new Map(rows.map((r) => [r.id as string, r.title === 'Default' ? r.product : `${r.product}, ${r.title}`]));
  if (titles.size !== ids.length) throw ApiError.notFound('Variant not found');
  return titles;
}

const lines = (orderId: string, body: z.infer<typeof Body>, titles: Map<string, string>): Statement[] => [
  { sql: `DELETE FROM purchase_order_items WHERE purchase_order_id = ?`, params: [orderId] },
  ...body.items.map((item, position) => ({
    sql: `INSERT INTO purchase_order_items (id, purchase_order_id, variant_id, title, qty, cost_cents, position) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    params: [uuid(), orderId, item.variant_id, titles.get(item.variant_id), item.qty, item.cost_cents, position],
  })),
];

app.openapi(
  createRoute({ ...guarded, method: 'get', path: '/', summary: 'List purchase orders', responses: jsonOk('The latest 200') }),
  async (c) => {
    const items = await getDb(c.var.db).query<any>(
      `SELECT o.*, l.name AS location, COUNT(i.id) AS lines, COALESCE(SUM(i.qty), 0) AS units, COALESCE(SUM(i.received), 0) AS received,
         COALESCE(SUM(i.rejected), 0) AS rejected, COALESCE(SUM(i.qty * i.cost_cents), 0) AS total_cents
       FROM purchase_orders o LEFT JOIN purchase_order_items i ON i.purchase_order_id = o.id LEFT JOIN locations l ON l.id = o.location_id
       GROUP BY o.id ORDER BY o.created_at DESC, o.rowid DESC LIMIT 200`
    );
    return c.json({ items }, 200);
  }
);

app.openapi(
  createRoute({ ...guarded, method: 'get', path: '/{id}', summary: 'Get a purchase order', request: { params: IdParam }, responses: jsonOk('The order') }),
  async (c) => c.json(await load(getDb(c.var.db), c.req.valid('param').id), 200)
);

app.openapi(
  createRoute({ ...guarded, method: 'post', path: '/', summary: 'Make a purchase order', request: { body: jsonBody(Body) }, responses: jsonOk('A draft') }),
  async (c) => {
    const body = c.req.valid('json');
    const db = getDb(c.var.db);
    const titles = await check(db, body);
    const id = uuid();
    const time = now();
    await db.batch([
      {
        sql: `INSERT INTO purchase_orders (id, number, supplier, reference, note, location_id, expected_at, created_at, updated_at)
              VALUES (?, (SELECT 'PO-' || (COALESCE(MAX(CAST(substr(number, 4) AS INTEGER)), 0) + 1) FROM purchase_orders), ?, ?, ?, ?, ?, ?, ?)`,
        params: [id, body.supplier, body.reference, body.note, body.location_id, body.expected_at, time, time],
      },
      ...lines(id, body, titles),
    ]);
    return c.json(await load(db, id), 200);
  }
);

app.openapi(
  createRoute({
    ...guarded,
    method: 'put',
    path: '/{id}',
    summary: 'Change a purchase order',
    description: 'The items can change until some of them arrive.',
    request: { params: IdParam, body: jsonBody(Body) },
    responses: jsonOk('The order'),
  }),
  async (c) => {
    const { id } = c.req.valid('param');
    const body = c.req.valid('json');
    const db = getDb(c.var.db);
    const order = await load(db, id);
    if (order.status === 'received' || order.status === 'closed') throw ApiError.conflict('This purchase order is finished');
    if (order.items.some((i: any) => i.received || i.rejected)) throw ApiError.conflict('Some of it arrived already, so it can no longer be changed');
    if (order.status === 'ordered' && !body.items.length) throw ApiError.invalidRequest('Add at least one item');
    const titles = await check(db, body);
    await db.batch([
      {
        sql: `UPDATE purchase_orders SET supplier = ?, reference = ?, note = ?, location_id = ?, expected_at = ?, updated_at = ? WHERE id = ?`,
        params: [body.supplier, body.reference, body.note, body.location_id, body.expected_at, now(), id],
      },
      ...lines(id, body, titles),
    ]);
    return c.json(await load(db, id), 200);
  }
);

const setStatus = (path: string, summary: string, from: string[], to: string) =>
  app.openapi(
    createRoute({ ...guarded, method: 'post', path: `/{id}/${path}`, summary, request: { params: IdParam }, responses: jsonOk('The order') }),
    async (c) => {
      const db = getDb(c.var.db);
      const order = await load(db, c.req.valid('param').id);
      if (!from.includes(order.status)) throw ApiError.conflict(`This purchase order is ${order.status}`);
      if (!order.items.length) throw ApiError.invalidRequest('Add at least one item');
      await db.run(`UPDATE purchase_orders SET status = ?, updated_at = ? WHERE id = ?`, [to, now(), order.id]);
      return c.json(await load(db, order.id), 200);
    }
  );
setStatus('order', 'Mark as ordered, so that its items count as incoming', ['draft'], 'ordered');
setStatus('close', 'Stop waiting for the rest', ['ordered'], 'closed');

app.openapi(
  createRoute({
    ...guarded,
    method: 'post',
    path: '/{id}/receive',
    summary: 'Add what arrived to the stock',
    request: {
      params: IdParam,
      body: jsonBody(
        z.object({
          items: z
            .array(z.object({ id: z.string(), accept: z.number().int().min(0).max(1_000_000).default(0), reject: z.number().int().min(0).max(1_000_000).default(0) }))
            .min(1)
            .max(500),
        })
      ),
    },
    responses: jsonOk('The order'),
  }),
  async (c) => {
    const db = getDb(c.var.db);
    const order = await load(db, c.req.valid('param').id);
    if (order.status !== 'ordered') throw ApiError.conflict(order.status === 'draft' ? 'Mark it as ordered first' : 'This purchase order is finished');
    // The location may be gone by now.
    const locationId = order.location ? order.location_id : null;
    const statements: Statement[] = [];
    for (const { id, accept, reject } of c.req.valid('json').items) {
      const item = order.items.find((i: any) => i.id === id);
      if (!item) throw ApiError.notFound('Item not found');
      if (accept + reject === 0) continue;
      statements.push({
        // Two people receiving the same delivery at once would count it twice.
        sql: `UPDATE purchase_order_items SET received = received + ?, rejected = rejected + ? WHERE id = ? AND received = ? AND rejected = ?`,
        params: [accept, reject, id, item.received, item.rejected],
        mustChange: true,
      });
      item.received += accept;
      item.rejected += reject;
      if (!accept) continue;
      if (!item.sku) throw ApiError.conflict(`${item.title} is no longer in the store`);
      statements.push(
        ...changeStock({
          sku: item.sku,
          change: accept,
          reason: 'restock',
          locationId,
          detail: 'purchase_order',
          note: order.number,
          actor: c.var.auth.staff?.name ?? 'API key',
        })
      );
      if (item.cost_cents) statements.push({ sql: `UPDATE variants SET cost_cents = ? WHERE id = ?`, params: [item.cost_cents, item.variant_id] });
    }
    if (!statements.length) throw ApiError.invalidRequest('Enter how many arrived');
    const complete = order.items.every((i: any) => i.received + i.rejected >= i.qty);
    statements.push({ sql: `UPDATE purchase_orders SET status = ?, updated_at = ? WHERE id = ?`, params: [complete ? 'received' : 'ordered', now(), order.id] });
    const { failed } = await db.batch(statements);
    if (failed !== null) throw ApiError.conflict('Someone else just received some of this. Reload the page and check.');
    return c.json(await load(db, order.id), 200);
  }
);

app.openapi(
  createRoute({
    ...guarded,
    method: 'delete',
    path: '/{id}',
    summary: 'Delete a purchase order that nothing arrived for',
    request: { params: IdParam },
    responses: jsonOk('Deleted'),
  }),
  async (c) => {
    const db = getDb(c.var.db);
    const order = await load(db, c.req.valid('param').id);
    if (order.items.some((i: any) => i.received || i.rejected)) throw ApiError.conflict('Some of it arrived already. Close it instead.');
    await db.batch(
      [`DELETE FROM purchase_order_items WHERE purchase_order_id = ?`, `DELETE FROM purchase_orders WHERE id = ?`].map((sql) => ({ sql, params: [order.id] }))
    );
    return c.json({ deleted: true }, 200);
  }
);

export { app as purchaseOrders };
