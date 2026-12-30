import { createRoute, z } from '@hono/zod-openapi';
import { Hono } from 'hono';
import { getDb } from '../db';
import { authMiddleware, adminOnly } from '../middleware/auth';
import { renderMessagePage } from '../lib/message-page';
import { loadOrders } from '../lib/orders';
import { createRouter, jsonOk, pathParam, secured } from '../lib/router';
import { ApiError, now, uuid, type HonoEnv } from '../types';

/** Cloudflare does not accept larger requests on its free and Pro plans. */
const MAX_BYTES = 100 * 1024 * 1024;

const app = createRouter();
app.use('*', authMiddleware, adminOnly);
const meta = { tags: ['Files'], security: secured };
const query = (name: string) => ({ param: { name, in: 'query' as const } });

app.openapi(
  createRoute({
    ...meta,
    method: 'get',
    path: '/',
    summary: 'List the files customers get with a digital product',
    request: { query: z.object({ product_id: z.string().openapi(query('product_id')) }) },
    responses: jsonOk('Files'),
  }),
  async (c) =>
    c.json(
      {
        items: await getDb(c.var.db).query(
          `SELECT id, name, size, created_at FROM files WHERE product_id = ? ORDER BY created_at`,
          [c.req.valid('query').product_id]
        ),
      },
      200
    )
);

app.openapi(
  createRoute({
    ...meta,
    method: 'post',
    path: '/',
    summary: 'Upload a file for a digital product',
    description: 'Send the file itself as the request body, up to 100 MB. It is private: only customers who bought the product can download it.',
    request: {
      query: z.object({
        product_id: z.string().openapi(query('product_id')),
        name: z.string().trim().min(1).max(200).openapi(query('name')),
      }),
    },
    responses: jsonOk('File'),
  }),
  async (c) => {
    if (!c.env.IMAGES) throw ApiError.invalidRequest('File storage (R2) is not set up. See the README.');
    const { product_id, name } = c.req.valid('query');
    const db = getDb(c.var.db);
    const [product] = await db.query<{ kind: string }>(`SELECT kind FROM products WHERE id = ?`, [product_id]);
    if (!product) throw ApiError.notFound('Product not found');
    if (product.kind !== 'digital') throw ApiError.invalidRequest('Make this a digital product first');
    const length = Number(c.req.header('Content-Length') ?? 0);
    if (length > MAX_BYTES) throw ApiError.invalidRequest('Files can be up to 100 MB');
    if (!c.req.raw.body) throw ApiError.invalidRequest('The file is empty');

    const id = uuid();
    const key = `files/${id}`;
    // Streaming needs a known length. Without one the file is read into memory first.
    const saved = await c.env.IMAGES.put(key, length ? c.req.raw.body : await c.req.arrayBuffer());
    if (!saved?.size || saved.size > MAX_BYTES) {
      await c.env.IMAGES.delete(key);
      throw ApiError.invalidRequest(saved?.size ? 'Files can be up to 100 MB' : 'The file is empty');
    }
    const file = { id, name, size: saved.size, created_at: now() };
    await db.run(`INSERT INTO files (id, product_id, name, size, created_at) VALUES (?, ?, ?, ?, ?)`, [
      id,
      product_id,
      name,
      saved.size,
      file.created_at,
    ]);
    return c.json(file, 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'delete',
    path: '/{id}',
    summary: 'Delete a file',
    description: 'Customers who bought the product can no longer download it.',
    request: { params: pathParam('id') },
    responses: jsonOk('Deleted'),
  }),
  async (c) => {
    const { id } = c.req.valid('param');
    const { changes } = await getDb(c.var.db).run(`DELETE FROM files WHERE id = ?`, [id]);
    if (changes) await c.env.IMAGES?.delete(`files/${id}`);
    return c.json({ deleted: true }, 200);
  }
);

export { app as files };

// Public: the unguessable order ID in the link is the credential, as with invoices.
export const downloads = new Hono<HonoEnv>();

downloads.get('/:orderId/:fileId', async (c) => {
  const db = getDb(c.var.db);
  const { orderId, fileId } = c.req.param();
  const [order] = await loadOrders(db, await db.query(`SELECT * FROM orders WHERE id = ?`, [orderId]));
  const file = order?.downloads.find((f) => f.path.endsWith(`/${fileId}`));
  const object = file && (await c.env.IMAGES?.get(`files/${fileId}`));
  if (!file || !object) {
    return c.html(
      renderMessagePage('This download is not available', 'Check the link, or contact the store.'),
      404
    );
  }
  return new Response(object.body, {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(object.size),
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16)}`)}`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
});
