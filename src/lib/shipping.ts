import type { Settings } from './settings';

export type ParcelInfo = {
  /** What the customer pays for the items, after the discount. */
  value: number;
  weight_g: number;
  free: boolean;
  /** Everything has to be delivered. Downloads and gift cards cannot be paid for in cash. */
  physical: boolean;
};
export type Destination = { state: string; postal_code: string };
export type ShippingOption = { id: string; name: string; description: string; amount_cents: number };

const startsWithAny = (pin: string, prefixes: string[]) => prefixes.some((p) => pin.startsWith(p));

/** True when options depend on where the customer lives, so the page must ask first. */
export const needsAddress = (s: Settings) =>
  s.blocked_pins.length > 0 ||
  s.cod.blocked_pins.length > 0 ||
  s.shipping_rates.some((r) => r.states.length > 0 || r.pins.length > 0);

export function shippingPrice(rate: Settings['shipping_rates'][number], parcel: ParcelInfo): number {
  if (parcel.free) return 0;
  if (rate.free_above_cents !== null && parcel.value >= rate.free_above_cents) return 0;
  const steps = rate.weight_step_g ? Math.ceil(parcel.weight_g / rate.weight_step_g) : 1;
  return rate.amount_cents + Math.max(0, steps - 1) * rate.step_cents;
}

/** An empty list means the store does not deliver there. */
export function shippingOptions(s: Settings, parcel: ParcelInfo, to: Destination | null): ShippingOption[] {
  if (to && startsWithAny(to.postal_code, s.blocked_pins)) return [];
  return s.shipping_rates
    .filter(
      (r) =>
        !to ||
        ((!r.states.length || r.states.includes(to.state as never)) &&
          (!r.pins.length || startsWithAny(to.postal_code, r.pins)))
    )
    .map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      amount_cents: shippingPrice(r, parcel),
    }));
}

export function codAvailable(s: Settings, parcel: ParcelInfo, to: Destination | null): boolean {
  const { enabled, max_order_cents, blocked_pins } = s.cod;
  return (
    enabled &&
    parcel.physical &&
    parcel.value > 0 &&
    (max_order_cents === null || parcel.value <= max_order_cents) &&
    !(to && startsWithAny(to.postal_code, blocked_pins))
  );
}
