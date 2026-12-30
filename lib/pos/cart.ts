import { taxLines } from '@/src/lib/tax';
import type { Address, Discount, PosProduct, Sale, SaleItem, Variant } from './api';

export type Line = {
  /** The SKU, or made up for an item that is not in the catalogue. */
  key: string;
  custom: boolean;
  title: string;
  image: string | null;
  kind: PosProduct['kind'] | 'custom';
  qty: number;
  price_cents: number;
  /** The price in the catalogue. */
  full_price_cents: number;
  gst_rate_percent: number | null;
  hsn_code: string;
  note: string;
};
export type Customer = { name: string; email: string; phone: string; gstin: string; company: string; address: Address | null };
export type Cart = {
  lines: Line[];
  discount: Discount | null;
  customer: Customer | null;
  shipping_cents: number;
  note: string;
  /** Store credit from a return, for an exchange. */
  credit: { code: string; balance_cents: number } | null;
  /** Given when the payment starts, and kept until it is done, so that trying again does not sell twice. */
  ref: string;
};

export const NOBODY: Customer = { name: '', email: '', phone: '', gstin: '', company: '', address: null };
export const EMPTY: Cart = { lines: [], discount: null, customer: null, shipping_cents: 0, note: '', credit: null, ref: '' };
export const isEmpty = (c: Cart) => !c.lines.length && !c.customer && !c.discount && !c.note && !c.credit;

/** Has a price or a discount that only a manager can give. */
export const isReduced = (c: Cart) =>
  Boolean(c.discount && !('code' in c.discount)) || c.lines.some((l) => !l.custom && l.price_cents !== l.full_price_cents);
export const usualPrices = (c: Cart): Partial<Cart> => ({
  discount: c.discount && 'code' in c.discount ? c.discount : null,
  lines: c.lines.map((l) => (l.custom ? l : { ...l, price_cents: l.full_price_cents })),
});

const plain = (title: string) => /^default( title)?$/i.test(title);
export const variantTitle = (p: PosProduct, v: Variant) => (plain(v.title) || v.title === p.title ? p.title : `${p.title} - ${v.title}`);

export const lineOf = (p: PosProduct, v: Variant): Line => ({
  key: v.sku,
  custom: false,
  title: variantTitle(p, v),
  image: v.image ?? p.image,
  kind: p.kind,
  qty: 1,
  price_cents: v.price_cents,
  full_price_cents: v.price_cents,
  gst_rate_percent: p.kind === 'gift_card' ? 0 : p.gst_rate_percent,
  hsn_code: '',
  note: '',
});

/** The same sums as the server, which has the last word. `offer` is what it found for a code or an automatic offer. */
export function totalsOf(cart: Cart, gstRate: number, offer: { code: string; amount_cents: number } | null) {
  const subtotal = cart.lines.reduce((sum, l) => sum + l.price_cents * l.qty, 0);
  const goods = cart.lines.reduce((sum, l) => sum + (l.kind === 'gift_card' ? 0 : l.price_cents * l.qty), 0);
  const d = cart.discount;
  let discount = offer?.amount_cents ?? 0;
  let label = offer?.code ?? '';
  if (d && 'percent' in d) [discount, label] = [Math.round((goods * d.percent) / 100), `${d.percent}% off`];
  if (d && 'amount_cents' in d) [discount, label] = [Math.min(d.amount_cents, goods), 'Discount'];
  const total = subtotal - discount + cart.shipping_cents;
  const tax = taxLines(cart.lines.map((l) => ({ ...l, unit_price_cents: l.price_cents })), total, gstRate).reduce((sum, l) => sum + l.tax_cents, 0);
  return { subtotal, goods, discount, label, shipping: cart.shipping_cents, total, tax, count: cart.lines.reduce((sum, l) => sum + l.qty, 0) };
}
export type Totals = ReturnType<typeof totalsOf>;

export const saleItems = (lines: Line[], allPrices = false): SaleItem[] =>
  lines.map((l) =>
    l.custom
      ? {
          custom: true,
          title: l.title,
          qty: l.qty,
          price_cents: l.price_cents,
          ...(l.gst_rate_percent !== null && { gst_rate_percent: l.gst_rate_percent }),
          hsn_code: l.hsn_code,
          note: l.note,
        }
      : { sku: l.key, qty: l.qty, note: l.note, ...((allPrices || l.price_cents !== l.full_price_cents) && { price_cents: l.price_cents }) }
  );

export const saleOf = (cart: Cart, till: { location_id: string | null; register: string }): Omit<Sale, 'ref' | 'payments' | 'gift_card'> => ({
  items: saleItems(cart.lines),
  // An amount for more than what is left in the cart is cut off, here and in what the till shows.
  discount:
    cart.discount && 'amount_cents' in cart.discount
      ? totalsOf(cart, 0, null).discount
        ? { amount_cents: totalsOf(cart, 0, null).discount }
        : null
      : cart.discount,
  customer: cart.customer ?? NOBODY,
  shipping_cents: cart.shipping_cents,
  note: cart.note,
  ...till,
});

/** What people usually hand over for this amount: exact, and the next round notes. */
export function cashSuggestions(due: number): number[] {
  const next = [1000, 5000, 10000, 20000, 50000, 100000, 200000].map((note) => Math.ceil(due / note) * note);
  return [...new Set([due, ...next])].sort((a, b) => a - b).slice(0, 6);
}

/** Finds what a scanner read. */
export function findCode(products: PosProduct[], text: string): { product: PosProduct; variant: Variant } | null {
  const code = text.trim().toLowerCase();
  if (!code) return null;
  for (const product of products) {
    for (const variant of product.variants) {
      if (variant.barcode?.toLowerCase() === code || variant.sku.toLowerCase() === code) return { product, variant };
    }
  }
  return null;
}

/** What a cart without network costs, sent with every price in it because the ones in the store may have changed since. */
export const offlineSaleOf = (cart: Cart, till: { location_id: string | null; register: string }, discount_cents: number): Omit<Sale, 'ref' | 'payments' | 'gift_card'> => ({
  ...saleOf(cart, till),
  items: saleItems(cart.lines, true),
  discount: discount_cents ? { amount_cents: discount_cents } : null,
  offline_at: new Date().toISOString(),
});

/** Gives the lines the prices of today. One that was changed by hand keeps its price. */
export function withNewPrices(lines: Line[], products: PosProduct[]): Line[] {
  const prices = new Map(products.flatMap((p) => p.variants.map((v) => [v.sku, v.price_cents] as const)));
  let changed = false;
  const next = lines.map((l) => {
    const price = l.custom ? undefined : prices.get(l.key);
    if (price === undefined || price === l.full_price_cents) return l;
    changed = true;
    return { ...l, full_price_cents: price, price_cents: l.price_cents === l.full_price_cents ? price : l.price_cents };
  });
  return changed ? next : lines;
}

/** The address behind a UPI QR code that already has the amount in it. */
export const upiUri = ({ upi_id, payee_name }: { upi_id: string; payee_name: string }, cents: number, note: string) =>
  `upi://pay?${Object.entries({ pa: upi_id, pn: payee_name, am: (cents / 100).toFixed(2), cu: 'INR', tn: note })
    .map(([k, v]) => `${k}=${encodeURIComponent(v).replace(/%40/g, '@')}`)
    .join('&')}`;
