import { itemTitle } from '../lib/text';
import { Hono } from 'hono';
import { getDb, type Database } from '../db';
import { ApiError, uuid, now, publicOrigin, type HonoEnv } from '../types';
import { getSession, releaseSession, startCheckout } from '../lib/checkout';
import { getActiveGateway } from '../payments/config';

// ============================================================
// UCP - UNIVERSAL COMMERCE PROTOCOL
// ============================================================
//
// Full UCP implementation for agent-to-commerce interoperability.
// See: https://ucp.dev/specification/overview
//
// Capabilities implemented:
// - dev.ucp.shopping.checkout (checkout sessions)
// - dev.ucp.common.identity_linking (OAuth 2.0)
// - dev.ucp.shopping.order (order webhooks)
//
// ============================================================

const UCP_VERSION = '2026-01-11';

export const ucp = new Hono<HonoEnv>();

// ============================================================
// TYPES
// ============================================================

interface UCPCapability {
  name: string;
  version: string;
  spec: string;
  schema: string;
  extends?: string;
  config?: Record<string, unknown>;
}

interface UCPCheckoutSession {
  id: string;
  status: 'incomplete' | 'requires_escalation' | 'ready_for_complete' | 'complete_in_progress' | 'completed' | 'canceled';
  currency: string;
  line_items: UCPLineItem[];
  buyer?: UCPBuyer;
  totals: UCPTotal[];
  messages: UCPMessage[];
  links: UCPLink[];
  payment: UCPPaymentResponse;
  continue_url?: string;
  expires_at?: string;
  order?: UCPOrderConfirmation;
}

interface UCPLineItem {
  id: string;
  item: { id: string; title?: string; description?: string; image_url?: string };
  quantity: number;
  unit_price: { amount: number; currency: string };
  total_price: { amount: number; currency: string };
}

interface UCPBuyer {
  first_name?: string;
  last_name?: string;
  full_name?: string;
  email?: string;
  phone_number?: string;
}

interface UCPTotal {
  type: 'subtotal' | 'tax' | 'shipping' | 'discount' | 'grand_total';
  amount: number;
  currency: string;
  label?: string;
}

interface UCPMessage {
  type: 'error' | 'warning' | 'info';
  code: string;
  content: string;
  severity?: 'recoverable' | 'requires_buyer_input' | 'requires_buyer_review';
}

interface UCPLink {
  rel: string;
  href: string;
  title?: string;
}

interface UCPPaymentResponse {
  handlers: UCPPaymentHandler[];
  instruments?: UCPPaymentInstrument[];
}

interface UCPPaymentHandler {
  id: string;
  name: string;
  version: string;
  spec: string;
  config_schema?: string;
  instrument_schemas: string[];
  config?: Record<string, unknown>;
}

interface UCPPaymentInstrument {
  handler_id: string;
  type: string;
  details?: Record<string, unknown>;
}

interface UCPOrderConfirmation {
  id: string;
  number: string;
  permalink_url?: string;
}

// ============================================================
// HELPERS
// ============================================================

function ucpEnvelope(capabilities: { name: string; version: string }[]) {
  return {
    version: UCP_VERSION,
    capabilities,
  };
}

function activeCapabilities(): { name: string; version: string }[] {
  return [
    { name: 'dev.ucp.shopping.checkout', version: UCP_VERSION },
    { name: 'dev.ucp.common.identity_linking', version: UCP_VERSION },
    { name: 'dev.ucp.shopping.order', version: UCP_VERSION },
  ];
}

function parseUCPAgentHeader(header: string | null): { profile?: string } {
  if (!header) return {};
  const match = header.match(/profile="([^"]+)"/);
  return { profile: match?.[1] };
}

/** The active gateway, described as a UCP redirect handler. */
async function getPaymentHandlers(db: Database): Promise<UCPPaymentHandler[]> {
  const active = await getActiveGateway(db);
  if (!active) return [];
  return [
    {
      id: `${active.gateway.id}_checkout`,
      name: `com.${active.gateway.id}.checkout`,
      version: UCP_VERSION,
      spec: active.gateway.docsUrl,
      instrument_schemas: ['https://ucp.dev/schemas/shopping/types/card_payment_instrument.json'],
      config: {
        type: 'REDIRECT',
        description: `Secure checkout via ${active.gateway.name}`,
      },
    },
  ];
}

/** Prices are stored in rupees, so another currency would charge the wrong amount. */
function requireInr(currency: unknown): string {
  if (String(currency).toUpperCase() !== 'INR') {
    throw ApiError.invalidRequest('This store only sells in INR');
  }
  return 'INR';
}

// ============================================================
// /.well-known/ucp - UCP PROFILE ENDPOINT
// ============================================================

ucp.get('/.well-known/ucp', async (c) => {
  const baseUrl = publicOrigin(c);
  const db = getDb(c.var.db);
  const paymentHandlers = await getPaymentHandlers(db);
  
  const profile = {
    ucp: {
      version: UCP_VERSION,
      services: {
        'dev.ucp.shopping': {
          version: UCP_VERSION,
          spec: 'https://ucp.dev/specification/checkout',
          rest: {
            schema: 'https://ucp.dev/services/shopping/rest.openapi.json',
            endpoint: `${baseUrl}/ucp/v1`,
          },
        },
        'dev.ucp.common': {
          version: UCP_VERSION,
          spec: 'https://ucp.dev/specification/identity-linking',
          rest: {
            schema: 'https://ucp.dev/services/common/rest.openapi.json',
            endpoint: baseUrl,
          },
        },
      },
      capabilities: [
        {
          name: 'dev.ucp.shopping.checkout',
          version: UCP_VERSION,
          spec: 'https://ucp.dev/specification/checkout',
          schema: 'https://ucp.dev/schemas/shopping/checkout.json',
        },
        {
          name: 'dev.ucp.common.identity_linking',
          version: UCP_VERSION,
          spec: 'https://ucp.dev/specification/identity-linking',
          schema: 'https://ucp.dev/schemas/common/identity_linking.json',
        },
        {
          name: 'dev.ucp.shopping.order',
          version: UCP_VERSION,
          spec: 'https://ucp.dev/specification/order',
          schema: 'https://ucp.dev/schemas/shopping/order.json',
        },
      ] as UCPCapability[],
    },
    payment: {
      handlers: paymentHandlers,
    },
    // Signing keys would be added here for webhook verification
    // signing_keys: []
  };
  
  return c.json(profile);
});

// ============================================================
// UCP CHECKOUT CAPABILITY - REST BINDING
// ============================================================

// POST /ucp/v1/checkout-sessions - Create Checkout
ucp.post('/ucp/v1/checkout-sessions', async (c) => {
  const ucpAgent = parseUCPAgentHeader(c.req.header('UCP-Agent') || null);
  const body = await c.req.json();
  const { line_items, buyer, currency, payment } = body;
  
  if (!line_items || !Array.isArray(line_items) || line_items.length === 0) {
    throw ApiError.invalidRequest('line_items is required and must not be empty');
  }
  if (!currency) {
    throw ApiError.invalidRequest('currency is required');
  }
  requireInr(currency);
  
  const db = getDb(c.var.db);
  const baseUrl = publicOrigin(c);
  
  // Resolve line items from catalog
  const resolvedItems: UCPLineItem[] = [];
  const messages: UCPMessage[] = [];
  let subtotal = 0;
  
  for (const item of line_items) {
    const itemId = item.item?.id;
    const quantity = item.quantity ?? 1;
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw ApiError.invalidRequest('quantity must be a whole number of 1 or more');
    }
    
    if (!itemId) {
      messages.push({
        type: 'error',
        code: 'invalid_item',
        content: 'Line item missing item.id',
        severity: 'recoverable',
      });
      continue;
    }
    
    // Look up variant by ID or SKU
    const [variant] = await db.query<any>(
      `SELECT v.*, p.title as product_title, p.description as product_description
       FROM variants v
       JOIN products p ON v.product_id = p.id
       WHERE (v.id = ? OR v.sku = ?) AND v.status = 'active' AND p.status = 'active'`,
      [itemId, itemId]
    );
    
    if (!variant) {
      messages.push({
        type: 'error',
        code: 'item_not_found',
        content: `Item ${itemId} not found`,
        severity: 'recoverable',
      });
      continue;
    }
    
    // Check inventory
    const [inv] = await db.query<any>(
      `SELECT on_hand, reserved, sell_when_empty FROM inventory WHERE sku = ?`,
      [variant.sku]
    );
    const available = inv?.sell_when_empty ? Infinity : inv ? inv.on_hand - inv.reserved : 0;
    
    if (available < quantity) {
      messages.push({
        type: 'error',
        code: 'insufficient_inventory',
        content: `Only ${available} of ${variant.sku} available`,
        severity: 'recoverable',
      });
    }
    
    const unitPrice = variant.price_cents;
    const totalPrice = unitPrice * quantity;
    subtotal += totalPrice;
    
    resolvedItems.push({
      id: uuid(),
      item: {
        id: variant.sku,
        title: itemTitle(variant.product_title, variant.title),
        description: variant.product_description,
        image_url: variant.image_url,
      },
      quantity,
      unit_price: { amount: unitPrice, currency: currency.toUpperCase() },
      total_price: { amount: totalPrice, currency: currency.toUpperCase() },
    });
  }
  
  // Create checkout session in DB
  const sessionId = uuid();
  const expiresAt = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString(); // 6 hours
  
  const hasErrors = messages.some(m => m.type === 'error');
  const hasBuyerRequiredErrors = messages.some(m => m.severity === 'requires_buyer_input' || m.severity === 'requires_buyer_review');
  
  let status: UCPCheckoutSession['status'] = 'incomplete';
  if (!hasErrors && resolvedItems.length > 0) {
    // Check if we have enough info to be ready
    status = 'ready_for_complete';
  }
  if (hasBuyerRequiredErrors) {
    status = 'requires_escalation';
  }
  
  // Store session
  await db.run(
    `INSERT INTO ucp_checkout_sessions (id, status, currency, line_items, buyer, totals, messages, expires_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      sessionId,
      status,
      currency.toUpperCase(),
      JSON.stringify(resolvedItems),
      JSON.stringify(buyer || null),
      JSON.stringify([
        { type: 'subtotal', amount: subtotal, currency: currency.toUpperCase() },
        { type: 'grand_total', amount: subtotal, currency: currency.toUpperCase() },
      ]),
      JSON.stringify(messages),
      expiresAt,
      now(),
      now(),
    ]
  );
  
  const paymentHandlers = await getPaymentHandlers(db);
  
  const response: UCPCheckoutSession & { ucp: ReturnType<typeof ucpEnvelope> } = {
    ucp: ucpEnvelope(activeCapabilities()),
    id: sessionId,
    status,
    currency: currency.toUpperCase(),
    line_items: resolvedItems,
    buyer: buyer || undefined,
    totals: [
      { type: 'subtotal', amount: subtotal, currency: currency.toUpperCase() },
      { type: 'grand_total', amount: subtotal, currency: currency.toUpperCase() },
    ],
    messages,
    links: [
      { rel: 'privacy_policy', href: `${baseUrl}/privacy`, title: 'Privacy Policy' },
      { rel: 'terms_of_service', href: `${baseUrl}/terms`, title: 'Terms of Service' },
    ],
    payment: { handlers: paymentHandlers },
    expires_at: expiresAt,
  };
  
  return c.json(response, 201);
});

// GET /ucp/v1/checkout-sessions/:id - Get Checkout
ucp.get('/ucp/v1/checkout-sessions/:id', async (c) => {
  const sessionId = c.req.param('id');
  const db = getDb(c.var.db);
  const baseUrl = publicOrigin(c);
  
  const [session] = await db.query<any>(
    `SELECT * FROM ucp_checkout_sessions WHERE id = ?`,
    [sessionId]
  );
  
  if (!session) {
    throw ApiError.notFound('Checkout session not found');
  }
  
  // Check expiration
  if (session.status !== 'completed' && !session.checkout_session_id && session.expires_at && new Date(session.expires_at) < new Date()) {
    await db.run(`UPDATE ucp_checkout_sessions SET status = 'canceled' WHERE id = ?`, [sessionId]);
    session.status = 'canceled';
  }
  
  const paymentHandlers = await getPaymentHandlers(db);
  
  const response = {
    ucp: ucpEnvelope(activeCapabilities()),
    id: session.id,
    status: session.status,
    currency: session.currency,
    line_items: JSON.parse(session.line_items || '[]'),
    buyer: JSON.parse(session.buyer || 'null') || undefined,
    totals: JSON.parse(session.totals || '[]'),
    messages: JSON.parse(session.messages || '[]'),
    links: [
      { rel: 'privacy_policy', href: `${baseUrl}/privacy`, title: 'Privacy Policy' },
      { rel: 'terms_of_service', href: `${baseUrl}/terms`, title: 'Terms of Service' },
    ],
    payment: {
      handlers: paymentHandlers,
      instruments: JSON.parse(session.payment_instruments || 'null') || undefined,
    },
    continue_url: session.status === 'requires_escalation' ? `${publicOrigin(c)}/checkout/${session.checkout_session_id}` : undefined,
    expires_at: session.expires_at,
    order: session.order_id ? {
      id: session.order_id,
      number: session.order_number,
      permalink_url: `${baseUrl}/orders/${session.order_id}`,
    } : undefined,
  };
  
  return c.json(response);
});

// PUT /ucp/v1/checkout-sessions/:id - Update Checkout (full replacement)
ucp.put('/ucp/v1/checkout-sessions/:id', async (c) => {
  const sessionId = c.req.param('id');
  const body = await c.req.json();
  const db = getDb(c.var.db);
  const baseUrl = publicOrigin(c);
  
  const [session] = await db.query<any>(
    `SELECT * FROM ucp_checkout_sessions WHERE id = ?`,
    [sessionId]
  );
  
  if (!session) {
    throw ApiError.notFound('Checkout session not found');
  }
  
  if (['completed', 'canceled', 'requires_escalation'].includes(session.status)) {
    throw ApiError.invalidRequest(`Cannot update ${session.status} checkout session`);
  }
  
  const { line_items, buyer, currency, payment } = body;
  if (currency) requireInr(currency);
  
  // Re-resolve line items
  const resolvedItems: UCPLineItem[] = [];
  const messages: UCPMessage[] = [];
  let subtotal = 0;
  
  for (const item of line_items || []) {
    const itemId = item.item?.id;
    const quantity = item.quantity ?? 1;
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw ApiError.invalidRequest('quantity must be a whole number of 1 or more');
    }
    
    if (!itemId) continue;
    
    const [variant] = await db.query<any>(
      `SELECT v.*, p.title as product_title, p.description as product_description
       FROM variants v
       JOIN products p ON v.product_id = p.id
       WHERE (v.id = ? OR v.sku = ?) AND v.status = 'active' AND p.status = 'active'`,
      [itemId, itemId]
    );
    
    if (!variant) {
      messages.push({
        type: 'error',
        code: 'item_not_found',
        content: `Item ${itemId} not found`,
        severity: 'recoverable',
      });
      continue;
    }
    
    const unitPrice = variant.price_cents;
    const totalPrice = unitPrice * quantity;
    subtotal += totalPrice;
    
    resolvedItems.push({
      id: item.id || uuid(),
      item: {
        id: variant.sku,
        title: itemTitle(variant.product_title, variant.title),
        description: variant.product_description,
        image_url: variant.image_url,
      },
      quantity,
      unit_price: { amount: unitPrice, currency: (currency || session.currency).toUpperCase() },
      total_price: { amount: totalPrice, currency: (currency || session.currency).toUpperCase() },
    });
  }
  
  const hasErrors = messages.some(m => m.type === 'error');
  let status: UCPCheckoutSession['status'] = 'incomplete';
  if (!hasErrors && resolvedItems.length > 0) {
    status = 'ready_for_complete';
  }
  
  const totals = [
    { type: 'subtotal', amount: subtotal, currency: (currency || session.currency).toUpperCase() },
    { type: 'grand_total', amount: subtotal, currency: (currency || session.currency).toUpperCase() },
  ];
  
  await db.run(
    `UPDATE ucp_checkout_sessions 
     SET status = ?, currency = ?, line_items = ?, buyer = ?, totals = ?, messages = ?, updated_at = ?
     WHERE id = ?`,
    [
      status,
      (currency || session.currency).toUpperCase(),
      JSON.stringify(resolvedItems),
      JSON.stringify(buyer || null),
      JSON.stringify(totals),
      JSON.stringify(messages),
      now(),
      sessionId,
    ]
  );
  
  const paymentHandlers = await getPaymentHandlers(db);
  
  return c.json({
    ucp: ucpEnvelope(activeCapabilities()),
    id: sessionId,
    status,
    currency: (currency || session.currency).toUpperCase(),
    line_items: resolvedItems,
    buyer: buyer || undefined,
    totals,
    messages,
    links: [
      { rel: 'privacy_policy', href: `${baseUrl}/privacy`, title: 'Privacy Policy' },
      { rel: 'terms_of_service', href: `${baseUrl}/terms`, title: 'Terms of Service' },
    ],
    payment: { handlers: paymentHandlers },
    expires_at: session.expires_at,
  });
});

// POST /ucp/v1/checkout-sessions/:id/complete - Complete Checkout
ucp.post('/ucp/v1/checkout-sessions/:id/complete', async (c) => {
  const sessionId = c.req.param('id');
  const body = await c.req.json();
  const { payment_data } = body;
  
  const db = getDb(c.var.db);
  const baseUrl = publicOrigin(c);
  
  const [session] = await db.query<any>(
    `SELECT * FROM ucp_checkout_sessions WHERE id = ?`,
    [sessionId]
  );
  
  if (!session) {
    throw ApiError.notFound('Checkout session not found');
  }
  
  if (session.status === 'completed') {
    throw ApiError.invalidRequest('Checkout already completed');
  }
  if (session.status === 'canceled') {
    throw ApiError.invalidRequest('Checkout was canceled');
  }
  if (session.status !== 'ready_for_complete') {
    throw ApiError.invalidRequest(`Cannot complete checkout in ${session.status} state`);
  }
  
  const paymentHandlers = await getPaymentHandlers(db);
  if (!paymentHandlers.some((h) => h.id === payment_data?.handler_id)) {
    throw ApiError.invalidRequest('No valid payment handler specified');
  }
  const successUrl = payment_data.success_url || `${baseUrl}/ucp/v1/checkout-sessions/${sessionId}`;
  const cancelUrl = payment_data.cancel_url || `${baseUrl}/ucp/v1/checkout-sessions/${sessionId}`;
  for (const url of [successUrl, cancelUrl]) {
    if (!/^https?:\/\//i.test(url) || !URL.canParse(url)) {
      throw ApiError.invalidRequest('success_url and cancel_url must be http or https URLs');
    }
  }
  
  // Only one request may turn this session into a checkout
  const claimed = await db.run(
    `UPDATE ucp_checkout_sessions SET status = 'complete_in_progress', updated_at = ? WHERE id = ? AND status = 'ready_for_complete'`,
    [now(), sessionId]
  );
  if (claimed.changes === 0) throw ApiError.conflict('Checkout is already being completed');
  
  const lineItems: UCPLineItem[] = JSON.parse(session.line_items || '[]');
  const buyer: UCPBuyer | null = JSON.parse(session.buyer || 'null');
  
  // From here a UCP purchase is an ordinary cart, paid on the hosted checkout page.
  // If the agent gave no email, that page asks for it.
  const cartId = uuid();
  let checkout: { id: string };
  try {
    await db.batch([
      {
        sql: `INSERT INTO carts (id, customer_email, expires_at) VALUES (?, ?, ?)`,
        params: [cartId, (buyer?.email || '').trim().toLowerCase(), new Date(Date.now() + 30 * 60 * 1000).toISOString()],
      },
      ...lineItems.map((item) => ({
        sql: `INSERT INTO cart_items (id, cart_id, sku, title, qty, unit_price_cents) VALUES (?, ?, ?, ?, ?, ?)`,
        params: [uuid(), cartId, item.item.id, item.item.title || item.item.id, item.quantity, item.unit_price.amount],
      })),
    ]);
    checkout = await startCheckout(db, {
      cartId,
      successUrl,
      cancelUrl,
      collectShipping: true,
      ucpSessionId: sessionId,
    });
  } catch (err) {
    await db.run(`UPDATE ucp_checkout_sessions SET status = 'ready_for_complete', updated_at = ? WHERE id = ?`, [
      now(),
      sessionId,
    ]);
    throw err;
  }
  
  await db.run(
    `UPDATE ucp_checkout_sessions SET status = 'requires_escalation', checkout_session_id = ?, updated_at = ? WHERE id = ?`,
    [checkout.id, now(), sessionId]
  );
  
  return c.json({
    ucp: ucpEnvelope(activeCapabilities()),
    id: sessionId,
    status: 'requires_escalation' as const,
    currency: session.currency,
    line_items: lineItems,
    buyer: buyer || undefined,
    totals: JSON.parse(session.totals || '[]'),
    messages: [{
      type: 'info' as const,
      code: 'payment_required',
      content: 'Open continue_url to enter the delivery address and pay',
    }],
    links: [
      { rel: 'privacy_policy', href: `${baseUrl}/privacy`, title: 'Privacy Policy' },
      { rel: 'terms_of_service', href: `${baseUrl}/terms`, title: 'Terms of Service' },
    ],
    payment: { handlers: paymentHandlers },
    continue_url: `${publicOrigin(c)}/checkout/${checkout.id}`,
    expires_at: session.expires_at,
  });
});

// DELETE /ucp/v1/checkout-sessions/:id - Cancel Checkout
ucp.delete('/ucp/v1/checkout-sessions/:id', async (c) => {
  const sessionId = c.req.param('id');
  const db = getDb(c.var.db);
  const baseUrl = publicOrigin(c);
  
  const [session] = await db.query<any>(
    `SELECT * FROM ucp_checkout_sessions WHERE id = ?`,
    [sessionId]
  );
  
  if (!session) {
    throw ApiError.notFound('Checkout session not found');
  }
  
  if (session.status === 'completed') {
    throw ApiError.invalidRequest('Cannot cancel completed checkout');
  }
  
  // Give back stock, unless the customer may already be paying.
  if (session.checkout_session_id) {
    const [attempt] = await db.query(
      `SELECT id FROM payment_attempts WHERE session_id = ? AND status = 'created' LIMIT 1`,
      [session.checkout_session_id]
    );
    if (attempt) throw ApiError.conflict('The customer has started paying');
    await releaseSession(db, await getSession(db, session.checkout_session_id), 'canceled');
  }
  
  await db.run(
    `UPDATE ucp_checkout_sessions SET status = 'canceled', updated_at = ? WHERE id = ?`,
    [now(), sessionId]
  );
  
  return c.json({
    ucp: ucpEnvelope(activeCapabilities()),
    id: sessionId,
    status: 'canceled' as const,
    currency: session.currency,
    line_items: JSON.parse(session.line_items || '[]'),
    buyer: JSON.parse(session.buyer || 'null') || undefined,
    totals: JSON.parse(session.totals || '[]'),
    messages: [{
      type: 'info' as const,
      code: 'checkout_canceled',
      content: 'Checkout session has been canceled',
    }],
    links: [
      { rel: 'privacy_policy', href: `${baseUrl}/privacy`, title: 'Privacy Policy' },
      { rel: 'terms_of_service', href: `${baseUrl}/terms`, title: 'Terms of Service' },
    ],
    payment: { handlers: [] },
  });
});
