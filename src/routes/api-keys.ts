import { createRoute, z } from '@hono/zod-openapi';
import { getDb } from '../db';
import { adminOnly, authMiddleware, generateApiKey, hashKey } from '../middleware/auth';
import { createRouter, jsonBody, jsonOk, pathParam, secured } from '../lib/router';
import { getStorefrontKey } from '../lib/storefront-key';
import { ApiError, now, uuid } from '../types';

const app = createRouter();
app.use('*', authMiddleware, adminOnly);
const meta = { tags: ['API keys'], security: secured };

app.openapi(
  createRoute({ ...meta, method: 'get', path: '/', summary: 'List API keys', responses: jsonOk('Keys, without the keys themselves') }),
  async (c) => {
    const db = getDb(c.var.db);
    const own = await getStorefrontKey(db);
    const hash = own && (await hashKey(own));
    const rows = await db.query<any>(`SELECT id, key_hash, role, created_at FROM api_keys ORDER BY created_at`);
    return c.json(
      { items: rows.map(({ key_hash, ...row }) => ({ ...row, storefront: key_hash === hash })), storefront_key: own },
      200
    );
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'post',
    path: '/',
    summary: 'Make an API key',
    description: 'A public key can be used in a browser. An admin key can do everything, so keep it on a server.',
    request: { body: jsonBody(z.object({ role: z.enum(['public', 'admin']) })) },
    responses: jsonOk('The key, shown once'),
  }),
  async (c) => {
    const { role } = c.req.valid('json');
    const prefix = role === 'admin' ? 'sk' : 'pk';
    const key = generateApiKey(prefix);
    const id = uuid();
    await getDb(c.var.db).run(
      `INSERT INTO api_keys (id, key_hash, key_prefix, role, created_at) VALUES (?, ?, ?, ?, ?)`,
      [id, await hashKey(key), `${prefix}_`, role, now()]
    );
    return c.json({ id, role, key }, 200);
  }
);

app.openapi(
  createRoute({ ...meta, method: 'delete', path: '/{id}', summary: 'Delete an API key', request: { params: pathParam('id') }, responses: jsonOk('Deleted') }),
  async (c) => {
    const db = getDb(c.var.db);
    const { id } = c.req.valid('param');
    const [row] = await db.query<any>(`SELECT key_hash FROM api_keys WHERE id = ?`, [id]);
    if (!row) throw ApiError.notFound('API key not found');
    const own = await getStorefrontKey(db);
    if (own && row.key_hash === (await hashKey(own))) throw ApiError.invalidRequest('The storefront uses this key');
    if (row.key_hash === (await hashKey(c.req.header('Authorization')!.slice(7)))) {
      throw ApiError.invalidRequest('You are signed in with this key');
    }
    await db.run(`DELETE FROM api_keys WHERE id = ?`, [id]);
    return c.json({ deleted: true }, 200);
  }
);

export { app as apiKeys };
