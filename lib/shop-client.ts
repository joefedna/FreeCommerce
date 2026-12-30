'use client';

// What the storefront does in the browser: the cart, the wishlist, and calls to the API.
import { useSyncExternalStore } from 'react';
import type { Customer, MyOrder, Product, ProductList, TrackedOrder, Variant } from './shop-types';

// ---------- Saved in this browser ----------

const CART = 'freecommerce_cart';
const WISHLIST = 'freecommerce_wishlist';
const TOKEN = 'freecommerce_customer';

export type CartLine = {
  sku: string;
  slug?: string;
  product_id?: string;
  title: string;
  option: string;
  price_cents: number;
  image_url: string | null;
  qty: number;
  problem?: string;
};

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((run) => run());
function subscribe(run: () => void) {
  listeners.add(run);
  addEventListener('storage', run);
  return () => {
    listeners.delete(run);
    removeEventListener('storage', run);
  };
}

const EMPTY: never[] = [];
const parsed = new Map<string, { text: string | null; value: unknown[] }>();
/** The same text always gives the same array, so React sees no change where there is none. */
function readList<T>(name: string): T[] {
  const text = localStorage.getItem(name);
  const known = parsed.get(name);
  if (known?.text === text) return known!.value as T[];
  let value: unknown = null;
  try {
    value = JSON.parse(text ?? '');
  } catch {}
  const list = Array.isArray(value) ? value : EMPTY;
  parsed.set(name, { text, value: list });
  return list as T[];
}
function writeList(name: string, list: unknown[]) {
  localStorage.setItem(name, JSON.stringify(list));
  changed();
}

export const getCart = () => readList<CartLine>(CART);
export const saveCart = (lines: CartLine[]) => writeList(CART, lines);

/** Null on the server and until the page is ready, so "empty" is never shown by mistake. */
const useSaved = <T,>(read: () => T) => useSyncExternalStore<T | null>(subscribe, read, () => null);
export const useCart = () => useSaved(getCart);
export const useWishlist = () => useSaved(() => readList<string>(WISHLIST));

export const cartLine = (product: Product, variant: Variant): Omit<CartLine, 'qty'> => ({
  sku: variant.sku,
  slug: product.slug,
  product_id: product.id,
  title: product.title,
  option: product.variants.length > 1 ? variant.title : '',
  price_cents: variant.price_cents,
  image_url: variant.image_url || product.image_url,
});

export function addToCart(product: Product, variant: Variant, qty: number) {
  const cart = getCart();
  const known = cart.some((line) => line.sku === variant.sku);
  saveCart(
    known
      ? cart.map((line) => (line.sku === variant.sku ? { ...line, qty: line.qty + qty } : line))
      : [...cart, { ...cartLine(product, variant), qty }]
  );
}

export const setQuantity = (sku: string, qty: number) =>
  saveCart(getCart().map((line) => (line.sku === sku ? { ...line, qty } : line)).filter((line) => line.qty > 0));

export function toggleWishlist(id: string) {
  const list = readList<string>(WISHLIST);
  writeList(WISHLIST, list.includes(id) ? list.filter((other) => other !== id) : [...list, id]);
}

const getToken = () => localStorage.getItem(TOKEN);
export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN, token);
  else localStorage.removeItem(TOKEN);
  changed();
}
/** Undefined until the page is ready, then the token or null. */
export const useToken = () => useSyncExternalStore<string | null | undefined>(subscribe, getToken, () => undefined);

// ---------- The API ----------

export class ShopError extends Error {
  constructor(
    message: string,
    public status: number
  ) {
    super(message);
  }
}

async function request<T>(path: string, options: { body?: unknown; asCustomer?: boolean } = {}): Promise<T> {
  const key = options.asCustomer ? getToken() : document.documentElement.dataset.key;
  const res = await fetch(path, {
    method: options.body === undefined ? 'GET' : 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      ...(options.body !== undefined && { 'Content-Type': 'application/json' }),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  }).catch(() => {
    throw new ShopError('The store cannot be reached. Check your connection and try again.', 0);
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (res.ok) return data;
  if (options.asCustomer && res.status === 401) setToken(null);
  throw new ShopError(data.error?.message ?? 'Something went wrong. Please try again.', res.status);
}
const customer = { asCustomer: true };

type Totals = { total_cents: number; discount_cents: number };
type Prepared = { id: string; totals: Totals; discount: { code: string; amount_cents: number } | null };

export const shop = {
  product: (slugOrId: string) => request<Product>(`/v1/products/${encodeURIComponent(slugOrId)}`),
  products: (query: string) => request<ProductList>(`/v1/products?${query}`),
  checkPin: (pin: string) => request<{ delivers: boolean; cod: boolean }>(`/v1/store/delivery?pin=${encodeURIComponent(pin)}`),

  /** The server checks prices and stock again. Without a code, the best automatic offer is used. */
  async prepareCart(email: string, lines: CartLine[], code: string): Promise<Prepared> {
    const { id } = await request<{ id: string }>('/v1/carts', { body: { customer_email: email } });
    const items = lines.map(({ sku, qty }) => ({ sku, qty }));
    const cart = await request<Omit<Prepared, 'id'>>(`/v1/carts/${id}/items`, { body: { items } });
    if (!code) return { ...cart, id };
    return { ...(await request<Omit<Prepared, 'id'>>(`/v1/carts/${id}/apply-discount`, { body: { code } })), id };
  },
  startCheckout: (cartId: string) =>
    request<{ checkout_url: string }>(`/v1/carts/${cartId}/checkout`, {
      body: {
        success_url: `${location.origin}/order-confirmed`,
        cancel_url: `${location.origin}/cart`,
        collect_shipping: true,
      },
    }),

  sendCode: (email: string) => request<{ dev_code?: string }>('/v1/account/login', { body: { email } }),
  verifyCode: (email: string, code: string) => request<{ token: string }>('/v1/account/verify', { body: { email, code } }),
  openLink: (code: string) => request<{ token: string }>('/v1/account/link', { body: { code } }),
  me: () => request<Customer>('/v1/account/me', customer),
  orders: () => request<{ items: MyOrder[] }>('/v1/account/orders', customer),
  askReturn: (number: string, body: { items: { sku: string; qty: number }[]; reason: string; note: string }) =>
    request(`/v1/account/orders/${encodeURIComponent(number)}/returns`, { body, ...customer }),
  logout: () => request('/v1/account/logout', { body: {}, ...customer }),
  review: (body: { product_id: string; rating: number; body: string }) => request('/v1/reviews', { body, ...customer }),
  track: (number: string, email: string) => request<TrackedOrder>('/v1/account/track', { body: { number, email } }),
};
