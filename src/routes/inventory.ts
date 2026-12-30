import { createRoute, z } from '@hono/zod-openapi';
import type { Context } from 'hono';
import { getDb, type Database, type Statement } from '../db';
import { jsonBody, jsonOk, secured } from '../lib/router';
import { addToLocation, changeStock, logStock, places, takeFrom } from '../lib/stock';
import { authMiddleware, adminOnly } from '../middleware/auth';
import { ApiError, now, type HonoEnv } from '../types';
import { createRouter } from '../lib/router';
import { checkLowInventory } from '../lib/webhooks';
import {
  InventoryQuery,
  InventoryListResponse,
  InventoryItem,
  SkuParam,
  AdjustInventoryBody,
  ErrorResponse,
} from '../schemas';

const app = createRouter();

async function checkLocation(db: Database, id: string | null | undefined) {
  if (!id) return;
  const [place] = await db.query(`SELECT id FROM locations WHERE id = ?`, [id]);
  if (!place) throw ApiError.notFound('Location not found');
}

const actorOf = (c: Context<HonoEnv>) => c.var.auth.staff?.name ?? 'API key';

const LEVELS = `SELECT i.*, v.id AS variant_id, v.title AS variant_title, v.barcode, v.cost_cents, v.price_cents, p.id AS product_id,
    p.title AS product_title, COALESCE(v.image_url, json_extract(p.images, '$[0]')) AS image_url,
    (SELECT COALESCE(SUM(MAX(oi.qty - oi.received - oi.rejected, 0)), 0) FROM purchase_order_items oi
       JOIN purchase_orders o ON o.id = oi.purchase_order_id WHERE oi.variant_id = v.id AND o.status = 'ordered') AS incoming
  FROM inventory i LEFT JOIN variants v ON i.sku = v.sku LEFT JOIN products p ON v.product_id = p.id`;

/** What is set aside is still in the building, so it counts as on hand here. */
async function formatLevels(db: Database, rows: any[]) {
  const spread = await places(db, rows);
  return rows.map((i) => ({
    sku: i.sku as string,
    on_hand: (i.on_hand + i.unavailable) as number,
    reserved: i.reserved as number,
    unavailable: i.unavailable as number,
    available: (i.on_hand - i.reserved) as number,
    incoming: i.incoming as number,
    product_id: i.product_id as string | null,
    variant_id: i.variant_id as string | null,
    variant_title: i.variant_title as string | null,
    product_title: i.product_title as string | null,
    barcode: i.barcode as string | null,
    cost_cents: i.cost_cents as number | null,
    price_cents: i.price_cents as number | null,
    image_url: i.image_url as string | null,
    sell_when_empty: Boolean(i.sell_when_empty),
    tracked: Boolean(i.tracked),
    locations: spread(i),
  }));
}

async function loadLevel(db: Database, sku: string) {
  const [level] = await formatLevels(db, await db.query<any>(`${LEVELS} WHERE i.sku = ?`, [sku]));
  if (!level) throw ApiError.notFound('SKU not found');
  return level;
}

app.use('*', authMiddleware);

const listInventory = createRoute({
  method: 'get',
  path: '/',
  tags: ['Inventory'],
  summary: 'List inventory levels',
  description: 'List all inventory levels with pagination, or get a single SKU by query param',
  security: [{ bearerAuth: [] }],
  middleware: [adminOnly] as const,
  request: { query: InventoryQuery },
  responses: {
    200: {
      content: {
        'application/json': {
          schema: InventoryListResponse,
        },
      },
      description: 'List of inventory levels',
    },
    404: {
      content: { 'application/json': { schema: ErrorResponse } },
      description: 'SKU not found (when querying single SKU)',
    },
  },
});

app.openapi(listInventory, async (c) => {
  const { sku, limit: limitStr, cursor, low_stock } = c.req.valid('query');
  const db = getDb(c.var.db);

  if (sku) {
    return c.json({ items: [await loadLevel(db, sku)], pagination: { has_more: false, next_cursor: null } }, 200);
  }

  const limit = Math.min(parseInt(limitStr || '100'), 500);
  const lowStock = low_stock === 'true';

  let query = LEVELS;
  const params: unknown[] = [];

  // Variants that were taken away keep their stock record while an order needs them.
  const conditions: string[] = [`(v.id IS NULL OR v.status = 'active')`];
  if (lowStock) {
    conditions.push(`(i.on_hand - i.reserved) <= 10 AND i.sell_when_empty = 0`);
  }
  if (cursor) {
    conditions.push(`i.sku > ?`);
    params.push(cursor);
  }

  query += ` WHERE ${conditions.join(' AND ')}`;

  query += ` ORDER BY i.sku LIMIT ?`;
  params.push(limit + 1);

  const items = await db.query<any>(query, params);

  const hasMore = items.length > limit;
  if (hasMore) items.pop();

  const nextCursor = hasMore && items.length > 0 ? items[items.length - 1].sku : null;

  return c.json({
    items: await formatLevels(db, items),
    pagination: {
      has_more: hasMore,
      next_cursor: nextCursor,
    },
  }, 200);
});

const adjustInventory = createRoute({
  method: 'post',
  path: '/{sku}/adjust',
  tags: ['Inventory'],
  summary: 'Adjust inventory level',
  description: 'Add or subtract inventory for a SKU with a reason',
  security: [{ bearerAuth: [] }],
  middleware: [adminOnly] as const,
  request: {
    params: SkuParam,
    body: { content: { 'application/json': { schema: AdjustInventoryBody } } },
  },
  responses: {
    200: {
      content: { 'application/json': { schema: InventoryItem } },
      description: 'Updated inventory level',
    },
    400: {
      content: { 'application/json': { schema: ErrorResponse } },
      description: 'Invalid request (e.g., would go below 0)',
    },
    404: {
      content: { 'application/json': { schema: ErrorResponse } },
      description: 'SKU not found',
    },
  },
});

app.openapi(adjustInventory, async (c) => {
  const { sku } = c.req.valid('param');
  const { delta, reason, location_id, note } = c.req.valid('json');
  const db = getDb(c.var.db);

  const [existing] = await db.query<any>(`SELECT * FROM inventory WHERE sku = ?`, [sku]);
  if (!existing) throw ApiError.notFound('SKU not found');
  if (delta < 0 && existing.on_hand + delta < 0) {
    throw ApiError.invalidRequest(`Cannot reduce inventory below 0. Current on_hand: ${existing.on_hand}`);
  }
  await checkLocation(db, location_id);

  const { failed } = await db.batch(changeStock({ sku, change: delta, reason, locationId: location_id, note, actor: actorOf(c) }));
  if (failed !== null) throw ApiError.invalidRequest('There is not that much stock at this location');

  const level = await loadLevel(db, sku);
  if (!level.sell_when_empty) await checkLowInventory(c.var.db, c.executionCtx, sku, level.available);
  return c.json(level, 200);
});

app.openapi(
  createRoute({
    method: 'post',
    path: '/bulk',
    tags: ['Inventory'],
    summary: 'Change the stock of several SKUs at once',
    description: 'All of them change, or none.',
    security: secured,
    middleware: [adminOnly] as const,
    request: {
      body: jsonBody(
        z.object({
          reason: AdjustInventoryBody.shape.reason.default('correction'),
          note: AdjustInventoryBody.shape.note,
          changes: z
            .array(z.object({ sku: z.string(), location_id: z.string().nullable().default(null), delta: z.number().int().min(-1e6).max(1e6) }))
            .min(1)
            .max(500),
        })
      ),
    },
    responses: jsonOk('How many were changed'),
  }),
  async (c) => {
    const { reason, note, changes } = c.req.valid('json');
    const db = getDb(c.var.db);
    for (const id of new Set(changes.map((x) => x.location_id))) await checkLocation(db, id);
    const skus = [...new Set(changes.map((x) => x.sku))];
    const known = await db.query<{ sku: string }>(`SELECT sku FROM inventory WHERE sku IN (SELECT value FROM json_each(?))`, [JSON.stringify(skus)]);
    if (known.length !== skus.length) throw ApiError.notFound('SKU not found');

    const owners: string[] = [];
    const statements = changes
      .filter((x) => x.delta)
      .flatMap((x) => {
        const own = changeStock({ sku: x.sku, change: x.delta, reason, locationId: x.location_id, note, actor: actorOf(c) });
        owners.push(...own.map(() => x.sku));
        return own;
      });
    const { failed } = await db.batch(statements);
    if (failed !== null) throw ApiError.invalidRequest(`There is not that much stock of ${owners[failed]} at this location. Nothing was changed.`);

    const lower = JSON.stringify(changes.filter((x) => x.delta < 0).map((x) => x.sku));
    const levels = await db.query<{ sku: string; available: number }>(
      `SELECT sku, on_hand - reserved AS available FROM inventory WHERE sell_when_empty = 0 AND sku IN (SELECT value FROM json_each(?))`,
      [lower]
    );
    for (const { sku, available } of levels) await checkLowInventory(c.var.db, c.executionCtx, sku, available);
    return c.json({ changed: skus.length }, 200);
  }
);

app.openapi(
  createRoute({
    method: 'post',
    path: '/{sku}/unavailable',
    tags: ['Inventory'],
    summary: 'Set stock aside',
    description: 'hold takes it out of sale, release puts it back, and discard removes what was set aside for good.',
    security: secured,
    middleware: [adminOnly] as const,
    request: {
      params: SkuParam,
      body: jsonBody(
        z.object({
          action: z.enum(['hold', 'release', 'discard']),
          qty: z.number().int().min(1).max(1_000_000),
          location_id: z.string().nullable().default(null).openapi({ description: 'Where it is taken from or put back. Null is the main location' }),
          note: z.string().trim().max(200).optional().openapi({ example: 'Damaged in the store room' }),
        })
      ),
    },
    responses: jsonOk('The stock level'),
  }),
  async (c) => {
    const { sku } = c.req.valid('param');
    const { action, qty, location_id, note } = c.req.valid('json');
    const db = getDb(c.var.db);
    const before = await loadLevel(db, sku);
    await checkLocation(db, location_id);
    const [sellable, aside] = { hold: [-qty, qty], release: [qty, -qty], discard: [0, -qty] }[action];
    const statements: Statement[] = [
      {
        sql: `UPDATE inventory SET on_hand = on_hand + ?, unavailable = unavailable + ?, updated_at = ? WHERE sku = ? AND unavailable + ? >= 0`,
        params: [sellable, aside, now(), sku, aside],
        mustChange: true,
      },
      logStock({
        sku,
        change: action === 'discard' ? -qty : sellable,
        reason: action === 'discard' ? 'damaged' : 'correction',
        locationId: action === 'discard' ? null : location_id,
        detail: action,
        note,
        actor: actorOf(c),
      }),
    ];
    if (action === 'hold') statements.unshift(takeFrom(location_id, sku, qty));
    if (action === 'release' && location_id) statements.push(addToLocation(location_id, sku, qty));
    const { failed } = await db.batch(statements);
    if (failed !== null) {
      throw ApiError.invalidRequest(action === 'hold' ? 'There is not that much stock at this location' : `Only ${before.unavailable} set aside`);
    }
    const level = await loadLevel(db, sku);
    if (action === 'hold' && !level.sell_when_empty) await checkLowInventory(c.var.db, c.executionCtx, sku, level.available);
    return c.json(level, 200);
  }
);

app.openapi(
  createRoute({
    method: 'get',
    path: '/{sku}/history',
    tags: ['Inventory'],
    summary: 'The latest 100 changes to the stock of a SKU',
    description: 'reason is what kind of change it was. detail is set for hold, release, discard, move and purchase_order.',
    security: secured,
    middleware: [adminOnly] as const,
    request: { params: SkuParam },
    responses: jsonOk('Changes, newest first'),
  }),
  async (c) => {
    const rows = await getDb(c.var.db).query<any>(
      `SELECT h.id, h.delta, h.reason, h.detail, h.note, h.actor, h.created_at, h.location_id, l.name AS location
       FROM inventory_logs h LEFT JOIN locations l ON l.id = h.location_id WHERE h.sku = ? ORDER BY datetime(h.created_at) DESC, h.rowid DESC LIMIT 100`,
      [c.req.valid('param').sku]
    );
    // Older entries were saved without a time zone.
    const items = rows.map((r) => ({ ...r, created_at: r.created_at.includes('T') ? r.created_at : `${r.created_at.replace(' ', 'T')}Z` }));
    return c.json({ items }, 200);
  }
);

app.openapi(
  createRoute({
    method: 'post',
    path: '/{sku}/transfer',
    tags: ['Inventory'],
    summary: 'Move stock between locations',
    security: secured,
    middleware: [adminOnly] as const,
    request: {
      params: SkuParam,
      body: jsonBody(
        z.object({
          from: z.string().nullable().openapi({ description: 'Null is the main location' }),
          to: z.string().nullable(),
          qty: z.number().int().min(1).max(1_000_000),
        })
      ),
    },
    responses: jsonOk('Where the stock is now'),
  }),
  async (c) => {
    const { sku } = c.req.valid('param');
    const { from, to, qty } = c.req.valid('json');
    if (from === to) throw ApiError.invalidRequest('Choose two different locations');
    const db = getDb(c.var.db);
    await checkLocation(db, from);
    await checkLocation(db, to);
    const statements = [
      takeFrom(from, sku, qty),
      logStock({ sku, change: -qty, reason: 'correction', detail: 'move', locationId: from, actor: actorOf(c) }),
      logStock({ sku, change: qty, reason: 'correction', detail: 'move', locationId: to, actor: actorOf(c) }),
    ];
    if (to) statements.push(addToLocation(to, sku, qty));
    const { failed } = await db.batch(statements);
    if (failed !== null) throw ApiError.invalidRequest('There is not that much stock at this location');
    const [level] = await db.query<any>(`SELECT sku, on_hand FROM inventory WHERE sku = ?`, [sku]);
    return c.json({ sku, on_hand: level.on_hand, locations: (await places(db, [level]))(level) }, 200);
  }
);

export { app as inventory };
