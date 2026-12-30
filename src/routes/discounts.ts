import { createRoute, type z } from '@hono/zod-openapi';
import { getDb, type Database } from '../db';
import { authMiddleware, adminOnly } from '../middleware/auth';
import { ApiError, uuid, now } from '../types';
import type { Discount } from '../lib/discounts';
import { createRouter, secured } from '../lib/router';
import {
  IdParam,
  DiscountResponse,
  DiscountListResponse,
  CreateDiscountBody,
  UpdateDiscountBody,
  ErrorResponse,
  OkResponse,
} from '../schemas';

const FIELDS = [
  'title',
  'type',
  'value',
  'status',
  'automatic',
  'free_shipping',
  'category_id',
  'buy_qty',
  'get_qty',
  'min_purchase_cents',
  'max_discount_cents',
  'starts_at',
  'expires_at',
  'usage_limit',
  'usage_limit_per_customer',
] as const;

const format = (d: any) => ({
  id: d.id as string,
  code: d.code as string | null,
  ...(Object.fromEntries(FIELDS.map((f) => [f, d[f] ?? null])) as Omit<Discount, 'id' | 'code' | 'automatic' | 'free_shipping'>),
  automatic: Boolean(d.automatic),
  free_shipping: Boolean(d.free_shipping),
  usage_count: d.usage_count as number,
  created_at: d.created_at as string,
  updated_at: d.updated_at as string,
});

type Body = Partial<z.infer<typeof CreateDiscountBody> & z.infer<typeof UpdateDiscountBody>>;

/** Checks the discount as it will be after the change, and returns its code in capitals. */
async function check(db: Database, d: Body, id: string): Promise<string | null> {
  const code = d.code?.toUpperCase().trim() || null;
  if (d.type === 'percentage' && (d.value ?? 0) > 100) {
    throw ApiError.invalidRequest('percentage value must be between 0 and 100');
  }
  if (!d.buy_qty !== !d.get_qty) {
    throw ApiError.invalidRequest('Give both the number to buy and the number discounted');
  }
  if (d.buy_qty && d.type !== 'percentage') {
    throw ApiError.invalidRequest('"Buy X get Y" needs a percentage. 100 makes the items free.');
  }
  if (d.automatic && (code || !d.title)) {
    throw ApiError.invalidRequest('An automatic offer has a title that customers see, and no code');
  }
  if (d.category_id) {
    const [category] = await db.query(`SELECT id FROM categories WHERE id = ?`, [d.category_id]);
    if (!category) throw ApiError.invalidRequest('That collection does not exist', { field: 'category_id' });
  }
  if (code) {
    const [other] = await db.query(`SELECT id FROM discounts WHERE code = ? AND id != ?`, [code, id]);
    if (other) throw ApiError.conflict(`Discount code ${code} already exists`);
  }
  return code;
}

async function load(db: Database, id: string) {
  const [discount] = await db.query<any>(`SELECT * FROM discounts WHERE id = ?`, [id]);
  if (!discount) throw ApiError.notFound('Discount not found');
  return discount;
}

const json = <T extends z.ZodTypeAny>(schema: T, description: string) => ({
  content: { 'application/json': { schema } },
  description,
});

const app = createRouter();
app.use('*', authMiddleware);

app.openapi(
  createRoute({
    method: 'get',
    path: '/',
    tags: ['Discounts'],
    summary: 'List all discounts',
    security: secured,
    middleware: [adminOnly] as const,
    responses: { 200: json(DiscountListResponse, 'List of discounts') },
  }),
  async (c) => {
    const rows = await getDb(c.var.db).query(`SELECT * FROM discounts ORDER BY created_at DESC`);
    return c.json({ items: rows.map(format) }, 200);
  }
);

app.openapi(
  createRoute({
    method: 'get',
    path: '/{id}',
    tags: ['Discounts'],
    summary: 'Get discount by ID',
    security: secured,
    middleware: [adminOnly] as const,
    request: { params: IdParam },
    responses: { 200: json(DiscountResponse, 'Discount details'), 404: json(ErrorResponse, 'Discount not found') },
  }),
  async (c) => c.json(format(await load(getDb(c.var.db), c.req.valid('param').id)), 200)
);

app.openapi(
  createRoute({
    method: 'post',
    path: '/',
    tags: ['Discounts'],
    summary: 'Create a discount',
    description:
      'A code that customers enter, or an automatic offer that needs none. Only one discount applies to an order.',
    security: secured,
    middleware: [adminOnly] as const,
    request: { body: { content: { 'application/json': { schema: CreateDiscountBody } } } },
    responses: {
      201: json(DiscountResponse, 'Created discount'),
      400: json(ErrorResponse, 'Invalid request'),
      409: json(ErrorResponse, 'Discount code exists'),
    },
  }),
  async (c) => {
    const body = c.req.valid('json');
    const db = getDb(c.var.db);
    const id = uuid();
    const code = await check(db, body, id);
    const time = now();
    const values = FIELDS.map((f) => {
      if (f === 'status') return 'active';
      if (f === 'automatic' || f === 'free_shipping') return body[f] ? 1 : 0;
      if (f === 'min_purchase_cents') return body[f] ?? 0;
      return body[f] || null;
    });
    // A free shipping offer can take nothing off the items, so 0 is a real value.
    values[FIELDS.indexOf('value')] = body.value;
    await db.run(
      `INSERT INTO discounts (id, code, ${FIELDS.join(', ')}, created_at, updated_at)
       VALUES (?, ?, ${FIELDS.map(() => '?').join(', ')}, ?, ?)`,
      [id, code, ...values, time, time]
    );
    return c.json(format(await load(db, id)), 201);
  }
);

app.openapi(
  createRoute({
    method: 'patch',
    path: '/{id}',
    tags: ['Discounts'],
    summary: 'Update a discount',
    security: secured,
    middleware: [adminOnly] as const,
    request: {
      params: IdParam,
      body: { content: { 'application/json': { schema: UpdateDiscountBody } } },
    },
    responses: {
      200: json(DiscountResponse, 'Updated discount'),
      400: json(ErrorResponse, 'Invalid request'),
      404: json(ErrorResponse, 'Discount not found'),
      409: json(ErrorResponse, 'Discount code exists'),
    },
  }),
  async (c) => {
    const { id } = c.req.valid('param');
    const body: Body = c.req.valid('json');
    const db = getDb(c.var.db);
    const existing = await load(db, id);
    const code = await check(db, { ...existing, ...body }, id);

    const changes: Record<string, unknown> = { updated_at: now() };
    if (body.code !== undefined) changes.code = code;
    for (const f of FIELDS) {
      const value = body[f];
      if (value === undefined) continue;
      changes[f] = typeof value === 'boolean' ? Number(value) : value;
    }
    await db.run(
      `UPDATE discounts SET ${Object.keys(changes).map((k) => `${k} = ?`).join(', ')} WHERE id = ?`,
      [...Object.values(changes), id]
    );
    return c.json(format(await load(db, id)), 200);
  }
);

app.openapi(
  createRoute({
    method: 'delete',
    path: '/{id}',
    tags: ['Discounts'],
    summary: 'Deactivate a discount',
    security: secured,
    middleware: [adminOnly] as const,
    request: { params: IdParam },
    responses: { 200: json(OkResponse, 'Discount deactivated'), 404: json(ErrorResponse, 'Discount not found') },
  }),
  async (c) => {
    const { id } = c.req.valid('param');
    const db = getDb(c.var.db);
    await load(db, id);
    await db.run(`UPDATE discounts SET status = 'inactive', updated_at = ? WHERE id = ?`, [now(), id]);
    return c.json({ ok: true as const }, 200);
  }
);

export { app as discounts };
