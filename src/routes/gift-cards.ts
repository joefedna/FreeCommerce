import { createRoute, z } from '@hono/zod-openapi';
import { getDb, type Database } from '../db';
import { authMiddleware, adminOnly } from '../middleware/auth';
import { emailLayout, sendEmail } from '../lib/email';
import { createGiftCard } from '../lib/gift-cards';
import { createRouter, jsonBody, jsonOk, pathParam, secured } from '../lib/router';
import { formatInr, getSettings } from '../lib/settings';
import { escapeHtml } from '../lib/text';
import { ApiError, uuid } from '../types';

const app = createRouter();
app.use('*', authMiddleware, adminOnly);
const meta = { tags: ['Gift cards'], security: secured };

const SELECT = `SELECT g.*, o.number AS order_number,
  COALESCE((SELECT SUM(amount_cents) FROM gift_card_holds h WHERE h.gift_card_id = g.id), 0) AS held_cents
  FROM gift_cards g LEFT JOIN orders o ON o.id = g.order_id`;

const format = (g: any) => ({
  id: g.id as string,
  code: g.code as string,
  initial_cents: g.initial_cents as number,
  /** Includes money held by a checkout that is still open. */
  balance_cents: (g.balance_cents + g.held_cents) as number,
  status: g.status as string,
  email: g.email as string | null,
  note: g.note as string | null,
  order_number: g.order_number as string | null,
  expires_at: g.expires_at as string | null,
  created_at: g.created_at as string,
});

async function find(db: Database, id: string) {
  const [card] = await db.query<any>(`${SELECT} WHERE g.id = ?`, [id]);
  if (!card) throw ApiError.notFound('Gift card not found');
  return card;
}

app.openapi(
  createRoute({
    ...meta,
    method: 'get',
    path: '/',
    summary: 'List gift cards',
    request: { query: z.object({ q: z.string().trim().max(60).optional().openapi({ param: { name: 'q', in: 'query' }, description: 'Code or email' }) }) },
    responses: jsonOk('The 200 newest gift cards, and what customers can still spend'),
  }),
  async (c) => {
    const { q } = c.req.valid('query');
    const db = getDb(c.var.db);
    const [rows, [{ owed }]] = await Promise.all([
      db.query(
        `${SELECT} ${q ? 'WHERE g.code LIKE ? OR g.email LIKE ?' : ''} ORDER BY g.created_at DESC LIMIT 200`,
        q ? [`%${q.toUpperCase()}%`, `%${q}%`] : []
      ),
      db.query<{ owed: number }>(
        `SELECT COALESCE(SUM(balance_cents), 0) AS owed FROM gift_cards WHERE status = 'active'`
      ),
    ]);
    return c.json({ items: rows.map(format), unspent_cents: owed }, 200);
  }
);

const Expiry = z.string().datetime().nullable().optional();

app.openapi(
  createRoute({
    ...meta,
    method: 'post',
    path: '/',
    summary: 'Issue a gift card',
    request: {
      body: jsonBody(
        z.object({
          amount_cents: z.number().int().min(100).max(100_000_00),
          email: z.string().trim().toLowerCase().email().nullable().optional().openapi({ description: 'Gets the code by email' }),
          note: z.string().trim().max(300).nullable().optional(),
          expires_at: Expiry,
        })
      ),
    },
    responses: jsonOk('Gift card'),
  }),
  async (c) => {
    const { amount_cents, email, note, expires_at } = c.req.valid('json');
    const db = getDb(c.var.db);
    const id = uuid();
    const statement = createGiftCard({ id, amount: amount_cents, email, note, expiresAt: expires_at });
    await db.run(statement.sql, statement.params);
    const card = format(await find(db, id));
    let emailed = false;
    if (email) {
      const { store_name } = await getSettings(db, c.env.STORE_NAME);
      const title = `A ${formatInr(amount_cents)} gift card from ${store_name}`;
      emailed = await sendEmail(db, {
        id: 'gift_card',
        to: email,
        subject: title,
        html: emailLayout(
          store_name,
          title,
          `<p>Enter this code at checkout:</p><p style="font:700 22px monospace">${escapeHtml(card.code)}</p>
<p style="color:#57534e">Anyone who has the code can spend it.</p>`
        ),
      });
    }
    return c.json({ ...card, emailed }, 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'get',
    path: '/{id}',
    summary: 'Get a gift card and how it was spent',
    request: { params: pathParam('id') },
    responses: jsonOk('Gift card'),
  }),
  async (c) => {
    const db = getDb(c.var.db);
    const card = await find(db, c.req.valid('param').id);
    const entries = await db.query(
      `SELECT e.amount_cents, e.created_at, e.order_id, o.number AS order_number
       FROM gift_card_entries e LEFT JOIN orders o ON o.id = e.order_id WHERE e.gift_card_id = ? ORDER BY e.created_at`,
      [card.id]
    );
    return c.json({ ...format(card), entries }, 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'patch',
    path: '/{id}',
    summary: 'Turn a gift card off or on, or change its note or expiry',
    request: {
      params: pathParam('id'),
      body: jsonBody(
        z.object({
          status: z.enum(['active', 'disabled']).optional(),
          note: z.string().trim().max(300).nullable().optional(),
          expires_at: Expiry,
        })
      ),
    },
    responses: jsonOk('Gift card'),
  }),
  async (c) => {
    const { id } = c.req.valid('param');
    const changes = Object.entries(c.req.valid('json')).filter(([, v]) => v !== undefined);
    const db = getDb(c.var.db);
    await find(db, id);
    if (!changes.length) throw ApiError.invalidRequest('No fields to update');
    await db.run(`UPDATE gift_cards SET ${changes.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ?`, [
      ...changes.map(([, v]) => v),
      id,
    ]);
    return c.json(format(await find(db, id)), 200);
  }
);

export { app as giftCards };
