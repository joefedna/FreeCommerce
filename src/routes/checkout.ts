import { createRoute } from '@hono/zod-openapi';
import { z } from '@hono/zod-openapi';
import { getDb } from '../db';
import { authMiddleware } from '../middleware/auth';
import { ApiError, uuid, isValidEmail, publicOrigin } from '../types';
import { calculateTotals, loadCart, startCheckout } from '../lib/checkout';
import { getSettings } from '../lib/settings';
import { createRouter } from '../lib/router';
import { itemTitle } from '../lib/text';
import { applyDiscount as evaluate, refreshCartDiscount, saveCartDiscount, type Discount } from '../lib/discounts';
import {
  CartIdParam,
  CartResponse,
  CreateCartBody,
  AddCartItemsBody,
  CheckoutBody,
  CheckoutResponse,
  ApplyDiscountBody,
  ApplyDiscountResponse,
  ErrorResponse,
  CartDiscount,
  CartTotals,
} from '../schemas';

const RemoveDiscountResponse = z.object({
  discount: CartDiscount,
  totals: CartTotals,
}).openapi('RemoveDiscountResponse');

type Applied = Awaited<ReturnType<typeof refreshCartDiscount>>;
const shown = (d: NonNullable<Applied>) => ({
  code: d.code,
  type: d.type,
  amount_cents: d.amount_cents,
  free_shipping: d.free_shipping,
});

const app = createRouter();

app.use('*', authMiddleware);

const getCart = createRoute({
  method: 'get',
  path: '/{cartId}',
  tags: ['Checkout'],
  summary: 'Get cart by ID',
  request: { params: CartIdParam },
  responses: {
    200: { content: { 'application/json': { schema: CartResponse } }, description: 'Cart details' },
    404: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Cart not found' },
  },
});

app.openapi(getCart, async (c) => {
  const { cartId } = c.req.valid('param');
  const db = getDb(c.var.db);

  const [cart] = await db.query<any>(`SELECT * FROM carts WHERE id = ?`, [cartId]);
  if (!cart) throw ApiError.notFound('Cart not found');

  const { items } = await loadCart(db, cartId);

  return c.json({
    id: cart.id,
    status: cart.status,
    currency: cart.currency,
    customer_email: cart.customer_email,
    items: items.map((i) => ({
      sku: i.sku,
      title: i.title,
      qty: i.qty,
      unit_price_cents: i.unit_price_cents,
    })),
    expires_at: cart.expires_at,
  }, 200);
});

const createCart = createRoute({
  method: 'post',
  path: '/',
  tags: ['Checkout'],
  summary: 'Create a new cart',
  request: { body: { content: { 'application/json': { schema: CreateCartBody } } } },
  responses: {
    200: { content: { 'application/json': { schema: CartResponse } }, description: 'Created cart' },
    400: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Invalid email' },
  },
});

app.openapi(createCart, async (c) => {
  const customer_email = c.req.valid('json').customer_email.trim().toLowerCase();

  if (!isValidEmail(customer_email)) {
    throw ApiError.invalidRequest('A valid customer_email is required');
  }

  const db = getDb(c.var.db);
  const id = uuid();
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

  await db.run(`INSERT INTO carts (id, customer_email, expires_at) VALUES (?, ?, ?)`, [
    id,
    customer_email,
    expiresAt,
  ]);

  return c.json({
    id,
    status: 'open' as const,
    currency: 'INR',
    customer_email,
    items: [],
    discount: null,
    totals: {
      subtotal_cents: 0,
      discount_cents: 0,
      shipping_cents: 0,
      tax_cents: 0,
      total_cents: 0,
    },
    expires_at: expiresAt,
  }, 200);
});

const addCartItems = createRoute({
  method: 'post',
  path: '/{cartId}/items',
  tags: ['Checkout'],
  summary: 'Add items to cart',
  description: 'Replaces existing cart items with the provided items',
  request: {
    params: CartIdParam,
    body: { content: { 'application/json': { schema: AddCartItemsBody } } },
  },
  responses: {
    200: { content: { 'application/json': { schema: CartResponse } }, description: 'Updated cart' },
    400: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Invalid request' },
    404: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Cart or SKU not found' },
    409: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Cart is not open' },
  },
});

app.openapi(addCartItems, async (c) => {
  const { cartId } = c.req.valid('param');
  const { items } = c.req.valid('json');
  const db = getDb(c.var.db);

  const [cart] = await db.query<any>(`SELECT * FROM carts WHERE id = ?`, [cartId]);
  if (!cart) throw ApiError.notFound('Cart not found');
  if (cart.status !== 'open') throw ApiError.conflict('Cart is not open');

  const validatedItems = [];
  // The same item sent twice is one line.
  const wanted = new Map<string, number>();
  for (const { sku, qty } of items) wanted.set(sku, (wanted.get(sku) ?? 0) + qty);
  for (const [sku, qty] of wanted) {
    const [variant] = await db.query<any>(
      `SELECT v.*, p.title AS product_title, p.status AS product_status
       FROM variants v JOIN products p ON p.id = v.product_id WHERE v.sku = ?`,
      [sku]
    );
    if (!variant) throw ApiError.notFound(`SKU not found: ${sku}`);
    if (variant.status !== 'active' || variant.product_status !== 'active')
      throw ApiError.invalidRequest(`SKU not active: ${sku}`);

    const [inv] = await db.query<any>(`SELECT * FROM inventory WHERE sku = ?`, [sku]);
    const available = (inv?.on_hand ?? 0) - (inv?.reserved ?? 0);
    if (available < qty && !inv?.sell_when_empty) throw ApiError.insufficientInventory(sku);

    validatedItems.push({
      sku,
      title: itemTitle(variant.product_title, variant.title),
      qty,
      unit_price_cents: variant.price_cents,
    });
  }

  await db.run(`DELETE FROM cart_items WHERE cart_id = ?`, [cartId]);

  for (const item of validatedItems) {
    await db.run(
      `INSERT INTO cart_items (id, cart_id, sku, title, qty, unit_price_cents) VALUES (?, ?, ?, ?, ?, ?)`,
      [uuid(), cartId, item.sku, item.title, item.qty, item.unit_price_cents]
    );
  }

  const { items: allCartItems } = await loadCart(db, cartId);
  const discount = await refreshCartDiscount(db, cart, allCartItems);

  return c.json({
    id: cart.id,
    status: cart.status,
    currency: cart.currency,
    customer_email: cart.customer_email,
    items: allCartItems.map((item) => ({
      sku: item.sku,
      title: item.title,
      qty: item.qty,
      unit_price_cents: item.unit_price_cents,
    })),
    discount: discount && shown(discount),
    totals: calculateTotals(allCartItems, discount?.amount_cents ?? 0, 0, (await getSettings(db)).gst_rate_percent),
    expires_at: cart.expires_at,
  }, 200);
});

const checkoutCart = createRoute({
  method: 'post',
  path: '/{cartId}/checkout',
  tags: ['Checkout'],
  summary: 'Start checkout',
  description:
    'Reserves stock and returns the URL of the hosted checkout page, which collects the address and payment. After payment the customer goes to success_url with ?order=<number>.',
  request: {
    params: CartIdParam,
    body: { content: { 'application/json': { schema: CheckoutBody } } },
  },
  responses: {
    200: { content: { 'application/json': { schema: CheckoutResponse } }, description: 'Checkout URL' },
    400: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Invalid request, or no payment gateway set up' },
    404: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Cart not found' },
    409: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Cart is not open, or insufficient inventory' },
  },
});

app.openapi(checkoutCart, async (c) => {
  const { cartId } = c.req.valid('param');
  const { success_url, cancel_url, collect_shipping } = c.req.valid('json');

  const session = await startCheckout(getDb(c.var.db), {
    cartId,
    successUrl: success_url,
    cancelUrl: cancel_url,
    collectShipping: collect_shipping,
  });

  return c.json(
    {
      checkout_url: `${publicOrigin(c)}/checkout/${session.id}`,
      checkout_session_id: session.id,
    },
    200
  );
});

const applyDiscount = createRoute({
  method: 'post',
  path: '/{cartId}/apply-discount',
  tags: ['Checkout'],
  summary: 'Apply discount code to cart',
  request: {
    params: CartIdParam,
    body: { content: { 'application/json': { schema: ApplyDiscountBody } } },
  },
  responses: {
    200: { content: { 'application/json': { schema: ApplyDiscountResponse } }, description: 'Discount applied' },
    400: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Invalid discount' },
    404: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Cart or discount not found' },
    409: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Cart is not open' },
  },
});

app.openapi(applyDiscount, async (c) => {
  const { cartId } = c.req.valid('param');
  const { code } = c.req.valid('json');
  const db = getDb(c.var.db);

  const [cart] = await db.query<any>(`SELECT * FROM carts WHERE id = ?`, [cartId]);
  if (!cart) throw ApiError.notFound('Cart not found');
  if (cart.status !== 'open') throw ApiError.conflict('Cart is not open');

  const normalizedCode = code.toUpperCase().trim();

  const [discount] = await db.query<Discount>(
    `SELECT * FROM discounts WHERE code = ? AND automatic = 0`,
    [normalizedCode]
  );
  if (!discount) throw ApiError.notFound('Discount code not found');

  const { items } = await loadCart(db, cartId);
  if (items.length === 0) throw ApiError.invalidRequest('Cart is empty');

  const applied = await evaluate(db, discount, items, cart.customer_email);
  await saveCartDiscount(db, cartId, applied);

  return c.json({
    discount: shown(applied),
    totals: calculateTotals(items, applied.amount_cents, 0, (await getSettings(db)).gst_rate_percent),
  }, 200);
});

const removeDiscount = createRoute({
  method: 'delete',
  path: '/{cartId}/discount',
  tags: ['Checkout'],
  summary: 'Remove discount from cart',
  request: { params: CartIdParam },
  responses: {
    200: { content: { 'application/json': { schema: RemoveDiscountResponse } }, description: 'Discount removed' },
    404: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Cart not found' },
    409: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Cart is not open' },
  },
});

app.openapi(removeDiscount, async (c) => {
  const { cartId } = c.req.valid('param');
  const db = getDb(c.var.db);

  const [cart] = await db.query<any>(`SELECT * FROM carts WHERE id = ?`, [cartId]);
  if (!cart) throw ApiError.notFound('Cart not found');
  if (cart.status !== 'open') throw ApiError.conflict('Cart is not open');

  const { items } = await loadCart(db, cartId);
  // An automatic offer can take the place of the code.
  const applied = await refreshCartDiscount(db, { ...cart, discount_id: null }, items);

  return c.json({
    discount: applied && shown(applied),
    totals: calculateTotals(items, applied?.amount_cents ?? 0, 0, (await getSettings(db)).gst_rate_percent),
  }, 200);
});

export { app as checkout };
