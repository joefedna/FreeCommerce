import type { Database, Statement } from '../db';
import { ApiError, generateOrderNumber, now, uuid } from '../types';
import { isManual } from '../payments/config';
import type { Address, CartItem, Totals } from './checkout';
import { createGiftCard, moveBalance } from './gift-cards';
import { allocate, takeStock } from './stock';

export type Channel = 'online' | 'link' | 'manual' | 'in_store';
/** Paid by hand, outside any gateway. */
export const OFFLINE_METHODS = ['cash', 'upi', 'card', 'bank'] as const;

export function formatOrder(order: any, items: any[]) {
  const giftCard = order.gift_card_cents || 0;
  return {
    id: order.id,
    number: order.number,
    status: order.status,
    channel: (order.channel ?? 'online') as Channel,
    customer_email: order.customer_email,
    customer_id: order.customer_id || null,
    buyer: order.buyer_gstin ? { gstin: order.buyer_gstin, company: order.buyer_company } : null,
    shipping: {
      name: order.shipping_name || null,
      phone: order.shipping_phone || null,
      method: order.shipping_method || null,
      address: order.ship_to ? JSON.parse(order.ship_to) : null,
    },
    amounts: {
      subtotal_cents: order.subtotal_cents,
      discount_cents: order.discount_amount_cents || 0,
      tax_cents: order.tax_cents,
      shipping_cents: order.shipping_cents,
      cod_fee_cents: order.cod_fee_cents || 0,
      total_cents: order.total_cents,
      gift_card_cents: giftCard,
      /** What is left after the gift card. */
      payable_cents: order.total_cents - giftCard,
      currency: order.currency,
    },
    discount: order.discount_code
      ? { code: order.discount_code, amount_cents: order.discount_amount_cents || 0 }
      : null,
    tracking: {
      courier: (order.tracking_courier ?? null) as string | null,
      number: order.tracking_number,
      url: order.tracking_url,
      shipped_at: order.shipped_at,
      delivered_at: order.delivered_at ?? null,
    },
    payment:
      order.payment_gateway && order.payment_gateway !== 'none'
        ? {
            gateway: order.payment_gateway,
            gateway_order_id: order.gateway_order_id,
            payment_id: order.payment_id,
            paid: Boolean(order.paid_at),
            paid_at: order.paid_at,
            by_hand: !order.payment_id || isManual(order.payment_gateway),
          }
        : null,
    invoice: order.invoice_number
      ? { number: order.invoice_number, path: `/invoices/${order.id}` }
      : null,
    items: items.map((i) => ({
      sku: i.sku,
      title: i.title,
      qty: i.qty,
      unit_price_cents: i.unit_price_cents,
      kind: i.kind ?? 'physical',
      returned_qty: i.returned_qty ?? 0,
      full_price_cents: (i.full_price_cents ?? null) as number | null,
      note: (i.note ?? null) as string | null,
    })),
    created_at: order.created_at,
  };
}

const usable = (order: any) => order.paid_at && !['canceled', 'refunded'].includes(order.status);

/** Orders with everything that belongs to them. Do not send the result to someone who has not proved who they are. */
export async function loadOrders(db: Database, orders: any[]) {
  const ids = JSON.stringify(orders.map((o) => o.id));
  const inIds = `IN (SELECT value FROM json_each(?))`;
  const [items, files, cards, returns, refunds, shipments, sales, payments] = await Promise.all([
    db.query<any>(
      `SELECT i.*, v.product_id FROM order_items i LEFT JOIN variants v ON v.sku = i.sku WHERE i.order_id ${inIds} ORDER BY i.rowid`,
      [ids]
    ),
    db.query<any>(
      `SELECT DISTINCT i.order_id, f.id, f.name, f.size FROM order_items i JOIN variants v ON v.sku = i.sku
       JOIN files f ON f.product_id = v.product_id WHERE i.kind = 'digital' AND i.order_id ${inIds} ORDER BY f.created_at`,
      [ids]
    ),
    db.query<any>(`SELECT * FROM gift_cards WHERE order_id ${inIds}`, [ids]),
    db.query<any>(`SELECT * FROM returns WHERE order_id ${inIds} ORDER BY created_at DESC`, [ids]),
    db.query<any>(`SELECT * FROM refunds WHERE order_id ${inIds} AND status != 'failed' ORDER BY created_at`, [ids]),
    db.query<any>(`SELECT * FROM shipments WHERE order_id ${inIds} ORDER BY created_at DESC`, [ids]),
    db.query<any>(
      `SELECT s.*, l.name AS location FROM pos_sales s LEFT JOIN locations l ON l.id = s.location_id WHERE s.order_id ${inIds}`,
      [ids]
    ),
    db.query<any>(`SELECT * FROM pos_payments WHERE order_id ${inIds} ORDER BY created_at, rowid`, [ids]),
  ]);
  return orders.map((order) => {
    const own = items.filter((i) => i.order_id === order.id);
    const formatted = formatOrder(order, own);
    return {
      ...formatted,
      items: formatted.items.map((item, i) => ({ ...item, product_id: own[i].product_id as string | null })),
      note: (order.note ?? null) as string | null,
      whatsapp_opt_in: Boolean(order.whatsapp_opt_in),
      downloads: usable(order)
        ? files
            .filter((f) => f.order_id === order.id)
            .map((f) => ({ name: f.name as string, size: f.size as number, path: `/downloads/${order.id}/${f.id}` }))
        : [],
      gift_cards: usable(order)
        ? cards
            .filter((g) => g.order_id === order.id)
            .map((g) => ({ code: g.code as string, amount_cents: g.initial_cents as number }))
        : [],
      returns: returns.filter((r) => r.order_id === order.id).map(formatReturn),
      refunds: refunds
        .filter((r) => r.order_id === order.id)
        .map((r) => ({
          id: r.id as string,
          amount_cents: r.amount_cents as number,
          status: r.status as string,
          method: r.method as string,
          created_at: r.created_at as string,
          credit_note: r.credit_note_number
            ? { number: r.credit_note_number as string, path: `/invoices/credit-notes/${r.id}` }
            : null,
        })),
      shipments: shipments.filter((s) => s.order_id === order.id).map(formatShipment),
      till: formatTill(
        sales.find((s) => s.order_id === order.id),
        payments.filter((p) => p.order_id === order.id)
      ),
    };
  });
}
/** How an order was sold at the point of sale. Negative payments went back to the customer. */
const formatTill = (sale: any, payments: any[]) =>
  sale || payments.length
    ? {
        staff: (sale?.staff ?? null) as string | null,
        register: (sale?.register ?? null) as string | null,
        location: (sale?.location ?? null) as string | null,
        payments: payments.map((p) => ({
          method: p.method as string,
          amount_cents: p.amount_cents as number,
          received_cents: p.received_cents as number | null,
          reference: p.reference as string | null,
          refund_id: p.refund_id as string | null,
          staff: p.staff as string,
          created_at: p.created_at as string,
        })),
      }
    : null;

export type FullOrder = Awaited<ReturnType<typeof loadOrders>>[number];

export async function loadOrder(db: Database, id: string): Promise<FullOrder> {
  const [order] = await loadOrders(db, await db.query(`SELECT * FROM orders WHERE id = ?`, [id]));
  if (!order) throw ApiError.notFound('Order not found');
  return order;
}

export const formatReturn = (r: any) => ({
  id: r.id as string,
  items: JSON.parse(r.items) as { sku: string; title: string; qty: number }[],
  reason: r.reason as string,
  note: r.note as string,
  reply: r.reply as string,
  status: r.status as 'requested' | 'approved' | 'rejected' | 'received',
  created_at: r.created_at as string,
});

export const formatShipment = (s: any) => ({
  id: s.id as string,
  courier: s.courier as string | null,
  awb: s.awb as string | null,
  status: s.status as string,
  label_url: s.label_url as string | null,
  created_at: s.created_at as string,
});

/** What other systems and tracking pages may see: no gift card codes, download links or staff notes. */
export function publicOrder({ note, downloads, gift_cards, till, ...order }: FullOrder) {
  return order;
}

export type NewOrder = Totals & {
  email: string;
  name: string | null;
  phone: string | null;
  address: Address | null;
  shipping_method: string | null;
  items: CartItem[];
  currency: string;
  channel: Channel;
  discount: { id: string | null; code: string | null } | null;
  gift_card: { id: string; amount_cents: number } | null;
  payment: { gateway: string; gateway_order_id: string | null; payment_id: string | null; paid: boolean };
  buyer_gstin?: string | null;
  buyer_company?: string | null;
  whatsapp_opt_in?: boolean;
  note?: string | null;
  /** Stock is already set aside by a checkout. */
  reserved: boolean;
  /** Handed over on the spot. */
  delivered?: boolean;
  /** The location it leaves from. Undefined chooses one that has enough. */
  location_id?: string | null;
  /** The customer already holds the items, whatever the stock says. */
  oversell?: boolean;
};

/**
 * Everything that makes an order: the customer, the order, its items, stock, discount use,
 * the gift card it was paid with, and gift cards it bought. Run them in one batch.
 */
export async function orderStatements(db: Database, o: NewOrder) {
  const id = uuid();
  const number = generateOrderNumber();
  const time = now();
  const physical = o.items.some((i) => i.kind === 'physical' || i.kind === 'custom');
  const { paid } = o.payment;
  // Downloads and gift cards arrive the moment they are paid for.
  const delivered = o.delivered || (!physical && paid);
  const status = delivered ? 'delivered' : o.payment.gateway === 'cod' ? 'processing' : paid ? 'paid' : 'pending';
  const places = await allocate(
    db,
    o.items.filter((i) => i.kind === 'physical'),
    o.location_id,
    o.oversell
  );

  const statements: Statement[] = [];
  if (o.email) {
    statements.push({
      sql: `INSERT INTO customers (id, email, name, phone, order_count, total_spent_cents, last_order_at)
            VALUES (?, ?, ?, ?, 1, ?, ?)
            ON CONFLICT(email) DO UPDATE SET
              name = COALESCE(excluded.name, name), phone = COALESCE(excluded.phone, phone),
              order_count = order_count + 1,
              total_spent_cents = total_spent_cents + excluded.total_spent_cents,
              last_order_at = excluded.last_order_at, updated_at = excluded.last_order_at`,
      params: [uuid(), o.email, o.name, o.phone, o.total_cents, time],
    });
  }
  const columns: Record<string, unknown> = {
    id,
    number,
    status,
    customer_email: o.email,
    shipping_name: o.name,
    shipping_phone: o.phone,
    shipping_method: o.shipping_method,
    ship_to: o.address ? JSON.stringify(o.address) : null,
    subtotal_cents: o.subtotal_cents,
    tax_cents: o.tax_cents,
    shipping_cents: o.shipping_cents,
    total_cents: o.total_cents,
    currency: o.currency,
    discount_code: o.discount?.code ?? null,
    discount_id: o.discount?.id ?? null,
    discount_amount_cents: o.discount_cents,
    payment_gateway: o.payment.gateway,
    gateway_order_id: o.payment.gateway_order_id,
    payment_id: o.payment.payment_id,
    created_at: time,
    cod_fee_cents: o.cod_fee_cents ?? 0,
    tax_lines: o.tax_lines ? JSON.stringify(o.tax_lines) : null,
    paid_at: paid ? time : null,
    channel: o.channel,
    gift_card_id: o.gift_card?.id ?? null,
    gift_card_cents: o.gift_card?.amount_cents ?? 0,
    buyer_gstin: o.buyer_gstin || null,
    buyer_company: o.buyer_company || null,
    whatsapp_opt_in: o.whatsapp_opt_in ? 1 : 0,
    delivered_at: delivered ? time : null,
    note: o.note || null,
  };
  const names = Object.keys(columns);
  statements.push({
    sql: `INSERT INTO orders (customer_id, ${names.join(', ')})
          VALUES ((SELECT id FROM customers WHERE email = ?), ${names.map(() => '?').join(', ')})`,
    params: [o.email, ...Object.values(columns)],
  });

  for (const item of o.items) {
    const place = places.get(item.sku) ?? null;
    statements.push({
      sql: `INSERT INTO order_items (id, order_id, sku, title, qty, unit_price_cents, hsn_code, gst_rate_percent, kind, location_id, full_price_cents, note)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        uuid(),
        id,
        item.sku,
        item.title,
        item.qty,
        item.unit_price_cents,
        item.hsn_code,
        item.gst_rate_percent,
        item.kind,
        place,
        item.full_price_cents ?? null,
        item.note || null,
      ],
    });
    if (item.kind === 'physical') statements.push(...takeStock(item, place, o.reserved, number));
    else if (o.reserved) {
      statements.push({
        sql: `UPDATE inventory SET reserved = MAX(reserved - ?, 0) WHERE sku = ?`,
        params: [item.qty, item.sku],
      });
    }
    if (item.kind === 'gift_card' && paid) {
      for (let i = 0; i < item.qty; i++) {
        statements.push(
          createGiftCard({ id: uuid(), amount: item.unit_price_cents, email: o.email, orderId: id })
        );
      }
    }
  }

  if (o.address && o.email) {
    const a = o.address;
    statements.push({
      sql: `INSERT INTO customer_addresses
              (id, customer_id, is_default, name, line1, line2, city, state, postal_code, country, phone)
            SELECT ?, c.id, NOT EXISTS (SELECT 1 FROM customer_addresses WHERE customer_id = c.id),
                   ?, ?, ?, ?, ?, ?, ?, ?
            FROM customers c
            WHERE c.email = ? AND NOT EXISTS (
              SELECT 1 FROM customer_addresses WHERE customer_id = c.id AND line1 = ? AND postal_code = ?
            )`,
      params: [uuid(), o.name, a.line1, a.line2, a.city, a.state, a.postal_code, a.country, o.phone, o.email, a.line1, a.postal_code],
    });
  }
  if (o.discount?.id) {
    statements.push({
      sql: `INSERT INTO discount_usage (id, discount_id, order_id, customer_email, discount_amount_cents) VALUES (?, ?, ?, ?, ?)`,
      params: [uuid(), o.discount.id, id, o.email, o.discount_cents],
    });
  }
  if (o.gift_card?.amount_cents) statements.push(...moveBalance(o.gift_card.id, id, -o.gift_card.amount_cents));

  return { id, number, statements };
}
