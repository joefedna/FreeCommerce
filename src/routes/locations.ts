import { createRoute, z } from '@hono/zod-openapi';
import { getDb, type Database } from '../db';
import { authMiddleware, adminOnly } from '../middleware/auth';
import { createRouter, jsonBody, jsonOk, pathParam, secured } from '../lib/router';
import { ApiError, now, uuid } from '../types';

// The main location always exists and has no row. See lib/stock.ts.

const app = createRouter();
app.use('*', authMiddleware, adminOnly);
const meta = { tags: ['Locations'], security: secured };

const list = (db: Database) =>
  db.query(
    `SELECT l.id, l.name, l.address, l.position,
       COALESCE((SELECT SUM(on_hand) FROM location_stock WHERE location_id = l.id), 0) AS units
     FROM locations l ORDER BY l.position, l.name`
  );
const Body = z.object({
  name: z.string().trim().min(1).max(80),
  address: z.string().trim().max(300).default(''),
  position: z.number().int().min(0).max(1000).default(0).openapi({ description: 'Orders are sent from low positions first' }),
});

app.openapi(
  createRoute({ ...meta, method: 'get', path: '/', summary: 'List extra stock locations', responses: jsonOk('Locations') }),
  async (c) => c.json({ items: await list(getDb(c.var.db)) }, 200)
);

app.openapi(
  createRoute({ ...meta, method: 'post', path: '/', summary: 'Add a location', request: { body: jsonBody(Body) }, responses: jsonOk('Locations') }),
  async (c) => {
    const { name, address, position } = c.req.valid('json');
    const db = getDb(c.var.db);
    await db.run(`INSERT INTO locations (id, name, address, position, created_at) VALUES (?, ?, ?, ?, ?)`, [
      uuid(),
      name,
      address,
      position,
      now(),
    ]);
    return c.json({ items: await list(db) }, 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'put',
    path: '/{id}',
    summary: 'Change a location',
    request: { params: pathParam('id'), body: jsonBody(Body) },
    responses: jsonOk('Locations'),
  }),
  async (c) => {
    const { name, address, position } = c.req.valid('json');
    const db = getDb(c.var.db);
    const { changes } = await db.run(`UPDATE locations SET name = ?, address = ?, position = ? WHERE id = ?`, [
      name,
      address,
      position,
      c.req.valid('param').id,
    ]);
    if (!changes) throw ApiError.notFound('Location not found');
    return c.json({ items: await list(db) }, 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'delete',
    path: '/{id}',
    summary: 'Remove a location',
    description: 'Its stock is counted at the main location from then on.',
    request: { params: pathParam('id') },
    responses: jsonOk('Locations'),
  }),
  async (c) => {
    const { id } = c.req.valid('param');
    const db = getDb(c.var.db);
    await db.batch([
      { sql: `DELETE FROM location_stock WHERE location_id = ?`, params: [id] },
      { sql: `DELETE FROM locations WHERE id = ?`, params: [id] },
    ]);
    return c.json({ items: await list(db) }, 200);
  }
);

export { app as locations };
