import { money } from '@/lib/format';
import type { Offer, Variant } from '@/lib/shop-types';

export function Price({ variant, from }: { variant: Pick<Variant, 'price_cents' | 'compare_at_cents'>; from?: boolean }) {
  const before = variant.compare_at_cents ?? 0;
  const off = before > variant.price_cents ? Math.round((1 - variant.price_cents / before) * 100) : 0;
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2 tabular-nums">
      <span>
        {from && 'From '}
        {money(variant.price_cents)}
      </span>
      {before > variant.price_cents && (
        <s className="font-normal text-muted-foreground">
          <span className="sr-only">Before </span>
          {money(before)}
        </s>
      )}
      {off > 0 && <span className="font-medium text-success">{off}% off</span>}
    </span>
  );
}

/** "Buy 2, get 1 free" and other offers that apply without a code. */
export const offerText = (offer: Offer) =>
  `${offer.title}${offer.min_purchase_cents ? ` on orders above ${money(offer.min_purchase_cents)}` : ''}`;
