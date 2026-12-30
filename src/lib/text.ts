export const escapeHtml = (value: unknown): string =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!
  );

/** Keeps letters of every script, so Hindi or Malayalam titles still get a readable address. */
export const slugify = (text: string): string =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

/** "Classic Tee" + "Black / M" is what the customer needs to see on an order. */
export function itemTitle(product: string | null | undefined, variant: string): string {
  if (!product || product === variant) return variant;
  return /^default( title)?$/i.test(variant) ? product : `${product} - ${variant}`;
}

const channel = (hex: string, at: number) => {
  const c = parseInt(hex.slice(at, at + 2), 16) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const light = (hex: string) => 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);
/** From 1, which nobody can read, to 21, black on white. */
export function contrast(a: string, b: string) {
  const [high, low] = [light(a), light(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

/** Black or white, whichever can be read on this background. */
export function inkOn(hex: string): string {
  return light(hex) > 0.2 ? '#1c1917' : '#ffffff';
}
