import { createRoute, z } from '@hono/zod-openapi';
import { getDb } from '../db';
import { authMiddleware, adminOnly } from '../middleware/auth';
import { createRouter, jsonBody, jsonOk, pathParam, secured } from '../lib/router';
import { ApiError, now, uuid } from '../types';

// Only signed-in customers who bought the product can review it, once, and nothing is
// public until the store approves it.

const app = createRouter();
app.use('*', authMiddleware);

const meta = { tags: ['Reviews'], security: secured };
const Status = z.enum(['pending', 'approved', 'rejected']);

app.openapi(
  createRoute({
    ...meta,
    method: 'get',
    path: '/',
    summary: 'List reviews',
    description: 'Public keys see approved reviews of one product. Admin keys see everything.',
    request: {
      query: z.object({
        product_id: z.string().optional().openapi({ param: { name: 'product_id', in: 'query' } }),
        status: Status.optional().openapi({ param: { name: 'status', in: 'query' } }),
      }),
    },
    responses: jsonOk('Reviews'),
  }),
  async (c) => {
    const { product_id, status } = c.req.valid('query');
    const admin = c.var.auth.role === 'admin';
    if (!admin && !product_id) throw ApiError.invalidRequest('product_id is required');
    const items = await getDb(c.var.db).query<any>(
      `SELECT r.id, r.product_id, p.title AS product_title, r.author, r.rating, r.body, r.status, r.created_at
       FROM reviews r JOIN products p ON p.id = r.product_id
       WHERE (? IS NULL OR r.product_id = ?) AND (? IS NULL OR r.status = ?)
       ORDER BY r.created_at DESC LIMIT 200`,
      [product_id ?? null, product_id ?? null, ...Array(2).fill(admin ? (status ?? null) : 'approved')]
    );
    return c.json({ items }, 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'post',
    path: '/',
    summary: 'Review a product you bought',
    description: 'Needs a customer token from /v1/account/verify. Sending again replaces your review.',
    request: {
      body: jsonBody(
        z.object({
          product_id: z.string(),
          rating: z.number().int().min(1).max(5),
          body: z.string().trim().max(2000).default(''),
        })
      ),
    },
    responses: jsonOk('Received'),
  }),
  async (c) => {
    const { customerEmail: email, oauthScopes } = c.var.auth;
    if (!email || !oauthScopes?.includes('storefront')) throw ApiError.unauthorized('Sign in to write a review');
    const { product_id, rating, body } = c.req.valid('json');
    const db = getDb(c.var.db);
    const [bought] = await db.query<any>(
      `SELECT c.id, COALESCE(c.name, o.shipping_name) AS name
       FROM orders o
       JOIN order_items oi ON oi.order_id = o.id
       JOIN variants v ON v.sku = oi.sku AND v.product_id = ?
       JOIN customers c ON c.email = ?
       WHERE lower(o.customer_email) = ? AND o.status != 'canceled' LIMIT 1`,
      [product_id, email, email.toLowerCase()]
    );
    if (!bought) throw ApiError.forbidden('Only customers who bought this product can review it');
    await db.run(
      `INSERT INTO reviews (id, product_id, customer_id, author, rating, body, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(product_id, customer_id) DO UPDATE SET
         rating = excluded.rating, body = excluded.body, status = 'pending', created_at = excluded.created_at`,
      // The first name is enough, and keeps the customer's full name private.
      [uuid(), product_id, bought.id, bought.name?.split(' ')[0] || 'Customer', rating, body, now()]
    );
    return c.json({ status: 'pending' }, 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'patch',
    path: '/{id}',
    summary: 'Approve or reject a review',
    middleware: [adminOnly] as const,
    request: { params: pathParam('id'), body: jsonBody(z.object({ status: Status })) },
    responses: jsonOk('Updated'),
  }),
  async (c) => {
    const { changes } = await getDb(c.var.db).run(`UPDATE reviews SET status = ? WHERE id = ?`, [
      c.req.valid('json').status,
      c.req.valid('param').id,
    ]);
    if (!changes) throw ApiError.notFound('Review not found');
    return c.json({ ok: true }, 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'delete',
    path: '/{id}',
    summary: 'Delete a review',
    middleware: [adminOnly] as const,
    request: { params: pathParam('id') },
    responses: jsonOk('Deleted'),
  }),
  async (c) => {
    await getDb(c.var.db).run(`DELETE FROM reviews WHERE id = ?`, [c.req.valid('param').id]);
    return c.json({ deleted: true }, 200);
  }
);

export { app as reviews };
