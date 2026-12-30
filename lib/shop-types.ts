import type { formatProducts, Sort } from '@/src/lib/catalog';
import type { publicOrder } from '@/src/lib/orders';
import type { HomeSection, Settings } from '@/src/lib/settings';

export type Product = Awaited<ReturnType<typeof formatProducts>>[number];
export type Variant = Product['variants'][number];
export type Offer = { title: string; min_purchase_cents: number };
export type Category = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  image_url: string | null;
  /** Its image, or the photo of its first product. */
  cover_url: string | null;
  parent_id: string | null;
  product_count: number;
  sort: Sort;
  in_menu: boolean;
  seo_title: string | null;
  seo_description: string | null;
};
export type { HomeSection };
export type Store = {
  name: string;
  categories: Category[];
  pages: { slug: string; title: string }[];
  cod: { enabled: boolean; fee_cents: number };
  offers: Offer[];
  appearance: Settings['storefront'];
  returns: Settings['returns'];
  pin_check: boolean;
  free_shipping_above_cents: number | null;
  login_available: boolean;
};
export type ProductList = { items: Product[]; total: number; pagination: { has_more: boolean } };
export type Review = { id: string; rating: number; body: string; author: string; created_at: string };

type FullOrder = Parameters<typeof publicOrder>[0];
/** What tracking an order without signing in shows. */
export type TrackedOrder = Pick<FullOrder, 'number' | 'status' | 'created_at' | 'tracking' | 'items' | 'amounts'> & {
  payment: { gateway: string; paid: boolean } | null;
};
export type MyOrder = Omit<FullOrder, 'note'> & {
  return_until: string | null;
  returnable_items: { sku: string; title: string; qty: number }[];
};
export type Customer = {
  email: string;
  name: string | null;
  phone: string | null;
  addresses: {
    id: string;
    name: string | null;
    phone: string | null;
    line1: string;
    line2: string | null;
    city: string;
    state: string | null;
    postal_code: string;
  }[];
};
