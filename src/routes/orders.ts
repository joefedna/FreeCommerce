import { createRoute, z } from '@hono/zod-openapi';
import { getDb, type Database, type Statement } from '../db';
import { authMiddleware, adminOnly } from '../middleware/auth';
import { ApiError, uuid, now, publicOrigin } from '../types';
import { storeAddress } from '../lib/address';
import { applyDiscount, type AppliedDiscount, type Discount } from '../lib/discounts';
import {
  announceOrder,
  calculateTotals,
  rememberOrigin,
  startCheckout,
  type CartItem,
} from '../lib/checkout';
import { issueInvoice } from '../lib/invoices';
import { changeOrder } from '../lib/order-status';
import { checkAllowance } from '../lib/allowance';
import { loadOrder, loadOrders, orderStatements, publicOrder } from '../lib/orders';
import { createRouter } from '../lib/router';
import { pickItems, stockChecks } from '../lib/pick';
import { refundOrder } from '../lib/refunds';
import { getSettings } from '../lib/settings';
import {
  OrderIdParam,
  OrderResponse,
  OrderListResponse,
  OrderQuery,
  UpdateOrderBody,
  RefundOrderBody,
  RefundResponse,
  CreateManualOrderBody,
  CreateTestOrderBody,
  ErrorResponse,
} from '../schemas';

const app = createRouter();

app.use('*', authMiddleware);

const listOrders = createRoute({
  method: 'get',
  path: '/',
  tags: ['Orders'],
  summary: 'List orders',
  description: 'List orders with pagination and optional filters by status and email',
  security: [{ bearerAuth: [] }],
  middleware: [adminOnly] as const,
  request: { query: OrderQuery },
  responses: {
    200: { content: { 'application/json': { schema: OrderListResponse } }, description: 'List of orders' },
  },
});

app.openapi(listOrders, async (c) => {
  const db = getDb(c.var.db);
  const { limit: limitStr, cursor, status, email, q } = c.req.valid('query');
  const limit = Math.min(parseInt(limitStr || '20'), 100);

  let query = `SELECT * FROM orders WHERE 1=1`;
  const params: unknown[] = [];

  if (status) {
    const wanted = [...new Set(status.split(','))];
    query += ` AND status IN (${wanted.map(() => '?').join(', ')})`;
    params.push(...wanted);
  }

  if (q) {
    query += ` AND (number LIKE ? OR customer_email LIKE ? OR shipping_name LIKE ? OR shipping_phone LIKE ?)`;
    params.push(...Array(4).fill(`%${q}%`));
  }

  if (email) {
    query += ` AND lower(customer_email) = ?`;
    params.push(email.toLowerCase());
  }

  if (cursor) {
    query += ` AND created_at < ?`;
    params.push(cursor);
  }

  query += ` ORDER BY created_at DESC LIMIT ?`;
  params.push(limit + 1);

  const orderList = await db.query<any>(query, params);

  const hasMore = orderList.length > limit;
  if (hasMore) orderList.pop();

  const items = await loadOrders(db, orderList);
  const nextCursor = hasMore && items.length > 0 ? items[items.length - 1].created_at : null;

  return c.json({ items, pagination: { has_more: hasMore, next_cursor: nextCursor } }, 200);
});

const getOrder = createRoute({
  method: 'get',
  path: '/{orderId}',
  tags: ['Orders'],
  summary: 'Get order by ID',
  security: [{ bearerAuth: [] }],
  middleware: [adminOnly] as const,
  request: { params: OrderIdParam },
  responses: {
    200: { content: { 'application/json': { schema: OrderResponse } }, description: 'Order details' },
    404: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Order not found' },
  },
});

app.openapi(getOrder, async (c) => {
  const { orderId } = c.req.valid('param');
  const db = getDb(c.var.db);

  return c.json(await loadOrder(db, orderId), 200);
});

const updateOrder = createRoute({
  method: 'patch',
  path: '/{orderId}',
  tags: ['Orders'],
  summary: 'Update order status/tracking',
  security: [{ bearerAuth: [] }],
  middleware: [adminOnly] as const,
  request: {
    params: OrderIdParam,
    body: { content: { 'application/json': { schema: UpdateOrderBody } } },
  },
  responses: {
    200: { content: { 'application/json': { schema: OrderResponse } }, description: 'Updated order' },
    400: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Invalid request' },
    404: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Order not found' },
  },
});

app.openapi(updateOrder, async (c) => {
  const { orderId } = c.req.valid('param');
  return c.json(await changeOrder(c.var.db, c.executionCtx, orderId, c.req.valid('json')), 200);
});

const refundRoute = createRoute({
  method: 'post',
  path: '/{orderId}/refund',
  tags: ['Orders'],
  summary: 'Refund an order',
  description:
    'Full or partial refund through the gateway that took the payment. Money paid by hand (cash, UPI, cash on delivery) is only recorded: send it yourself. What a gift card paid goes back to the card, last.',
  security: [{ bearerAuth: [] }],
  middleware: [adminOnly] as const,
  request: {
    params: OrderIdParam,
    body: { content: { 'application/json': { schema: RefundOrderBody } } },
  },
  responses: {
    200: { content: { 'application/json': { schema: RefundResponse } }, description: 'Refund result' },
    400: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Invalid request' },
    404: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Order not found' },
    409: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Already refunded' },
    502: { content: { 'application/json': { schema: ErrorResponse } }, description: 'The gateway refused or did not answer' },
  },
});

app.openapi(refundRoute, async (c) => {
  const { orderId } = c.req.valid('param');
  const { amount_cents, restock: putBack } = c.req.valid('json');

  return c.json((await refundOrder(c.var.db, c.executionCtx, orderId, { amount_cents, restock: putBack })).refund, 200);
});

const createInvoice = createRoute({
  method: 'post',
  path: '/{orderId}/invoice',
  tags: ['Orders'],
  summary: 'Issue the GST invoice',
  description:
    'Gives the order the next invoice number of the financial year. Happens by itself when an order is shipped. Asking again returns the same invoice.',
  security: [{ bearerAuth: [] }],
  middleware: [adminOnly] as const,
  request: { params: OrderIdParam },
  responses: {
    200: { content: { 'application/json': { schema: OrderResponse } }, description: 'The order, with its invoice' },
    404: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Order not found' },
  },
});

app.openapi(createInvoice, async (c) => {
  const { orderId } = c.req.valid('param');
  const db = getDb(c.var.db);
  await issueInvoice(db, orderId);
  return c.json(await loadOrder(db, orderId), 200);
});

const createTestOrder = createRoute({
  method: 'post',
  path: '/test',
  tags: ['Orders'],
  summary: 'Create test order',
  description: 'Creates an order without a payment (for testing)',
  security: [{ bearerAuth: [] }],
  middleware: [adminOnly] as const,
  request: {
    body: { content: { 'application/json': { schema: CreateTestOrderBody } } },
  },
  responses: {
    200: { content: { 'application/json': { schema: OrderResponse } }, description: 'Created order' },
    400: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Invalid request' },
    404: { content: { 'application/json': { schema: ErrorResponse } }, description: 'SKU or discount not found' },
  },
});

app.openapi(createTestOrder, async (c) => {
  const { items: lines, discount_code, ...body } = c.req.valid('json');
  const email = body.customer_email.toLowerCase();
  const db = getDb(c.var.db);
  await checkAllowance(db, 'staff');
  const gstRate = (await getSettings(db)).gst_rate_percent;
  const items = await pickItems(db, lines, gstRate);

  let discount: AppliedDiscount | null = null;
  const statements = stockChecks(items);
  if (discount_code) {
    const [row] = await db.query<Discount>(`SELECT * FROM discounts WHERE code = ?`, [
      discount_code.toUpperCase().trim(),
    ]);
    if (!row) throw ApiError.notFound('Discount code not found');
    discount = await applyDiscount(db, row, items, email);
    if (row.usage_limit !== null) {
      statements.push({
        sql: `UPDATE discounts SET usage_count = usage_count + 1 WHERE id = ? AND usage_count < usage_limit`,
        params: [row.id],
        mustChange: true,
      });
    }
  }

  const order = await orderStatements(db, {
    ...calculateTotals(items, discount?.amount_cents ?? 0, 0, gstRate),
    email,
    name: null,
    phone: null,
    address: null,
    shipping_method: null,
    items,
    currency: 'INR',
    channel: 'manual',
    discount,
    gift_card: null,
    payment: { gateway: 'none', gateway_order_id: null, payment_id: null, paid: true },
    reserved: false,
  });
  const { failed } = await db.batch([...statements, ...order.statements]);
  if (failed !== null && failed < items.length) throw ApiError.insufficientInventory(items[failed].sku);
  if (failed !== null) throw ApiError.invalidRequest('Discount usage limit reached');
  return c.json(await loadOrder(db, order.id), 200);
});

const createManualOrder = createRoute({
  method: 'post',
  path: '/manual',
  tags: ['Orders'],
  summary: 'Create an order for a customer',
  description:
    'For orders taken by phone, on WhatsApp or in a shop. With payment "link" no order exists yet: send the returned page to the customer, and the order appears when they pay. The link holds the stock for 3 days.',
  security: [{ bearerAuth: [] }],
  middleware: [adminOnly] as const,
  request: { body: { content: { 'application/json': { schema: CreateManualOrderBody } }, required: true } },
  responses: {
    200: {
      content: {
        'application/json': {
          schema: z.object({ order: OrderResponse.nullable(), checkout_url: z.string().nullable() }),
        },
      },
      description: 'The order, or the payment link',
    },
    400: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Invalid request' },
    404: { content: { 'application/json': { schema: ErrorResponse } }, description: 'SKU not found' },
    409: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Not enough stock' },
  },
});

const LINK_MINUTES = 3 * 24 * 60;

app.openapi(createManualOrder, async (c) => {
  const body = c.req.valid('json');
  const { customer, payment, in_store } = body;
  const db = getDb(c.var.db);
  await checkAllowance(db, 'staff');
  const settings = await getSettings(db, c.env.STORE_NAME);
  const items = await pickItems(db, body.items, settings.gst_rate_percent);
  const physical = items.every((i) => i.kind === 'physical');
  const goods = items.reduce(
    (sum, i) => sum + (i.kind === 'gift_card' ? 0 : i.unit_price_cents * i.qty),
    0
  );
  if (body.discount_cents > goods) {
    throw ApiError.invalidRequest('The discount is more than the items cost', { field: 'discount_cents' });
  }
  if (!physical && !customer.email && payment !== 'link') {
    throw ApiError.invalidRequest('Enter an email address to send the downloads or gift cards to', {
      field: 'customer.email',
    });
  }
  if (!physical && payment === 'unpaid') {
    throw ApiError.invalidRequest('Downloads and gift cards are sent at once, so they must be paid for first');
  }
  if (in_store && (payment === 'unpaid' || payment === 'link')) {
    throw ApiError.invalidRequest('Choose how the customer paid in the shop');
  }
  if (body.location_id) {
    const [place] = await db.query(`SELECT id FROM locations WHERE id = ?`, [body.location_id]);
    if (!place) throw ApiError.invalidRequest('That location does not exist', { field: 'location_id' });
  }
  const origin = publicOrigin(c);
  await rememberOrigin(db, origin);

  if (payment === 'link') {
    if (body.shipping_cents) throw ApiError.invalidRequest('The customer chooses the shipping on the payment page');
    const cartId = uuid();
    const { failed } = await db.batch([
      {
        sql: `INSERT INTO carts (id, customer_email, discount_code, discount_amount_cents, expires_at)
              VALUES (?, ?, ?, ?, ?)`,
        params: [
          cartId,
          customer.email,
          body.discount_cents ? 'Discount' : null,
          body.discount_cents,
          new Date(Date.now() + LINK_MINUTES * 60_000).toISOString(),
        ],
      },
      ...items.map((i) => ({
        sql: `INSERT INTO cart_items (id, cart_id, sku, title, qty, unit_price_cents) VALUES (?, ?, ?, ?, ?, ?)`,
        params: [uuid(), cartId, i.sku, i.title, i.qty, i.unit_price_cents],
      })),
    ]);
    if (failed !== null) throw new Error('The cart could not be saved');
    const store = storeAddress(c, settings.storefront.url);
    const session = await startCheckout(db, {
      cartId,
      successUrl: `${origin}/checkout/done`,
      cancelUrl: store || `${origin}/checkout/done?canceled=1`,
      collectShipping: true,
      channel: 'link',
      minutes: LINK_MINUTES,
    });
    return c.json({ order: null, checkout_url: `${origin}/checkout/${session.id}` }, 200);
  }

  const order = await orderStatements(db, {
    ...calculateTotals(items, body.discount_cents, body.shipping_cents, settings.gst_rate_percent),
    email: customer.email,
    name: customer.name || null,
    phone: customer.phone || null,
    address: customer.address
      ? { ...customer.address, line2: customer.address.line2 || null, country: 'IN' }
      : null,
    shipping_method: null,
    items,
    currency: 'INR',
    channel: in_store ? 'in_store' : 'manual',
    discount: body.discount_cents ? { id: null, code: 'Discount' } : null,
    gift_card: null,
    payment: { gateway: payment, gateway_order_id: null, payment_id: null, paid: payment !== 'unpaid' },
    buyer_gstin: customer.gstin,
    buyer_company: customer.company,
    note: body.note,
    reserved: false,
    delivered: in_store,
    location_id: body.location_id,
  });
  const { failed } = await db.batch([...stockChecks(items), ...order.statements]);
  if (failed !== null) throw ApiError.insufficientInventory(items[failed]?.sku ?? '');
  return c.json({ order: await announceOrder(c.var.db, c.executionCtx, order.id), checkout_url: null }, 200);
});

export { app as orders };
