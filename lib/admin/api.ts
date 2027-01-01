import type { Kind as ThemeKind } from '@/src/lib/themes/parts';
import type { Sort } from '@/src/lib/catalog';
import type { Rules } from '@/src/lib/collections';
import type { Assistant, Choice, Offer, ServiceId } from '@/src/lib/assistant';
import type { Included } from '@/src/lib/host';
import type { EmailId } from '@/src/lib/emails';
import type { Credentials, MailerId } from '@/src/lib/mailers';
import type { Messenger } from '@/src/lib/whatsapp';
import type { Theme } from '@/src/lib/theme-file';
import type { Listing } from '@/src/lib/theme-store';
import type { UpdateStatus } from '@/lib/updates';
import type { Block, Look, PageDesign, Style, Styles } from '@/src/lib/sections';
import type { HomeSection, Storefront } from '@/src/lib/settings';
import { getKey, signedOut } from './session';
import type { Plan } from './use-session';

export class ApiError extends Error {
  constructor(
    public code: string,
    public status: number,
    message: string,
    public details?: Record<string, unknown>
  ) {
    super(message);
  }
}

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const apiKey = getKey();

  const res = await fetch(path, {
    ...options,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: { code?: string; message?: string; details?: Record<string, unknown> } };
    // A staff session ends after two weeks, or when an admin removes the person.
    if (res.status === 401 && apiKey.startsWith('st_')) signedOut();
    throw new ApiError(
      err.error?.code || 'unknown',
      res.status,
      err.error?.message || res.statusText,
      err.error?.details
    );
  }

  return res.json();
}

export const send = <T>(method: string, path: string, body?: unknown) =>
  request<T>(path, { method, ...(body !== undefined && { body: JSON.stringify(body) }) });

async function fetchFile(path: string): Promise<Blob> {
  const res = await fetch(path, { headers: { Authorization: `Bearer ${getKey()}` } });
  if (!res.ok) throw new ApiError('unknown', res.status, 'The download failed');
  return res.blob();
}
const download = async (path: string, name: string) => save(await fetchFile(path), name);

function save(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}
export const saveText = (text: string, name: string) => save(new Blob([text], { type: 'text/markdown' }), name);

// Types
export type Order = {
  id: string;
  number: string;
  channel: 'online' | 'link' | 'manual' | 'in_store';
  status: 'pending' | 'paid' | 'processing' | 'shipped' | 'delivered' | 'refunded' | 'canceled';
  customer_email: string;
  customer_id?: string | null;
  shipping?: {
    name: string | null;
    phone: string | null;
    method: string | null;
    address: {
      line1?: string;
      line2?: string;
      city?: string;
      state?: string;
      postal_code?: string;
      country?: string;
    } | null;
  } | null;
  amounts: {
    subtotal_cents: number;
    discount_cents: number;
    tax_cents: number;
    shipping_cents: number;
    cod_fee_cents: number;
    total_cents: number;
    gift_card_cents: number;
    payable_cents: number;
    currency: string;
  };
  buyer: { gstin: string; company: string | null } | null;
  discount: { code: string; amount_cents: number } | null;
  tracking: {
    courier: string | null;
    number: string | null;
    url: string | null;
    shipped_at: string | null;
    delivered_at: string | null;
  };
  note: string | null;
  downloads: Array<{ name: string; size: number; path: string }>;
  gift_cards: Array<{ code: string; amount_cents: number }>;
  returns: Return[];
  refunds: Array<{
    id: string;
    amount_cents: number;
    status: string;
    method: string;
    created_at: string;
    credit_note: { number: string; path: string } | null;
  }>;
  shipments: Array<{
    id: string;
    courier: string | null;
    awb: string | null;
    status: string;
    label_url: string | null;
  }>;
  payment: {
    gateway: string;
    gateway_order_id: string | null;
    payment_id: string | null;
    paid: boolean;
    by_hand: boolean;
  } | null;
  invoice: { number: string; path: string } | null;
  items: Array<{
    sku: string;
    title: string;
    qty: number;
    unit_price_cents: number;
    /** "custom" was typed at the point of sale. */
    kind: ProductKind | 'custom';
    returned_qty: number;
    full_price_cents: number | null;
    note: string | null;
  }>;
  till: {
    staff: string | null;
    register: string | null;
    location: string | null;
    payments: Array<{
      method: string;
      amount_cents: number;
      received_cents: number | null;
      reference: string | null;
      refund_id: string | null;
      staff: string;
      created_at: string;
    }>;
  } | null;
  created_at: string;
};

export type ProductKind = 'physical' | 'digital' | 'gift_card';

export type Return = {
  id: string;
  items: Array<{ sku: string; title: string; qty: number }>;
  reason: string;
  note: string;
  reply: string;
  status: 'requested' | 'approved' | 'rejected' | 'received';
  created_at: string;
};
export type ReturnRow = Return & {
  order: { id: string; number: string; status: string; customer_email: string; name: string | null };
  suggested_refund_cents: number;
};

export type ManualOrder = {
  items: Array<{ sku: string; qty: number }>;
  customer: {
    email: string;
    name: string;
    phone: string;
    gstin: string;
    company: string;
    address: { line1: string; line2: string; city: string; state: string; postal_code: string } | null;
  };
  discount_cents: number;
  shipping_cents: number;
  payment: 'cash' | 'upi' | 'card' | 'bank' | 'unpaid' | 'link';
  in_store: boolean;
  location_id?: string | null;
  note: string;
};

export const ROLES = {
  admin: { name: 'Admin', can: 'Everything, including payments, settings and staff' },
  manager: { name: 'Manager', can: 'Runs the shop and gives refunds. No payments setup, settings or staff' },
  orders: { name: 'Orders', can: 'Orders, returns, shipping and customers. No refunds' },
  catalog: { name: 'Catalog', can: 'Products, collections and stock' },
  store_manager: { name: 'Store manager', can: 'Only the point of sale: sells, changes prices, gives discounts, takes items back and sees the sales of all registers' },
  store_staff: { name: 'Store staff', can: 'Only the point of sale: sells at your prices, with offers and discount codes, and counts the cash. No returns or reports' },
} as const;
export type Role = keyof typeof ROLES;
export type SetupStatus = { ready: boolean; done: boolean; needs_code: boolean; has_code: boolean; server: boolean; account_url: string | null; /** Whether staff can get a link for a new password by email */ reset_by_email: boolean };
/** What the last steps of the setup ask. What is left out stays as it is. */
export type SetupAnswers = Partial<{
  store_name: string;
  contact_email: string;
  contact_phone: string;
  whatsapp: string;
  instagram: string;
  legal_name: string;
  address: string;
  state: string | null;
  gstin: string;
  gst_rate_percent: number;
  delivery_cents: number;
  free_above_cents: number | null;
  cod: boolean;
  returns_days: number | null;
}>;
/** The samples of a new store that nobody has changed yet */
export type Samples = { products: string[]; collections: string[]; /** Their addresses */ pages: string[]; /** Whether the home page still opens with the sample banner */ home: boolean };
export type Checklist = { setup: boolean; own_products: number; payments: boolean; online_payments: boolean; email: boolean; /** Whoever hosts the store sends sign-in codes and nothing else */ basic_email: boolean; hosted: boolean };
export type Invited = { staff: Staff; invite: string; /** Whether the link went to them by email */ emailed: boolean };
export type Staff = {
  id: string;
  email: string;
  name: string;
  role: Role;
  joined: boolean;
  last_login_at: string | null;
};

export type GiftCard = {
  id: string;
  code: string;
  initial_cents: number;
  balance_cents: number;
  status: 'active' | 'disabled';
  email: string | null;
  note: string | null;
  order_number: string | null;
  expires_at: string | null;
  created_at: string;
};

export type Location = { id: string; name: string; address: string; position: number; units: number };

export type GstReport = {
  month: string;
  totals: {
    invoices: number;
    credit_notes: number;
    sales_cents: number;
    taxable_cents: number;
    igst_cents: number;
    cgst_cents: number;
    sgst_cents: number;
    zero_rated_cents: number;
  };
  by_rate: Array<{ rate: number; taxable_cents: number; tax_cents: number }>;
  sections: Record<string, number>;
  problems: string[];
};

export type WhatsAppSetup = {
  configured: boolean;
  enabled: boolean;
  phone_number_id: string | null;
  language: string;
  api_version: string;
  access_token_hint: string | null;
  templates: Record<string, { name: string; body: string }>;
  hosted: (Messenger & { enabled: boolean }) | null;
};

export type AssistantSetup = {
  hosted: Assistant | null;
  /** The owner's own keys. `model` is one that they entered by name. */
  keys: Partial<Record<ServiceId, { key_hint: string; model: string }>>;
  ready: boolean;
  /** Who can answer the next request. The first one is used until the owner chooses. */
  models: Offer;
  services: Record<ServiceId, { name: string; keys: string }>;
};
export type AssistantAnswer = {
  reply: string;
  model: string;
  changes: Partial<Storefront> | Partial<PageDesign>;
  theme: { id: string; name: string } | null;
  pages: { slug: string; title: string }[];
  left_out: number;
  hosted: Assistant | null;
};

export type CourierSetup = {
  configured: boolean;
  email?: string;
  pickup_location?: string;
  pickup_pin?: string;
  length_cm?: number;
  breadth_cm?: number;
  height_cm?: number;
  webhook_key?: string;
  webhook_url?: string;
  pickup_locations?: Array<{ name: string; pin: string }>;
};

export type GuideStep = { title: string; text: string; url?: string };

export type Gateway = {
  id: string;
  name: string;
  description: string;
  docs_url: string;
  /** Staff check and approve each payment. There is no webhook. */
  manual: boolean;
  connected: boolean;
  active: boolean;
  mode: 'test' | 'live' | null;
  fields: Array<{
    key: string;
    label: string;
    help: string;
    secret: boolean;
    placeholder?: string;
    generate?: number;
    options?: Array<{ value: string; label: string }>;
    saved: boolean;
    value: string | null;
  }>;
  setup_steps: GuideStep[];
  webhook: {
    url: string;
    reachable: boolean;
    required: boolean;
    events: string[];
    steps: GuideStep[];
    last_received_at: string | null;
  } | null;
};

/** A payment by QR code that a customer says they made. */
export type PaymentClaim = {
  id: string;
  status: 'waiting' | 'rejected';
  name: string;
  email: string;
  phone: string;
  amount_cents: number;
  utr: string;
  reference: string;
  upi_id: string;
  note: string | null;
  items: Array<{ title: string; qty: number }>;
  claimed_at: string;
  /** They sent a picture of the payment too. */
  screenshot: boolean;
  used_by_order: string | null;
  shared: boolean;
};

export type StoreSettings = {
  store_name: string;
  gst_rate_percent: number;
  shipping_rates: Array<{
    id: string;
    name: string;
    description: string;
    amount_cents: number;
    free_above_cents: number | null;
    weight_step_g: number | null;
    step_cents: number;
    states: string[];
    pins: string[];
  }>;
  cod: { enabled: boolean; fee_cents: number; max_order_cents: number | null; blocked_pins: string[] };
  blocked_pins: string[];
  returns: { enabled: boolean; days: number };
  storefront: Storefront;
  business: {
    legal_name: string;
    gstin: string;
    address: string;
    state: string | null;
    invoice_prefix: string;
  };
  abandoned_cart_emails: boolean;
};

export type EmailSetup = {
  configured: boolean;
  from: string | null;
  owner_email: string | null;
  reply_to: string | null;
  provider: 'cloudflare' | MailerId | null;
  /** What was entered for each company. Of keys only the end. */
  credentials: Partial<Record<MailerId, Credentials>>;
  /** Whether this Worker can send through Cloudflare. */
  cloudflare: boolean;
  /** Set when whoever hosts the store can send its email. Their provider is "cloudflare". */
  hosted: Included | null;
  /** They send only the emails that people need to get into their account. */
  basic_only: boolean;
  /** Null: the store cannot send it. */
  emails: Record<EmailId, boolean | null>;
};

export type Category = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  image_url: string | null;
  parent_id: string | null;
  position: number;
  product_count: number;
  cover_url: string | null;
  /** Null when its products are added by hand. */
  rules: Rules | null;
  sort: Sort;
  in_menu: boolean;
  seo_title: string | null;
  seo_description: string | null;
};
export type CollectionProduct = { id: string; title: string; image_url: string | null; status: ProductStatus };
export type Design = { storefront: Storefront; token: string; live: Storefront; /** Some that the store has, for places without one */ photos: string[] };
export type StoreTheme = Theme & { /** included: every store has it. store: added from the theme store. upload: the store's own file */ source: 'included' | 'store' | 'upload'; kind?: ThemeKind };
/** A theme of the theme store, before it is added. */
export type ThemeListing = Listing;
export type { Theme };
export type { Block, HomeSection, Look, PageDesign, Rules, Storefront, Style, Styles };
/** `live` is null while shoppers see only the text of a page, or nothing. */
export type DesignedPage = { slug: string; title: string; design: PageDesign; live: PageDesign | null; token: string };

export type Discount = {
  id: string;
  code: string | null;
  type: 'percentage' | 'fixed_amount';
  value: number;
  status: 'active' | 'inactive';
  min_purchase_cents: number;
  max_discount_cents: number | null;
  starts_at: string | null;
  expires_at: string | null;
  usage_limit: number | null;
  usage_limit_per_customer: number | null;
  usage_count: number;
  title: string | null;
  automatic: boolean;
  free_shipping: boolean;
  category_id: string | null;
  buy_qty: number | null;
  get_qty: number | null;
};

export type Review = {
  id: string;
  product_title: string;
  author: string;
  rating: number;
  body: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
};

export type StorePage = { slug: string; title: string; body: string; updated_at: string; published: boolean; in_footer: boolean; designed: boolean };

export type Analytics = {
  sales_cents: number;
  orders: number;
  average_order_cents: number;
  previous: { sales_cents: number; orders: number };
  daily: Array<{ day: string; orders: number; sales_cents: number }>;
  checkouts: { started: number; completed: number };
  top_products: Array<{ id: string | null; title: string; sold: number; sales_cents: number }>;
  low_stock: Array<{ sku: string; product: string; variant: string; available: number }>;
  todo: { orders_to_ship: number; reviews_to_check: number; returns_to_answer: number; payments_to_check: number; cod_to_collect_cents: number };
};

export type Customer = {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  has_account: boolean;
  accepts_marketing: boolean;
  stats: {
    order_count: number;
    total_spent_cents: number;
    last_order_at: string | null;
  };
  metadata: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
};

export type CustomerAddress = {
  id: string;
  label: string | null;
  is_default: boolean;
  name: string | null;
  company: string | null;
  line1: string;
  line2: string | null;
  city: string;
  state: string | null;
  postal_code: string;
  country: string;
  phone: string | null;
};

export type ProductStatus = 'active' | 'draft' | 'unlisted' | 'archived';
export type Product = {
  id: string;
  title: string;
  description: string | null;
  /** Null when the description is plain text. */
  description_html: string | null;
  status: ProductStatus;
  publish_at: string | null;
  kind: ProductKind;
  vendor: string | null;
  product_type: string | null;
  country_of_origin: string | null;
  details: Array<{ name: string; value: string }>;
  option_names: string[];
  slug: string;
  images: string[];
  image_url: string | null;
  tags: string[];
  categories: Array<{ id: string; slug: string; name: string }>;
  hsn_code: string | null;
  gst_rate_percent: number | null;
  seo_title: string | null;
  seo_description: string | null;
  created_at: string;
  variants: Variant[];
};

export type UnitPrice = { amount: number; unit: string; per: number; per_unit: string };
export type Variant = {
  id: string;
  sku: string;
  title: string;
  price_cents: number;
  compare_at_cents: number | null;
  cost_cents: number | null;
  barcode: string | null;
  unit_price: UnitPrice | null;
  image_url: string | null;
  option_values: string[];
  weight_g: number;
  sell_when_empty: boolean;
  tracked: boolean;
  available: number;
  unavailable: number;
  /** Only when one product is loaded. The main location is first and has a null ID. */
  locations?: Array<{ id: string | null; name: string; on_hand: number }>;
};
export type VariantLine = Partial<Omit<Variant, 'available' | 'unavailable' | 'locations'>> & {
  price_cents: number;
  stock?: Array<{ location_id: string | null; change: number }>;
};
export type ProductInput = Partial<Omit<Product, 'categories' | 'variants'>> & { category_ids?: string[]; variants?: VariantLine[] };
export type Facets = { vendors: string[]; types: string[]; tags: string[]; options: string[]; gst_rate_percent: number };

export type InventoryItem = {
  sku: string;
  /** Everything in the building, with what is set aside. */
  on_hand: number;
  reserved: number;
  unavailable: number;
  available: number;
  incoming: number;
  product_id: string | null;
  variant_id: string | null;
  variant_title: string | null;
  product_title: string | null;
  barcode: string | null;
  cost_cents: number | null;
  price_cents: number | null;
  image_url: string | null;
  sell_when_empty: boolean;
  tracked: boolean;
  /** The main location is first and has a null ID. What is set aside is not in these numbers. */
  locations: Array<{ id: string | null; name: string; on_hand: number }>;
};
export type StockChange = {
  id: string;
  delta: number;
  reason: 'restock' | 'correction' | 'damaged' | 'return' | 'sale' | 'release';
  detail: 'hold' | 'release' | 'discard' | 'move' | 'purchase_order' | null;
  note: string | null;
  actor: string | null;
  location: string | null;
  created_at: string;
};

type PurchaseOrderFields = {
  id: string;
  number: string;
  supplier: string;
  reference: string;
  note: string;
  status: 'draft' | 'ordered' | 'received' | 'closed';
  location_id: string | null;
  location: string | null;
  expected_at: string | null;
  created_at: string;
  total_cents: number;
};
export type PurchaseOrderRow = PurchaseOrderFields & { lines: number; units: number; received: number; rejected: number };
export type PurchaseOrder = PurchaseOrderFields & {
  items: Array<{
    id: string;
    variant_id: string;
    title: string;
    sku: string | null;
    image_url: string | null;
    qty: number;
    received: number;
    rejected: number;
    cost_cents: number;
  }>;
};
export type PurchaseOrderInput = Pick<PurchaseOrder, 'supplier' | 'reference' | 'note' | 'location_id' | 'expected_at'> & {
  items: Array<{ variant_id: string; qty: number; cost_cents: number }>;
};

export type Webhook = {
  id: string;
  url: string;
  events: string[];
  status: 'active' | 'disabled';
  has_secret: boolean;
  created_at: string;
};

export type WebhookDetail = Webhook & {
  recent_deliveries: Array<{
    id: string;
    event_type: string;
    status: 'pending' | 'success' | 'failed';
    attempts: number;
    response_code: number | null;
    created_at: string;
    last_attempt_at: string | null;
  }>;
};

export type WebhookCreated = Webhook & {
  secret: string; // Only returned on creation
};

export type PaginatedResponse<T> = {
  items: T[];
  pagination: {
    has_more: boolean;
    next_cursor: string | null;
  };
};

// API Methods
export const api = {
  // Orders
  async getOrders(params?: { limit?: number; cursor?: string; status?: string; email?: string; q?: string }) {
    const searchParams = new URLSearchParams();
    if (params?.q) searchParams.set('q', params.q);
    if (params?.limit) searchParams.set('limit', String(params.limit));
    if (params?.cursor) searchParams.set('cursor', params.cursor);
    if (params?.status) searchParams.set('status', params.status);
    if (params?.email) searchParams.set('email', params.email);
    const query = searchParams.toString();
    return request<PaginatedResponse<Order>>(`/v1/orders${query ? `?${query}` : ''}`);
  },

  async getOrder(id: string) {
    return request<Order>(`/v1/orders/${id}`);
  },

  async updateOrder(
    id: string,
    data: {
      status?: string;
      tracking_courier?: string | null;
      tracking_number?: string | null;
      tracking_url?: string | null;
      paid_with?: string;
      note?: string | null;
    }
  ) {
    return request<Order>(`/v1/orders/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  async createInvoice(id: string) {
    return request<Order>(`/v1/orders/${id}/invoice`, { method: 'POST' });
  },

  /** The address of a page served by the API, such as an invoice. */
  async refundOrder(id: string, options: { amount_cents?: number; restock?: boolean } = {}) {
    return request<{ status: string; method: 'gateway' | 'manual'; amount_cents: number; gift_card_cents: number }>(`/v1/orders/${id}/refund`, {
      method: 'POST',
      body: JSON.stringify(options),
    });
  },

  // Products
  async getProducts(params: Record<string, string | number | undefined>) {
    const query = new URLSearchParams();
    for (const [name, value] of Object.entries(params)) if (value) query.set(name, String(value));
    return request<PaginatedResponse<Product> & { total: number }>(`/v1/products?${query}`);
  },

  async getProduct(id: string) {
    return request<Product>(`/v1/products/${id}`);
  },

  saveProduct: (id: string | null, data: ProductInput) =>
    send<Product>(id ? 'PATCH' : 'POST', `/v1/products${id ? `/${id}` : ''}`, data),
  deleteProduct: (id: string) => send('DELETE', `/v1/products/${id}`),
  duplicateProduct: (id: string, data: { title: string; images: boolean }) => send<Product>('POST', `/v1/products/${id}/duplicate`, data),
  bulkProducts: (data: { ids: string[]; action: string; value?: string }) =>
    send<{ changed: number; kept: string[] }>('POST', '/v1/products/bulk', data),
  getFacets: () => request<Facets>('/v1/products/facets'),

  async importProducts(csv: string) {
    return request<{ created: number; updated: number }>('/v1/products/import', {
      method: 'POST',
      body: JSON.stringify({ csv }),
    });
  },

  exportProducts: () => download('/v1/products/export', 'products.csv'),

  // The look of the store: a draft, until it is published.
  getDesign: () => request<Design>('/v1/settings/design'),
  saveDesign: (storefront: Storefront) => send<Omit<Design, 'live' | 'photos'>>('PUT', '/v1/settings/design', storefront),
  /** For shoppers too, at once. */
  saveMenus: (menus: Partial<Pick<Storefront, 'logo_url' | 'logo_size' | 'logo_size_phone' | 'logo_tone' | 'header_menu' | 'footer_menus'>>) => send<Omit<Design, 'photos'>>('PATCH', '/v1/settings/design/menus', menus),
  publishDesign: () => send<Omit<Design, 'photos'>>('POST', '/v1/settings/design/publish'),

  // Themes
  getThemes: () => request<{ items: StoreTheme[] }>('/v1/themes'),
  /** The text of a theme file. The server says what is wrong with it. */
  uploadTheme: (file: string) => request<Theme>('/v1/themes', { method: 'POST', body: file }),
  getUpdates: (again = false) => request<UpdateStatus>(`/v1/updates${again ? '?again=1' : ''}`),

  getThemeStore: () => request<{ items: ThemeListing[] }>('/v1/themes/store'),
  addTheme: (id: string, key = '') => send<StoreTheme>('POST', `/v1/themes/store/${encodeURIComponent(id)}`, { key }),
  deleteTheme: (id: string) => send('DELETE', `/v1/themes/${encodeURIComponent(id)}`),

  // Collections. The API calls them categories.
  getCollectionProducts: (id: string) =>
    request<{ items: CollectionProduct[] }>(`/v1/categories/${id}/products`),
  setCollectionProducts: (id: string, product_ids: string[]) => send('PUT', `/v1/categories/${id}/products`, { product_ids }),

  async getCategories() {
    return request<{ items: Category[] }>('/v1/categories');
  },

  async saveCategory(id: string | null, data: Partial<Category>) {
    return request<Category>(`/v1/categories${id ? `/${id}` : ''}`, {
      method: id ? 'PATCH' : 'POST',
      body: JSON.stringify(data),
    });
  },

  async deleteCategory(id: string) {
    return request(`/v1/categories/${id}`, { method: 'DELETE' });
  },

  // Discounts
  async getDiscounts() {
    return request<{ items: Discount[] }>('/v1/discounts');
  },

  async createDiscount(data: Partial<Discount>) {
    return request<Discount>('/v1/discounts', { method: 'POST', body: JSON.stringify(data) });
  },

  async updateDiscount(id: string, data: Partial<Discount>) {
    return request<Discount>(`/v1/discounts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  // Reviews
  async getReviews(status?: string) {
    return request<{ items: Review[] }>(`/v1/reviews${status ? `?status=${status}` : ''}`);
  },

  async updateReview(id: string, status: Review['status']) {
    return request(`/v1/reviews/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
  },

  async deleteReview(id: string) {
    return request(`/v1/reviews/${id}`, { method: 'DELETE' });
  },

  // Pages
  async getPages() {
    return request<{ items: StorePage[] }>('/v1/pages');
  },

  async savePage(slug: string, data: { title: string; body: string; in_footer?: boolean; design?: PageDesign }) {
    return request<StorePage>(`/v1/pages/${encodeURIComponent(slug)}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  getPageDesign: (slug: string) => request<DesignedPage>(`/v1/pages/${encodeURIComponent(slug)}/design`),
  savePageDesign: (slug: string, design: PageDesign) => send<{ design: PageDesign }>('PUT', `/v1/pages/${encodeURIComponent(slug)}/design`, design),
  publishPageDesign: (slug: string) => send<DesignedPage>('POST', `/v1/pages/${encodeURIComponent(slug)}/design/publish`),

  async deletePage(slug: string) {
    return request(`/v1/pages/${encodeURIComponent(slug)}`, { method: 'DELETE' });
  },

  // Analytics
  async getAnalytics(days: number) {
    return request<Analytics>(`/v1/analytics?days=${days}`);
  },

  // Inventory
  async getInventory() {
    // Everything at once, so that the page can sort and search it.
    const items: InventoryItem[] = [];
    let cursor: string | null = null;
    do {
      const query: string = cursor ? `&cursor=${encodeURIComponent(cursor)}` : '';
      const page = await request<PaginatedResponse<InventoryItem>>(`/v1/inventory?limit=500${query}`);
      items.push(...page.items);
      cursor = page.pagination.next_cursor;
    } while (cursor);
    return { items };
  },

  bulkInventory: (data: { reason?: string; changes: Array<{ sku: string; location_id: string | null; delta: number }> }) =>
    send<{ changed: number }>('POST', '/v1/inventory/bulk', data),
  setAside: (sku: string, data: { action: 'hold' | 'release' | 'discard'; qty: number; location_id: string | null; note: string }) =>
    send<InventoryItem>('POST', `/v1/inventory/${encodeURIComponent(sku)}/unavailable`, data),
  getStockHistory: (sku: string) => request<{ items: StockChange[] }>(`/v1/inventory/${encodeURIComponent(sku)}/history`),

  // Purchase orders
  getPurchaseOrders: () => request<{ items: PurchaseOrderRow[] }>('/v1/purchase-orders'),
  getPurchaseOrder: (id: string) => request<PurchaseOrder>(`/v1/purchase-orders/${id}`),
  savePurchaseOrder: (id: string | null, data: PurchaseOrderInput) =>
    send<PurchaseOrder>(id ? 'PUT' : 'POST', `/v1/purchase-orders${id ? `/${id}` : ''}`, data),
  movePurchaseOrder: (id: string, step: 'order' | 'close') => send<PurchaseOrder>('POST', `/v1/purchase-orders/${id}/${step}`),
  receivePurchaseOrder: (id: string, items: Array<{ id: string; accept: number; reject: number }>) =>
    send<PurchaseOrder>('POST', `/v1/purchase-orders/${id}/receive`, { items }),
  deletePurchaseOrder: (id: string) => send('DELETE', `/v1/purchase-orders/${id}`),

  async adjustInventory(sku: string, data: { delta: number; reason: string; location_id?: string | null; note?: string }) {
    return request<InventoryItem>(`/v1/inventory/${encodeURIComponent(sku)}/adjust`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  // Images
  async uploadImage(file: File) {
    const apiKey = getKey();
    const formData = new FormData();
    formData.append('file', file);

    const res = await fetch('/v1/images', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: formData,
    });

    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: { code?: string; message?: string } };
      throw new ApiError(
        err.error?.code || 'unknown',
        res.status,
        err.error?.message || 'Upload failed'
      );
    }

    return res.json() as Promise<{ url: string; key: string }>;
  },

  // Webhooks
  async getWebhooks() {
    return request<{ items: Webhook[] }>('/v1/webhooks');
  },

  async getWebhook(id: string) {
    return request<WebhookDetail>(`/v1/webhooks/${id}`);
  },

  async createWebhook(data: { url: string; events: string[] }) {
    return request<WebhookCreated>('/v1/webhooks', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updateWebhook(id: string, data: { url?: string; events?: string[]; status?: string }) {
    return request<Webhook>(`/v1/webhooks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  async deleteWebhook(id: string) {
    return request<{ deleted: boolean }>(`/v1/webhooks/${id}`, {
      method: 'DELETE',
    });
  },

  async rotateWebhookSecret(id: string) {
    return request<{ secret: string }>(`/v1/webhooks/${id}/rotate-secret`, {
      method: 'POST',
    });
  },

  // Customers
  async getCustomers(params?: { limit?: number; cursor?: string; search?: string }) {
    const searchParams = new URLSearchParams();
    if (params?.limit) searchParams.set('limit', String(params.limit));
    if (params?.cursor) searchParams.set('cursor', params.cursor);
    if (params?.search) searchParams.set('search', params.search);
    const query = searchParams.toString();
    return request<PaginatedResponse<Customer>>(`/v1/customers${query ? `?${query}` : ''}`);
  },

  async getCustomer(id: string) {
    return request<Customer & { addresses: CustomerAddress[] }>(`/v1/customers/${id}`);
  },

  async getCustomerOrders(id: string, params?: { limit?: number; cursor?: string }) {
    const searchParams = new URLSearchParams();
    if (params?.limit) searchParams.set('limit', String(params.limit));
    if (params?.cursor) searchParams.set('cursor', params.cursor);
    const query = searchParams.toString();
    return request<PaginatedResponse<Order>>(
      `/v1/customers/${id}/orders${query ? `?${query}` : ''}`
    );
  },

  async updateCustomer(
    id: string,
    data: {
      name?: string;
      phone?: string;
      accepts_marketing?: boolean;
      metadata?: Record<string, unknown>;
    }
  ) {
    return request<Customer>(`/v1/customers/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  makeSignInLink: (id: string) => send<{ code: string; expires_at: string }>('POST', `/v1/customers/${id}/sign-in-link`, {}),

  // Payments
  async getGateways() {
    return request<{ items: Gateway[] }>('/v1/payments/gateways');
  },

  async connectGateway(id: string, credentials: Record<string, string>) {
    return request<Gateway>(`/v1/payments/gateways/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ credentials }),
    });
  },

  async activateGateway(id: string) {
    return request<{ ok: true }>(`/v1/payments/gateways/${id}/activate`, { method: 'POST' });
  },

  async disconnectGateway(id: string) {
    return request<{ ok: true }>(`/v1/payments/gateways/${id}`, { method: 'DELETE' });
  },

  // Settings
  async getSettings() {
    return request<StoreSettings>('/v1/settings');
  },

  async saveSettings(settings: StoreSettings) {
    return request<StoreSettings>('/v1/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    });
  },

  async getEmail() {
    return request<EmailSetup>('/v1/settings/email');
  },

  async saveEmail(data: { provider?: 'cloudflare' | MailerId; credentials?: Credentials; from?: string; owner_email: string | null; reply_to: string | null }) {
    return request<EmailSetup>('/v1/settings/email', { method: 'PUT', body: JSON.stringify(data) });
  },

  async switchEmail(id: EmailId, on: boolean) {
    return request<EmailSetup>(`/v1/settings/email/${id}`, { method: 'PUT', body: JSON.stringify({ on }) });
  },

  async removeEmail() {
    return request<EmailSetup>('/v1/settings/email', { method: 'DELETE' });
  },

  async testEmail(to: string) {
    return request<{ sent: true; simulated: boolean }>('/v1/settings/email/test', { method: 'POST', body: JSON.stringify({ to }) });
  },

  // Staff
  me: () => request<{ staff: Staff; role: Role; plan: Plan | null; setup_pending: boolean; pos_only: boolean }>('/v1/staff/me'),
  login: (email: string, password: string) => send<{ token: string }>('POST', '/v1/staff/login', { email, password }),
  join: (invite: string, password: string) => send<{ token: string }>('POST', '/v1/staff/join', { invite, password }),
  forgot: (email: string) => send('POST', '/v1/staff/forgot', { email }),
  logout: () => send('POST', '/v1/staff/logout'),
  getSetup: async (): Promise<SetupStatus> => {
    const res = await fetch('/v1/setup');
    if (!res.ok) throw new ApiError('unknown', res.status, res.statusText);
    return res.json();
  },
  setUp: (data: { setup_code?: string; store_name: string; name: string; email: string; password: string }) =>
    send<{ token: string }>('POST', '/v1/setup/owner', data),
  finishSetup: (answers: SetupAnswers) => send<{ ok: true }>('POST', '/v1/setup/finish', answers),
  getChecklist: () => request<{ checklist: Checklist | null; samples: Samples }>('/v1/checklist'),
  hideChecklist: () => send('DELETE', '/v1/checklist'),
  removeSamples: (kind: keyof Samples) => send<{ deleted: number; archived: number }>('DELETE', `/v1/checklist/samples/${kind}`),
  recover: (data: { setup_code: string; email: string; password: string }) =>
    send<{ token: string }>('POST', '/v1/setup/recover', data),
  getApiKeys: () =>
    request<{ items: Array<{ id: string; role: 'public' | 'admin'; created_at: string; storefront: boolean }> }>('/v1/api-keys'),
  makeApiKey: (role: 'public' | 'admin') => send<{ role: string; key: string }>('POST', '/v1/api-keys', { role }),
  deleteApiKey: (id: string) => send('DELETE', `/v1/api-keys/${id}`),
  getStaff: () => request<{ items: Staff[] }>('/v1/staff'),
  getActivity: () =>
    request<{ items: Array<{ actor: string; method: string; path: string; created_at: string }> }>('/v1/staff/activity'),
  inviteStaff: (data: { email: string; name: string; role: Role }) =>
    send<Invited>('POST', '/v1/staff', data),
  reinviteStaff: (id: string) => send<Invited>('POST', `/v1/staff/${id}/invite`),
  updateStaff: (id: string, data: { name?: string; role?: Role }) => send<Staff>('PATCH', `/v1/staff/${id}`, data),
  removeStaff: (id: string) => send('DELETE', `/v1/staff/${id}`),

  // Orders made by staff
  createOrder: (data: ManualOrder) =>
    send<{ order: Order | null; checkout_url: string | null }>('POST', '/v1/orders/manual', data),

  // Returns
  getPaymentClaims: () => request<{ items: PaymentClaim[] }>('/v1/manual-payments'),
  getPaymentScreenshot: (id: string) => fetchFile(`/v1/manual-payments/${id}/screenshot`),
  approvePaymentClaim: (id: string) =>
    send<{ status: 'approved' | 'duplicate'; order: { id: string; number: string } }>('POST', `/v1/manual-payments/${id}/approve`),
  rejectPaymentClaim: (id: string, note: string) => send<{ ok: true }>('POST', `/v1/manual-payments/${id}/reject`, { note }),
  getReturns: (status?: string) => request<{ items: ReturnRow[] }>(`/v1/returns${status ? `?status=${status}` : ''}`),
  updateReturn: (id: string, data: { status: string; reply?: string; restock?: boolean }) =>
    send<ReturnRow>('PATCH', `/v1/returns/${id}`, data),

  // Shipments
  getCouriers: (orderId: string, weight?: number) =>
    request<{ weight_g: number; cod: boolean; items: Array<{ id: number; name: string; price_cents: number; days: string }> }>(
      `/v1/shipments/options?order_id=${orderId}${weight ? `&weight_g=${weight}` : ''}`
    ),
  bookCourier: (data: { order_id: string; courier_id: number; weight_g: number }) =>
    send<{ order: Order; warnings: string[] }>('POST', '/v1/shipments', data),
  getLabel: (id: string) => send<{ label_url: string }>('POST', `/v1/shipments/${id}/label`),
  cancelShipment: (id: string) => send<Order>('POST', `/v1/shipments/${id}/cancel`),

  // Gift cards
  getGiftCards: (q: string) =>
    request<{ items: GiftCard[]; unspent_cents: number }>(`/v1/gift-cards${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  getGiftCard: (id: string) =>
    request<GiftCard & { entries: Array<{ amount_cents: number; created_at: string; order_number: string | null }> }>(
      `/v1/gift-cards/${id}`
    ),
  createGiftCard: (data: { amount_cents: number; email: string | null; note: string | null; expires_at: string | null }) =>
    send<GiftCard & { emailed: boolean }>('POST', '/v1/gift-cards', data),
  updateGiftCard: (id: string, data: { status?: string }) => send<GiftCard>('PATCH', `/v1/gift-cards/${id}`, data),

  // Locations
  getLocations: () => request<{ items: Location[] }>('/v1/locations'),
  saveLocation: (id: string | null, data: { name: string; address: string; position: number }) =>
    send<{ items: Location[] }>(id ? 'PUT' : 'POST', `/v1/locations${id ? `/${id}` : ''}`, data),
  deleteLocation: (id: string) => send<{ items: Location[] }>('DELETE', `/v1/locations/${id}`),
  transferStock: (sku: string, data: { from: string | null; to: string | null; qty: number }) =>
    send('POST', `/v1/inventory/${encodeURIComponent(sku)}/transfer`, data),

  // Files of digital products
  getFiles: (productId: string) =>
    request<{ items: Array<{ id: string; name: string; size: number }> }>(`/v1/files?product_id=${productId}`),
  uploadFile: (productId: string, file: File) =>
    request(`/v1/files?product_id=${productId}&name=${encodeURIComponent(file.name)}`, {
      method: 'POST',
      body: file,
      headers: { 'Content-Type': 'application/octet-stream' },
    }),
  deleteFile: (id: string) => send('DELETE', `/v1/files/${id}`),

  // Reports
  getGst: (month: string) => request<GstReport>(`/v1/reports/gst?month=${month}`),
  downloadGst: (month: string, section: string) =>
    download(`/v1/reports/gst.csv?month=${month}&section=${section}`, `gstr1-${section}-${month}.csv`),
  downloadOrders: (month: string) => download(`/v1/reports/orders.csv?month=${month}`, `orders-${month}.csv`),

  // Design assistant
  getAssistant: () => request<AssistantSetup>('/v1/assistant'),
  saveAssistant: (data: { service: ServiceId; api_key?: string; model: string }) => send<AssistantSetup>('PUT', '/v1/assistant', data),
  removeAssistant: (service: ServiceId) => send<AssistantSetup>('DELETE', `/v1/assistant/${service}`),
  /** The text of a page, in Markdown. */
  writeText: (data: { title: string; text: string; request: string; model?: Choice }) => send<{ text: string; model: string; hosted: Assistant | null }>('POST', '/v1/assistant/text', data),
  askAssistant: (data: { messages: { role: 'user' | 'assistant'; text: string }[]; design: Storefront | PageDesign; page?: string; template?: string; selected: string; model?: Choice }) =>
    send<AssistantAnswer>('POST', '/v1/assistant/design', data),

  // WhatsApp and courier
  getWhatsApp: () => request<WhatsAppSetup>('/v1/settings/whatsapp'),
  saveWhatsApp: (data: { phone_number_id: string; access_token?: string; language: string; enabled: boolean }) =>
    send<WhatsAppSetup>('PUT', '/v1/settings/whatsapp', data),
  switchHostedWhatsApp: (enabled: boolean) => send<WhatsAppSetup>('PUT', '/v1/settings/whatsapp/hosted', { enabled }),
  removeWhatsApp: () => send<WhatsAppSetup>('DELETE', '/v1/settings/whatsapp'),
  testWhatsApp: (to: string) => send('POST', '/v1/settings/whatsapp/test', { to }),
  getCourier: () => request<CourierSetup>('/v1/settings/courier'),
  saveCourier: (data: {
    email: string;
    password?: string;
    pickup_location?: string;
    length_cm: number;
    breadth_cm: number;
    height_cm: number;
  }) => send<CourierSetup>('PUT', '/v1/settings/courier', data),
  removeCourier: () => send<CourierSetup>('DELETE', '/v1/settings/courier'),
};
