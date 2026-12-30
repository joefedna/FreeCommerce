import { z } from '@hono/zod-openapi';
import type { Database, Statement } from '../db';
import { getCredentials } from '../payments/config';
import { ApiError, now, uuid } from '../types';
import { calculateTotals, type CartItem } from './checkout';
import { applyDiscount, bestOffer, type Discount } from './discounts';
import { pickItems } from './pick';
import { readConfig, writeConfig, type Settings } from './settings';

// ============================================================
// THE POINT OF SALE
// ============================================================
// A sale is an ordinary order, so stock, GST, invoices and reports work as they do online.
//
// pos_sales      who sold an order, and at which register
// pos_payments   how it was paid. Several ways can be mixed, and refunds are negative
// pos_shifts     a cash drawer from opening to counting it
// pos_cash       money put into the drawer or taken out of it for something else
// pos_carts      sales set aside for later

export const POS_METHODS = ['cash', 'upi', 'card', 'bank'] as const;

// ------------------------------------------------------------
// Settings
// ------------------------------------------------------------

export const PosSettings = z.object({
  paper_mm: z.union([z.literal(58), z.literal(80)]).default(80).openapi({ description: 'Width of the roll in the receipt printer' }),
  header: z.string().trim().max(200).default('').openapi({ description: 'Printed under the name of the store' }),
  footer: z.string().trim().max(300).default('Thank you. Please visit again.'),
  auto_print: z.boolean().default(false).openapi({ description: 'Print the bill as soon as a sale is paid' }),
});
export type PosSettings = z.infer<typeof PosSettings>;

const SETTINGS = 'pos.settings';
export const getPosSettings = async (db: Database): Promise<PosSettings> =>
  PosSettings.parse(JSON.parse((await readConfig(db, SETTINGS)) ?? '{}'));
export const savePosSettings = (db: Database, settings: PosSettings) => writeConfig(db, SETTINGS, JSON.stringify(settings));

/** Where money from a UPI QR code goes. Works also when online customers pay through a gateway. */
export async function upiAccount(db: Database) {
  const saved = await getCredentials(db, 'upi_qr');
  return saved ? { upi_id: saved.upi_id, payee_name: saved.payee_name } : null;
}

// ------------------------------------------------------------
// What a cart costs
// ------------------------------------------------------------

const Qty = z.number().int().positive().max(1000);
const Note = z.string().trim().max(200).default('');
const Price = z.number().int().min(0).max(1_000_000_000);

export const PosItem = z.union([
  z.object({
    sku: z.string().max(200),
    qty: Qty,
    price_cents: Price.optional().openapi({ description: 'Sell it at another price than the one in the catalogue' }),
    note: Note,
  }),
  z.object({
    custom: z.literal(true),
    title: z.string().trim().min(1).max(200),
    qty: Qty,
    price_cents: Price,
    gst_rate_percent: z.number().min(0).max(100).optional().openapi({ description: 'The rate of the store when left out' }),
    hsn_code: z.string().trim().regex(/^(\d{4,8})?$/, 'Enter 4 to 8 digits').default(''),
    note: Note,
  }),
]);

export const PosCart = z.object({
  items: z.array(PosItem).min(1).max(200),
  discount: z
    .union([
      z.object({ code: z.string().trim().min(1).max(60) }),
      z.object({ percent: z.number().gt(0).max(100) }),
      z.object({ amount_cents: z.number().int().positive() }),
    ])
    .nullable()
    .default(null)
    .openapi({ description: 'Null gives the best automatic offer of the store' }),
  email: z.string().trim().toLowerCase().email().or(z.literal('')).default(''),
  shipping_cents: z.number().int().min(0).default(0),
});
export type PosCart = z.infer<typeof PosCart>;

/** Prices a cart from the catalogue. What the till showed is never trusted. */
export async function priceCart(db: Database, settings: Settings, cart: PosCart, offers = true) {
  const rate = settings.gst_rate_percent;
  const items: CartItem[] = [];
  for (const line of cart.items) {
    if ('custom' in line) {
      items.push({
        sku: `CUSTOM-${uuid().slice(0, 8).toUpperCase()}`,
        title: line.title,
        qty: line.qty,
        unit_price_cents: line.price_cents,
        gst_rate_percent: line.gst_rate_percent ?? rate,
        hsn_code: line.hsn_code || null,
        kind: 'custom',
        note: line.note,
      });
      continue;
    }
    // Stock and returns are kept per SKU, so each can be in a sale once.
    if (items.some((i) => i.sku === line.sku)) throw ApiError.invalidRequest(`${line.sku} is in the cart twice`);
    const [item] = await pickItems(db, [line], rate);
    if (line.price_cents !== undefined && line.price_cents !== item.unit_price_cents) {
      if (item.kind === 'gift_card') throw ApiError.invalidRequest('A gift card is sold for what it is worth');
      item.full_price_cents = item.unit_price_cents;
      item.unit_price_cents = line.price_cents;
    }
    items.push({ ...item, note: line.note });
  }

  // Gift cards are money, so they are never discounted.
  const goods = items.reduce((sum, i) => sum + (i.kind === 'gift_card' ? 0 : i.unit_price_cents * i.qty), 0);
  let discount: { id: string | null; code: string; amount_cents: number } | null = null;
  const statements: Statement[] = [];
  if (!cart.discount) discount = offers ? await bestOffer(db, items, cart.email) : null;
  else if ('code' in cart.discount) {
    const [row] = await db.query<Discount>(`SELECT * FROM discounts WHERE code = ? AND automatic = 0`, [cart.discount.code.toUpperCase()]);
    if (!row) throw ApiError.invalidRequest('There is no discount with this code', { field: 'discount' });
    discount = await applyDiscount(db, row, items, cart.email);
  } else {
    const amount = 'percent' in cart.discount ? Math.round((goods * cart.discount.percent) / 100) : cart.discount.amount_cents;
    if (amount > goods) throw ApiError.invalidRequest('The discount is more than the items cost', { field: 'discount' });
    discount = { id: null, code: 'percent' in cart.discount ? `${cart.discount.percent}% off` : 'Discount', amount_cents: amount };
  }
  if (discount?.id) {
    statements.push({
      sql: `UPDATE discounts SET usage_count = usage_count + 1 WHERE id = ? AND (usage_limit IS NULL OR usage_count < usage_limit)`,
      params: [discount.id],
      mustChange: true,
    });
  }
  return {
    items,
    discount,
    /** Run these with the sale. They fail when the discount was used up in the meantime. */
    statements,
    totals: calculateTotals(items, discount?.amount_cents ?? 0, cart.shipping_cents, rate),
  };
}

// ------------------------------------------------------------
// The cash drawer
// ------------------------------------------------------------

export const Register = z.object({
  location_id: z.string().nullable().default(null).openapi({ description: 'Null is the main location' }),
  register: z.string().trim().min(1).max(40).default('Register 1'),
});
export type Register = z.infer<typeof Register>;

export async function openShift(db: Database, { location_id, register }: Register): Promise<any | null> {
  const [shift] = await db.query<any>(
    `SELECT * FROM pos_shifts WHERE COALESCE(location_id, '') = ? AND register = ? AND closed_at IS NULL`,
    [location_id ?? '', register]
  );
  return shift ?? null;
}

export type Payment = {
  order_id: string;
  refund_id?: string;
  shift_id: string | null;
  method: string;
  amount_cents: number;
  received_cents?: number | null;
  reference?: string | null;
  staff: string;
};
export const savePayment = (p: Payment): Statement => ({
  sql: `INSERT INTO pos_payments (id, order_id, refund_id, shift_id, method, amount_cents, received_cents, reference, staff, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  params: [uuid(), p.order_id, p.refund_id ?? null, p.shift_id, p.method, p.amount_cents, p.received_cents ?? null, p.reference || null, p.staff, now()],
});

type Totals = { method: string; sales_cents: number; refunds_cents: number };
const byMethod = (where: string) =>
  `SELECT method, SUM(MAX(amount_cents, 0)) AS sales_cents, SUM(MIN(amount_cents, 0)) AS refunds_cents
   FROM pos_payments WHERE ${where} GROUP BY method ORDER BY sales_cents DESC`;

/** Everything about one drawer: what came in, what went out, and what should be in it. */
export async function describeShift(db: Database, shift: any) {
  const [methods, moves, [{ sales }]] = await Promise.all([
    db.query<Totals>(byMethod('shift_id = ?'), [shift.id]),
    db.query<any>(`SELECT * FROM pos_cash WHERE shift_id = ? ORDER BY created_at`, [shift.id]),
    db.query<{ sales: number }>(`SELECT COUNT(*) AS sales FROM pos_sales WHERE shift_id = ?`, [shift.id]),
  ]);
  const cash = methods.find((m) => m.method === 'cash');
  const expected =
    shift.opening_cents + (cash ? cash.sales_cents + cash.refunds_cents : 0) + moves.reduce((sum, m) => sum + m.amount_cents, 0);
  return {
    id: shift.id as string,
    location_id: shift.location_id as string | null,
    register: shift.register as string,
    opened_by: shift.opened_by as string,
    opened_at: shift.opened_at as string,
    opening_cents: shift.opening_cents as number,
    closed_by: shift.closed_by as string | null,
    closed_at: shift.closed_at as string | null,
    counted_cents: shift.counted_cents as number | null,
    note: shift.note as string | null,
    expected_cents: (shift.expected_cents ?? expected) as number,
    sales: Number(sales),
    methods,
    moves: moves.map((m) => ({
      amount_cents: m.amount_cents as number,
      reason: m.reason as string,
      staff: m.staff as string,
      created_at: m.created_at as string,
    })),
  };
}
export type Shift = Awaited<ReturnType<typeof describeShift>>;

/** What all registers sold between two moments. */
export async function summary(db: Database, from: string, to: string) {
  const [methods, staff, [totals], items] = await Promise.all([
    db.query<Totals>(byMethod('created_at >= ? AND created_at < ?'), [from, to]),
    db.query<{ staff: string; sales: number; total_cents: number }>(
      `SELECT s.staff, COUNT(*) AS sales, SUM(o.total_cents) AS total_cents FROM pos_sales s JOIN orders o ON o.id = s.order_id
       WHERE s.created_at >= ? AND s.created_at < ? GROUP BY s.staff ORDER BY total_cents DESC`,
      [from, to]
    ),
    db.query<any>(
      `SELECT COUNT(*) AS sales, COALESCE(SUM(o.total_cents), 0) AS total_cents, COALESCE(SUM(o.discount_amount_cents), 0) AS discount_cents,
         COALESCE(SUM(o.tax_cents), 0) AS tax_cents FROM pos_sales s JOIN orders o ON o.id = s.order_id WHERE s.created_at >= ? AND s.created_at < ?`,
      [from, to]
    ),
    db.query<{ title: string; qty: number; total_cents: number }>(
      `SELECT i.title, SUM(i.qty) AS qty, SUM(i.qty * i.unit_price_cents) AS total_cents FROM pos_sales s JOIN order_items i ON i.order_id = s.order_id
       WHERE s.created_at >= ? AND s.created_at < ? GROUP BY CASE WHEN i.kind = 'custom' THEN i.title ELSE i.sku END ORDER BY total_cents DESC LIMIT 10`,
      [from, to]
    ),
  ]);
  return {
    sales: totals.sales as number,
    total_cents: totals.total_cents as number,
    discount_cents: totals.discount_cents as number,
    tax_cents: totals.tax_cents as number,
    refunds_cents: -methods.reduce((sum, m) => sum + m.refunds_cents, 0),
    methods,
    staff,
    items,
  };
}
export type PosSummary = Awaited<ReturnType<typeof summary>>;
