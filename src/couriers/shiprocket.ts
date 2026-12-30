import type { Database } from '../db';
import { readConfig, writeConfig } from '../lib/settings';
import { ApiError } from '../types';

// https://apidocs.shiprocket.in. There is no test mode, so every booking is real.

const BASE = 'https://apiv2.shiprocket.in/v1/external';
export const COURIER_KEY = 'courier.shiprocket';

export type CourierConfig = {
  email: string;
  password: string;
  pickup_location: string;
  pickup_pin: string;
  length_cm: number;
  breadth_cm: number;
  height_cm: number;
  webhook_key: string;
  token: string;
  token_at: number;
};

export async function getCourier(db: Database): Promise<CourierConfig | null> {
  const value = await readConfig(db, COURIER_KEY);
  return value ? JSON.parse(value) : null;
}

const reasonOf = (body: any): string | undefined => {
  const field = body?.errors && Object.values(body.errors as Record<string, string[]>)[0];
  return (Array.isArray(field) ? field[0] : undefined) || body?.message;
};

async function send(path: string, token: string | null, init: { method?: string; body?: unknown } = {}) {
  let res: Response;
  try {
    res = await fetch(BASE + path, {
      method: init.method ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new ApiError('courier_error', 502, 'Could not reach Shiprocket. Try again.');
  }
  const body: any = await res.json().catch(() => null);
  return { status: res.status, ok: res.ok, body };
}

export async function login(email: string, password: string): Promise<string> {
  const { body } = await send('/auth/login', null, { method: 'POST', body: { email, password } });
  if (!body?.token) {
    throw ApiError.invalidRequest(
      'Shiprocket did not accept that email and password. Use the API user from Settings > API, not your own login.'
    );
  }
  return body.token;
}

/** Tokens last 10 days, so a rejected one is replaced once. */
async function request(db: Database, config: CourierConfig, path: string, init?: { method?: string; body?: unknown }) {
  let { token } = config;
  if (Date.now() - config.token_at > 9 * 86_400_000) token = '';
  let result = token ? await send(path, token, init) : null;
  if (!result || result.status === 401) {
    token = await login(config.email, config.password);
    config.token = token;
    config.token_at = Date.now();
    await writeConfig(db, COURIER_KEY, JSON.stringify(config));
    result = await send(path, token, init);
  }
  if (!result.ok) {
    throw new ApiError('courier_error', 502, `Shiprocket: ${reasonOf(result.body) ?? `HTTP ${result.status}`}`);
  }
  return result.body;
}

export async function pickupLocations(token: string): Promise<{ name: string; pin: string }[]> {
  const { body } = await send('/settings/company/pickup', token);
  return (body?.data?.shipping_address ?? []).map((a: any) => ({
    name: String(a.pickup_location),
    pin: String(a.pin_code),
  }));
}

export type CourierOption = { id: number; name: string; price_cents: number; days: string | null };

export async function courierOptions(
  db: Database,
  config: CourierConfig,
  parcel: { pin: string; weight_g: number; cod: boolean }
): Promise<CourierOption[]> {
  const query = new URLSearchParams({
    pickup_postcode: config.pickup_pin,
    delivery_postcode: parcel.pin,
    weight: String(parcel.weight_g / 1000),
    cod: parcel.cod ? '1' : '0',
  });
  const body = await request(db, config, `/courier/serviceability/?${query}`);
  // "No courier delivers there" comes back as HTTP 200 with another status inside.
  if (body?.status !== 200) return [];
  return (body.data?.available_courier_companies ?? [])
    .map((c: any) => ({
      id: Number(c.courier_company_id),
      name: String(c.courier_name),
      price_cents: Math.round(Number(c.rate) * 100),
      days: c.estimated_delivery_days ? String(c.estimated_delivery_days) : null,
    }))
    .sort((a: CourierOption, b: CourierOption) => a.price_cents - b.price_cents);
}

export async function createOrder(db: Database, config: CourierConfig, order: object) {
  const body = await request(db, config, '/orders/create/adhoc', {
    method: 'POST',
    body: { ...order, pickup_location: config.pickup_location },
  });
  if (!body?.shipment_id) {
    throw new ApiError('courier_error', 502, `Shiprocket: ${reasonOf(body) ?? 'the order was not created'}`);
  }
  return { orderId: String(body.order_id), shipmentId: String(body.shipment_id) };
}

export async function assignCourier(db: Database, config: CourierConfig, shipmentId: string, courierId: number) {
  const body = await request(db, config, '/courier/assign/awb', {
    method: 'POST',
    body: { shipment_id: Number(shipmentId), courier_id: courierId, is_return: 0 },
  });
  const data = body?.response?.data ?? {};
  // A refusal, such as an empty wallet, also comes back as HTTP 200.
  if (body?.awb_assign_status !== 1 || !data.awb_code) {
    const reason = data.awb_assign_error || data.message || data.error || body?.message;
    throw new ApiError('courier_error', 502, `Shiprocket: ${reason || 'no tracking number was given'}`);
  }
  return { awb: String(data.awb_code), courier: String(data.courier_name ?? '') };
}

export const requestPickup = (db: Database, config: CourierConfig, shipmentId: string) =>
  request(db, config, '/courier/generate/pickup', {
    method: 'POST',
    body: { shipment_id: [Number(shipmentId)] },
  });

export async function createLabel(db: Database, config: CourierConfig, shipmentId: string): Promise<string | null> {
  const body = await request(db, config, '/courier/generate/label', {
    method: 'POST',
    body: { shipment_id: [Number(shipmentId)] },
  });
  return body?.label_created === 1 ? String(body.label_url) : null;
}

export const cancelOrder = (db: Database, config: CourierConfig, orderId: string) =>
  request(db, config, '/orders/cancel', { method: 'POST', body: { ids: [Number(orderId)] } });

export async function trackingStatus(db: Database, config: CourierConfig, awb: string): Promise<number | null> {
  const body = await request(db, config, `/courier/track/awb/${encodeURIComponent(awb)}`);
  const status = Number(body?.tracking_data?.shipment_status);
  return Number.isFinite(status) && status > 0 ? status : null;
}

export const trackingUrl = (awb: string) => `https://shiprocket.co/tracking/${encodeURIComponent(awb)}`;

export type ShipmentStatus =
  | 'created'
  | 'booked'
  | 'in_transit'
  | 'out_for_delivery'
  | 'delivered'
  | 'undelivered'
  | 'returning'
  | 'returned'
  | 'lost'
  | 'canceled';

const STATUSES: [ShipmentStatus, number[]][] = [
  ['in_transit', [42, 18, 6, 38, 22, 39]],
  ['out_for_delivery', [17]],
  ['delivered', [7]],
  ['undelivered', [21]],
  ['returning', [9, 46, 41, 40, 74, 78]],
  ['returned', [10, 14]],
  ['canceled', [8, 16, 45]],
  ['lost', [12, 24, 25, 44]],
];
/** Null for steps that change nothing for the store, such as "label printed". */
export const readStatus = (code: number): ShipmentStatus | null =>
  STATUSES.find(([, codes]) => codes.includes(code))?.[0] ?? null;
