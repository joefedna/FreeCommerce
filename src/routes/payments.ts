import { createRoute, z } from '@hono/zod-openapi';
import { getDb, type Database } from '../db';
import { authMiddleware, adminOnly } from '../middleware/auth';
import { ApiError, publicOrigin } from '../types';
import { createRouter } from '../lib/router';
import { ErrorResponse, OkResponse } from '../schemas';
import { webhookUrl } from '../lib/checkout';
import {
  getActiveGatewayId,
  getCredentials,
  removeCredentials,
  saveCredentials,
  setActiveGateway,
} from '../payments/config';
import { findGateway, listGateways } from '../payments/registry';
import { GatewayError, type AnyGateway, type Credentials } from '../payments/types';

// ============================================================
// PAYMENT GATEWAY SETUP (admin)
// ============================================================

const app = createRouter();
app.use('*', authMiddleware, adminOnly);

const Step = z.object({ title: z.string(), text: z.string(), url: z.string().optional() });

const GatewayResponse = z
  .object({
    id: z.string().openapi({ example: 'razorpay' }),
    name: z.string(),
    description: z.string(),
    docs_url: z.string(),
    manual: z.boolean().openapi({ description: 'True when staff check and approve each payment themselves' }),
    connected: z.boolean(),
    active: z.boolean(),
    mode: z.enum(['test', 'live']).nullable(),
    fields: z.array(
      z.object({
        key: z.string(),
        label: z.string(),
        help: z.string(),
        secret: z.boolean(),
        placeholder: z.string().optional(),
        generate: z.number().int().optional().openapi({ description: 'The store may make up this value, this many characters long' }),
        options: z.array(z.object({ value: z.string(), label: z.string() })).optional(),
        saved: z.boolean(),
        value: z.string().nullable().openapi({ description: 'Always null for secrets' }),
      })
    ),
    setup_steps: z.array(Step),
    webhook: z.object({
      url: z.string(),
      reachable: z.boolean().openapi({ description: 'False when the URL is not public https' }),
      required: z.boolean(),
      events: z.array(z.string()),
      steps: z.array(Step),
      last_received_at: z.string().nullable(),
    }).nullable(),
  })
  .openapi('PaymentGateway');

const GatewayParam = z.object({
  gateway: z.string().openapi({ param: { name: 'gateway', in: 'path' }, example: 'razorpay' }),
});

const errors = {
  400: {
    content: { 'application/json': { schema: ErrorResponse } },
    description: 'Invalid or rejected credentials',
  },
  404: {
    content: { 'application/json': { schema: ErrorResponse } },
    description: 'Unknown gateway',
  },
  409: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Conflict' },
};

async function describe(db: Database, gateway: AnyGateway, origin: string) {
  const credentials = await getCredentials(db, gateway.id);
  const [last] = await db.query<{ at: string | null }>(
    `SELECT MAX(processed_at) AS at FROM events WHERE gateway = ?`,
    [gateway.id]
  );
  const url = webhookUrl(origin, gateway.id);

  return {
    id: gateway.id,
    name: gateway.name,
    description: gateway.description,
    docs_url: gateway.docsUrl,
    manual: Boolean(gateway.manual),
    connected: credentials !== null,
    active: credentials !== null && (await getActiveGatewayId(db)) === gateway.id,
    mode: credentials && (gateway.manual ? ('live' as const) : gateway.mode(credentials)),
    fields: gateway.fields.map(({ pattern: _, ...field }) => ({
      ...field,
      saved: Boolean(credentials?.[field.key]),
      value: field.secret ? null : (credentials?.[field.key] ?? null),
    })),
    setup_steps: gateway.setupSteps,
    webhook: gateway.manual ? null : {
      url,
      reachable: url.startsWith('https://'),
      required: gateway.webhook.required,
      events: gateway.webhook.events,
      steps: gateway.webhook.steps,
      // SQLite's datetime() has no timezone marker.
      last_received_at: last.at ? `${last.at.replace(' ', 'T')}Z` : null,
    },
  };
}

function requireGateway(id: string): AnyGateway {
  const gateway = findGateway(id);
  if (!gateway) throw ApiError.notFound(`Unknown payment gateway: ${id}`);
  return gateway;
}

const list = createRoute({
  method: 'get',
  path: '/gateways',
  tags: ['Payments'],
  summary: 'List payment gateways',
  description: 'Every supported gateway, with its form fields, setup guide and current state',
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      content: { 'application/json': { schema: z.object({ items: z.array(GatewayResponse) }) } },
      description: 'Gateways',
    },
  },
});

app.openapi(list, async (c) => {
  const db = getDb(c.var.db);
  const origin = publicOrigin(c);
  return c.json(
    { items: await Promise.all(listGateways().map((g) => describe(db, g, origin))) },
    200
  );
});

const connect = createRoute({
  method: 'put',
  path: '/gateways/{gateway}',
  tags: ['Payments'],
  summary: 'Connect a gateway and make it active',
  description:
    'Checks the keys with the gateway, stores them, and uses this gateway for new payments. Leave out a secret to keep the saved one.',
  security: [{ bearerAuth: [] }],
  request: {
    params: GatewayParam,
    body: {
      content: {
        'application/json': {
          schema: z
            .object({ credentials: z.record(z.string().max(500)) })
            .openapi('ConnectGateway', {
              example: {
                credentials: {
                  key_id: 'rzp_test_...',
                  key_secret: '...',
                  webhook_secret: '...',
                },
              },
            }),
        },
      },
    },
  },
  responses: {
    200: {
      content: { 'application/json': { schema: GatewayResponse } },
      description: 'Connected gateway',
    },
    ...errors,
  },
});

app.openapi(connect, async (c) => {
  const db = getDb(c.var.db);
  const gateway = requireGateway(c.req.valid('param').gateway);
  const input = c.req.valid('json').credentials;
  const saved = await getCredentials(db, gateway.id);

  const credentials: Credentials = {};
  for (const field of gateway.fields) {
    const value = input[field.key]?.trim() || saved?.[field.key];
    if (!value) throw ApiError.invalidRequest(`${field.label} is required`, { field: field.key });
    const allowed = field.options
      ? field.options.some((o) => o.value === value)
      : !field.pattern || new RegExp(`^(?:${field.pattern})$`).test(value);
    if (!allowed) {
      throw ApiError.invalidRequest(`${field.label} does not look right. ${field.help}`, {
        field: field.key,
      });
    }
    credentials[field.key] = value;
  }

  try {
    if (!gateway.manual) await gateway.verifyCredentials(credentials);
  } catch (err) {
    if (!(err instanceof GatewayError)) throw err;
    throw ApiError.invalidRequest(
      err.rejected
        ? `${gateway.name} rejected these keys: ${err.message}`
        : `Could not check the keys: ${err.message}. Try again.`
    );
  }

  await saveCredentials(db, gateway.id, credentials);
  await setActiveGateway(db, gateway.id);
  return c.json(await describe(db, gateway, publicOrigin(c)), 200);
});

const activate = createRoute({
  method: 'post',
  path: '/gateways/{gateway}/activate',
  tags: ['Payments'],
  summary: 'Use a connected gateway for new payments',
  security: [{ bearerAuth: [] }],
  request: { params: GatewayParam },
  responses: {
    200: { content: { 'application/json': { schema: OkResponse } }, description: 'Activated' },
    ...errors,
  },
});

app.openapi(activate, async (c) => {
  const db = getDb(c.var.db);
  const gateway = requireGateway(c.req.valid('param').gateway);
  if (!(await getCredentials(db, gateway.id))) {
    throw ApiError.invalidRequest(`Connect ${gateway.name} first`);
  }
  await setActiveGateway(db, gateway.id);
  return c.json({ ok: true as const }, 200);
});

const disconnect = createRoute({
  method: 'delete',
  path: '/gateways/{gateway}',
  tags: ['Payments'],
  summary: 'Remove a gateway and its keys',
  description: 'Orders paid through this gateway cannot be refunded until it is connected again.',
  security: [{ bearerAuth: [] }],
  request: { params: GatewayParam },
  responses: {
    200: { content: { 'application/json': { schema: OkResponse } }, description: 'Removed' },
    ...errors,
  },
});

app.openapi(disconnect, async (c) => {
  const db = getDb(c.var.db);
  const gateway = requireGateway(c.req.valid('param').gateway);
  const [open] = await db.query(
    `SELECT a.id FROM payment_attempts a JOIN checkout_sessions s ON s.id = a.session_id
     WHERE a.gateway = ? AND a.status = 'created' AND s.status = 'open' LIMIT 1`,
    [gateway.id]
  );
  if (open) {
    throw ApiError.conflict(
      `Customers are paying with ${gateway.name} right now. Switch to another gateway, then remove this one in an hour.`
    );
  }
  await removeCredentials(db, gateway.id);
  return c.json({ ok: true as const }, 200);
});

export { app as payments };
