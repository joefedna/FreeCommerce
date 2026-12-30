import { Hono } from 'hono';
import { getDb } from '../db';
import { ApiError, uuid, type HonoEnv } from '../types';
import { getCourier } from '../couriers/shiprocket';
import { applyWebhook } from '../lib/checkout';
import { updateShipment } from '../lib/shipments';
import { getCredentials } from '../payments/config';
import { findGateway } from '../payments/registry';
import { safeEqual } from '../payments/util';

// ============================================================
// PAYMENT GATEWAY WEBHOOKS
// ============================================================

export const webhooks = new Hono<HonoEnv>();

// POST /v1/webhooks/payments/:gateway
webhooks.post('/payments/:gateway', async (c) => {
  const db = getDb(c.var.db);
  const gateway = findGateway(c.req.param('gateway'));
  const credentials = gateway && (await getCredentials(db, gateway.id));
  if (!gateway || gateway.manual || !credentials) throw ApiError.notFound('Payment gateway is not set up');

  // Signatures cover the exact bytes sent, so read the body before parsing.
  const rawBody = await c.req.text();
  const event = await gateway.parseWebhook(credentials, c.req.raw.headers, rawBody);
  if (!event) throw new ApiError('webhook_signature_invalid', 400, 'Invalid webhook signature');

  const eventId = event.eventId && `${gateway.id}:${event.eventId}`;
  if (eventId) {
    const [seen] = await db.query(`SELECT id FROM events WHERE gateway_event_id = ?`, [eventId]);
    if (seen) return c.json({ ok: true });
  }

  // If this throws, the gateway gets a 5xx and sends the event again.
  await applyWebhook(c.var.db, c.executionCtx, gateway.id, event);

  await db.run(
    `INSERT OR IGNORE INTO events (id, gateway, gateway_event_id, type, payload) VALUES (?, ?, ?, ?, ?)`,
    [uuid(), gateway.id, eventId, event.type, rawBody]
  );
  return c.json({ ok: true });
});

// POST /v1/webhooks/shipping (Shiprocket does not allow its own name in the address)
webhooks.post('/shipping', async (c) => {
  const db = getDb(c.var.db);
  const config = await getCourier(db);
  if (!config || !safeEqual(c.req.header('x-api-key') ?? '', config.webhook_key)) {
    throw ApiError.unauthorized('Wrong token');
  }
  const body = await c.req.json().catch(() => null);
  const awb = String(body?.awb ?? '');
  const [shipment] = awb
    ? await db.query<any>(`SELECT * FROM shipments WHERE awb = ?`, [awb])
    : [];
  // Parcels booked outside this store are not an error.
  if (shipment) await updateShipment(c.var.db, c.executionCtx, shipment, Number(body.shipment_status_id));
  return c.json({ ok: true });
});
