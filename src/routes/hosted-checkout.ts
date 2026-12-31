import { Hono, type Context } from 'hono';
import { z } from '@hono/zod-openapi';
import { getDb } from '../db';
import { ApiError, isValidEmail, now, publicOrigin, type HonoEnv } from '../types';
import {
  calculateTotals,
  checkAttempt,
  createAttempt,
  getSession,
  loadCart,
  parcelOf,
  releaseSession,
  type Attempt,
  type CartItem,
  type CheckoutSession,
} from '../lib/checkout';
import { findGiftCard } from '../lib/gift-cards';
import { Gstin, INDIAN_STATES } from '../lib/india';
import { getSettings, type Settings } from '../lib/settings';
import { codAvailable, needsAddress, shippingOptions, type Destination } from '../lib/shipping';
import { whatsappSender } from '../lib/whatsapp';
import { claimPayment, describeManualPayment } from '../lib/manual-payments';
import { TOO_LARGE } from '../lib/screenshots';
import { getActiveGateway, getConnectedGateway, isManual } from '../payments/config';
import { GatewayError } from '../payments/types';

// ============================================================
// HOSTED CHECKOUT PAGE
// ============================================================
// Public: the unguessable session ID is the credential, as with any payment link.

export const hostedCheckout = new Hono<HonoEnv>();

const BuyerForm = z.object({
  email: z.string().trim().max(100).default(''),
  name: z.string().trim().min(3, 'Enter your full name').max(100),
  phone: z
    .string()
    .transform((v) => v.replace(/\D/g, '').replace(/^(?:0|91)(?=\d{10}$)/, ''))
    .refine((v) => /^[6-9]\d{9}$/.test(v), 'Enter a 10-digit Indian mobile number'),
  shipping_rate_id: z.string().nullish(),
  payment_method: z.enum(['online', 'cod']).default('online'),
  gift_card_code: z.string().trim().max(60).default(''),
  gstin: Gstin.default(''),
  company: z.string().trim().max(120).default(''),
  whatsapp_opt_in: z.literal('on').optional(),
  address: z
    .object({
      line1: z.string().trim().min(3, 'Enter your address').max(200),
      line2: z.string().trim().max(200).default(''),
      city: z.string().trim().min(2, 'Enter your city').max(100),
      state: z.enum(INDIAN_STATES, { errorMap: () => ({ message: 'Choose your state' }) }),
      postal_code: z
        .string()
        .trim()
        .regex(/^[1-9]\d{5}$/, 'Enter a 6-digit PIN code'),
    })
    .nullish(),
});

const QuoteForm = z.object({
  state: z.enum(INDIAN_STATES),
  postal_code: z.string().trim().regex(/^[1-9]\d{5}$/),
});

const ClaimForm = z.object({
  attempt_id: z.string(),
  utr: z
    .string()
    .transform((v) => v.replace(/\s/g, ''))
    .refine((v) => /^\d{12}$/.test(v), 'Enter the 12-digit reference number of the payment'),
});

/** Shipping prices and cash on delivery for an address. Null means anywhere. */
function quote(settings: Settings, cart: any, items: CartItem[], to: Destination | null) {
  const parcel = parcelOf(cart, items);
  const tax = (shipping: number, codFee = 0) =>
    calculateTotals(items, cart.discount_amount_cents || 0, shipping, settings.gst_rate_percent, codFee)
      .tax_cents;
  return {
    rates: shippingOptions(settings, parcel, to).map((rate) => ({
      ...rate,
      online_tax_cents: tax(rate.amount_cents),
      cod_tax_cents: tax(rate.amount_cents, settings.cod.fee_cents),
    })),
    cod: codAvailable(settings, parcel, to) ? { fee_cents: settings.cod.fee_cents } : null,
  };
}

async function successUrl(c: Context<HonoEnv>, session: CheckoutSession): Promise<string> {
  const [order] = await getDb(c.var.db).query<{ number: string }>(
    `SELECT number FROM orders WHERE id = ?`,
    [session.order_id]
  );
  const url = new URL(session.success_url);
  if (order) url.searchParams.set('order', order.number);
  return url.toString();
}

/** Everything the checkout page shows. The page itself is in app/checkout. */
async function describeCheckout(c: Context<HonoEnv>, id: string) {
  const db = getDb(c.var.db);
  const session = await getSession(db, id);
  if (session.status === 'paid') return { state: 'paid' as const, redirect_url: await successUrl(c, session) };
  // Someone coming back from a payment gets an answer, even when the time is up.
  const returned = c.req.query('returned') === '1';
  const over = session.status !== 'open' || session.expires_at < now();
  const active = await getActiveGateway(db);
  const upi = await describeManualPayment(db, session.id, over, active?.gateway.id);
  // The same for someone who may have paid with a QR code.
  if (over && !returned && !upi) {
    return { state: 'expired' as const, back_url: session.cancel_url };
  }

  const { cart, items } = await loadCart(db, session.cart_id);
  const settings = await getSettings(db, c.env.STORE_NAME);
  const whatsapp = await whatsappSender(db);
  return {
    state: 'open' as const,
    id: session.id,
    store: { name: settings.store_name, logo_url: settings.storefront.logo_url },
    email: (cart.customer_email ?? '') as string,
    items: items.map(({ title, qty, unit_price_cents }) => ({ title, qty, unit_price_cents })),
    totals: calculateTotals(items, cart.discount_amount_cents || 0, 0, settings.gst_rate_percent),
    discount_name: cart.discount_code as string | null,
    collect_shipping: session.collect_shipping > 0,
    // Asked again with the address when the answer depends on it.
    quote: session.collect_shipping && !needsAddress(settings) ? quote(settings, cart, items, null) : null,
    business: Boolean(settings.business.gstin),
    whatsapp: Boolean(whatsapp),
    // Customers have to know who will message them.
    whatsapp_from: whatsapp && 'host' in whatsapp ? whatsapp.host : null,
    gateway: active && {
      name: active.gateway.name,
      test_mode: !active.gateway.manual && active.gateway.mode(active.credentials) === 'test',
      manual: Boolean(active.gateway.manual),
    },
    upi,
    /** Whether there is a place to keep a screenshot of a UPI payment. */
    screenshots: Boolean(c.env.IMAGES),
    returned,
  };
}
export type CheckoutPage = Awaited<ReturnType<typeof describeCheckout>>;
export type UpiPayment = NonNullable<Awaited<ReturnType<typeof describeManualPayment>>>;
export type CheckoutQuote = ReturnType<typeof quote>;

hostedCheckout.get('/:id/session', async (c) => {
  c.header('Cache-Control', 'no-store');
  return c.json(await describeCheckout(c, c.req.param('id')));
});

hostedCheckout.post('/:id/quote', async (c) => {
  const db = getDb(c.var.db);
  const session = await getSession(db, c.req.param('id'));
  const form = QuoteForm.safeParse(await c.req.json().catch(() => null));
  if (!form.success) throw ApiError.invalidRequest('Enter your PIN code and state');
  const { cart, items } = await loadCart(db, session.cart_id);
  return c.json(quote(await getSettings(db), cart, items, form.data));
});

hostedCheckout.post('/:id/gift-card', async (c) => {
  const db = getDb(c.var.db);
  const session = await getSession(db, c.req.param('id'));
  const { code } = await c.req.json().catch(() => ({}));
  if (typeof code !== 'string' || !code.trim()) throw ApiError.invalidRequest('Enter the gift card code');
  const card = await findGiftCard(db, code, session.id);
  return c.json({ code: card.code, available_cents: card.available });
});

hostedCheckout.post('/:id/pay', async (c) => {
  const db = getDb(c.var.db);
  const session = await getSession(db, c.req.param('id'));

  const form = BuyerForm.safeParse(await c.req.json().catch(() => null));
  if (!form.success) {
    const issue = form.error.issues[0];
    throw ApiError.invalidRequest(issue.message, { field: issue.path.join('.') });
  }
  const { address, ...buyer } = form.data;
  if (session.collect_shipping && !address) throw ApiError.invalidRequest('Enter your address');

  const { cart } = await loadCart(db, session.cart_id);
  if (!cart.customer_email && !isValidEmail(buyer.email)) {
    throw ApiError.invalidRequest('Enter a valid email address', { field: 'email' });
  }

  const attempt = await createAttempt(
    c.var.db,
    c.executionCtx,
    session,
    {
      email: buyer.email.toLowerCase(),
      name: buyer.name,
      phone: buyer.phone,
      shipping_rate_id: buyer.shipping_rate_id ?? null,
      payment_method: buyer.payment_method,
      ...(buyer.gift_card_code && { gift_card_code: buyer.gift_card_code }),
      ...(buyer.gstin && { gstin: buyer.gstin, company: buyer.company }),
      ...(buyer.whatsapp_opt_in && { whatsapp_opt_in: true }),
      address:
        session.collect_shipping && address
          ? { ...address, line2: address.line2 || null, country: 'IN' }
          : null,
    },
    await getSettings(db, c.env.STORE_NAME),
    publicOrigin(c)
  );

  // Nothing to pay now: cash on delivery, or a 100% discount.
  if (!attempt) {
    return c.json({ redirect_url: await successUrl(c, await getSession(db, session.id)) });
  }

  if (isManual(attempt.gateway)) {
    const upi = await describeManualPayment(db, session.id, false, attempt.gateway);
    return c.json({ upi });
  }
  const { gateway } = await getConnectedGateway(db, attempt.gateway);
  return c.json({
    attempt_id: attempt.id,
    script_url: gateway.browser.scriptUrl,
    launch: gateway.browser.launch,
    client: JSON.parse(attempt.client),
  });
});

// Called when the gateway's window closes, and polled while a payment is pending.
hostedCheckout.post('/:id/confirm', async (c) => {
  const db = getDb(c.var.db);
  const session = await getSession(db, c.req.param('id'));
  const body = await c.req.json().catch(() => ({}));

  const attempts = await db.query<Attempt>(
    `SELECT * FROM payment_attempts WHERE session_id = ? AND status = 'created'
       AND gateway NOT IN ('none', 'cod') ORDER BY created_at DESC`,
    [session.id]
  );

  const current = attempts.find((a) => a.id === body.attempt_id);
  if (current && !isManual(current.gateway) && body.payload && Object.keys(body.payload).length > 0) {
    const { gateway, credentials } = await getConnectedGateway(db, current.gateway);
    if (
      gateway.verifyReturn &&
      !(await gateway.verifyReturn(credentials, current.gateway_order_id, body.payload))
    ) {
      throw ApiError.invalidRequest('Payment signature is not valid');
    }
  }

  let status = 'unpaid';
  for (const attempt of attempts) {
    try {
      const result = await checkAttempt(c.var.db, c.executionCtx, attempt);
      if (result === 'pending') status = 'pending';
      if (result === 'paid') break;
    } catch (err) {
      if (!(err instanceof GatewayError)) throw err;
      // No answer is not the same as "not paid".
      console.error(`${attempt.gateway}: ${err.message}`);
      status = 'pending';
    }
  }

  const latest = await getSession(db, session.id);
  if (latest.status === 'paid') {
    return c.json({ status: 'paid', redirect_url: await successUrl(c, latest) });
  }
  return c.json({ status });
});

// The customer has paid by QR code, and tells the store the reference number of the payment.
hostedCheckout.post('/:id/claim', async (c) => {
  const session = await getSession(getDb(c.var.db), c.req.param('id'));
  // With a screenshot it is a form, and without one it can be JSON.
  const isForm = c.req.header('Content-Type')?.startsWith('multipart/form-data');
  if (isForm && Number(c.req.header('Content-Length') ?? 0) > 11 * 1024 * 1024) throw ApiError.invalidRequest(TOO_LARGE, { field: 'screenshot' });
  const sent = isForm ? Object.fromEntries(await c.req.formData().catch(() => new FormData())) : await c.req.json().catch(() => null);
  const form = ClaimForm.safeParse(sent);
  if (!form.success) throw ApiError.invalidRequest(form.error.issues[0].message, { field: 'utr' });
  const picture: unknown = isForm ? sent.screenshot : null;
  const screenshot = picture instanceof File && picture.size ? picture : null;
  await claimPayment(c.var.db, c.executionCtx, session, form.data.attempt_id, form.data.utr, screenshot, c.env.IMAGES);
  return c.json({ ok: true });
});

// Some gateways send the customer back with a form post instead of a link. What the form
// says is not trusted: the page asks the store, and the store asks the gateway.
hostedCheckout.post('/:id', (c) => c.redirect(`/checkout/${encodeURIComponent(c.req.param('id'))}?returned=1`, 303));

hostedCheckout.post('/:id/cancel', async (c) => {
  const db = getDb(c.var.db);
  const session = await getSession(db, c.req.param('id'));

  // Once a gateway order exists the customer could still pay it, so leave it to cron.
  const [attempt] = await db.query(
    `SELECT id FROM payment_attempts WHERE session_id = ? AND status = 'created' LIMIT 1`,
    [session.id]
  );
  if (!attempt) await releaseSession(db, session, 'canceled');
  return c.redirect(session.cancel_url, 303);
});
