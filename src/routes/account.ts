import { createRoute, z } from '@hono/zod-openapi';
import { getDb, type Database } from '../db';
import { authMiddleware, generateSecret, hashKey, requireScope } from '../middleware/auth';
import { emailLayout, getEmailConfig, sendEmail } from '../lib/email';
import { formatReturn, loadOrders, publicOrder, type FullOrder } from '../lib/orders';
import { createRouter, jsonBody, jsonOk, pathParam, secured } from '../lib/router';
import { getSettings, type Settings } from '../lib/settings';
import { escapeHtml } from '../lib/text';
import { ApiError, isLocal, now, uuid } from '../types';

// Customers sign in with a 6-digit code sent to their email, or with a link that staff send
// them by hand, so there are no passwords to store or reset. The token they get works like the ones agents get from /oauth.

const CODE_MINUTES = 10;
const CODES_PER_HOUR = 5;
const MAX_ATTEMPTS = 5;
const SESSION_DAYS = 30;
const SCOPE = 'openid profile orders.read storefront';

const app = createRouter();
app.use('*', authMiddleware);

const meta = { tags: ['Customer account'], security: secured };
const Email = z.string().trim().toLowerCase().email('Enter a valid email address').max(200);
const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

async function startSession(db: Database, email: string) {
  const token = generateSecret();
  const expires_at = minutesFromNow(SESSION_DAYS * 24 * 60);
  await db.batch([
    {
      sql: `INSERT INTO oauth_tokens
              (id, client_id, customer_id, access_token_hash, refresh_token_hash, scope,
               access_expires_at, refresh_expires_at, created_at)
            SELECT ?, 'storefront', id, ?, ?, ?, ?, ?, ? FROM customers WHERE email = ?`,
      // Storefront tokens are not refreshed, so nobody ever learns this refresh token.
      params: [uuid(), await hashKey(token), await hashKey(generateSecret()), SCOPE, expires_at, expires_at, now(), email],
    },
    { sql: `DELETE FROM login_codes WHERE created_at < ?`, params: [minutesFromNow(-60 * 24)] },
    { sql: `DELETE FROM oauth_tokens WHERE refresh_expires_at < ?`, params: [now()] },
  ]);
  return { token, expires_at };
}

app.openapi(
  createRoute({
    ...meta,
    method: 'post',
    path: '/login',
    summary: 'Email a sign-in code',
    description: 'On localhost without email set up, the code is returned as dev_code instead.',
    request: { body: jsonBody(z.object({ email: Email })) },
    responses: jsonOk('Sent'),
  }),
  async (c) => {
    const { email } = c.req.valid('json');
    const db = getDb(c.var.db);
    const config = await getEmailConfig(db, 'customer_code');
    if (!config && !isLocal(c)) {
      throw ApiError.invalidRequest('Signing in is not available: this store does not email sign-in codes. Ask the store for a sign-in link.');
    }

    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0');
    const id = uuid();
    const { changes } = await db.run(
      `INSERT INTO login_codes (id, email, code_hash, expires_at, created_at)
       SELECT ?, ?, ?, ?, ?
       WHERE (SELECT COUNT(*) FROM login_codes WHERE email = ? AND created_at > ?) < ?`,
      [
        id,
        email,
        await hashKey(`${id}:${code}`),
        minutesFromNow(CODE_MINUTES),
        now(),
        email,
        minutesFromNow(-60),
        CODES_PER_HOUR,
      ]
    );
    if (!changes) {
      throw new ApiError('rate_limited', 429, 'Too many codes requested. Try again in an hour.');
    }
    if (!config) return c.json({ sent: false, dev_code: code }, 200);

    const { store_name } = await getSettings(db);
    const sent = await sendEmail(db, {
      id: 'customer_code',
      to: email,
      subject: `${code} is your ${store_name} sign-in code`,
      html: emailLayout(
        store_name,
        'Your sign-in code',
        `<p style="font-size:32px;letter-spacing:6px;font-weight:700;margin:8px 0">${code}</p>
<p style="color:#57534e">It works for ${CODE_MINUTES} minutes. If you did not ask for it, ignore this email.</p>`
      ),
    });
    if (!sent) throw new ApiError('email_failed', 502, 'The email could not be sent. Please try again.');
    return c.json({ sent: true }, 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'post',
    path: '/verify',
    summary: 'Exchange a code for a customer token',
    request: { body: jsonBody(z.object({ email: Email, code: z.string().trim().max(10) })) },
    responses: jsonOk('Token'),
  }),
  async (c) => {
    const { email, code } = c.req.valid('json');
    const db = getDb(c.var.db);
    const wrong = () => ApiError.invalidRequest('That code is wrong or has expired', { field: 'code' });
    const [login] = await db.query<{ id: string; code_hash: string }>(
      `SELECT id, code_hash FROM login_codes WHERE email = ? AND expires_at > ?
       ORDER BY created_at DESC LIMIT 1`,
      [email, now()]
    );
    if (!login) throw wrong();
    // Counted before checking, so parallel guesses cannot get past the limit.
    const { changes } = await db.run(
      `UPDATE login_codes SET attempts = attempts + 1 WHERE id = ? AND attempts < ?`,
      [login.id, MAX_ATTEMPTS]
    );
    if (!changes || (await hashKey(`${login.id}:${code}`)) !== login.code_hash) throw wrong();

    const used = await db.run(`UPDATE login_codes SET expires_at = '' WHERE id = ? AND expires_at != ''`, [
      login.id,
    ]);
    if (!used.changes) throw wrong();

    await db.run(
      `INSERT INTO customers (id, email, email_verified_at) VALUES (?, ?, ?)
       ON CONFLICT(email) DO UPDATE SET email_verified_at = excluded.email_verified_at`,
      [uuid(), email, now()]
    );
    return c.json(await startSession(db, email), 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'post',
    path: '/link',
    summary: 'Exchange a sign-in link for a customer token',
    description: 'Staff make these links with POST /v1/customers/{id}/sign-in-link and send them by hand. Each works once.',
    request: { body: jsonBody(z.object({ code: z.string().trim().max(100) })) },
    responses: jsonOk('Token'),
  }),
  async (c) => {
    const db = getDb(c.var.db);
    // Deleted at once, so that two people who open it together do not both get in.
    const [link] = await db.query<{ customer_id: string }>(
      `DELETE FROM login_links WHERE code_hash = ? AND expires_at > ? RETURNING customer_id`,
      [await hashKey(c.req.valid('json').code), now()]
    );
    const [customer] = link ? await db.query<{ email: string }>(`SELECT email FROM customers WHERE id = ?`, [link.customer_id]) : [];
    if (!customer) throw ApiError.invalidRequest('This link has expired or was used. Ask the store for a new one.');
    return c.json(await startSession(db, customer.email), 200);
  }
);

/** The signed-in customer. Store keys are not customers. */
async function me(c: { var: { auth: { customerEmail?: string }; db: any } }) {
  const email = c.var.auth.customerEmail;
  if (!email) throw ApiError.unauthorized('Sign in first');
  const db = getDb(c.var.db);
  const [customer] = await db.query<any>(`SELECT * FROM customers WHERE email = ?`, [email]);
  const addresses = await db.query<any>(
    `SELECT id, name, phone, line1, line2, city, state, postal_code, is_default
     FROM customer_addresses WHERE customer_id = ? ORDER BY is_default DESC, created_at DESC`,
    [customer.id]
  );
  return {
    email: customer.email,
    name: customer.name,
    phone: customer.phone,
    accepts_marketing: Boolean(customer.accepts_marketing),
    addresses: addresses.map((a) => ({ ...a, is_default: Boolean(a.is_default) })),
  };
}

app.openapi(
  createRoute({
    ...meta,
    method: 'get',
    path: '/me',
    summary: 'Get my details',
    middleware: [requireScope('storefront')] as const,
    responses: jsonOk('Customer'),
  }),
  async (c) => c.json(await me(c), 200)
);

app.openapi(
  createRoute({
    ...meta,
    method: 'patch',
    path: '/me',
    summary: 'Update my details',
    middleware: [requireScope('storefront')] as const,
    request: {
      body: jsonBody(
        z.object({
          name: z.string().trim().min(1).max(100).optional(),
          phone: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number').optional(),
          accepts_marketing: z.boolean().optional(),
        })
      ),
    },
    responses: jsonOk('Customer'),
  }),
  async (c) => {
    const { email } = await me(c);
    const { name, phone, accepts_marketing } = c.req.valid('json');
    await getDb(c.var.db).run(
      `UPDATE customers SET name = COALESCE(?, name), phone = COALESCE(?, phone),
         accepts_marketing = COALESCE(?, accepts_marketing), updated_at = ? WHERE email = ?`,
      [
        name ?? null,
        phone ?? null,
        accepts_marketing === undefined ? null : Number(accepts_marketing),
        now(),
        email,
      ]
    );
    return c.json(await me(c), 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'get',
    path: '/orders',
    summary: 'List my orders',
    description: 'The 100 most recent orders',
    middleware: [requireScope('orders.read')] as const,
    responses: jsonOk('Orders'),
  }),
  async (c) => {
    const { email } = await me(c);
    const db = getDb(c.var.db);
    const orders = await db.query<any>(
      `SELECT * FROM orders WHERE lower(customer_email) = ? ORDER BY created_at DESC LIMIT 100`,
      [email.toLowerCase()]
    );
    const settings = await getSettings(db);
    return c.json(
      {
        items: (await loadOrders(db, orders)).map(({ note, ...order }) => ({
          ...order,
          ...returnable({ ...order, note }, settings),
        })),
      },
      200
    );
  }
);

/** What a customer can still send back, and until when. */
function returnable(order: FullOrder, settings: Settings) {
  const { enabled, days } = settings.returns;
  const delivered = order.tracking.delivered_at;
  const until = delivered ? new Date(Date.parse(delivered) + days * 86_400_000).toISOString() : null;
  const open = enabled && order.status === 'delivered' && until !== null && until > now();
  const asked = order.returns.filter((r) => r.status === 'requested' || r.status === 'approved');
  const items = order.items
    .filter((i) => i.kind === 'physical')
    .map((i) => ({
      sku: i.sku,
      title: i.title,
      qty:
        i.qty -
        i.returned_qty -
        asked.flatMap((r) => r.items).reduce((sum, r) => sum + (r.sku === i.sku ? r.qty : 0), 0),
    }))
    .filter((i) => i.qty > 0);
  return open && items.length ? { return_until: until, returnable_items: items } : { return_until: null, returnable_items: [] };
}

app.openapi(
  createRoute({
    ...meta,
    method: 'post',
    path: '/orders/{number}/returns',
    summary: 'Ask to return items',
    description: 'Works for delivered orders, for as many days as the store accepts returns.',
    middleware: [requireScope('storefront')] as const,
    request: {
      params: pathParam('number'),
      body: jsonBody(
        z.object({
          items: z.array(z.object({ sku: z.string(), qty: z.number().int().min(1) })).min(1).max(100),
          reason: z.enum(['damaged', 'wrong_item', 'not_as_described', 'does_not_fit', 'changed_mind', 'other']),
          note: z.string().trim().max(1000).default(''),
        })
      ),
    },
    responses: jsonOk('The return'),
  }),
  async (c) => {
    const { email } = await me(c);
    const { items, reason, note } = c.req.valid('json');
    const db = getDb(c.var.db);
    const [order] = await loadOrders(
      db,
      await db.query(`SELECT * FROM orders WHERE number = ? AND lower(customer_email) = ?`, [
        c.req.valid('param').number,
        email.toLowerCase(),
      ])
    );
    if (!order) throw ApiError.notFound('Order not found');
    const settings = await getSettings(db);
    const { returnable_items } = returnable(order, settings);
    if (!returnable_items.length) throw ApiError.invalidRequest('This order can no longer be returned');
    if (new Set(items.map((i) => i.sku)).size !== items.length) throw ApiError.invalidRequest('List each item once');
    const chosen = items.map(({ sku, qty }) => {
      const item = returnable_items.find((i) => i.sku === sku);
      if (!item || qty > item.qty) throw ApiError.invalidRequest('That is more than you can return');
      return { sku, title: item.title, qty };
    });
    const row = {
      id: uuid(),
      items: JSON.stringify(chosen),
      reason,
      note,
      reply: '',
      status: 'requested',
      created_at: now(),
    };
    await db.run(
      `INSERT INTO returns (id, order_id, items, reason, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [row.id, order.id, row.items, reason, note, row.created_at, row.created_at]
    );
    const owner = (await getEmailConfig(db, 'owner_return'))?.owner_email;
    if (owner) {
      const title = `Return requested for order ${order.number}`;
      c.executionCtx.waitUntil(
        sendEmail(db, {
          id: 'owner_return',
          to: owner,
          subject: title,
          html: emailLayout(
            settings.store_name,
            title,
            `<ul>${chosen.map((i) => `<li>${escapeHtml(i.title)} x ${i.qty}</li>`).join('')}</ul>
<p>Reason: ${escapeHtml(reason.replaceAll('_', ' '))}</p>${note ? `<p>${escapeHtml(note)}</p>` : ''}<p>Answer it in your dashboard, under Returns.</p>`
          ),
        })
      );
    }
    return c.json(formatReturn(row), 200);
  }
);

app.openapi(
  createRoute({ ...meta, method: 'post', path: '/logout', summary: 'End this session', responses: jsonOk('Signed out') }),
  async (c) => {
    const token = c.req.header('Authorization')!.slice(7);
    await getDb(c.var.db).run(`DELETE FROM oauth_tokens WHERE access_token_hash = ?`, [
      await hashKey(token),
    ]);
    return c.json({ ok: true }, 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'post',
    path: '/track',
    summary: 'Track an order without signing in',
    description: 'Needs the order number and the email it was placed with. Leaves out the address and phone number.',
    request: { body: jsonBody(z.object({ number: z.string().trim().toUpperCase().max(40), email: Email })) },
    responses: jsonOk('Order status'),
  }),
  async (c) => {
    const { number, email } = c.req.valid('json');
    const db = getDb(c.var.db);
    const [row] = await db.query<any>(
      `SELECT * FROM orders WHERE number = ? AND lower(customer_email) = ?`,
      [number, email]
    );
    if (!row) throw ApiError.notFound('No order matches that number and email');
    const order = publicOrder((await loadOrders(db, [row]))[0]);
    return c.json(
      {
        number: order.number,
        status: order.status,
        created_at: order.created_at,
        tracking: order.tracking,
        items: order.items.map(({ product_id, ...item }) => item),
        amounts: order.amounts,
        payment: order.payment && { gateway: order.payment.gateway, paid: order.payment.paid },
      },
      200
    );
  }
);

export { app as account };
