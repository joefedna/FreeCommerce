const SIZES: Record<string, [kind: string, size: number]> = {
  mg: ['weight', 0.001], g: ['weight', 1], kg: ['weight', 1000], ml: ['volume', 1], l: ['volume', 1000],
  cm: ['length', 1], m: ['length', 100], sqm: ['area', 1], pc: ['count', 1],
};
/** The price in paise for the amount to compare by, such as 1 kg. Null when it cannot be worked out. */
export function perUnit(paise: number, unit: { amount: number; unit: string; per: number; per_unit: string } | null): number | null {
  const [from, to] = [SIZES[unit?.unit ?? ''], SIZES[unit?.per_unit ?? '']];
  if (!unit || !from || !to || from[0] !== to[0] || !(unit.amount > 0) || !(unit.per > 0)) return null;
  return Math.round((paise * unit.per * to[1]) / (unit.amount * from[1]));
}

export const UNITS = Object.keys(SIZES);
/** The units that can be compared with this one. */
export const unitsLike = (unit: string) => UNITS.filter((u) => SIZES[u][0] === SIZES[unit]?.[0]);
