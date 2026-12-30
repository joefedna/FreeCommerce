import { createRoute, z } from '@hono/zod-openapi';
import { getDb, type Database } from '../db';
import { authMiddleware, adminOnly } from '../middleware/auth';
import { notifyCustomer } from '../lib/notify';
import { formatReturn, loadOrder } from '../lib/orders';
import { createRouter, jsonBody, jsonOk, pathParam, secured } from '../lib/router';
import { restock } from '../lib/stock';
import { ApiError, now } from '../types';

const app = createRouter();
app.use('*', authMiddleware, adminOnly);
const meta = { tags: ['Returns'], security: secured };

/** What the returned items cost after the order's discount. Shipping is left out. */
export function refundFor(order: any, items: { sku: string; qty: number }[], prices: any[]): number {
  const value = items.reduce(
    (sum, i) => sum + i.qty * (prices.find((p) => p.order_id === order.id && p.sku === i.sku)?.unit_price_cents ?? 0),
    0
  );
  if (!order.subtotal_cents) return 0;
  return Math.round((value * (order.subtotal_cents - (order.discount_amount_cents || 0))) / order.subtotal_cents);
}

async function format(db: Database, rows: any[]) {
  const prices = await db.query<any>(
    `SELECT order_id, sku, unit_price_cents FROM order_items WHERE order_id IN (SELECT value FROM json_each(?))`,
    [JSON.stringify(rows.map((r) => r.order_id))]
  );
  return rows.map((r) => ({
    ...formatReturn(r),
    order: { id: r.order_id, number: r.number, status: r.order_status, customer_email: r.customer_email, name: r.shipping_name },
    suggested_refund_cents: refundFor({ ...r, id: r.order_id }, JSON.parse(r.items), prices),
  }));
}

const SELECT = `SELECT r.*, o.number, o.status AS order_status, o.customer_email, o.shipping_name,
  o.subtotal_cents, o.discount_amount_cents FROM returns r JOIN orders o ON o.id = r.order_id`;
const Status = z.enum(['requested', 'approved', 'rejected', 'received']);

app.openapi(
  createRoute({
    ...meta,
    method: 'get',
    path: '/',
    summary: 'List returns',
    request: { query: z.object({ status: Status.optional().openapi({ param: { name: 'status', in: 'query' } }) }) },
    responses: jsonOk('The 200 most recent returns'),
  }),
  async (c) => {
    const { status } = c.req.valid('query');
    const db = getDb(c.var.db);
    const rows = await db.query<any>(
      `${SELECT} ${status ? 'WHERE r.status = ?' : ''} ORDER BY r.created_at DESC LIMIT 200`,
      status ? [status] : []
    );
    return c.json({ items: await format(db, rows) }, 200);
  }
);

const NEXT: Record<string, string[]> = {
  requested: ['approved', 'rejected', 'received'],
  approved: ['rejected', 'received'],
  rejected: ['approved'],
  received: [],
};

app.openapi(
  createRoute({
    ...meta,
    method: 'patch',
    path: '/{id}',
    summary: 'Approve, reject or receive a return',
    description:
      'The customer gets an email when a return is approved or rejected. Refund the order separately once the items are back.',
    request: {
      params: pathParam('id'),
      body: jsonBody(
        z.object({
          status: Status.exclude(['requested']),
          reply: z.string().trim().max(1000).optional().openapi({ description: 'Sent to the customer' }),
          restock: z.boolean().default(true).openapi({ description: 'With "received": the items can be sold again' }),
        })
      ),
    },
    responses: jsonOk('The return'),
  }),
  async (c) => {
    const { id } = c.req.valid('param');
    const { status, reply, restock: sellAgain } = c.req.valid('json');
    const db = getDb(c.var.db);
    const [row] = await db.query<any>(`SELECT * FROM returns WHERE id = ?`, [id]);
    if (!row) throw ApiError.notFound('Return not found');
    if (!NEXT[row.status].includes(status)) {
      throw ApiError.conflict(`This return is already ${row.status}`);
    }
    const { changes } = await db.run(
      `UPDATE returns SET status = ?, reply = COALESCE(?, reply), updated_at = ? WHERE id = ? AND status = ?`,
      [status, reply ?? null, now(), id, row.status]
    );
    if (!changes) throw ApiError.conflict('Someone else just changed this return');

    if (status === 'received') {
      const items = JSON.parse(row.items) as { sku: string; qty: number }[];
      if (sellAgain) await restock(db, row.order_id, items);
      else {
        await db.batch(
          items.map((i) => ({
            sql: `UPDATE order_items SET returned_qty = MIN(qty, returned_qty + ?) WHERE order_id = ? AND sku = ?`,
            params: [i.qty, row.order_id, i.sku],
          }))
        );
      }
    } else {
      const order = await loadOrder(db, row.order_id);
      c.executionCtx.waitUntil(
        notifyCustomer(c.var.db, status === 'approved' ? 'return_approved' : 'return_rejected', order, { reply })
      );
    }
    const rows = await db.query<any>(`${SELECT} WHERE r.id = ?`, [id]);
    return c.json((await format(db, rows))[0], 200);
  }
);

export { app as returns };
