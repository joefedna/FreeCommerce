import type { Database, Statement } from '../db';
import { ApiError } from '../types';
import type { CartItem } from './checkout';
import { itemTitle } from './text';

/** Turns SKUs into order lines at today's prices. Stock is checked when the order is saved. */
export async function pickItems(
  db: Database,
  lines: { sku: string; qty: number }[],
  gstRate: number
): Promise<CartItem[]> {
  const items: CartItem[] = [];
  for (const { sku, qty } of lines) {
    const [v] = await db.query<any>(
      `SELECT v.*, p.title AS product_title, p.hsn_code, p.gst_rate_percent, p.kind
       FROM variants v JOIN products p ON p.id = v.product_id WHERE v.sku = ?`,
      [sku]
    );
    if (!v) throw ApiError.notFound(`SKU not found: ${sku}`);
    const same = items.find((i) => i.sku === sku);
    if (same) {
      same.qty += qty;
      continue;
    }
    items.push({
      sku,
      title: itemTitle(v.product_title, v.title),
      qty,
      unit_price_cents: v.price_cents,
      hsn_code: v.hsn_code,
      gst_rate_percent: v.kind === 'gift_card' ? 0 : (v.gst_rate_percent ?? gstRate),
      kind: v.kind,
    });
  }
  return items;
}

/** Fails the whole batch when an item is not free to sell, even if it sold a moment ago. */
export const stockChecks = (items: CartItem[]): Statement[] =>
  items.map((i) => ({
    sql: `UPDATE inventory SET sku = sku WHERE sku = ? AND (sell_when_empty = 1 OR on_hand - reserved >= ?)`,
    params: [i.sku, i.qty],
    mustChange: true,
  }));
