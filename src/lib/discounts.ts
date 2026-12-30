import type { Database } from '../db';
import { ApiError, now } from '../types';
import { formatInr } from './settings';

export interface Discount {
  id: string;
  code: string | null;
  title: string | null;
  type: 'percentage' | 'fixed_amount';
  value: number;
  status: 'active' | 'inactive';
  automatic: number;
  free_shipping: number;
  category_id: string | null;
  buy_qty: number | null;
  get_qty: number | null;
  min_purchase_cents: number;
  max_discount_cents: number | null;
  starts_at: string | null;
  expires_at: string | null;
  usage_limit: number | null;
  usage_limit_per_customer: number | null;
  usage_count: number;
}

type Line = { sku: string; qty: number; unit_price_cents: number; kind: string };
export type AppliedDiscount = {
  id: string;
  code: string;
  type: Discount['type'];
  amount_cents: number;
  free_shipping: boolean;
};

const subtotalOf = (items: Line[]) => items.reduce((sum, i) => sum + i.unit_price_cents * i.qty, 0);

export async function validateDiscount(
  db: Database,
  discount: Discount,
  subtotalCents: number,
  customerEmail?: string
): Promise<void> {
  if (discount.status !== 'active') throw ApiError.invalidRequest('Discount is not active');
  const currentTime = now();
  if (discount.starts_at && currentTime < discount.starts_at) {
    throw ApiError.invalidRequest('Discount has not started yet');
  }
  if (discount.expires_at && currentTime > discount.expires_at) {
    throw ApiError.invalidRequest('Discount has expired');
  }
  if (discount.min_purchase_cents > 0 && subtotalCents < discount.min_purchase_cents) {
    throw ApiError.invalidRequest(
      `Minimum purchase of ${formatInr(discount.min_purchase_cents)} required`
    );
  }
  if (discount.usage_limit !== null && discount.usage_count >= discount.usage_limit) {
    throw ApiError.invalidRequest('Discount usage limit reached');
  }
  if (customerEmail && discount.usage_limit_per_customer !== null) {
    const [usage] = await db.query<{ count: number }>(
      `SELECT COUNT(*) AS count FROM discount_usage WHERE discount_id = ? AND customer_email = ?`,
      [discount.id, customerEmail.toLowerCase()]
    );
    if (usage.count >= discount.usage_limit_per_customer) {
      throw ApiError.invalidRequest('You have already used this discount');
    }
  }
}

/** What a discount takes off these items. Gift cards are money, so they are never discounted. */
export async function discountAmount(db: Database, d: Discount, items: Line[]): Promise<number> {
  let lines = items.filter((i) => i.kind !== 'gift_card');
  if (d.category_id) {
    const rows = await db.query<{ sku: string }>(
      `WITH RECURSIVE tree(id) AS (
         SELECT ? UNION SELECT c.id FROM categories c JOIN tree ON c.parent_id = tree.id)
       SELECT v.sku FROM variants v JOIN product_categories pc ON pc.product_id = v.product_id
       WHERE pc.category_id IN (SELECT id FROM tree) AND v.sku IN (SELECT value FROM json_each(?))`,
      [d.category_id, JSON.stringify(lines.map((i) => i.sku))]
    );
    const skus = new Set(rows.map((r) => r.sku));
    lines = lines.filter((i) => skus.has(i.sku));
  }

  if (d.buy_qty && d.get_qty) {
    // "Buy 2 get 1": of every three, the cheapest one is discounted.
    const units = lines.reduce((sum, i) => sum + i.qty, 0);
    let left = Math.floor(units / (d.buy_qty + d.get_qty)) * d.get_qty;
    let amount = 0;
    for (const line of [...lines].sort((a, b) => a.unit_price_cents - b.unit_price_cents)) {
      const n = Math.min(left, line.qty);
      amount += Math.floor((n * line.unit_price_cents * d.value) / 100);
      left -= n;
    }
    return amount;
  }

  const subtotal = subtotalOf(lines);
  return d.type === 'percentage'
    ? Math.min(Math.floor((subtotal * d.value) / 100), d.max_discount_cents ?? Infinity)
    : Math.min(d.value, subtotal);
}

export async function applyDiscount(
  db: Database,
  d: Discount,
  items: Line[],
  email: string
): Promise<AppliedDiscount> {
  await validateDiscount(db, d, subtotalOf(items), email);
  const amount = await discountAmount(db, d, items);
  if (!amount && !d.free_shipping) {
    throw ApiError.invalidRequest('This discount does not apply to the items in your cart');
  }
  return {
    id: d.id,
    code: d.code ?? d.title ?? 'Offer',
    type: d.type,
    amount_cents: amount,
    free_shipping: Boolean(d.free_shipping),
  };
}

/** The offer that saves the customer most, of those that need no code. */
export async function bestOffer(db: Database, items: Line[], email: string): Promise<AppliedDiscount | null> {
  const offers = await db.query<Discount>(
    `SELECT * FROM discounts WHERE automatic = 1 AND status = 'active' ORDER BY created_at`
  );
  let best: AppliedDiscount | null = null;
  for (const offer of offers) {
    try {
      const applied = await applyDiscount(db, offer, items, email);
      if (
        !best ||
        applied.amount_cents > best.amount_cents ||
        (applied.amount_cents === best.amount_cents && applied.free_shipping && !best.free_shipping)
      ) {
        best = applied;
      }
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
    }
  }
  return best;
}

type CartRow = { id: string; discount_id: string | null; customer_email: string };

export async function saveCartDiscount(db: Database, cartId: string, d: AppliedDiscount | null) {
  await db.run(
    `UPDATE carts SET discount_code = ?, discount_id = ?, discount_amount_cents = ?, free_shipping = ? WHERE id = ?`,
    [d?.code ?? null, d?.id ?? null, d?.amount_cents ?? 0, d?.free_shipping ? 1 : 0, cartId]
  );
}

/**
 * Works out a cart's discount again after it changed: the code the customer entered if it
 * still applies, otherwise the best automatic offer. `strict` reports a code that stopped working.
 */
export async function refreshCartDiscount(
  db: Database,
  cart: CartRow,
  items: Line[],
  strict = false
): Promise<AppliedDiscount | null> {
  let applied: AppliedDiscount | null = null;
  let problem: unknown;
  if (cart.discount_id) {
    const [d] = await db.query<Discount>(`SELECT * FROM discounts WHERE id = ?`, [cart.discount_id]);
    if (d && !d.automatic) {
      try {
        applied = await applyDiscount(db, d, items, cart.customer_email);
      } catch (err) {
        if (!(err instanceof ApiError)) throw err;
        problem = err;
      }
    }
  }
  applied ??= await bestOffer(db, items, cart.customer_email);
  await saveCartDiscount(db, cart.id, applied);
  if (problem && strict) throw problem;
  return applied;
}
