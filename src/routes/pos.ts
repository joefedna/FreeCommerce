import { createRoute, z } from '@hono/zod-openapi';
import { getDb, type Database, type Statement } from '../db';
import { checkAllowance } from '../lib/allowance';
import { announceOrder, rememberOrigin } from '../lib/checkout';
import { getEmailConfig, sendReceipt } from '../lib/email';
import { createGiftCard, findGiftCard } from '../lib/gift-cards';
import { loadOrder, loadOrders, orderStatements } from '../lib/orders';
import { stockChecks } from '../lib/pick';
import {
  describeShift,
  getPosSettings,
  openShift,
  POS_METHODS,
  PosCart,
  PosSettings,
  priceCart,
  Register,
  savePayment,
  savePosSettings,
  summary,
  upiAccount,
} from '../lib/pos';
import { refundOrder } from '../lib/refunds';
import { createRouter, jsonBody, jsonOk, pathParam, secured } from '../lib/router';
import { getSettings } from '../lib/settings';
import { checkPassword, hashSecret } from '../lib/staff';
import { addToLocation, logStock } from '../lib/stock';
import { adminOnly, authMiddleware, hashKey } from '../middleware/auth';
import { CustomerDetails } from '../schemas';
import { ApiError, now, publicOrigin, uuid, type AuthContext } from '../types';
import { refundFor } from './returns';
import { startSession } from './staff';

const app = createRouter();
app.use('*', authMiddleware, adminOnly);
const meta = { tags: ['Point of sale'], security: secured };

/** Sells at the prices of the store. */
const fixedPrices = (auth: AuthContext) => auth.staff?.role === 'store_staff';
const nameOf = (auth: AuthContext) => auth.staff?.name ?? 'Store key';
const pinQuery = (name: string) => z.string().optional().openapi({ param: { name, in: 'query' } });

async function checkLocation(db: Database, id: string | null) {
  if (!id) return;
  const [place] = await db.query(`SELECT id FROM locations WHERE id = ?`, [id]);
  if (!place) throw ApiError.invalidRequest('That location does not exist', { field: 'location_id' });
}

// ------------------------------------------------------------
// What the till needs when it opens
// ------------------------------------------------------------

app.openapi(
  createRoute({
    ...meta,
    method: 'get',
    path: '/',
    summary: 'Open the point of sale',
    description: 'The store, its locations and collections, who can switch in with a PIN, and the open shift of this register.',
    request: { query: z.object({ location_id: pinQuery('location_id'), register: pinQuery('register') }) },
    responses: jsonOk('Everything but the products'),
  }),
  async (c) => {
    const db = getDb(c.var.db);
    const { location_id, register } = c.req.valid('query');
    const [settings, pos, upi, email, locations, collections, people, [me], [offers], shift] = await Promise.all([
      getSettings(db, c.env.STORE_NAME),
      getPosSettings(db),
      upiAccount(db),
      getEmailConfig(db, 'receipt'),
      db.query<{ id: string; name: string }>(`SELECT id, name FROM locations ORDER BY position, name`),
      db.query<{ id: string; name: string; parent_id: string | null }>(`SELECT id, name, parent_id FROM categories ORDER BY position, name`),
      db.query<{ id: string; name: string; role: string }>(`SELECT id, name, role FROM staff WHERE pin_hash IS NOT NULL AND role != 'catalog' ORDER BY name`),
      db.query<{ pin: number }>(`SELECT pin_hash IS NOT NULL AS pin FROM staff WHERE id = ?`, [c.var.auth.staff?.id ?? '']),
      db.query<{ n: number }>(`SELECT COUNT(*) AS n FROM discounts WHERE automatic = 1 AND status = 'active'`),
      openShift(db, { location_id: location_id || null, register: register || 'Register 1' }),
    ]);
    const { logo_url, accent, theme, heading_font, corners } = settings.storefront;
    return c.json(
      {
        store_name: settings.store_name,
        brand: { logo_url, accent, theme, heading_font, corners },
        gst_rate_percent: settings.gst_rate_percent,
        gst_registered: Boolean(settings.business.gstin),
        shipping_rates: settings.shipping_rates.map(({ id, name, amount_cents }) => ({ id, name, amount_cents })),
        settings: pos,
        upi,
        email_ready: Boolean(email),
        locations,
        collections,
        people,
        has_pin: Boolean(me?.pin),
        has_offers: offers.n > 0,
        shift: shift && (await describeShift(db, shift)),
      },
      200
    );
  }
);

const PAGE = 500;

app.openapi(
  createRoute({
    ...meta,
    method: 'get',
    path: '/products',
    summary: 'All products, in short',
    description: 'The till keeps them, so that searching and scanning need no network. 500 at a time.',
    request: { query: z.object({ location_id: pinQuery('location_id'), offset: pinQuery('offset') }) },
    responses: jsonOk('Products with their variants. A stock of null is not counted'),
  }),
  async (c) => {
    const { location_id, offset } = c.req.valid('query');
    const start = Math.max(Number(offset) || 0, 0);
    const rows = await getDb(c.var.db).query<any>(
      `SELECT p.id, p.title, p.image_url, p.images, p.kind, p.gst_rate_percent,
         (SELECT group_concat(category_id) FROM product_categories WHERE product_id = p.id) AS collections,
         v.sku, v.title AS variant, v.price_cents, v.compare_at_cents, v.barcode, v.image_url AS variant_image,
         i.on_hand, i.reserved, i.sell_when_empty,
         COALESCE((SELECT SUM(on_hand) FROM location_stock WHERE sku = v.sku), 0) AS extra,
         COALESCE((SELECT on_hand FROM location_stock WHERE sku = v.sku AND location_id = ?), 0) AS here
       FROM (SELECT * FROM products WHERE status = 'active' ORDER BY title COLLATE NOCASE, id LIMIT ? OFFSET ?) p
       JOIN variants v ON v.product_id = p.id AND v.status = 'active' LEFT JOIN inventory i ON i.sku = v.sku
       ORDER BY p.title COLLATE NOCASE, p.id, v.position, v.rowid`,
      [location_id || '', PAGE, start]
    );
    const items = new Map<string, any>();
    for (const r of rows) {
      if (!items.has(r.id)) {
        items.set(r.id, {
          id: r.id,
          title: r.title,
          image: (r.images ? JSON.parse(r.images)[0] : null) ?? r.image_url,
          kind: r.kind,
          gst_rate_percent: r.gst_rate_percent,
          collections: r.collections?.split(',') ?? [],
          variants: [],
        });
      }
      const there = location_id ? r.here : Math.max(r.on_hand - r.extra, 0);
      items.get(r.id).variants.push({
        sku: r.sku,
        title: r.variant,
        price_cents: r.price_cents,
        compare_at_cents: r.compare_at_cents,
        barcode: r.barcode,
        image: r.variant_image,
        // Items in an open online checkout are spoken for.
        stock: r.sell_when_empty ? null : Math.max(Math.min(there, r.on_hand - r.reserved), 0),
        elsewhere: r.sell_when_empty ? 0 : Math.max(r.on_hand - there, 0),
      });
    }
    const [{ total }] = await getDb(c.var.db).query<{ total: number }>(`SELECT COUNT(*) AS total FROM products WHERE status = 'active'`);
    return c.json({ items: [...items.values()], next: start + PAGE < total ? start + PAGE : null }, 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'get',
    path: '/customers',
    summary: 'Find a customer',
    description: 'By name, mobile number or email. Also finds people who bought in the shop without giving an email address.',
    request: { query: z.object({ q: z.string().trim().min(2).max(100).openapi({ param: { name: 'q', in: 'query' } }) }) },
    responses: jsonOk('Up to 20 people'),
  }),
  async (c) => {
    const like = `%${c.req.valid('query').q.replace(/[\\%_]/g, '\\$&')}%`;
    const rows = await getDb(c.var.db).query<any>(
      `SELECT * FROM (
         SELECT c.name, c.email, c.phone, c.order_count AS orders, c.total_spent_cents AS spent_cents, c.last_order_at AS last,
           (SELECT o.buyer_gstin FROM orders o WHERE o.customer_id = c.id AND o.buyer_gstin IS NOT NULL ORDER BY o.created_at DESC LIMIT 1) AS gstin,
           (SELECT o.buyer_company FROM orders o WHERE o.customer_id = c.id AND o.buyer_gstin IS NOT NULL ORDER BY o.created_at DESC LIMIT 1) AS company
         FROM customers c WHERE c.name LIKE ?1 ESCAPE '\\' OR c.email LIKE ?1 ESCAPE '\\' OR c.phone LIKE ?1 ESCAPE '\\'
         UNION ALL
         SELECT MAX(shipping_name), '', shipping_phone, COUNT(*), SUM(total_cents), MAX(created_at), MAX(buyer_gstin), MAX(buyer_company)
         FROM orders WHERE customer_email = '' AND shipping_phone IS NOT NULL AND (shipping_name LIKE ?1 ESCAPE '\\' OR shipping_phone LIKE ?1 ESCAPE '\\')
         GROUP BY shipping_phone
       ) ORDER BY last DESC LIMIT 20`,
      [like]
    );
    return c.json(
      { items: rows.map(({ last, ...r }) => ({ ...r, name: r.name ?? '', phone: r.phone ?? '', gstin: r.gstin ?? '', company: r.company ?? '' })) },
      200
    );
  }
);

// ------------------------------------------------------------
// Selling
// ------------------------------------------------------------

app.openapi(
  createRoute({
    ...meta,
    method: 'post',
    path: '/quote',
    summary: 'Price a cart',
    description: 'Checks a discount code, or finds the best automatic offer.',
    request: { body: jsonBody(PosCart) },
    responses: jsonOk('Discount and totals'),
  }),
  async (c) => {
    const db = getDb(c.var.db);
    const { discount, totals } = await priceCart(db, await getSettings(db), c.req.valid('json'));
    return c.json({ discount, totals }, 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'get',
    path: '/gift-card',
    summary: 'Check a gift card',
    request: { query: z.object({ code: z.string().trim().min(4).max(40).openapi({ param: { name: 'code', in: 'query' } }) }) },
    responses: jsonOk('What is left on it'),
  }),
  async (c) => {
    const card = await findGiftCard(getDb(c.var.db), c.req.valid('query').code, '');
    return c.json({ code: card.code, balance_cents: card.available }, 200);
  }
);

const Sale = PosCart.omit({ email: true, shipping_cents: true }).extend({
  ref: z.string().uuid().openapi({ description: 'Made up by the till. Sending a sale again with the same one does not sell twice' }),
  customer: CustomerDetails.default({}).openapi({ description: 'With an address the items are sent there, otherwise the customer takes them now' }),
  shipping_cents: z.number().int().min(0).default(0),
  payments: z
    .array(
      z.object({
        method: z.enum(POS_METHODS),
        amount_cents: z.number().int().positive(),
        received_cents: z.number().int().positive().optional().openapi({ description: 'Cash the customer handed over. The rest is change' }),
        reference: z.string().trim().max(60).default('').openapi({ description: 'Such as the UPI reference number, or the slip of the card machine' }),
      })
    )
    .max(10)
    .default([]),
  gift_card: z.object({ code: z.string().trim().max(40), amount_cents: z.number().int().positive() }).nullable().default(null),
  note: z.string().trim().max(1000).default(''),
  location_id: z.string().nullable().default(null),
  register: z.string().trim().min(1).max(40).default('Register 1'),
  oversell: z.boolean().default(false).openapi({ description: 'Sell although the stock says that there is not enough' }),
  offline_at: z.string().datetime().nullable().default(null).openapi({ description: 'When it was sold, if the till had no network' }),
});

app.openapi(
  createRoute({
    ...meta,
    method: 'post',
    path: '/sales',
    summary: 'Sell',
    description: 'The payments and the gift card must add up to the total. Gives the bill its invoice number.',
    request: { body: jsonBody(Sale) },
    responses: jsonOk('The order'),
  }),
  async (c) => {
    const body = c.req.valid('json');
    const { customer, gift_card: card } = body;
    const db = getDb(c.var.db);
    const before = async () => {
      const [sale] = await db.query<{ order_id: string }>(`SELECT order_id FROM pos_sales WHERE ref = ?`, [body.ref]);
      return sale && (await loadOrder(db, sale.order_id));
    };
    const known = await before();
    if (known) return c.json(known, 200);

    // What was sold without network is already gone, so it is always written down.
    const offline = body.offline_at !== null;
    if (!offline) await checkAllowance(db, 'staff');
    await checkLocation(db, body.location_id);
    const settings = await getSettings(db, c.env.STORE_NAME);
    if (body.shipping_cents && !customer.address) throw ApiError.invalidRequest('Shipping needs an address');
    const cart = await priceCart(
      db,
      settings,
      { items: body.items, discount: body.discount, email: customer.email, shipping_cents: body.shipping_cents },
      !offline
    );
    const { items, totals, discount } = cart;
    // Without network the till sends every price, and the offer it knew, and these may have changed since.
    if (fixedPrices(c.var.auth) && !offline) {
      if (body.discount && !('code' in body.discount)) throw ApiError.forbidden('Only a manager can give this discount');
      if (items.some((i) => i.full_price_cents !== undefined)) {
        throw ApiError.forbidden('Only a manager can change a price');
      }
    }
    if (items.some((i) => i.kind === 'digital') && !customer.email) {
      throw ApiError.invalidRequest('Add the customer with an email address, to send the downloads to', { field: 'customer.email' });
    }

    const paid = body.payments.reduce((sum, p) => sum + p.amount_cents, 0) + (card?.amount_cents ?? 0);
    if (paid !== totals.total_cents) {
      throw new ApiError('total_changed', 409, 'The total has changed. Check the cart and take the payment again.', { total_cents: totals.total_cents });
    }
    for (const p of body.payments) {
      if (p.received_cents !== undefined && p.received_cents < p.amount_cents) throw ApiError.invalidRequest('The cash received is less than the amount');
    }
    const giftCard = card && (await findGiftCard(db, card.code, ''));
    if (giftCard && card.amount_cents > giftCard.available) throw ApiError.invalidRequest('There is not enough left on the gift card');

    await rememberOrigin(db, publicOrigin(c));
    const staff = nameOf(c.var.auth);
    const shift = await openShift(db, body);
    const oversell = body.oversell || offline;
    const methods = [...new Set(body.payments.map((p) => p.method))];
    const note = [body.note, offline && `Sold without network on ${new Date(body.offline_at!).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}.`]
      .filter(Boolean)
      .join('\n');
    const order = await orderStatements(db, {
      ...totals,
      email: customer.email,
      name: customer.name || null,
      phone: customer.phone || null,
      address: customer.address && { ...customer.address, line2: customer.address.line2 || null, country: 'IN' },
      shipping_method: null,
      items,
      currency: 'INR',
      channel: 'in_store',
      discount: discount && { id: discount.id, code: discount.code },
      gift_card: giftCard && card ? { id: giftCard.id, amount_cents: card.amount_cents } : null,
      payment: { gateway: methods.length > 1 ? 'split' : (methods[0] ?? 'none'), gateway_order_id: null, payment_id: null, paid: true },
      buyer_gstin: customer.gstin,
      buyer_company: customer.company,
      note,
      reserved: false,
      delivered: !customer.address,
      location_id: body.location_id,
      oversell,
    });

    const listed = items.filter((i) => i.kind !== 'custom');
    const checks: { statement: Statement; error: () => ApiError }[] = [
      {
        statement: {
          sql: `INSERT OR IGNORE INTO pos_sales (order_id, ref, shift_id, location_id, register, staff, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          params: [order.id, body.ref, shift?.id ?? null, body.location_id, body.register, staff, now()],
          mustChange: true,
        },
        error: () => ApiError.conflict('This sale is already being saved'),
      },
      ...(oversell ? [] : stockChecks(listed)).map((statement, i) => ({ statement, error: () => ApiError.insufficientInventory(listed[i].sku) })),
      ...cart.statements.map((statement) => ({ statement, error: () => ApiError.invalidRequest('Discount usage limit reached') })),
    ];
    if (giftCard && card) {
      checks.push({
        statement: {
          sql: `UPDATE gift_cards SET balance_cents = balance_cents WHERE id = ? AND balance_cents >= ?`,
          params: [giftCard.id, card.amount_cents],
          mustChange: true,
        },
        error: () => ApiError.conflict('The gift card was just used elsewhere. Check it again.'),
      });
    }
    const about = { order_id: order.id, shift_id: shift?.id ?? null, staff };
    const { failed } = await db.batch([
      ...checks.map((check) => check.statement),
      ...order.statements,
      ...body.payments.map((p) => savePayment({ ...about, ...p })),
      ...(card ? [savePayment({ ...about, method: 'gift_card', amount_cents: card.amount_cents })] : []),
    ]);
    if (failed !== null) {
      // The same sale arrived twice at once, and the other one was faster.
      const done = failed === 0 && (await before());
      if (done) return c.json(done, 200);
      throw checks[failed].error();
    }

    const saved = await announceOrder(c.var.db, c.executionCtx, order.id, true);
    // Only what cannot be handed over. The till offers to send the bill for everything else.
    if (customer.email && (saved.downloads.length || saved.gift_cards.length)) {
      c.executionCtx.waitUntil(sendReceipt(db, saved, customer.email, publicOrigin(c)));
    }
    return c.json(saved, 200);
  }
);

// ------------------------------------------------------------
// Sales that are done
// ------------------------------------------------------------

app.openapi(
  createRoute({
    ...meta,
    method: 'get',
    path: '/orders',
    summary: 'Recent sales, or any order',
    description: 'Without a search only what was sold here. With one, also online orders, for returns in the shop. The role store_staff only finds what was sold here.',
    request: { query: z.object({ q: z.string().trim().max(100).optional().openapi({ param: { name: 'q', in: 'query' } }) }) },
    responses: jsonOk('The 50 most recent orders'),
  }),
  async (c) => {
    const { q } = c.req.valid('query');
    const db = getDb(c.var.db);
    const here = fixedPrices(c.var.auth) ? 'AND id IN (SELECT order_id FROM pos_sales)' : '';
    const like = `%${(q ?? '').replace(/[\\%_]/g, '\\$&')}%`;
    const rows = await db.query<any>(
      q
        ? `SELECT * FROM orders WHERE (number LIKE ?1 ESCAPE '\\' OR invoice_number LIKE ?1 ESCAPE '\\' OR customer_email LIKE ?1 ESCAPE '\\'
             OR shipping_name LIKE ?1 ESCAPE '\\' OR shipping_phone LIKE ?1 ESCAPE '\\') ${here} ORDER BY created_at DESC LIMIT 50`
        : `SELECT o.* FROM pos_sales s JOIN orders o ON o.id = s.order_id ORDER BY s.created_at DESC LIMIT 50`,
      q ? [like] : []
    );
    return c.json({ items: await loadOrders(db, rows) }, 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'post',
    path: '/orders/{id}/email',
    summary: 'Email the bill',
    request: { params: pathParam('id'), body: jsonBody(z.object({ email: z.string().trim().toLowerCase().email().max(200) })) },
    responses: jsonOk('Sent'),
  }),
  async (c) => {
    const db = getDb(c.var.db);
    const order = await loadOrder(db, c.req.valid('param').id);
    if (!(await getEmailConfig(db, 'receipt'))) throw ApiError.invalidRequest('This store does not send bills by email. An admin can turn them on under Notifications');
    if (!(await sendReceipt(db, order, c.req.valid('json').email, publicOrigin(c)))) {
      throw new ApiError('email_failed', 502, 'The email could not be sent');
    }
    return c.json({ sent: true }, 200);
  }
);

const Return = Register.extend({
  items: z
    .array(
      z.object({
        sku: z.string(),
        qty: z.number().int().positive(),
        restock: z.boolean().default(true).openapi({ description: 'False when it cannot be sold again' }),
      })
    )
    .min(1)
    .max(200),
  method: z.enum([...POS_METHODS, 'credit', 'original']).openapi({
    description: '"credit" makes a gift card, which also pays for an exchange. "original" sends it back through the gateway that took the payment',
  }),
  amount_cents: z.number().int().min(0).optional().openapi({ description: 'What the items cost, after discounts, when left out' }),
  reason: z.string().trim().max(200).default(''),
});

app.openapi(
  createRoute({
    ...meta,
    method: 'post',
    path: '/orders/{id}/return',
    summary: 'Take items back',
    description: 'Puts them in stock and returns the money. Needs the role admin, manager or store_manager.',
    request: { params: pathParam('id'), body: jsonBody(Return) },
    responses: jsonOk('The order, the refund, and the store credit if there is any'),
  }),
  async (c) => {
    const { id } = c.req.valid('param');
    const body = c.req.valid('json');
    const db = getDb(c.var.db);
    await checkLocation(db, body.location_id);
    const [order] = await db.query<any>(`SELECT * FROM orders WHERE id = ?`, [id]);
    if (!order) throw ApiError.notFound('Order not found');
    if (order.restocked_at || ['canceled', 'refunded'].includes(order.status)) throw ApiError.conflict('Everything in this order is already returned');
    const rows = await db.query<any>(`SELECT * FROM order_items WHERE order_id = ?`, [id]);
    const lines = body.items.map((item) => {
      const row = rows.find((r) => r.sku === item.sku);
      if (!row) throw ApiError.invalidRequest(`${item.sku} is not in this order`);
      if (row.kind === 'gift_card' || row.kind === 'digital') throw ApiError.invalidRequest(`${row.title} cannot be returned here`);
      return { ...item, row };
    });

    // Marked first, so that the same item cannot be paid back twice.
    const mark = (sign: 1 | -1): Statement[] =>
      lines.map(({ row, qty }) => ({
        sql: `UPDATE order_items SET returned_qty = returned_qty + ? WHERE id = ? AND returned_qty + ? BETWEEN 0 AND qty`,
        params: [sign * qty, row.id, sign * qty],
        mustChange: true,
      }));
    if ((await db.batch(mark(1))).failed !== null) throw ApiError.conflict('More items than are left in this order');

    const [{ refunded }] = await db.query<{ refunded: number }>(
      `SELECT COALESCE(SUM(amount_cents), 0) AS refunded FROM refunds WHERE order_id = ? AND status != 'failed'`,
      [id]
    );
    const worth = refundFor({ ...order, id }, lines, rows);
    const amount = body.amount_cents ?? Math.min(worth, order.total_cents - refunded);
    let refund: Awaited<ReturnType<typeof refundOrder>>['refund'] | null = null;
    if (amount > 0) {
      try {
        ({ refund } = await refundOrder(c.var.db, c.executionCtx, id, { amount_cents: amount, by_hand: body.method !== 'original' }));
      } catch (err) {
        await db.batch(mark(-1));
        throw err;
      }
    }

    const staff = nameOf(c.var.auth);
    const shift = await openShift(db, body);
    const time = now();
    const statements: Statement[] = [
      {
        sql: `INSERT INTO returns (id, order_id, items, reason, note, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'received', ?, ?)`,
        params: [
          uuid(),
          id,
          JSON.stringify(lines.map(({ row, qty }) => ({ sku: row.sku, title: row.title, qty }))),
          body.reason || 'Returned in the shop',
          `Taken back by ${staff}`,
          time,
          time,
        ],
      },
    ];
    for (const { row, qty, restock } of lines) {
      if (!restock || row.kind !== 'physical') continue;
      statements.push(
        { sql: `UPDATE inventory SET on_hand = on_hand + ?, updated_at = ? WHERE sku = ?`, params: [qty, time, row.sku] },
        logStock({ sku: row.sku, change: qty, reason: 'return', locationId: body.location_id, note: order.number, actor: staff })
      );
      if (body.location_id) statements.push(addToLocation(body.location_id, row.sku, qty));
    }
    let credit: { code: string; amount_cents: number } | null = null;
    // What a gift card had paid is already back on that card.
    const money = refund ? refund.amount_cents - refund.gift_card_cents : 0;
    const creditId = uuid();
    if (refund) {
      const about = { order_id: id, refund_id: refund.refund_id, shift_id: shift?.id ?? null, staff };
      if (money) statements.push(savePayment({ ...about, method: body.method, amount_cents: -money }));
      if (refund.gift_card_cents) statements.push(savePayment({ ...about, method: 'gift_card', amount_cents: -refund.gift_card_cents }));
      if (body.method === 'credit' && money) {
        statements.push(createGiftCard({ id: creditId, amount: money, email: order.customer_email || null, note: `Store credit for ${order.number}` }));
      }
    }
    await db.batch(statements);
    if (body.method === 'credit' && money) {
      const [card] = await db.query<{ code: string }>(`SELECT code FROM gift_cards WHERE id = ?`, [creditId]);
      credit = { code: card.code, amount_cents: money };
    }
    return c.json({ order: await loadOrder(db, id), refund, credit }, 200);
  }
);

// ------------------------------------------------------------
// Sales set aside
// ------------------------------------------------------------

app.openapi(
  createRoute({ ...meta, method: 'get', path: '/carts', summary: 'Sales set aside', responses: jsonOk('Newest first') }),
  async (c) => {
    const rows = await getDb(c.var.db).query<any>(`SELECT * FROM pos_carts ORDER BY created_at DESC LIMIT 100`);
    return c.json({ items: rows.map((r) => ({ ...r, data: JSON.parse(r.data) })) }, 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'post',
    path: '/carts',
    summary: 'Set a sale aside',
    description: 'Any register can pick it up again. It does not hold the stock.',
    request: {
      body: jsonBody(
        z.object({
          name: z.string().trim().min(1).max(100),
          total_cents: z.number().int().min(0),
          data: z.record(z.unknown()).refine((d) => JSON.stringify(d).length < 100_000, 'Too long'),
        })
      ),
    },
    responses: jsonOk('Saved'),
  }),
  async (c) => {
    const { name, total_cents, data } = c.req.valid('json');
    const id = uuid();
    await getDb(c.var.db).run(`INSERT INTO pos_carts (id, name, data, total_cents, staff, created_at) VALUES (?, ?, ?, ?, ?, ?)`, [
      id,
      name,
      JSON.stringify(data),
      total_cents,
      nameOf(c.var.auth),
      now(),
    ]);
    return c.json({ id }, 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'delete',
    path: '/carts/{id}',
    summary: 'Pick up or remove a sale that was set aside',
    request: { params: pathParam('id') },
    responses: jsonOk('Removed'),
  }),
  async (c) => {
    const { changes } = await getDb(c.var.db).run(`DELETE FROM pos_carts WHERE id = ?`, [c.req.valid('param').id]);
    if (!changes) throw ApiError.conflict('Someone else has already picked this up');
    return c.json({ deleted: true }, 200);
  }
);

// ------------------------------------------------------------
// The cash drawer
// ------------------------------------------------------------

const Amount = z.number().int().min(0).max(1_000_000_000);

async function findShift(db: Database, id: string, open = true) {
  const [shift] = await db.query<any>(`SELECT * FROM pos_shifts WHERE id = ?`, [id]);
  if (!shift) throw ApiError.notFound('Shift not found');
  if (open && shift.closed_at) throw ApiError.conflict('This shift is already closed');
  return shift;
}

app.openapi(
  createRoute({ ...meta, method: 'get', path: '/shifts', summary: 'Past shifts', responses: jsonOk('The 30 most recent') }),
  async (c) => {
    const db = getDb(c.var.db);
    const rows = await db.query<any>(`SELECT * FROM pos_shifts ORDER BY opened_at DESC LIMIT 30`);
    return c.json({ items: await Promise.all(rows.map((r) => describeShift(db, r))) }, 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'post',
    path: '/shifts',
    summary: 'Open a cash drawer',
    request: { body: jsonBody(Register.extend({ opening_cents: Amount })) },
    responses: jsonOk('The shift'),
  }),
  async (c) => {
    const { location_id, register, opening_cents } = c.req.valid('json');
    const db = getDb(c.var.db);
    await checkLocation(db, location_id);
    const id = uuid();
    const { changes } = await db.run(
      `INSERT OR IGNORE INTO pos_shifts (id, location_id, register, opened_by, opened_at, opening_cents) VALUES (?, ?, ?, ?, ?, ?)`,
      [id, location_id, register, nameOf(c.var.auth), now(), opening_cents]
    );
    if (!changes) throw ApiError.conflict(`${register} is already open`);
    return c.json(await describeShift(db, await findShift(db, id)), 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'post',
    path: '/shifts/{id}/cash',
    summary: 'Put cash in or take it out',
    request: {
      params: pathParam('id'),
      body: jsonBody(
        z.object({
          amount_cents: z.number().int().min(-1_000_000_000).max(1_000_000_000).refine((n) => n !== 0, 'Enter an amount').openapi({ description: 'Negative takes it out' }),
          reason: z.string().trim().min(1).max(200),
        })
      ),
    },
    responses: jsonOk('The shift'),
  }),
  async (c) => {
    const { amount_cents, reason } = c.req.valid('json');
    const db = getDb(c.var.db);
    const shift = await findShift(db, c.req.valid('param').id);
    if ((await describeShift(db, shift)).expected_cents + amount_cents < 0) throw ApiError.invalidRequest('There is not that much in the drawer');
    await db.run(`INSERT INTO pos_cash (id, shift_id, amount_cents, reason, staff, created_at) VALUES (?, ?, ?, ?, ?, ?)`, [
      uuid(),
      shift.id,
      amount_cents,
      reason,
      nameOf(c.var.auth),
      now(),
    ]);
    return c.json(await describeShift(db, shift), 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'post',
    path: '/shifts/{id}/close',
    summary: 'Count the cash and close the drawer',
    request: { params: pathParam('id'), body: jsonBody(z.object({ counted_cents: Amount, note: z.string().trim().max(500).default('') })) },
    responses: jsonOk('The shift, with what should have been in the drawer'),
  }),
  async (c) => {
    const { counted_cents, note } = c.req.valid('json');
    const db = getDb(c.var.db);
    const shift = await findShift(db, c.req.valid('param').id);
    const { expected_cents } = await describeShift(db, shift);
    const { changes } = await db.run(
      `UPDATE pos_shifts SET closed_by = ?, closed_at = ?, expected_cents = ?, counted_cents = ?, note = ? WHERE id = ? AND closed_at IS NULL`,
      [nameOf(c.var.auth), now(), expected_cents, counted_cents, note || null, shift.id]
    );
    if (!changes) throw ApiError.conflict('This shift is already closed');
    return c.json(await describeShift(db, await findShift(db, shift.id, false)), 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'get',
    path: '/summary',
    summary: 'What was sold between two moments',
    request: {
      query: z.object({
        from: z.string().datetime().openapi({ param: { name: 'from', in: 'query' } }),
        to: z.string().datetime().openapi({ param: { name: 'to', in: 'query' } }),
      }),
    },
    responses: jsonOk('Totals by payment method, person and product'),
  }),
  async (c) => {
    const { from, to } = c.req.valid('query');
    return c.json(await summary(getDb(c.var.db), from, to), 200);
  }
);

// ------------------------------------------------------------
// Settings and PINs
// ------------------------------------------------------------

app.openapi(
  createRoute({
    ...meta,
    method: 'put',
    path: '/settings',
    summary: 'Change what bills look like',
    request: { body: jsonBody(PosSettings) },
    responses: jsonOk('Settings'),
  }),
  async (c) => {
    const settings = c.req.valid('json');
    await savePosSettings(getDb(c.var.db), settings);
    return c.json(settings, 200);
  }
);

const Pin = z.string().regex(/^\d{4,6}$/, 'Use 4 to 6 digits');
const PIN_TRIES = 5;
const PIN_WAIT_MINUTES = 5;

app.openapi(
  createRoute({
    ...meta,
    method: 'put',
    path: '/pin',
    summary: 'Choose your PIN',
    description: 'For switching between people at one till. It only opens the point of sale. Null removes it.',
    request: { body: jsonBody(z.object({ pin: Pin.nullable() })) },
    responses: jsonOk('Saved'),
  }),
  async (c) => {
    const { staff, pos_only } = c.var.auth;
    if (!staff) throw ApiError.invalidRequest('Sign in with your email address first');
    if (pos_only) throw ApiError.forbidden('Sign in with your password to change your PIN');
    const { pin } = c.req.valid('json');
    await getDb(c.var.db).run(`UPDATE staff SET pin_hash = ?, pin_failures = 0, pin_locked_until = NULL WHERE id = ?`, [pin && (await hashSecret(pin)), staff.id]);
    return c.json({ has_pin: pin !== null }, 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'post',
    path: '/switch',
    summary: 'Switch to another person with their PIN',
    description: 'Only on a till where someone is signed in. The token it returns only opens the point of sale, and the old one stops working.',
    request: { body: jsonBody(z.object({ staff_id: z.string(), pin: Pin })) },
    responses: jsonOk('Token to use as the bearer token'),
  }),
  async (c) => {
    const { staff_id, pin } = c.req.valid('json');
    const db = getDb(c.var.db);
    const [person] = await db.query<any>(`SELECT * FROM staff WHERE id = ? AND pin_hash IS NOT NULL AND role != 'catalog'`, [staff_id]);
    if (!person) throw ApiError.notFound('This person has no PIN');
    if (person.pin_locked_until > now()) {
      throw new ApiError('locked', 429, `Too many wrong PINs. Try again in ${PIN_WAIT_MINUTES} minutes, or sign in with a password.`);
    }
    // Counted before it is checked, so that many tries at once do not all get through.
    const { changes } = await db.run(
      `UPDATE staff SET pin_failures = pin_failures + 1 WHERE id = ? AND pin_failures < ?`,
      [person.id, PIN_TRIES]
    );
    const right = changes > 0 && (await checkPassword(pin, person.pin_hash));
    if (!right) {
      await db.run(`UPDATE staff SET pin_failures = 0, pin_locked_until = ? WHERE id = ? AND pin_failures >= ?`, [
        new Date(Date.now() + PIN_WAIT_MINUTES * 60_000).toISOString(),
        person.id,
        PIN_TRIES,
      ]);
      throw ApiError.invalidRequest('Wrong PIN');
    }
    const session = await startSession(db, person, true);
    const old = c.req.header('Authorization')!.slice(7);
    if (old.startsWith('st_')) await db.run(`DELETE FROM staff_sessions WHERE token_hash = ?`, [await hashKey(old)]);
    return c.json(session, 200);
  }
);

export { app as pos };
