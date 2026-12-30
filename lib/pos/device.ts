// What this till remembers by itself. Nothing here is needed on another one.
import { whatsappUrl } from '../whatsapp';
import type { Brand, Sale } from './api';
import type { Cart, Totals } from './cart';

export type Till = { location_id: string | null; register: string };
export type Waiting = { sale: Sale; total_cents: number; error?: string };

const read = <T,>(key: string, fallback: T): T => {
  try {
    return JSON.parse(localStorage.getItem(`freecommerce_pos_${key}`) ?? 'null') ?? fallback;
  } catch {
    return fallback;
  }
};
const write = (key: string, value: unknown) =>
  value === null ? localStorage.removeItem(`freecommerce_pos_${key}`) : localStorage.setItem(`freecommerce_pos_${key}`, JSON.stringify(value));

export const device = {
  till: () => read<Till>('till', { location_id: null, register: 'Register 1' }),
  saveTill: (till: Till) => write('till', till),
  cart: () => read<Cart | null>('cart', null),
  saveCart: (cart: Cart | null) => write('cart', cart),
  locked: () => read('locked', false),
  setLocked: (locked: boolean) => write('locked', locked || null),
  /** Sales made without network, oldest first. */
  waiting: () => read<Waiting[]>('waiting', []),
  saveWaiting: (all: Waiting[]) => write('waiting', all.length ? all : null),
};

// ------------------------------------------------------------
// The screen that faces the customer, in another window of this device
// ------------------------------------------------------------

export type ShownLine = { key: string; title: string; image: string | null; qty: number; price_cents: number; full_price_cents: number };
export type Shown =
  | { view: 'idle' }
  | {
      view: 'cart';
      lines: ShownLine[];
      discount: { label: string; amount_cents: number } | null;
      shipping_cents: number;
      total_cents: number;
      pay?: { uri: string; amount_cents: number; payee: string; upi_id: string } | null;
    }
  | { view: 'done'; total_cents: number; change_cents: number };
/** What the till sends: what to show, and what the store looks like. */
export type Screen = { shown: Shown; store: string; brand: Brand; photos: string[] };
/** What a cart looks like to the customer. */
export const shownCart = (cart: Cart, totals: Totals): Extract<Shown, { view: 'cart' }> => ({
  view: 'cart',
  lines: cart.lines.map(({ key, title, image, qty, price_cents, full_price_cents }) => ({ key, title, image, qty, price_cents, full_price_cents })),
  discount: totals.discount ? { label: totals.label, amount_cents: totals.discount } : null,
  shipping_cents: totals.shipping,
  total_cents: totals.total,
});
export const channel = () => (typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('freecommerce-pos'));

// ------------------------------------------------------------
// Printing
// ------------------------------------------------------------

/** Prints a page of the store, or some HTML, without leaving the till. */
export function printPage(source: { path: string } | { html: string }) {
  // Safari on iPhone and iPad prints the whole window instead of the frame, so it gets a window of its own.
  const apple = /iPad|iPhone/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (apple && 'path' in source) {
    window.open(`${source.path}${source.path.includes('?') ? '&' : '?'}print=1`, '_blank');
    return;
  }
  document.getElementById('pos-print')?.remove();
  const frame = document.createElement('iframe');
  frame.id = 'pos-print';
  frame.title = 'Printing';
  frame.setAttribute('aria-hidden', 'true');
  Object.assign(frame.style, { position: 'fixed', width: '0', height: '0', border: '0', right: '0', bottom: '0' });
  frame.onload = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
  };
  if ('path' in source) frame.src = source.path;
  else frame.srcdoc = source.html;
  document.body.appendChild(frame);
}

export const billPath = (order: { id: string }, extra = '') => `/invoices/${order.id}/receipt${extra}`;
export function whatsappLink(order: { id: string; invoice: unknown }, phone: string, store: string) {
  return whatsappUrl(phone, `Your bill from ${store}: ${location.origin}/invoices/${order.id}${order.invoice ? '' : '/receipt'}`);
}
