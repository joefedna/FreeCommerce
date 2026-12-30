import type { PosSettings, PosSummary, Shift } from '@/src/lib/pos';
import type { Store } from '../shop-types';
import { request, send, type Order } from '../admin/api';

export type { PosSettings, PosSummary, Shift };
export type Variant = {
  sku: string;
  title: string;
  price_cents: number;
  compare_at_cents: number | null;
  barcode: string | null;
  image: string | null;
  /** At this till. Null is not counted. */
  stock: number | null;
  elsewhere: number;
};
export type PosProduct = {
  id: string;
  title: string;
  image: string | null;
  kind: 'physical' | 'digital' | 'gift_card';
  gst_rate_percent: number | null;
  collections: string[];
  variants: Variant[];
};
/** How the store looks, for the screen of the customer. */
export type Brand = Pick<Store['appearance'], 'logo_url' | 'accent' | 'theme' | 'heading_font' | 'corners'>;
export type Boot = {
  store_name: string;
  brand: Brand;
  gst_rate_percent: number;
  gst_registered: boolean;
  shipping_rates: { id: string; name: string; amount_cents: number }[];
  settings: PosSettings;
  upi: { upi_id: string; payee_name: string } | null;
  email_ready: boolean;
  locations: { id: string; name: string }[];
  collections: { id: string; name: string; parent_id: string | null }[];
  people: { id: string; name: string; role: string }[];
  has_pin: boolean;
  has_offers: boolean;
  shift: Shift | null;
};
export type Person = { name: string; email: string; phone: string; gstin: string; company: string; orders: number; spent_cents: number };
export type Address = { line1: string; line2: string; city: string; state: string; postal_code: string };
export type Method = 'cash' | 'upi' | 'card' | 'bank';
export type Discount = { code: string } | { percent: number } | { amount_cents: number };
export type SaleItem =
  | { sku: string; qty: number; price_cents?: number; note: string }
  | { custom: true; title: string; qty: number; price_cents: number; gst_rate_percent?: number; hsn_code: string; note: string };
export type SalePayment = { method: Method; amount_cents: number; received_cents?: number; reference?: string };
export type Sale = {
  ref: string;
  items: SaleItem[];
  discount: Discount | null;
  customer: { name: string; email: string; phone: string; gstin: string; company: string; address: Address | null };
  shipping_cents: number;
  payments: SalePayment[];
  gift_card: { code: string; amount_cents: number } | null;
  note: string;
  location_id: string | null;
  register: string;
  oversell?: boolean;
  offline_at?: string;
};
export type SavedCart = { id: string; name: string; data: Record<string, unknown>; total_cents: number; staff: string; created_at: string };
export type ReturnResult = {
  order: Order;
  refund: { refund_id: string; amount_cents: number; gift_card_cents: number; method: 'gateway' | 'manual' } | null;
  credit: { code: string; amount_cents: number } | null;
};
type Till = { location_id: string | null; register: string };

const query = (values: Record<string, string>) => new URLSearchParams(values).toString();

export const pos = {
  open: ({ location_id, register }: Till) => request<Boot>(`/v1/pos?${query({ location_id: location_id ?? '', register })}`),
  products: async (location_id: string | null) => {
    const all: PosProduct[] = [];
    let offset: number | null = 0;
    while (offset !== null) {
      const page: { items: PosProduct[]; next: number | null } = await request(`/v1/pos/products?${query({ location_id: location_id ?? '', offset: String(offset) })}`);
      all.push(...page.items);
      offset = page.next;
    }
    return all;
  },
  customers: (q: string) => request<{ items: Person[] }>(`/v1/pos/customers?${query({ q })}`),
  quote: (cart: { items: SaleItem[]; discount: Discount | null; email: string }) =>
    send<{ discount: { code: string; amount_cents: number } | null }>('POST', '/v1/pos/quote', cart),
  giftCard: (code: string) => request<{ code: string; balance_cents: number }>(`/v1/pos/gift-card?${query({ code })}`),
  sell: (sale: Sale) => send<Order>('POST', '/v1/pos/sales', sale),
  orders: (q: string) => request<{ items: Order[] }>(`/v1/pos/orders?${query(q ? { q } : {})}`),
  email: (id: string, email: string) => send('POST', `/v1/pos/orders/${id}/email`, { email }),
  takeBack: (id: string, body: Till & { items: { sku: string; qty: number; restock: boolean }[]; method: Method | 'credit' | 'original'; amount_cents?: number; reason: string }) =>
    send<ReturnResult>('POST', `/v1/pos/orders/${id}/return`, body),
  carts: () => request<{ items: SavedCart[] }>('/v1/pos/carts'),
  saveCart: (cart: { name: string; total_cents: number; data: object }) => send<{ id: string }>('POST', '/v1/pos/carts', cart),
  removeCart: (id: string) => send('DELETE', `/v1/pos/carts/${id}`),
  shifts: () => request<{ items: Shift[] }>('/v1/pos/shifts'),
  openShift: (body: Till & { opening_cents: number }) => send<Shift>('POST', '/v1/pos/shifts', body),
  moveCash: (id: string, body: { amount_cents: number; reason: string }) => send<Shift>('POST', `/v1/pos/shifts/${id}/cash`, body),
  closeShift: (id: string, body: { counted_cents: number; note: string }) => send<Shift>('POST', `/v1/pos/shifts/${id}/close`, body),
  summary: (from: string, to: string) => request<PosSummary>(`/v1/pos/summary?${query({ from, to })}`),
  saveSettings: (settings: PosSettings) => send<PosSettings>('PUT', '/v1/pos/settings', settings),
  setPin: (pin: string | null) => send<{ has_pin: boolean }>('PUT', '/v1/pos/pin', { pin }),
  switchTo: (staff_id: string, pin: string) => send<{ token: string }>('POST', '/v1/pos/switch', { staff_id, pin }),
};
