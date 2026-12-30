import { ApiError } from '../types';

export const ROLES = ['admin', 'manager', 'orders', 'catalog', 'store_manager', 'store_staff'] as const;
export type StaffRole = (typeof ROLES)[number];

const ORDERS = ['orders', 'manual-payments', 'returns', 'shipments', 'customers', 'pos'];
const CATALOG = ['products', 'categories', 'inventory', 'purchase-orders', 'images', 'locations', 'files'];
const MARKETING = ['discounts', 'reviews', 'pages', 'gift-cards'];
const REPORTS = ['analytics', 'reports'];

const AREAS: Record<StaffRole, string[]> = {
  admin: [],
  manager: [...ORDERS, ...CATALOG, ...MARKETING, ...REPORTS],
  orders: ORDERS,
  catalog: CATALOG,
  store_manager: ['pos'],
  store_staff: ['pos'],
};

/** Works in the shop, and has no use for the dashboard. */
export const onlySells = (role: StaffRole) => role === 'store_manager' || role === 'store_staff';
/** All that these people, and anyone who signed in with a PIN, can reach. */
export const POS_PATHS = /^\/v1\/(pos(\/|$)|staff\/(me|logout)$)/;

/** Everything not listed above (payments, settings, staff, webhooks) needs the admin role. */
export function mayUse(role: StaffRole, method: string, path: string): boolean {
  if (role === 'admin') return true;
  const [, , area, , action] = path.split('/');
  // Refunds move money.
  if (area === 'orders' && action === 'refund') return role === 'manager';
  if (area === 'pos' && (path.endsWith('/return') || (path.endsWith('/settings') && method !== 'GET'))) {
    return role === 'manager' || role === 'store_manager';
  }
  // What the others sold. Their own drawer comes with the till.
  if (role === 'store_staff' && (path === '/v1/pos/summary' || (path === '/v1/pos/shifts' && method === 'GET'))) return false;
  if (AREAS[role].includes(area)) return true;
  if (onlySells(role)) return false;
  // The other pages need to read products, and what the store offers.
  return method === 'GET' && (CATALOG.includes(area) || path === '/v1/settings');
}

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
/** The most that Cloudflare Workers allow. */
const ITERATIONS = 100_000;

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return hex(new Uint8Array(bits));
}

export async function hashPassword(password: string): Promise<string> {
  if (password.length < 10) throw ApiError.invalidRequest('Use at least 10 characters', { field: 'password' });
  return hashSecret(password);
}

/** Also for a PIN, which is short. So a PIN only opens the point of sale, and locks after a few wrong ones. */
export async function hashSecret(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `${ITERATIONS}:${hex(salt)}:${await derive(password, salt, ITERATIONS)}`;
}

/** Takes as long for an unknown account as for a known one, so timing does not reveal who works here. */
export async function checkPassword(password: string, saved: string | null | undefined): Promise<boolean> {
  const [iterations, salt, hash] = (saved ?? `${ITERATIONS}:${'00'.repeat(16)}:`).split(':');
  const bytes = Uint8Array.from(salt.match(/../g)!, (h) => parseInt(h, 16));
  const actual = await derive(password, bytes, Number(iterations));
  let diff = actual.length ^ hash.length;
  for (let i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ (hash.charCodeAt(i) || 0);
  return diff === 0;
}
