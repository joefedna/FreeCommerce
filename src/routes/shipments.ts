import { createRoute, z } from '@hono/zod-openapi';
import {
  assignCourier,
  cancelOrder,
  courierOptions,
  createLabel,
  createOrder,
  getCourier,
  requestPickup,
  trackingUrl,
} from '../couriers/shiprocket';
import { getDb, type Database } from '../db';
import { authMiddleware, adminOnly } from '../middleware/auth';
import { changeOrder } from '../lib/order-status';
import { formatShipment, loadOrder, type FullOrder } from '../lib/orders';
import { createRouter, jsonBody, jsonOk, pathParam, secured } from '../lib/router';
import { getSettings } from '../lib/settings';
import { ApiError, now, uuid } from '../types';

const app = createRouter();
app.use('*', authMiddleware, adminOnly);
const meta = { tags: ['Shipments'], security: secured };

async function courier(db: Database) {
  const config = await getCourier(db);
  if (!config) throw ApiError.invalidRequest('Connect Shiprocket on the Shipping page first');
  return config;
}

function checkOrder(order: FullOrder) {
  if (!['pending', 'paid', 'processing', 'shipped'].includes(order.status)) {
    throw ApiError.invalidRequest(`This order is ${order.status}, so there is nothing to send`);
  }
  if (!order.shipping.address) throw ApiError.invalidRequest('This order has no delivery address');
  if (!order.items.some((i) => i.kind === 'physical')) {
    throw ApiError.invalidRequest('Nothing in this order needs delivery');
  }
  return order.shipping.address as { line1: string; line2: string | null; city: string; state: string; postal_code: string };
}

const isCod = (order: FullOrder) => order.payment?.gateway === 'cod' && !order.payment.paid;

/** The catalog weight of an order, to start the form with. */
async function weightOf(db: Database, orderId: string): Promise<number> {
  const [row] = await db.query<{ weight: number }>(
    `SELECT COALESCE(SUM(i.qty * v.weight_g), 0) AS weight FROM order_items i JOIN variants v ON v.sku = i.sku
     WHERE i.order_id = ? AND i.kind = 'physical'`,
    [orderId]
  );
  return row.weight;
}

const Grams = z.coerce.number().int().min(1).max(50_000);

app.openapi(
  createRoute({
    ...meta,
    method: 'get',
    path: '/options',
    summary: 'Compare couriers for an order',
    request: {
      query: z.object({
        order_id: z.string().openapi({ param: { name: 'order_id', in: 'query' } }),
        weight_g: Grams.optional().openapi({ param: { name: 'weight_g', in: 'query' }, type: 'integer' }),
      }),
    },
    responses: jsonOk('Couriers, cheapest first'),
  }),
  async (c) => {
    const { order_id, weight_g } = c.req.valid('query');
    const db = getDb(c.var.db);
    const config = await courier(db);
    const order = await loadOrder(db, order_id);
    const address = checkOrder(order);
    const weight = weight_g ?? Math.max(await weightOf(db, order_id), 500);
    const items = await courierOptions(db, config, {
      pin: address.postal_code,
      weight_g: weight,
      cod: isCod(order),
    });
    return c.json({ weight_g: weight, cod: isCod(order), items }, 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'post',
    path: '/',
    summary: 'Book a courier',
    description:
      'Creates the parcel at Shiprocket, gets a tracking number and asks for a pickup. This is a real booking that Shiprocket charges for.',
    request: {
      body: jsonBody(
        z.object({
          order_id: z.string(),
          courier_id: z.number().int(),
          weight_g: Grams,
          length_cm: z.number().min(0.5).max(300).optional(),
          breadth_cm: z.number().min(0.5).max(300).optional(),
          height_cm: z.number().min(0.5).max(300).optional(),
        })
      ),
    },
    responses: jsonOk('The order, with its shipment'),
  }),
  async (c) => {
    const body = c.req.valid('json');
    const db = getDb(c.var.db);
    const config = await courier(db);
    const order = await loadOrder(db, body.order_id);
    const address = checkOrder(order);
    const rows = await db.query<any>(`SELECT * FROM shipments WHERE order_id = ? ORDER BY created_at DESC`, [order.id]);
    if (rows.some((r) => r.awb && r.status !== 'canceled')) {
      throw ApiError.conflict('A courier is already booked for this order');
    }

    // A parcel whose booking stopped half way is finished, not made twice.
    let shipment = rows.find((r) => r.status === 'created');
    if (!shipment) {
      const rupees = (paise: number) => Math.round(paise) / 100;
      const [first, ...rest] = (order.shipping.name || 'Customer').split(' ');
      const { gst_rate_percent } = await getSettings(db);
      const details = await db.query<any>(
        `SELECT sku, hsn_code, gst_rate_percent FROM order_items WHERE order_id = ?`,
        [order.id]
      );
      const created = await createOrder(db, config, {
        // Shiprocket never accepts the number of a canceled parcel again.
        order_id: rows.length ? `${order.number}-${rows.length + 1}` : order.number,
        order_date: new Date(Date.parse(order.created_at) + 330 * 60_000).toISOString().slice(0, 16).replace('T', ' '),
        billing_customer_name: first,
        billing_last_name: rest.join(' '),
        billing_address: address.line1,
        billing_address_2: address.line2 ?? '',
        billing_city: address.city.slice(0, 30),
        billing_pincode: address.postal_code,
        billing_state: address.state,
        billing_country: 'India',
        billing_email: order.customer_email,
        billing_phone: (order.shipping.phone ?? '').replace(/\D/g, '').slice(-10),
        shipping_is_billing: true,
        order_items: order.items
          .filter((i) => i.kind === 'physical')
          .map((i) => {
            const own = details.find((d) => d.sku === i.sku);
            return {
              name: i.title,
              sku: i.sku.slice(0, 50),
              units: i.qty,
              selling_price: rupees(i.unit_price_cents),
              tax: own?.gst_rate_percent ?? gst_rate_percent,
              hsn: String(own?.hsn_code ?? ''),
            };
          }),
        payment_method: isCod(order) ? 'COD' : 'Prepaid',
        // For cash on delivery this is what the courier collects.
        sub_total: rupees(isCod(order) ? order.amounts.payable_cents : order.amounts.total_cents),
        ...(order.buyer && { customer_gstin: order.buyer.gstin }),
        length: body.length_cm ?? config.length_cm,
        breadth: body.breadth_cm ?? config.breadth_cm,
        height: body.height_cm ?? config.height_cm,
        weight: body.weight_g / 1000,
      });
      shipment = { id: uuid(), provider_shipment_id: created.shipmentId };
      await db.run(
        `INSERT INTO shipments (id, order_id, provider, provider_order_id, provider_shipment_id, status, created_at)
         VALUES (?, ?, 'shiprocket', ?, ?, 'created', ?)`,
        [shipment.id, order.id, created.orderId, created.shipmentId, now()]
      );
    }

    const { awb, courier: name } = await assignCourier(db, config, shipment.provider_shipment_id, body.courier_id);
    await db.run(`UPDATE shipments SET awb = ?, courier = ?, status = 'booked' WHERE id = ?`, [awb, name, shipment.id]);

    // The parcel is booked now. A problem with the pickup or label must not look like a failed booking.
    const warnings: string[] = [];
    await requestPickup(db, config, shipment.provider_shipment_id).catch((err: Error) => {
      if (!/already/i.test(err.message)) warnings.push(`The pickup was not scheduled. ${err.message}`);
    });
    const label = await createLabel(db, config, shipment.provider_shipment_id).catch(() => null);
    if (label) await db.run(`UPDATE shipments SET label_url = ? WHERE id = ?`, [label, shipment.id]);
    else warnings.push('The label is not ready yet. Try again in a minute.');

    const updated = await changeOrder(c.var.db, c.executionCtx, order.id, {
      tracking_courier: name,
      tracking_number: awb,
      tracking_url: trackingUrl(awb),
    });
    return c.json({ order: updated, warnings }, 200);
  }
);

async function find(db: Database, id: string) {
  const [shipment] = await db.query<any>(`SELECT * FROM shipments WHERE id = ?`, [id]);
  if (!shipment) throw ApiError.notFound('Shipment not found');
  return shipment;
}

app.openapi(
  createRoute({
    ...meta,
    method: 'post',
    path: '/{id}/label',
    summary: 'Get the shipping label',
    request: { params: pathParam('id') },
    responses: jsonOk('Shipment'),
  }),
  async (c) => {
    const db = getDb(c.var.db);
    const shipment = await find(db, c.req.valid('param').id);
    const label = await createLabel(db, await courier(db), shipment.provider_shipment_id);
    if (!label) throw new ApiError('courier_error', 502, 'Shiprocket has not made the label yet. Try again in a minute.');
    await db.run(`UPDATE shipments SET label_url = ? WHERE id = ?`, [label, shipment.id]);
    return c.json(formatShipment({ ...shipment, label_url: label }), 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'post',
    path: '/{id}/cancel',
    summary: 'Cancel a booking before pickup',
    request: { params: pathParam('id') },
    responses: jsonOk('The order'),
  }),
  async (c) => {
    const db = getDb(c.var.db);
    const shipment = await find(db, c.req.valid('param').id);
    if (!['created', 'booked'].includes(shipment.status)) {
      throw ApiError.invalidRequest('The courier already has this parcel, so it cannot be canceled');
    }
    await cancelOrder(db, await courier(db), shipment.provider_order_id);
    await db.run(`UPDATE shipments SET status = 'canceled' WHERE id = ?`, [shipment.id]);
    return c.json(
      await changeOrder(c.var.db, c.executionCtx, shipment.order_id, {
        tracking_courier: null,
        tracking_number: null,
        tracking_url: null,
      }),
      200
    );
  }
);

export { app as shipments };
