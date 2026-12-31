import { getDb, type Database, type Statement } from '../db';
import { ApiError, now, uuid, type DOStub } from '../types';
import { refreshCartDiscount } from './discounts';
import { findGiftCard, holdGiftCard, moveBalance, releaseHolds } from './gift-cards';
import { issueCreditNotes, issueInvoice } from './invoices';
import { getActiveGateway, getConnectedGateway, isManual } from '../payments/config';
import { listGateways } from '../payments/registry';
import { GatewayError, type WebhookEvent } from '../payments/types';
import { getEmailConfig, sendCartReminder } from './email';
import { notifyCustomer } from './notify';
import { checkAllowance } from './allowance';
import { loadOrder, orderStatements, publicOrder, type Channel } from './orders';
import { getSettings, readConfig, writeConfig, type Settings } from './settings';
import { codAvailable, shippingOptions, type ParcelInfo } from './shipping';
import { taxLines, type TaxLine } from './tax';
import { dispatchWebhooks } from './webhooks';

// ============================================================
// CHECKOUT AND FULFILMENT
// ============================================================
// startCheckout    reserves stock and opens a session (one hosted page)
// createAttempt    fixes the amount and creates an order at the gateway
// checkAttempt     asks the gateway whether it was paid, and fulfils if so
// releaseSession   gives reserved stock back
// sweepPayments    cron: catches missed webhooks and abandoned sessions
//
// A session can have several attempts (the customer changed shipping, or switched
// tabs). Each keeps its own snapshot, so whichever one is paid produces the right order.

const SESSION_MINUTES = 60;
const MAX_ATTEMPTS = 10;
/** Gateways reject orders under 1 rupee. */
const MIN_PAYABLE = 100;

export type CheckoutSession = {
  id: string;
  cart_id: string;
  ucp_session_id: string | null;
  status: 'open' | 'paid' | 'expired' | 'canceled';
  collect_shipping: number;
  success_url: string;
  cancel_url: string;
  discount_reserved: number;
  order_id: string | null;
  expires_at: string;
  channel: Channel;
};

export type Attempt = {
  id: string;
  session_id: string;
  gateway: string;
  gateway_order_id: string;
  amount_cents: number;
  currency: string;
  details: string;
  client: string;
  status: 'created' | 'paid' | 'duplicate' | 'refunded';
  payment_id: string | null;
  /** When the browser can no longer use `client`. Null lasts as long as the session. */
  expires_at: string | null;
  /** The reference number a customer entered for a payment that staff check. */
  utr: string | null;
  claimed_at: string | null;
  /** Where the customer's screenshot of that payment is stored. */
  screenshot: string | null;
  rejected_at: string | null;
  reject_note: string | null;
};

export type Address = {
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  postal_code: string;
  country: 'IN';
};

export type Buyer = {
  email: string;
  name: string;
  phone: string;
  address: Address | null;
  shipping_rate_id: string | null;
  payment_method: 'online' | 'cod';
  gift_card_code?: string;
  gstin?: string;
  company?: string;
  whatsapp_opt_in?: boolean;
};

type Details = Omit<Buyer, 'gift_card_code'> &
  Totals & {
    shipping_method: string | null;
    items: CartItem[];
    gift_card?: { id: string; amount_cents: number } | null;
  };

export type Totals = {
  subtotal_cents: number;
  discount_cents: number;
  shipping_cents: number;
  cod_fee_cents: number;
  tax_cents: number;
  tax_lines: TaxLine[];
  total_cents: number;
};

export type CartItem = {
  sku: string;
  title: string;
  qty: number;
  unit_price_cents: number;
  gst_rate_percent: number | null;
  hsn_code: string | null;
  /** "custom" is not in the catalogue: staff typed its name and price at the till. */
  kind: 'physical' | 'digital' | 'gift_card' | 'custom';
  weight_g?: number;
  full_price_cents?: number | null;
  note?: string | null;
};

export function calculateTotals(
  items: CartItem[],
  discount: number,
  shipping: number,
  gstRate: number,
  codFee = 0
): Totals {
  const subtotal = items.reduce((sum, item) => sum + item.unit_price_cents * item.qty, 0);
  const total = subtotal - discount + shipping + codFee;
  const lines = taxLines(items, total, gstRate);
  return {
    subtotal_cents: subtotal,
    discount_cents: discount,
    shipping_cents: shipping,
    cod_fee_cents: codFee,
    tax_cents: lines.reduce((sum, line) => sum + line.tax_cents, 0),
    tax_lines: lines,
    total_cents: total,
  };
}

const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

export async function loadCart(db: Database, cartId: string) {
  const [cart] = await db.query<any>(`SELECT * FROM carts WHERE id = ?`, [cartId]);
  const items = await db.query<CartItem>(
    `SELECT i.sku, i.title, i.qty, i.unit_price_cents, p.hsn_code, COALESCE(p.kind, 'physical') AS kind,
       COALESCE(v.weight_g, 0) AS weight_g,
       CASE WHEN p.kind = 'gift_card' THEN 0 ELSE p.gst_rate_percent END AS gst_rate_percent
     FROM cart_items i
     LEFT JOIN variants v ON v.sku = i.sku
     LEFT JOIN products p ON p.id = v.product_id
     WHERE i.cart_id = ? ORDER BY i.rowid`,
    [cartId]
  );
  return { cart, items };
}

/** What shipping prices and cash on delivery depend on. */
export function parcelOf(cart: any, items: CartItem[]): ParcelInfo {
  const goods = items.filter((i) => i.kind === 'physical');
  return {
    value: items.reduce((sum, i) => sum + i.unit_price_cents * i.qty, 0) - (cart.discount_amount_cents || 0),
    weight_g: goods.reduce((sum, i) => sum + (i.weight_g ?? 0) * i.qty, 0),
    free: Boolean(cart.free_shipping),
    physical: goods.length === items.length,
  };
}

export async function getSession(db: Database, id: string): Promise<CheckoutSession> {
  const [session] = await db.query<CheckoutSession>(
    `SELECT * FROM checkout_sessions WHERE id = ?`,
    [id]
  );
  if (!session) throw ApiError.notFound('Checkout not found');
  return session;
}

// ============================================================
// START
// ============================================================

export async function startCheckout(
  db: Database,
  input: {
    cartId: string;
    successUrl: string;
    cancelUrl: string;
    collectShipping: boolean;
    ucpSessionId?: string;
    channel?: Channel;
    minutes?: number;
  }
): Promise<{ id: string }> {
  const { cart, items } = await loadCart(db, input.cartId);
  if (!cart) throw ApiError.notFound('Cart not found');
  if (cart.status !== 'open') throw ApiError.conflict('Cart is not open');
  if (items.length === 0) throw ApiError.invalidRequest('Cart is empty');

  await checkAllowance(db, 'customer');

  // Downloads and gift cards need no address.
  const collectShipping = input.collectShipping && items.some((i) => i.kind === 'physical');
  const { cod } = await getSettings(db);
  if (!(await getActiveGateway(db)) && !(cod.enabled && collectShipping)) {
    throw ApiError.invalidRequest(
      'No payment gateway is set up. Choose one in the admin dashboard under Payments.'
    );
  }

  // Set by staff on a payment link, it has no discount rule behind it.
  const fixed = !cart.discount_id && cart.discount_amount_cents > 0;
  const discount = fixed ? null : await refreshCartDiscount(db, cart, items, true);
  const discountAmount = fixed ? cart.discount_amount_cents : (discount?.amount_cents ?? 0);
  const [rule] = discount
    ? await db.query<{ usage_limit: number | null }>(`SELECT usage_limit FROM discounts WHERE id = ?`, [discount.id])
    : [];

  const id = uuid();
  const time = now();
  const limited = rule != null && rule.usage_limit !== null;

  const statements: Statement[] = [
    {
      sql: `UPDATE carts SET status = 'checked_out', discount_amount_cents = ?, updated_at = ?
            WHERE id = ? AND status = 'open'`,
      params: [discountAmount, time, cart.id],
      mustChange: true,
    },
    ...items.map((item) => ({
      sql: `UPDATE inventory SET reserved = reserved + ?, updated_at = ?
            WHERE sku = ? AND (sell_when_empty = 1 OR on_hand - reserved >= ?)`,
      params: [item.qty, time, item.sku, item.qty],
      mustChange: true,
    })),
    {
      sql: `INSERT INTO checkout_sessions
              (id, cart_id, ucp_session_id, collect_shipping, success_url, cancel_url,
               discount_reserved, expires_at, created_at, updated_at, channel)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        id,
        cart.id,
        input.ucpSessionId ?? null,
        collectShipping ? 1 : 0,
        input.successUrl,
        input.cancelUrl,
        limited ? 1 : 0,
        minutesFromNow(input.minutes ?? SESSION_MINUTES),
        time,
        time,
        input.channel ?? 'online',
      ],
    },
  ];
  if (limited) {
    statements.push({
      sql: `UPDATE discounts SET usage_count = usage_count + 1, updated_at = ?
            WHERE id = ? AND usage_count < usage_limit`,
      params: [time, discount!.id],
      mustChange: true,
    });
  }

  const { failed } = await db.batch(statements);
  if (failed === 0) throw ApiError.conflict('Cart is not open');
  if (failed !== null && failed <= items.length) {
    throw ApiError.insufficientInventory(items[failed - 1].sku);
  }
  if (failed !== null) throw ApiError.invalidRequest('Discount usage limit reached');

  return { id };
}

// ============================================================
// PAY
// ============================================================

const ORIGIN_KEY = 'public_origin';
/** Emails sent from cron and webhooks need the store's address, and have no request to read it from. */
export async function rememberOrigin(db: Database, origin: string): Promise<void> {
  if ((await readConfig(db, ORIGIN_KEY)) !== origin) await writeConfig(db, ORIGIN_KEY, origin);
}

/** Returns what the browser needs to open the gateway, or null if there was nothing to pay. */
export async function createAttempt(
  stub: DOStub,
  ctx: ExecutionContext,
  session: CheckoutSession,
  buyer: Buyer,
  settings: Settings,
  origin: string
): Promise<Attempt | null> {
  const db = getDb(stub);
  await rememberOrigin(db, origin);
  if (session.status !== 'open' || session.expires_at < now()) {
    throw ApiError.conflict('This checkout has expired. Go back to the store and try again.');
  }

  const previous = await db.query<Attempt>(
    `SELECT * FROM payment_attempts WHERE session_id = ? ORDER BY created_at DESC`,
    [session.id]
  );
  if (previous.some(isWaiting)) {
    throw ApiError.conflict('You have already paid for this order. The store is checking your payment.');
  }

  const { cart, items } = await loadCart(db, session.cart_id);
  const parcel = parcelOf(cart, items);
  const options = session.collect_shipping ? shippingOptions(settings, parcel, buyer.address) : [];
  const rate = options.find((r) => r.id === buyer.shipping_rate_id);
  if (session.collect_shipping && !rate) {
    throw ApiError.invalidRequest(
      options.length ? 'Choose a shipping method' : 'Sorry, this store does not deliver to your PIN code',
      options.length ? undefined : { field: 'address.postal_code' }
    );
  }

  const cod = buyer.payment_method === 'cod';
  if (cod && !(session.collect_shipping && codAvailable(settings, parcel, buyer.address))) {
    throw ApiError.invalidRequest('Cash on delivery is not available for this order');
  }

  const totals = calculateTotals(
    items,
    cart.discount_amount_cents || 0,
    rate?.amount_cents ?? 0,
    settings.gst_rate_percent,
    cod ? settings.cod.fee_cents : 0
  );
  const { gift_card_code, ...person } = buyer;
  let giftCard: Details['gift_card'] = null;
  if (gift_card_code) {
    const card = await findGiftCard(db, gift_card_code, session.id);
    giftCard = { id: card.id, amount_cents: Math.min(card.available, totals.total_cents) };
    await holdGiftCard(db, session.id, card, giftCard.amount_cents);
  }
  const details: Details = {
    ...person,
    email: cart.customer_email || buyer.email,
    ...totals,
    shipping_method: rate?.name ?? null,
    gift_card: giftCard,
    items: items.map((item) => ({
      ...item,
      gst_rate_percent: item.gst_rate_percent ?? settings.gst_rate_percent,
    })),
  };
  const amount = totals.total_cents - (giftCard?.amount_cents ?? 0);
  if (!cod && amount > 0 && amount < MIN_PAYABLE) {
    throw ApiError.invalidRequest('The smallest amount that can be paid online is ₹1');
  }

  const active = await getActiveGateway(db);
  const snapshot = JSON.stringify(details);

  // Pressing Pay again with nothing changed reopens the same gateway order.
  const same = previous.find(
    (a) =>
      a.status === 'created' &&
      a.gateway === active?.gateway.id &&
      a.details === snapshot &&
      (!a.expires_at || a.expires_at > now())
  );
  if (same) return same;
  if (previous.length >= MAX_ATTEMPTS) {
    throw ApiError.conflict('Too many payment attempts. Go back to the store and try again.');
  }

  const id = uuid();
  const insert = async (gateway: string, gatewayOrderId: string, client: object, expiresAt: string | null = null) => {
    await db.run(
      `INSERT INTO payment_attempts
         (id, session_id, gateway, gateway_order_id, amount_cents, currency, details, client, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        session.id,
        gateway,
        gatewayOrderId,
        amount,
        cart.currency,
        snapshot,
        JSON.stringify(client),
        now(),
        expiresAt,
      ]
    );
    const [attempt] = await db.query<Attempt>(`SELECT * FROM payment_attempts WHERE id = ?`, [id]);
    return attempt;
  };

  if (amount === 0 || cod) {
    // A gift card can cover all of it, and then there is no cash to collect.
    await completeAttempt(stub, ctx, await insert(amount === 0 ? 'none' : 'cod', id, {}), null);
    return null;
  }

  if (!active) throw ApiError.invalidRequest('This store cannot take payments right now');

  // Give the customer time to finish, however late they pressed Pay.
  const soonest = minutesFromNow(30);
  const expiresAt = session.expires_at > soonest ? session.expires_at : soonest;
  await db.run(`UPDATE checkout_sessions SET expires_at = ?, updated_at = ? WHERE id = ?`, [
    expiresAt,
    now(),
    session.id,
  ]);

  const { gateway, credentials } = active;
  if (gateway.manual) {
    const reference = shortReference();
    return insert(gateway.id, reference, gateway.payment(credentials, { reference, amount }));
  }

  try {
    const payment = await gateway.createPayment(credentials, {
      reference: id,
      amount,
      currency: cart.currency,
      storeName: settings.store_name,
      customer: { name: details.name, email: details.email, phone: details.phone },
      expiresAt,
      returnUrl: `${origin}/checkout/${session.id}?returned=1`,
      webhookUrl: webhookUrl(origin, gateway.id),
    });
    return await insert(gateway.id, payment.gatewayOrderId, payment.client, payment.expiresAt);
  } catch (err) {
    if (!(err instanceof GatewayError)) throw err;
    console.error(`${gateway.id}: could not create order: ${err.message}`);
    throw ApiError.gatewayError('The payment could not be started. Please try again.');
  }
}

/** Without letters and digits that look alike, because people compare it with a bank statement. */
function shortReference(): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => letters[b % 32]).join('');
}

/** The customer says that they paid, and staff have not decided yet. */
export const isWaiting = (a: Attempt) => a.status === 'created' && Boolean(a.claimed_at) && !a.rejected_at;

export const webhookUrl = (origin: string, gatewayId: string) =>
  `${origin}/v1/webhooks/payments/${gatewayId}`;

// ============================================================
// CONFIRM
// ============================================================

/**
 * Asks the gateway about an attempt and fulfils it if paid. Safe to call at any time,
 * any number of times: the browser, webhooks and cron all go through here.
 *
 * The paid amount is not compared: the gateway order was created by this server for
 * exactly `amount_cents`, and gateways may add their own fee on top or fund an offer.
 */
export async function checkAttempt(
  stub: DOStub,
  ctx: ExecutionContext,
  attempt: Attempt
): Promise<'paid' | 'pending' | 'unpaid'> {
  if (attempt.status === 'paid' || attempt.status === 'refunded') return 'paid';

  const db = getDb(stub);
  if (attempt.status === 'duplicate') {
    await refundDuplicate(db, attempt);
    return 'paid';
  }

  const checked = () => db.run(`UPDATE payment_attempts SET last_checked_at = ? WHERE id = ?`, [now(), attempt.id]);
  if (isManual(attempt.gateway)) {
    await checked();
    return isWaiting(attempt) ? 'pending' : 'unpaid';
  }

  const { gateway, credentials } = await getConnectedGateway(db, attempt.gateway);
  const state = await gateway.fetchPayment(credentials, {
    gatewayOrderId: attempt.gateway_order_id,
    amount: attempt.amount_cents,
    currency: attempt.currency,
  });
  await checked();
  if (state.status === 'unpaid' && state.closed) {
    await db.run(`UPDATE payment_attempts SET expires_at = ? WHERE id = ?`, [now(), attempt.id]);
  }

  if (state.status === 'paid') await completeAttempt(stub, ctx, attempt, state.paymentId);
  return state.status;
}

/** Turns a paid attempt into an order. Only call this once the money is known to have arrived. */
export async function completeAttempt(
  stub: DOStub,
  ctx: ExecutionContext,
  attempt: Attempt,
  paymentId: string | null
): Promise<void> {
  const db = getDb(stub);
  const session = await getSession(db, attempt.session_id);

  if (session.status === 'paid') {
    // Either this attempt was fulfilled a moment ago, or the customer paid twice.
    const { changes } = await db.run(
      `UPDATE payment_attempts SET status = 'duplicate', payment_id = ? WHERE id = ? AND status = 'created'`,
      [paymentId, attempt.id]
    );
    if (changes && paymentId) {
      await refundDuplicate(db, { ...attempt, status: 'duplicate', payment_id: paymentId });
    }
    return;
  }

  const details: Details = JSON.parse(attempt.details);
  const { cart, items: cartItems } = await loadCart(db, session.cart_id);
  // Checkouts started before an update have no items in their snapshot.
  const items = details.items ?? cartItems;
  const time = now();
  // A payment can land after the session was released. The customer has paid, so the
  // order is still created, but its stock and discount are no longer reserved.
  const reserved = session.status === 'open';
  const order = await orderStatements(db, {
    ...details,
    items: items.map((i) => ({ ...i, kind: i.kind ?? 'physical' })),
    currency: attempt.currency,
    channel: session.channel,
    discount: cart.discount_code ? { id: cart.discount_id, code: cart.discount_code } : null,
    gift_card: details.gift_card ?? null,
    payment: {
      gateway: attempt.gateway,
      gateway_order_id: attempt.gateway_order_id,
      payment_id: paymentId,
      // Cash is collected on delivery.
      paid: attempt.gateway !== 'cod',
    },
    buyer_gstin: details.gstin,
    buyer_company: details.company,
    reserved,
  });

  const statements: Statement[] = [
    // Exactly one caller gets past these two lines.
    {
      sql: `UPDATE checkout_sessions SET status = 'paid', order_id = ?, updated_at = ? WHERE id = ? AND status = ?`,
      params: [order.id, time, session.id, session.status],
      mustChange: true,
    },
    {
      sql: `UPDATE payment_attempts SET status = 'paid', payment_id = ? WHERE id = ? AND status = 'created'`,
      params: [paymentId, attempt.id],
      mustChange: true,
    },
    // The whole hold goes back first, because the order may have used less of it.
    ...releaseHolds(session.id),
    ...order.statements,
    { sql: `UPDATE carts SET status = 'expired', updated_at = ? WHERE id = ?`, params: [time, cart.id] },
  ];
  if (cart.discount_id && !reserved && session.discount_reserved) {
    statements.push({
      sql: `UPDATE discounts SET usage_count = usage_count + 1 WHERE id = ?`,
      params: [cart.discount_id],
    });
  }

  if (session.ucp_session_id) {
    statements.push({
      sql: `UPDATE ucp_checkout_sessions SET status = 'completed', order_id = ?, order_number = ?, updated_at = ? WHERE id = ?`,
      params: [order.id, order.number, time, session.ucp_session_id],
    });
  }

  const { failed } = await db.batch(statements);
  if (failed !== null) {
    // Another caller changed the session first. Look again: it is now paid or released.
    const [fresh] = await db.query<Attempt>(`SELECT * FROM payment_attempts WHERE id = ?`, [
      attempt.id,
    ]);
    if (fresh.status === 'created') await completeAttempt(stub, ctx, fresh, paymentId);
    return;
  }

  await announceOrder(stub, ctx, order.id);
}

/**
 * What happens right after any new order: its invoice if it is already delivered, messages and webhooks.
 * `quiet` leaves out the messages, for a sale where staff and customer are in the same room.
 */
export async function announceOrder(stub: DOStub, ctx: ExecutionContext, orderId: string, quiet = false) {
  const db = getDb(stub);
  let order = await loadOrder(db, orderId);
  if (order.status === 'delivered') {
    await issueInvoice(db, orderId);
    order = await loadOrder(db, orderId);
  }
  if (!quiet) ctx.waitUntil(notifyCustomer(stub, 'confirmed', order));
  await dispatchWebhooks(stub, ctx, 'order.created', { order: publicOrder(order) });
  return order;
}

/** The customer paid twice for one checkout. Send the second payment back. */
async function refundDuplicate(db: Database, attempt: Attempt): Promise<void> {
  // Staff are told to send it back themselves when they approve it.
  if (!attempt.payment_id || isManual(attempt.gateway)) return;
  const { gateway, credentials } = await getConnectedGateway(db, attempt.gateway);
  await gateway.refund(credentials, {
    reference: attempt.id.replaceAll('-', ''),
    gatewayOrderId: attempt.gateway_order_id,
    paymentId: attempt.payment_id,
    amount: attempt.amount_cents,
  });
  await db.run(`UPDATE payment_attempts SET status = 'refunded' WHERE id = ?`, [attempt.id]);
  console.warn(`Refunded duplicate payment ${attempt.payment_id} (${attempt.gateway})`);
}

// ============================================================
// RELEASE AND SWEEP
// ============================================================

/** Gives reserved stock back. Does nothing if the session is no longer open. */
export async function releaseSession(
  db: Database,
  session: CheckoutSession,
  outcome: 'expired' | 'canceled'
): Promise<boolean> {
  const { cart, items } = await loadCart(db, session.cart_id);
  const time = now();

  const statements: Statement[] = [
    {
      sql: `UPDATE checkout_sessions SET status = ?, updated_at = ? WHERE id = ? AND status = 'open'`,
      params: [outcome, time, session.id],
      mustChange: true,
    },
    ...items.map((item) => ({
      sql: `UPDATE inventory SET reserved = MAX(reserved - ?, 0), updated_at = ? WHERE sku = ?`,
      params: [item.qty, time, item.sku],
    })),
    ...releaseHolds(session.id),
    { sql: `UPDATE carts SET status = 'expired', updated_at = ? WHERE id = ?`, params: [time, cart.id] },
  ];
  if (session.discount_reserved) {
    statements.push({
      sql: `UPDATE discounts SET usage_count = MAX(usage_count - 1, 0) WHERE id = ?`,
      params: [cart.discount_id],
    });
  }
  if (session.ucp_session_id) {
    statements.push({
      sql: `UPDATE ucp_checkout_sessions SET status = 'canceled', updated_at = ? WHERE id = ?`,
      params: [time, session.ucp_session_id],
    });
  }
  return (await db.batch(statements)).failed === null;
}

/**
 * Runs from cron. Asks gateways about unfinished attempts from the last day, so an
 * order is created even if its webhook never arrived, then releases stock held by
 * checkouts that expired unpaid.
 */
export async function sweepPayments(stub: DOStub, ctx: ExecutionContext): Promise<void> {
  const db = getDb(stub);
  const dayAgo = minutesFromNow(-24 * 60);

  const attempts = await db.query<Attempt>(
    `SELECT * FROM payment_attempts
     WHERE status IN ('created', 'duplicate') AND gateway NOT IN ('none', 'cod')
       AND claimed_at IS NULL AND created_at BETWEEN ? AND ?
     ORDER BY RANDOM() LIMIT 30`,
    [dayAgo, minutesFromNow(-5)]
  );
  for (const attempt of attempts) {
    try {
      await checkAttempt(stub, ctx, attempt);
    } catch (err) {
      // Left unchecked on purpose: its stock stays reserved until the gateway answers,
      // or until the attempt is a day old.
      console.error(`Could not check ${attempt.gateway} order ${attempt.gateway_order_id}:`, err);
    }
  }

  // Wait for a check made after expiry, so stock is not released under a paid order.
  // Payments that staff have to check hold their stock until someone decides.
  const expired = await db.query<CheckoutSession>(
    `SELECT * FROM checkout_sessions s
     WHERE status = 'open' AND expires_at < ? AND NOT EXISTS (
       SELECT 1 FROM payment_attempts a
       WHERE a.session_id = s.id AND a.status = 'created' AND a.rejected_at IS NULL AND (
         a.claimed_at IS NOT NULL
         OR (a.created_at > ? AND COALESCE(a.last_checked_at, '') < s.expires_at)
       )
     )
     LIMIT 100`,
    [now(), dayAgo]
  );
  for (const session of expired) await releaseSession(db, session, 'expired');

  await checkRefunds(db);
}

/** Asks about refunds that are still on their way, for gateways that can be asked. */
async function checkRefunds(db: Database): Promise<void> {
  const askable = listGateways().filter((g) => !g.manual && g.fetchRefund).map((g) => g.id);
  const refunds = await db.query<{ id: string; gateway: string; gateway_order_id: string }>(
    `SELECT r.id, o.payment_gateway AS gateway, o.gateway_order_id FROM refunds r JOIN orders o ON o.id = r.order_id
     WHERE r.status = 'pending' AND r.method = 'gateway' AND r.created_at BETWEEN ? AND ?
       AND o.payment_gateway IN (SELECT value FROM json_each(?))
     ORDER BY RANDOM() LIMIT 20`,
    [minutesFromNow(-30 * 24 * 60), minutesFromNow(-5), JSON.stringify(askable)]
  );
  for (const refund of refunds) {
    try {
      const { gateway, credentials } = await getConnectedGateway(db, refund.gateway);
      const status = await gateway.fetchRefund!(credentials, {
        reference: refund.id,
        gatewayOrderId: refund.gateway_order_id,
      });
      if (status !== 'pending') await settleRefund(db, refund.id, status);
    } catch (err) {
      console.error(`Could not check ${refund.gateway} refund ${refund.id}:`, err);
    }
  }
}

/**
 * Runs from cron. Sends one email to customers who left a checkout unpaid, if the store
 * turned this on and they have not ordered since.
 */
export async function sendCartReminders(stub: DOStub): Promise<void> {
  const db = getDb(stub);
  if (!(await getEmailConfig(db, 'cart_reminder'))) return;
  const dayAgo = minutesFromNow(-24 * 60);
  const sessions = await db.query<{ id: string; cart_id: string; cancel_url: string; email: string }>(
    `SELECT s.id, s.cart_id, s.cancel_url, c.customer_email AS email
     FROM checkout_sessions s JOIN carts c ON c.id = s.cart_id
     WHERE s.status = 'expired' AND s.channel = 'online' AND s.ucp_session_id IS NULL AND s.reminded_at IS NULL
       AND s.updated_at > ? AND c.customer_email != ''
       AND NOT EXISTS (SELECT 1 FROM orders o
         WHERE lower(o.customer_email) = lower(c.customer_email) AND o.created_at > s.created_at)
       AND NOT EXISTS (SELECT 1 FROM checkout_sessions s2 JOIN carts c2 ON c2.id = s2.cart_id
         WHERE lower(c2.customer_email) = lower(c.customer_email) AND s2.reminded_at > ?)
     GROUP BY lower(c.customer_email) LIMIT 20`,
    [dayAgo, dayAgo]
  );
  for (const session of sessions) {
    // Marked first: sending nothing is better than sending twice.
    await db.run(`UPDATE checkout_sessions SET reminded_at = ? WHERE id = ?`, [now(), session.id]);
    const { items } = await loadCart(db, session.cart_id);
    await sendCartReminder(db, {
      sessionId: session.id,
      email: session.email,
      url: session.cancel_url,
      items,
    });
  }
}

/** Applies a verified webhook. */
export async function applyWebhook(
  stub: DOStub,
  ctx: ExecutionContext,
  gatewayId: string,
  event: WebhookEvent
): Promise<void> {
  const db = getDb(stub);

  if (event.gatewayOrderId) {
    const [attempt] = await db.query<Attempt>(
      `SELECT * FROM payment_attempts WHERE gateway = ? AND gateway_order_id = ?`,
      [gatewayId, event.gatewayOrderId]
    );
    // Unknown orders belong to something else on the same gateway account.
    if (attempt) await checkAttempt(stub, ctx, attempt);
  }

  if (event.refund && event.refund.status !== 'pending') {
    await settleRefund(db, event.refund.reference, event.refund.status);
  }
}

/** Records a refund's final status. A failed refund puts the order back as it was. */
export async function settleRefund(
  db: Database,
  refundId: string,
  status: 'succeeded' | 'failed'
): Promise<void> {
  const [refund] = await db.query<any>(`SELECT * FROM refunds WHERE id = ?`, [refundId]);
  if (!refund || refund.status === status) return;

  const statements: Statement[] = [
    {
      sql: `UPDATE refunds SET status = ? WHERE id = ? AND status = 'pending'`,
      params: [status, refundId],
      mustChange: true,
    },
  ];
  if (status === 'failed') {
    statements.push({
      sql: `UPDATE orders SET status = ? WHERE id = ? AND status = 'refunded'`,
      params: [refund.previous_order_status, refund.order_id],
    });
  }
  if (status === 'succeeded' && refund.gift_card_cents > 0) {
    const [order] = await db.query<any>(`SELECT gift_card_id FROM orders WHERE id = ?`, [refund.order_id]);
    statements.push(...moveBalance(order.gift_card_id, refund.order_id, refund.gift_card_cents));
  }
  const { failed } = await db.batch(statements);
  if (failed === null && status === 'succeeded') await issueCreditNotes(db, refund.order_id);
}
