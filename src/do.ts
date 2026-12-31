import { COLLECTION_TRIGGERS } from './lib/collections';
import { DurableObject } from 'cloudflare:workers';
import type { Statement } from './db';
import { slugify } from './lib/text';
import { SECRET_ROWS, SECRET_ROWS_START, Vault, webhookSecret } from './lib/vault';

import type { Allowance } from './lib/allowance';
import type { Assistant, ModelId, Said, Thought, Wish, Work } from './lib/assistant';
import type { Messenger, TemplateKind } from './lib/whatsapp';
import type { CloudflareMessage, EmailBinding, MailError, Mailer } from './lib/email';

export interface MerchantEnv {
  MERCHANT: DurableObjectNamespace<MerchantDO>;
  IMAGES?: R2Bucket;
  IMAGES_URL?: string;
  STORE_NAME?: string;
  PUBLIC_URL?: string;
  EMAIL?: EmailBinding;
  SECRETS_KEY?: string;
}

export type WSEventType =
  | 'cart.updated'
  | 'cart.checked_out'
  | 'order.created'
  | 'order.updated'
  | 'order.shipped'
  | 'order.refunded'
  | 'inventory.updated'
  | 'inventory.low';

export interface WSEvent {
  type: WSEventType;
  data: unknown;
  timestamp: string;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  key_hash TEXT NOT NULL UNIQUE,
  key_prefix TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('public', 'admin')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  image_url TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'draft')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS variants (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id),
  sku TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  price_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  weight_g INTEGER NOT NULL,
  dims_cm TEXT,
  image_url TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'draft')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS inventory (
  id TEXT PRIMARY KEY,
  sku TEXT NOT NULL UNIQUE,
  on_hand INTEGER NOT NULL DEFAULT 0,
  reserved INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS inventory_logs (
  id TEXT PRIMARY KEY,
  sku TEXT NOT NULL,
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('restock', 'correction', 'damaged', 'return', 'sale', 'release')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS carts (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'checked_out', 'expired')),
  customer_email TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  discount_code TEXT,
  discount_id TEXT REFERENCES discounts(id),
  discount_amount_cents INTEGER DEFAULT 0,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS cart_items (
  id TEXT PRIMARY KEY,
  cart_id TEXT NOT NULL REFERENCES carts(id),
  sku TEXT NOT NULL,
  title TEXT NOT NULL,
  qty INTEGER NOT NULL,
  unit_price_cents INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  customer_id TEXT REFERENCES customers(id),
  number TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('pending', 'paid', 'processing', 'shipped', 'delivered', 'refunded', 'canceled')),
  customer_email TEXT NOT NULL,
  shipping_name TEXT,
  shipping_phone TEXT,
  shipping_method TEXT,
  ship_to TEXT,
  subtotal_cents INTEGER NOT NULL,
  tax_cents INTEGER NOT NULL,
  shipping_cents INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  discount_code TEXT,
  discount_id TEXT REFERENCES discounts(id),
  discount_amount_cents INTEGER DEFAULT 0,
  tracking_number TEXT,
  tracking_url TEXT,
  shipped_at TEXT,
  payment_gateway TEXT,
  gateway_order_id TEXT,
  payment_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  sku TEXT NOT NULL,
  title TEXT NOT NULL,
  qty INTEGER NOT NULL,
  unit_price_cents INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS refunds (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  gateway_refund_id TEXT,
  amount_cents INTEGER NOT NULL,
  status TEXT NOT NULL,
  previous_order_status TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS discounts (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE,
  type TEXT NOT NULL CHECK (type IN ('percentage', 'fixed_amount')),
  value INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  min_purchase_cents INTEGER DEFAULT 0,
  max_discount_cents INTEGER,
  starts_at TEXT,
  expires_at TEXT,
  usage_limit INTEGER,
  usage_limit_per_customer INTEGER DEFAULT 1,
  usage_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS discount_usage (
  id TEXT PRIMARY KEY,
  discount_id TEXT NOT NULL REFERENCES discounts(id),
  order_id TEXT NOT NULL REFERENCES orders(id),
  customer_email TEXT NOT NULL,
  discount_amount_cents INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT,
  phone TEXT,
  password_hash TEXT,
  email_verified_at TEXT,
  auth_provider TEXT,
  auth_provider_id TEXT,
  accepts_marketing INTEGER DEFAULT 0,
  locale TEXT DEFAULT 'en',
  metadata TEXT,
  order_count INTEGER DEFAULT 0,
  total_spent_cents INTEGER DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_order_at TEXT
);

CREATE TABLE IF NOT EXISTS customer_addresses (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  label TEXT,
  is_default INTEGER DEFAULT 0,
  name TEXT,
  company TEXT,
  line1 TEXT NOT NULL,
  line2 TEXT,
  city TEXT NOT NULL,
  state TEXT,
  postal_code TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'IN',
  phone TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  gateway TEXT NOT NULL,
  gateway_event_id TEXT UNIQUE,
  type TEXT NOT NULL,
  payload TEXT NOT NULL,
  processed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS webhooks (
  id TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  events TEXT NOT NULL,
  secret TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY,
  webhook_id TEXT NOT NULL REFERENCES webhooks(id),
  event_type TEXT NOT NULL,
  payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'success', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_attempt_at TEXT,
  response_code INTEGER,
  response_body TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS oauth_clients (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL UNIQUE,
  client_secret_hash TEXT,
  name TEXT NOT NULL,
  redirect_uris TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS oauth_authorizations (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  scope TEXT NOT NULL,
  state TEXT,
  code_challenge TEXT NOT NULL,
  customer_email TEXT,
  magic_token_hash TEXT,
  magic_expires_at TEXT,
  code_hash TEXT,
  code_expires_at TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'authorized', 'used', 'expired')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS oauth_tokens (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  access_token_hash TEXT NOT NULL,
  refresh_token_hash TEXT NOT NULL,
  scope TEXT NOT NULL,
  access_expires_at TEXT NOT NULL,
  refresh_expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ucp_checkout_sessions (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'incomplete',
  currency TEXT NOT NULL,
  line_items TEXT NOT NULL,
  buyer TEXT,
  totals TEXT NOT NULL,
  messages TEXT,
  payment_instruments TEXT,
  checkout_session_id TEXT,
  order_id TEXT,
  order_number TEXT,
  expires_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS checkout_sessions (
  id TEXT PRIMARY KEY,
  cart_id TEXT NOT NULL REFERENCES carts(id),
  ucp_session_id TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paid', 'expired', 'canceled')),
  collect_shipping INTEGER NOT NULL DEFAULT 0,
  success_url TEXT NOT NULL,
  cancel_url TEXT NOT NULL,
  discount_reserved INTEGER NOT NULL DEFAULT 0,
  order_id TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_attempts (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES checkout_sessions(id),
  gateway TEXT NOT NULL,
  gateway_order_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL,
  details TEXT NOT NULL,
  client TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'paid', 'duplicate', 'refunded')),
  payment_id TEXT,
  last_checked_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (gateway, gateway_order_id)
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  image_url TEXT,
  parent_id TEXT REFERENCES categories(id),
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS product_categories (
  product_id TEXT NOT NULL REFERENCES products(id),
  category_id TEXT NOT NULL REFERENCES categories(id),
  PRIMARY KEY (product_id, category_id)
);

CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id),
  customer_id TEXT NOT NULL REFERENCES customers(id),
  author TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TEXT NOT NULL,
  UNIQUE (product_id, customer_id)
);

CREATE TABLE IF NOT EXISTS pages (
  slug TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS themes (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  css_hash TEXT,
  updated_at TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'upload',
  kind TEXT
);

CREATE TABLE IF NOT EXISTS theme_styles (
  hash TEXT PRIMARY KEY,
  css TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS login_codes (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- Sign-in links that staff send by hand. One for each customer.
CREATE TABLE IF NOT EXISTS login_links (
  customer_id TEXT PRIMARY KEY REFERENCES customers(id),
  code_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS staff (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  password_hash TEXT,
  invite_hash TEXT,
  invite_expires_at TEXT,
  failed_logins INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  last_login_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS staff_sessions (
  token_hash TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL REFERENCES staff(id),
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS activity (
  id TEXT PRIMARY KEY,
  actor TEXT NOT NULL,
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS gift_cards (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  initial_cents INTEGER NOT NULL,
  balance_cents INTEGER NOT NULL CHECK (balance_cents >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  email TEXT,
  note TEXT,
  order_id TEXT,
  expires_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS gift_card_holds (
  session_id TEXT NOT NULL,
  gift_card_id TEXT NOT NULL REFERENCES gift_cards(id),
  amount_cents INTEGER NOT NULL,
  PRIMARY KEY (session_id, gift_card_id)
);

CREATE TABLE IF NOT EXISTS gift_card_entries (
  id TEXT PRIMARY KEY,
  gift_card_id TEXT NOT NULL REFERENCES gift_cards(id),
  order_id TEXT,
  amount_cents INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id),
  name TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS returns (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  items TEXT NOT NULL,
  reason TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  reply TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'approved', 'rejected', 'received')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shipments (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  provider TEXT NOT NULL,
  provider_order_id TEXT NOT NULL,
  provider_shipment_id TEXT NOT NULL,
  awb TEXT,
  courier TEXT,
  status TEXT NOT NULL,
  label_url TEXT,
  last_checked_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS locations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS location_stock (
  location_id TEXT NOT NULL REFERENCES locations(id),
  sku TEXT NOT NULL,
  on_hand INTEGER NOT NULL DEFAULT 0 CHECK (on_hand >= 0),
  PRIMARY KEY (location_id, sku)
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id TEXT PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,
  supplier TEXT NOT NULL DEFAULT '',
  reference TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'ordered', 'received', 'closed')),
  location_id TEXT,
  expected_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS purchase_order_items (
  id TEXT PRIMARY KEY,
  purchase_order_id TEXT NOT NULL REFERENCES purchase_orders(id),
  variant_id TEXT NOT NULL,
  title TEXT NOT NULL,
  qty INTEGER NOT NULL CHECK (qty > 0),
  received INTEGER NOT NULL DEFAULT 0,
  rejected INTEGER NOT NULL DEFAULT 0,
  cost_cents INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS pos_shifts (
  id TEXT PRIMARY KEY,
  location_id TEXT,
  register TEXT NOT NULL,
  opened_by TEXT NOT NULL,
  opened_at TEXT NOT NULL,
  opening_cents INTEGER NOT NULL,
  closed_by TEXT,
  closed_at TEXT,
  expected_cents INTEGER,
  counted_cents INTEGER,
  note TEXT
);

CREATE TABLE IF NOT EXISTS pos_cash (
  id TEXT PRIMARY KEY,
  shift_id TEXT NOT NULL REFERENCES pos_shifts(id),
  amount_cents INTEGER NOT NULL,
  reason TEXT NOT NULL,
  staff TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pos_sales (
  order_id TEXT PRIMARY KEY,
  ref TEXT NOT NULL UNIQUE,
  shift_id TEXT,
  location_id TEXT,
  register TEXT NOT NULL,
  staff TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pos_payments (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  refund_id TEXT,
  shift_id TEXT,
  method TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  received_cents INTEGER,
  reference TEXT,
  staff TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pos_carts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  data TEXT NOT NULL,
  total_cents INTEGER NOT NULL,
  staff TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_pos_shifts_open ON pos_shifts(COALESCE(location_id, ''), register) WHERE closed_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_pos_cash_shift ON pos_cash(shift_id);
CREATE INDEX IF NOT EXISTS idx_pos_sales_created ON pos_sales(created_at);
CREATE INDEX IF NOT EXISTS idx_pos_payments_order ON pos_payments(order_id);
CREATE INDEX IF NOT EXISTS idx_pos_payments_shift ON pos_payments(shift_id);
CREATE INDEX IF NOT EXISTS idx_pos_payments_created ON pos_payments(created_at);
CREATE INDEX IF NOT EXISTS idx_purchase_order_items ON purchase_order_items(purchase_order_id);
CREATE INDEX IF NOT EXISTS idx_purchase_order_items_variant ON purchase_order_items(variant_id);
CREATE INDEX IF NOT EXISTS idx_activity_created ON activity(created_at);
CREATE INDEX IF NOT EXISTS idx_files_product ON files(product_id);
CREATE INDEX IF NOT EXISTS idx_returns_order ON returns(order_id);
CREATE INDEX IF NOT EXISTS idx_shipments_order ON shipments(order_id);
CREATE INDEX IF NOT EXISTS idx_shipments_awb ON shipments(awb);
CREATE INDEX IF NOT EXISTS idx_gift_cards_order ON gift_cards(order_id);
CREATE INDEX IF NOT EXISTS idx_product_categories_category ON product_categories(category_id);
CREATE INDEX IF NOT EXISTS idx_reviews_product ON reviews(product_id, status);
CREATE INDEX IF NOT EXISTS idx_login_codes_email ON login_codes(email, created_at);
CREATE INDEX IF NOT EXISTS idx_order_items_sku ON order_items(sku);
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at);
CREATE INDEX IF NOT EXISTS idx_api_keys_hash ON api_keys(key_hash);
CREATE INDEX IF NOT EXISTS idx_products_status ON products(status);
CREATE INDEX IF NOT EXISTS idx_variants_sku ON variants(sku);
CREATE INDEX IF NOT EXISTS idx_variants_product ON variants(product_id);
CREATE INDEX IF NOT EXISTS idx_inventory_sku ON inventory(sku);
CREATE INDEX IF NOT EXISTS idx_carts_expires ON carts(expires_at);
CREATE INDEX IF NOT EXISTS idx_carts_status ON carts(status);
CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_email ON orders(customer_email);
CREATE INDEX IF NOT EXISTS idx_discounts_code ON discounts(code);
CREATE INDEX IF NOT EXISTS idx_discounts_status ON discounts(status);
CREATE INDEX IF NOT EXISTS idx_discount_usage_order ON discount_usage(order_id);
CREATE INDEX IF NOT EXISTS idx_discount_usage_customer ON discount_usage(discount_id, customer_email);
CREATE UNIQUE INDEX IF NOT EXISTS idx_discount_usage_order_discount ON discount_usage(order_id, discount_id);
CREATE INDEX IF NOT EXISTS idx_customers_email ON customers(email);
CREATE INDEX IF NOT EXISTS idx_customer_addresses_customer ON customer_addresses(customer_id);
CREATE INDEX IF NOT EXISTS idx_webhooks_status ON webhooks(status);
CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_webhook ON webhook_deliveries(webhook_id);
CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_status ON webhook_deliveries(status);
CREATE INDEX IF NOT EXISTS idx_oauth_clients_client_id ON oauth_clients(client_id);
CREATE INDEX IF NOT EXISTS idx_oauth_authorizations_client ON oauth_authorizations(client_id);
CREATE INDEX IF NOT EXISTS idx_oauth_tokens_access ON oauth_tokens(access_token_hash);
CREATE INDEX IF NOT EXISTS idx_oauth_tokens_refresh ON oauth_tokens(refresh_token_hash);
CREATE INDEX IF NOT EXISTS idx_oauth_tokens_customer ON oauth_tokens(customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders(status, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_email_created ON orders(customer_email, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_number ON orders(number);
CREATE INDEX IF NOT EXISTS idx_variants_status ON variants(status);
CREATE INDEX IF NOT EXISTS idx_cart_items_cart_id ON cart_items(cart_id);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_refunds_order_id ON refunds(order_id);
CREATE INDEX IF NOT EXISTS idx_inventory_logs_sku_created ON inventory_logs(sku, created_at);
CREATE INDEX IF NOT EXISTS idx_customers_last_order ON customers(last_order_at);
CREATE INDEX IF NOT EXISTS idx_customers_created_at ON customers(created_at);
CREATE INDEX IF NOT EXISTS idx_events_gateway ON events(gateway, processed_at);
CREATE INDEX IF NOT EXISTS idx_events_type_processed ON events(type, processed_at);
CREATE INDEX IF NOT EXISTS idx_ucp_checkout_sessions_status ON ucp_checkout_sessions(status);
CREATE INDEX IF NOT EXISTS idx_checkout_sessions_status ON checkout_sessions(status, expires_at);
CREATE INDEX IF NOT EXISTS idx_payment_attempts_session ON payment_attempts(session_id);
CREATE INDEX IF NOT EXISTS idx_payment_attempts_status ON payment_attempts(status, created_at);
CREATE INDEX IF NOT EXISTS idx_ucp_checkout_sessions_expires ON ucp_checkout_sessions(expires_at);
`;

/** Columns added after the first release. Stores created before then get them on startup. */
const ADDED_COLUMNS: [table: string, column: string, type: string][] = [
  ['themes', 'source', `TEXT NOT NULL DEFAULT 'upload'`],
  ['themes', 'kind', 'TEXT'],
  ['pages', 'design', 'TEXT'],
  ['pages', 'draft', 'TEXT'],
  ['pages', 'published', 'INTEGER NOT NULL DEFAULT 1'],
  ['pages', 'in_footer', 'INTEGER NOT NULL DEFAULT 1'],
  ['products', 'slug', 'TEXT'],
  ['products', 'images', 'TEXT'],
  ['products', 'tags', 'TEXT'],
  ['products', 'hsn_code', 'TEXT'],
  ['products', 'gst_rate_percent', 'REAL'],
  ['products', 'seo_title', 'TEXT'],
  ['products', 'seo_description', 'TEXT'],
  ['variants', 'compare_at_cents', 'INTEGER'],
  ['orders', 'cod_fee_cents', 'INTEGER NOT NULL DEFAULT 0'],
  ['orders', 'tax_lines', 'TEXT'],
  ['orders', 'paid_at', 'TEXT'],
  ['orders', 'restocked_at', 'TEXT'],
  ['orders', 'invoice_number', 'TEXT'],
  ['orders', 'invoice_date', 'TEXT'],
  ['orders', 'invoice_seller', 'TEXT'],
  ['order_items', 'hsn_code', 'TEXT'],
  ['order_items', 'gst_rate_percent', 'REAL'],
  ['checkout_sessions', 'reminded_at', 'TEXT'],
  ['products', 'kind', `TEXT NOT NULL DEFAULT 'physical'`],
  ['products', 'option_names', 'TEXT'],
  ['variants', 'option_values', 'TEXT'],
  ['inventory', 'sell_when_empty', 'INTEGER NOT NULL DEFAULT 0'],
  ['carts', 'free_shipping', 'INTEGER NOT NULL DEFAULT 0'],
  ['checkout_sessions', 'channel', `TEXT NOT NULL DEFAULT 'online'`],
  ['orders', 'channel', `TEXT NOT NULL DEFAULT 'online'`],
  ['orders', 'gift_card_id', 'TEXT'],
  ['orders', 'gift_card_cents', 'INTEGER NOT NULL DEFAULT 0'],
  ['orders', 'buyer_company', 'TEXT'],
  ['orders', 'buyer_gstin', 'TEXT'],
  ['orders', 'whatsapp_opt_in', 'INTEGER NOT NULL DEFAULT 0'],
  ['orders', 'delivered_at', 'TEXT'],
  ['orders', 'note', 'TEXT'],
  ['orders', 'tracking_courier', 'TEXT'],
  ['order_items', 'kind', `TEXT NOT NULL DEFAULT 'physical'`],
  ['order_items', 'returned_qty', 'INTEGER NOT NULL DEFAULT 0'],
  ['order_items', 'location_id', 'TEXT'],
  ['refunds', 'gift_card_cents', 'INTEGER NOT NULL DEFAULT 0'],
  ['refunds', 'method', `TEXT NOT NULL DEFAULT 'gateway'`],
  ['refunds', 'credit_note_number', 'TEXT'],
  ['refunds', 'credit_note_date', 'TEXT'],
  ['payment_attempts', 'expires_at', 'TEXT'],
  // For payments that staff approve (see lib/manual-payments.ts).
  ['payment_attempts', 'utr', 'TEXT'],
  ['payment_attempts', 'claimed_at', 'TEXT'],
  ['payment_attempts', 'rejected_at', 'TEXT'],
  ['payment_attempts', 'reject_note', 'TEXT'],
  ['payment_attempts', 'screenshot', 'TEXT'],
  ['products', 'description_html', 'TEXT'],
  ['products', 'vendor', 'TEXT'],
  ['products', 'product_type', 'TEXT'],
  // An archived product also has the status draft and an unlisted one active, so that whatever
  // only looks at the status stays right.
  ['products', 'archived', 'INTEGER NOT NULL DEFAULT 0'],
  ['products', 'unlisted', 'INTEGER NOT NULL DEFAULT 0'],
  ['products', 'publish_at', 'TEXT'],
  ['products', 'country_of_origin', 'TEXT'],
  ['products', 'details', 'TEXT'],
  // The status draft is a variant that was taken away but is part of an order.
  ['variants', 'position', 'INTEGER NOT NULL DEFAULT 0'],
  ['variants', 'barcode', 'TEXT'],
  ['variants', 'cost_cents', 'INTEGER'],
  ['variants', 'unit_price', 'TEXT'],
  // Without tracking, sell_when_empty is always 1.
  ['inventory', 'tracked', 'INTEGER NOT NULL DEFAULT 1'],
  // Not part of on_hand here: damaged, being checked, or kept back.
  ['inventory', 'unavailable', 'INTEGER NOT NULL DEFAULT 0'],
  ['inventory_logs', 'location_id', 'TEXT'],
  ['inventory_logs', 'detail', 'TEXT'],
  ['inventory_logs', 'note', 'TEXT'],
  ['inventory_logs', 'actor', 'TEXT'],
  ['discounts', 'title', 'TEXT'],
  ['discounts', 'automatic', 'INTEGER NOT NULL DEFAULT 0'],
  ['discounts', 'free_shipping', 'INTEGER NOT NULL DEFAULT 0'],
  ['discounts', 'category_id', 'TEXT'],
  // See lib/collections.ts. Null means filled by hand.
  ['categories', 'rules', 'TEXT'],
  ['categories', 'sort', "TEXT NOT NULL DEFAULT 'newest'"],
  ['categories', 'in_menu', 'INTEGER NOT NULL DEFAULT 1'],
  ['categories', 'seo_title', 'TEXT'],
  ['categories', 'seo_description', 'TEXT'],
  // Null comes last.
  ['product_categories', 'position', 'INTEGER'],
  ['discounts', 'buy_qty', 'INTEGER'],
  ['discounts', 'get_qty', 'INTEGER'],
  // See routes/pos.ts. The price before staff changed it, and what they wrote about the item.
  ['order_items', 'full_price_cents', 'INTEGER'],
  ['order_items', 'note', 'TEXT'],
  ['staff', 'pin_hash', 'TEXT'],
  ['staff', 'pin_failures', 'INTEGER NOT NULL DEFAULT 0'],
  ['staff', 'pin_locked_until', 'TEXT'],
  // Apart from an invitation, so that whoever asks for a reset cannot make one useless.
  ['staff', 'reset_hash', 'TEXT'],
  ['staff', 'reset_expires_at', 'TEXT'],
  // Started with a PIN, so it only opens the point of sale.
  ['staff_sessions', 'pos_only', 'INTEGER NOT NULL DEFAULT 0'],
];

export class MerchantDO extends DurableObject<MerchantEnv> {
  private sql: SqlStorage;
  private sessions: Map<WebSocket, { topics: Set<string> }> = new Map();
  private initialized = false;
  private vault: Vault;

  constructor(ctx: DurableObjectState, env: MerchantEnv) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.vault = new Vault(env.SECRETS_KEY, ctx.id.toString());
  }

  private ensureInitialized(): void {
    if (this.initialized) return;
    const statements = SCHEMA.split(';')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    for (const stmt of statements) {
      this.sql.exec(stmt);
    }
    this.ctx.storage.transactionSync(() => this.upgrade());
    this.initialized = true;
  }

  private upgrade(): void {
    for (const [table, column, type] of ADDED_COLUMNS) {
      const exists = this.sql
        .exec(`SELECT 1 FROM pragma_table_info('${table}') WHERE name = '${column}'`)
        .toArray().length;
      if (exists) continue;
      this.sql.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
      // Everything sold before cash on delivery existed was paid for up front.
      if (column === 'paid_at') this.sql.exec(`UPDATE orders SET paid_at = created_at`);
      if (column === 'delivered_at') {
        this.sql.exec(`UPDATE orders SET delivered_at = COALESCE(shipped_at, created_at) WHERE status = 'delivered'`);
      }
    }
    for (const p of this.sql.exec(`SELECT id, title FROM products WHERE slug IS NULL`).toArray()) {
      const slug = slugify(String(p.title)) || 'product';
      const taken = this.sql.exec(`SELECT 1 FROM products WHERE slug = ?`, slug).toArray().length;
      this.sql.exec(
        `UPDATE products SET slug = ? WHERE id = ?`,
        taken ? `${slug}-${String(p.id).slice(0, 8)}` : slug,
        p.id
      );
    }
    for (const trigger of COLLECTION_TRIGGERS) this.sql.exec(trigger);
    // Carts store emails in lower case, so a returning customer must be found that way.
    this.sql.exec(`UPDATE OR IGNORE customers SET email = lower(email) WHERE email != lower(email)`);
    this.sql.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_products_slug ON products(slug)`);
    this.sql.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_invoice ON orders(invoice_number)`);
    this.sql.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_refunds_credit_note ON refunds(credit_note_number)`);
  }

  async fetch(request: Request): Promise<Response> {
    this.ensureInitialized();

    const url = new URL(request.url);

    if (request.headers.get('Upgrade') === 'websocket') {
      return this.handleWebSocketUpgrade(request);
    }

    if (url.pathname === '/health') {
      return Response.json({ ok: true, storage: 'sqlite' });
    }

    return new Response('Not found', { status: 404 });
  }

  query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): T[] {
    this.ensureInitialized();
    const cursor = this.sql.exec(sql, ...params);
    return cursor.toArray() as T[];
  }

  run(sql: string, params: unknown[] = []): { changes: number } {
    this.ensureInitialized();
    this.sql.exec(sql, ...params);
    const [result] = this.sql.exec('SELECT changes() as changes').toArray() as [{ changes: number }];
    return { changes: result.changes };
  }

  /**
   * Runs statements as one transaction. If a `mustChange` statement changes no rows,
   * everything is rolled back and its index is returned in `failed`.
   */
  batch(statements: Statement[]): { failed: number | null } {
    this.ensureInitialized();
    let failed: number | null = null;
    try {
      this.ctx.storage.transactionSync(() => {
        statements.forEach((s, i) => {
          if (this.run(s.sql, s.params).changes === 0 && s.mustChange) {
            failed = i;
            throw new Error('rollback');
          }
        });
      });
    } catch (err) {
      if (failed === null) throw err;
    }
    return { failed };
  }

  /** Encrypts a key or password before it is saved. Without SECRETS_KEY it stays as it is. See lib/vault.ts. */
  async seal(name: string, text: string): Promise<{ value: string } | { error: string }> {
    if (!this.vault.on) return { value: text };
    if (this.vault.problem) return { error: this.vault.problem };
    return { value: await this.vault.seal(name, text) };
  }

  /** Null when it was encrypted with a key that this store no longer has. */
  async open(name: string, text: string): Promise<string | null> {
    const opened = await this.vault.open(name, text);
    if (opened === null) console.error(`${name} cannot be read. It was encrypted with another SECRETS_KEY`);
    return opened;
  }

  /** Encrypts what was saved before there was a SECRETS_KEY, or with the one before it. */
  async sealSecrets(): Promise<number> {
    if (!this.vault.on) return 0;
    if (this.vault.problem) {
      console.error(this.vault.problem);
      return 0;
    }
    const rows = this.query<{ key: string; value: string }>(`SELECT key, value FROM config WHERE key IN (${SECRET_ROWS.map(() => '?').join(', ')}) OR substr(key, 1, ?) = ?`, [
      ...SECRET_ROWS,
      SECRET_ROWS_START.length,
      SECRET_ROWS_START,
    ]);
    const webhooks = this.query<{ id: string; secret: string }>(`SELECT id, secret FROM webhooks`);
    const places = [
      ...rows.map(({ key, value }) => ({ name: key, text: value, sql: `UPDATE config SET value = ? WHERE key = ? AND value = ?`, id: key })),
      ...webhooks.map(({ id, secret }) => ({ name: webhookSecret(id), text: secret, sql: `UPDATE webhooks SET secret = ? WHERE id = ? AND secret = ?`, id })),
    ];
    let changed = 0;
    for (const { name, text, sql, id } of places) {
      if (await this.vault.isCurrent(text)) continue;
      const opened = await this.open(name, text);
      // Someone may have saved a new one in the meantime, which then stays.
      if (opened !== null) changed += this.run(sql, [await this.vault.seal(name, opened), id, text]).changes;
    }
    return changed;
  }

  private handleWebSocketUpgrade(request: Request): Response {
    const url = new URL(request.url);
    const topics = url.searchParams.get('topics')?.split(',') || ['*'];

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.ctx.acceptWebSocket(server);
    this.sessions.set(server, { topics: new Set(topics) });

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    try {
      const data = JSON.parse(message as string);
      const session = this.sessions.get(ws);
      if (!session) return;

      if (data.action === 'subscribe' && data.topic) {
        session.topics.add(data.topic);
      } else if (data.action === 'unsubscribe' && data.topic) {
        session.topics.delete(data.topic);
      }
    } catch {}
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    this.sessions.delete(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.sessions.delete(ws);
  }

  // Email is sent from here and not from the request, so that whoever hosts many stores can choose
  // the sender and limit each store by extending this class.
  async mailer(): Promise<Mailer> {
    return { cloudflare: Boolean(this.env.EMAIL), hosted: null };
  }

  /**
   * Returns what went wrong, because an error loses its code on the way out of a Durable Object.
   * `basic` is for whoever hosts stores: people need this email to get into their account.
   */
  async sendMail(message: CloudflareMessage, _basic = false): Promise<MailError | null> {
    if (!this.env.EMAIL) return { code: 'E_NO_BINDING', message: 'This store was deployed without Cloudflare email. Add "send_email" to wrangler.jsonc and deploy again.' };
    try {
      await this.env.EMAIL.send(message);
      return null;
    } catch (err) {
      const { code = 'E_UNKNOWN', message } = err as { code?: string; message: string };
      return { code, message };
    }
  }

  /** Null: only the owner's own number sends WhatsApp messages. Extend this class to offer one for many stores. */
  async messenger(): Promise<Messenger | null> {
    return null;
  }

  /** Sends from the number that messenger() offers. Returns what went wrong. */
  async sendWhatsApp(_phone: string, _kind: TemplateKind, _values: string[]): Promise<string | null> {
    return 'This store has no WhatsApp number';
  }

  /** Null: the design assistant works with the owner's own key. Extend this class to offer one for many stores. */
  async assistant(): Promise<Assistant | null> {
    return null;
  }

  /** What kind of work a request is. */
  async decide(_wish: Wish): Promise<Work> {
    return 'design';
  }

  /** Asks the model that assistant() offers. */
  async think(_messages: Said[], _model: ModelId): Promise<Thought> {
    return { error: 'This store has no assistant' };
  }

  /** No limit. Extend this class to set one. */
  async allowance(): Promise<Allowance | null> {
    return null;
  }

  broadcast(event: WSEvent): void {
    const message = JSON.stringify(event);
    const eventTopic = event.type.split('.')[0];

    for (const [ws, session] of this.sessions) {
      if (session.topics.has('*') || session.topics.has(eventTopic) || session.topics.has(event.type)) {
        try {
          ws.send(message);
        } catch {
          this.sessions.delete(ws);
        }
      }
    }
  }

  /** Puts products in the store whose time has come, and wakes up for the next one. */
  async publishDue(): Promise<void> {
    this.ensureInitialized();
    this.run(`UPDATE products SET status = 'active', publish_at = NULL WHERE publish_at <= ? AND status = 'draft' AND archived = 0`, [
      new Date().toISOString(),
    ]);
    const [{ next }] = this.query<{ next: string | null }>(
      `SELECT MIN(publish_at) AS next FROM products WHERE publish_at IS NOT NULL AND status = 'draft' AND archived = 0`
    );
    if (next) await this.ctx.storage.setAlarm(Date.parse(next));
    else await this.ctx.storage.deleteAlarm();
  }
  async alarm(): Promise<void> {
    await this.publishDue();
  }

  async cleanupExpiredCarts(): Promise<number> {
    this.ensureInitialized();

    const now = new Date().toISOString();

    // Open carts hold no stock. Stock is reserved at checkout and released with the
    // checkout session (see sweepPayments in lib/checkout.ts).
    const { changes } = this.run(
      `UPDATE carts SET status = 'expired', updated_at = ? WHERE status = 'open' AND expires_at < ?`,
      [now, now]
    );
    this.run(`DELETE FROM activity WHERE created_at < ?`, [new Date(Date.now() - 90 * 86_400_000).toISOString()]);
    return changes;
  }
}
