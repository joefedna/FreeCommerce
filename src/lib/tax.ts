// Prices include GST. A cart can mix rates, so the amount paid is split between the
// lines in proportion to their value. That spreads discounts, shipping and fees too.

export type TaxedItem = {
  unit_price_cents: number;
  qty: number;
  /** Null uses the store's default rate. */
  gst_rate_percent?: number | null;
  kind?: string;
};
export type TaxLine = {
  rate: number;
  gross_cents: number;
  tax_cents: number;
  /** Selling a gift card is not a supply under GST (Circular 243/37/2024). Spending it is. */
  gift_card?: true;
};

/** The GST already contained in a tax-inclusive amount. */
export function includedGst(amount: number, ratePercent: number): number {
  return Math.round((amount * ratePercent) / (100 + ratePercent));
}

/** Splits an amount in proportion to the weights. The parts always add up to the amount. */
export function split(amount: number, weights: number[]): number[] {
  let weightLeft = weights.reduce((a, b) => a + b, 0);
  let left = amount;
  return weights.map((w, i) => {
    const part =
      i === weights.length - 1 ? left : weightLeft ? Math.round((left * w) / weightLeft) : 0;
    left -= part;
    weightLeft -= w;
    return part;
  });
}

export function taxLines(items: TaxedItem[], total: number, defaultRate: number): TaxLine[] {
  const byRate = new Map<number, number>();
  let giftCards = 0;
  for (const item of items) {
    const value = item.unit_price_cents * item.qty;
    if (item.kind === 'gift_card') {
      giftCards += value;
      continue;
    }
    const rate = item.gst_rate_percent ?? defaultRate;
    byRate.set(rate, (byRate.get(rate) ?? 0) + value);
  }
  const rates = [...byRate].sort(([a], [b]) => a - b);
  const parts = split(
    total - giftCards,
    rates.map(([, value]) => value)
  );
  const lines: TaxLine[] = rates.map(([rate], i) => ({
    rate,
    gross_cents: parts[i],
    tax_cents: includedGst(parts[i], rate),
  }));
  if (giftCards) lines.push({ rate: 0, gross_cents: giftCards, tax_cents: 0, gift_card: true });
  return lines;
}
