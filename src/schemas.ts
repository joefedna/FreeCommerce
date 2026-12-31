import { z } from '@hono/zod-openapi';
import { COLLECTION_SORTS } from './lib/catalog';
import { Gstin, INDIAN_STATES } from './lib/india';
import { OFFLINE_METHODS } from './lib/orders';

// ============================================================
// COMMON SCHEMAS
// ============================================================

export const IdParam = z.object({
  id: z.string().uuid().openapi({ param: { name: 'id', in: 'path' }, example: '550e8400-e29b-41d4-a716-446655440000' }),
});

export const PaginationQuery = z.object({
  limit: z.string().optional().openapi({ param: { name: 'limit', in: 'query' }, example: '20' }),
  cursor: z.string().optional().openapi({ param: { name: 'cursor', in: 'query' } }),
});

export const PaginationResponse = z.object({
  has_more: z.boolean(),
  next_cursor: z.string().nullable(),
});

export const ErrorResponse = z.object({
  error: z.object({
    code: z.string().openapi({ example: 'invalid_request' }),
    message: z.string().openapi({ example: 'Invalid request parameters' }),
    details: z.record(z.unknown()).optional(),
  }),
}).openapi('Error');

// ============================================================
// VARIANT SCHEMAS
// ============================================================

export const ProductKind = z.enum(['physical', 'digital', 'gift_card']);

const UNITS = ['mg', 'g', 'kg', 'ml', 'l', 'cm', 'm', 'sqm', 'pc'] as const;
export const UnitPrice = z
  .object({ amount: z.number().positive().max(1e6), unit: z.enum(UNITS), per: z.number().positive().max(1e6), per_unit: z.enum(UNITS) })
  .openapi({ example: { amount: 250, unit: 'g', per: 1, per_unit: 'kg' }, description: 'How much is in it, and the amount to show a price for' });
const StockAt = z.array(z.object({ id: z.string().nullable(), name: z.string(), on_hand: z.number().int() }));

export const VariantResponse = z.object({
  id: z.string().uuid(),
  sku: z.string().openapi({ example: 'TEE-BLK-M' }),
  title: z.string().openapi({ example: 'Black / Medium' }),
  price_cents: z.number().int().openapi({ example: 79900 }),
  compare_at_cents: z.number().int().nullable().openapi({ example: 99900, description: 'Price before a sale' }),
  image_url: z.string().nullable().openapi({ example: 'https://example.com/image.jpg' }),
  option_values: z.array(z.string()).openapi({ example: ['Black', 'M'], description: 'One for each option of the product' }),
  weight_g: z.number().int().openapi({ example: 250 }),
  in_stock: z.boolean(),
  sell_when_empty: z.boolean().openapi({ description: 'Can be ordered with no stock' }),
  tracked: z.boolean().openapi({ description: 'False when its stock is not counted' }),
  barcode: z.string().nullable().openapi({ example: '8901234567890' }),
  unit_price: UnitPrice.nullable(),
  available: z.number().int().optional().openapi({ description: 'Admin only' }),
  unavailable: z.number().int().optional().openapi({ description: 'Set aside, for example damaged. Admin only' }),
  cost_cents: z.number().int().nullable().optional().openapi({ description: 'What it costs the store. Admin only' }),
  locations: StockAt.optional().openapi({ description: 'Admin only, for a single product' }),
}).openapi('Variant');

export const CreateVariantBody = z.object({
  sku: z.string().min(1).openapi({ example: 'TEE-BLK-M' }),
  title: z.string().min(1).openapi({ example: 'Black / Medium' }),
  price_cents: z.number().int().min(0).openapi({ example: 79900 }),
  compare_at_cents: z.number().int().min(0).nullable().optional().openapi({ example: 99900 }),
  image_url: z.string().url().optional().openapi({ example: 'https://example.com/image.jpg' }),
  weight_g: z.number().int().min(0).max(100000).optional().openapi({ example: 250 }),
  option_values: z.array(z.string().trim().min(1).max(60)).max(3).optional().openapi({ example: ['Black', 'M'] }),
  sell_when_empty: z.boolean().optional(),
  barcode: z.string().trim().max(60).nullable().optional().openapi({ example: '8901234567890' }),
  cost_cents: z.number().int().min(0).nullable().optional(),
  tracked: z.boolean().optional().openapi({ description: 'False to sell without counting stock' }),
  unit_price: UnitPrice.nullable().optional(),
}).openapi('CreateVariant');

/** A variant in the full list that is saved with its product. */
export const VariantLine = z.object({
  id: z.string().uuid().optional().openapi({ description: 'Leave out for a new one' }),
  sku: z.string().trim().max(100).optional().openapi({ description: 'Made from the title when empty' }),
  title: z.string().trim().max(130).optional().openapi({ description: 'Only used without options' }),
  option_values: z.array(z.string().trim().min(1).max(60)).max(3).optional(),
  price_cents: z.number().int().min(0),
  compare_at_cents: z.number().int().min(0).nullable().optional(),
  image_url: z.string().url().regex(/^https?:/i, 'Must be a web address').nullable().optional(),
  weight_g: z.number().int().min(0).max(100000).optional(),
  sell_when_empty: z.boolean().optional(),
  barcode: z.string().trim().max(60).nullable().optional().openapi({ example: '8901234567890' }),
  cost_cents: z.number().int().min(0).nullable().optional(),
  tracked: z.boolean().optional().openapi({ description: 'False to sell without counting stock' }),
  unit_price: UnitPrice.nullable().optional(),
  stock: z
    .array(z.object({ location_id: z.string().nullable(), change: z.number().int().min(-1_000_000).max(1_000_000) }))
    .max(100)
    .optional()
    .openapi({ description: 'What to add or take away at each location. Null is the main one' }),
}).openapi('VariantLine');

export const UpdateVariantBody = z.object({
  sku: z.string().min(1).optional(),
  title: z.string().min(1).optional(),
  price_cents: z.number().int().min(0).optional(),
  compare_at_cents: z.number().int().min(0).nullable().optional(),
  image_url: z.string().url().nullable().optional(),
  weight_g: z.number().int().min(0).max(100000).optional().openapi({ example: 250 }),
  option_values: z.array(z.string().trim().min(1).max(60)).max(3).optional().openapi({ example: ['Black', 'M'] }),
  sell_when_empty: z.boolean().optional(),
  barcode: z.string().trim().max(60).nullable().optional().openapi({ example: '8901234567890' }),
  cost_cents: z.number().int().min(0).nullable().optional(),
  tracked: z.boolean().optional().openapi({ description: 'False to sell without counting stock' }),
  unit_price: UnitPrice.nullable().optional(),
}).openapi('UpdateVariant');

// ============================================================
// PRODUCT SCHEMAS
// ============================================================

export const ProductStatus = z
  .enum(['active', 'draft', 'unlisted', 'archived'])
  .openapi({ description: 'Unlisted products can be bought by people with the link, and are not in lists or search' });

export const ProductResponse = z.object({
  id: z.string().uuid(),
  slug: z.string().openapi({ example: 'classic-t-shirt' }),
  title: z.string().openapi({ example: 'Classic T-Shirt' }),
  description: z.string().nullable().openapi({ example: 'A comfortable cotton tee' }),
  description_html: z.string().nullable().openapi({ description: 'Null when the description is plain text' }),
  status: ProductStatus,
  publish_at: z.string().nullable().openapi({ description: 'When a draft goes live by itself' }),
  kind: ProductKind,
  vendor: z.string().nullable().openapi({ example: 'Kochi Looms' }),
  product_type: z.string().nullable().openapi({ example: 'Shirt' }),
  country_of_origin: z.string().nullable().openapi({ example: 'India' }),
  details: z.array(z.object({ name: z.string(), value: z.string() })).openapi({ example: [{ name: 'Fabric', value: 'Cotton' }] }),
  option_names: z.array(z.string()).openapi({ example: ['Colour', 'Size'] }),
  images: z.array(z.string()),
  image_url: z.string().nullable(),
  tags: z.array(z.string()),
  categories: z.array(z.object({ id: z.string(), slug: z.string(), name: z.string() })),
  hsn_code: z.string().nullable(),
  gst_rate_percent: z.number().nullable().openapi({ description: 'Null uses the store rate' }),
  seo_title: z.string().nullable(),
  seo_description: z.string().nullable(),
  rating: z.object({ average: z.number().nullable(), count: z.number().int() }),
  in_stock: z.boolean(),
  created_at: z.string().datetime(),
  variants: z.array(VariantResponse),
}).openapi('Product');

export const ProductListResponse = z.object({
  items: z.array(ProductResponse),
  total: z.number().int(),
  sort: z.enum(COLLECTION_SORTS).openapi({ description: 'The order they are in' }),
  pagination: PaginationResponse,
}).openapi('ProductList');

const ProductDetails = z.object({
  description: z.string().max(20000).nullable().optional().openapi({ example: 'A comfortable cotton tee' }),
  description_html: z.string().max(50000).nullable().optional().openapi({ description: 'Replaces the plain description too. Unsafe tags are removed' }),
  status: ProductStatus.optional(),
  publish_at: z.string().datetime({ offset: true }).nullable().optional().openapi({ description: 'Needs the status draft' }),
  vendor: z.string().trim().max(120).nullable().optional(),
  product_type: z.string().trim().max(120).nullable().optional(),
  country_of_origin: z.string().trim().max(60).nullable().optional(),
  details: z.array(z.object({ name: z.string().trim().min(1).max(60), value: z.string().trim().min(1).max(1000) })).max(50).optional(),
  variants: z.array(VariantLine).max(2000).optional().openapi({ description: 'The whole list, in order. Those left out are removed' }),
  kind: ProductKind.optional().openapi({ description: 'digital and gift_card products need no delivery' }),
  option_names: z.array(z.string().trim().min(1).max(40)).max(3).optional().openapi({ example: ['Colour', 'Size'] }),
  slug: z.string().trim().min(1).max(80).optional().openapi({ example: 'classic-t-shirt' }),
  images: z.array(z.string().url().regex(/^https?:/i, 'Must be a web address')).max(250).optional(),
  tags: z.array(z.string().trim().min(1).max(60)).max(250).optional().openapi({ example: ['cotton', 'summer'] }),
  category_ids: z.array(z.string()).max(20).optional(),
  hsn_code: z.string().trim().regex(/^(\d{4}|\d{6}|\d{8})$/, 'HSN codes have 4, 6 or 8 digits').nullable().optional(),
  gst_rate_percent: z.number().min(0).max(100).nullable().optional(),
  seo_title: z.string().trim().max(120).nullable().optional(),
  seo_description: z.string().trim().max(320).nullable().optional(),
});

export const CreateProductBody = ProductDetails.extend({
  title: z.string().trim().min(1).max(200).openapi({ example: 'Classic T-Shirt' }),
}).openapi('CreateProduct');

export const UpdateProductBody = ProductDetails.extend({
  title: z.string().trim().min(1).max(200).optional(),
}).openapi('UpdateProduct');

const query = (name: string, description?: string) => ({ param: { name, in: 'query' as const }, description });
const paiseQuery = (name: string) => z.coerce.number().int().min(0).optional().openapi({ ...query(name, 'In paise'), type: 'integer' });
const flagQuery = (name: string) => z.enum(['true', 'false']).optional().openapi(query(name));

export const ProductQuery = PaginationQuery.extend({
  q: z.string().max(100).optional().openapi(query('q', 'Search words')),
  category: z.string().optional().openapi(query('category', 'Slug or ID of a collection. Includes the collections inside it')),
  tag: z.string().optional().openapi(query('tag')),
  vendor: z.string().optional().openapi(query('vendor')),
  type: z.string().optional().openapi(query('type')),
  min_price: paiseQuery('min_price'),
  max_price: paiseQuery('max_price'),
  in_stock: flagQuery('in_stock'),
  on_sale: flagQuery('on_sale'),
  sort: z.enum(COLLECTION_SORTS).optional().openapi(query('sort', 'A collection has its own order without it. `manual` is the order made by hand')),
  status: ProductStatus.optional().openapi(query('status', 'Admin only')),
});

// ============================================================
// INVENTORY SCHEMAS
// ============================================================

export const InventoryItem = z.object({
  sku: z.string().openapi({ example: 'TEE-BLK-M' }),
  on_hand: z.number().int().openapi({ example: 100 }),
  reserved: z.number().int().openapi({ example: 5 }),
  available: z.number().int().openapi({ example: 95 }),
}).openapi('InventoryItem');

export const InventoryItemWithDetails = InventoryItem.extend({
  variant_title: z.string().nullable().openapi({ example: 'Black / Medium' }),
  product_title: z.string().nullable().openapi({ example: 'Classic T-Shirt' }),
  sell_when_empty: z.boolean(),
  tracked: z.boolean(),
  unavailable: z.number().int().openapi({ description: 'Set aside. Part of on_hand' }),
  incoming: z.number().int().openapi({ description: 'Ordered from suppliers and not received yet' }),
  product_id: z.string().nullable(),
  variant_id: z.string().nullable(),
  barcode: z.string().nullable(),
  cost_cents: z.number().int().nullable(),
  price_cents: z.number().int().nullable(),
  image_url: z.string().nullable(),
  locations: StockAt.openapi({ description: 'What can be sold or is reserved at each location' }),
}).openapi('InventoryItemWithDetails');

export const InventoryListResponse = z.object({
  items: z.array(InventoryItemWithDetails),
  pagination: PaginationResponse,
}).openapi('InventoryList');

export const InventorySingleResponse = InventoryItemWithDetails.openapi('InventorySingle');

export const InventoryQuery = PaginationQuery.extend({
  sku: z.string().optional().openapi({ param: { name: 'sku', in: 'query' }, example: 'TEE-BLK-M' }),
  low_stock: z.string().optional().openapi({ param: { name: 'low_stock', in: 'query' } }),
});

export const AdjustmentReason = z.enum(['restock', 'correction', 'damaged', 'return']);

export const AdjustInventoryBody = z.object({
  delta: z.number().int().openapi({ example: 50, description: 'Positive to add, negative to subtract' }),
  reason: AdjustmentReason.openapi({ example: 'restock' }),
  location_id: z.string().nullable().optional().openapi({ description: 'Null or omitted is the main location' }),
  note: z.string().trim().max(200).optional(),
}).openapi('AdjustInventory');

export const SkuParam = z.object({
  sku: z.string().openapi({ param: { name: 'sku', in: 'path' }, example: 'TEE-BLK-M' }),
});

// ============================================================
// CART / CHECKOUT SCHEMAS
// ============================================================

export const CartItem = z.object({
  sku: z.string(),
  title: z.string(),
  qty: z.number().int().positive(),
  unit_price_cents: z.number().int(),
});

export const CartTotals = z.object({
  subtotal_cents: z.number().int(),
  discount_cents: z.number().int(),
  shipping_cents: z.number().int(),
  tax_cents: z.number().int(),
  total_cents: z.number().int(),
});

const AppliedDiscount = z.object({
  code: z.string().openapi({ description: 'The code, or the title of an automatic offer' }),
  type: z.enum(['percentage', 'fixed_amount']),
  amount_cents: z.number().int(),
  free_shipping: z.boolean(),
});
export const CartDiscount = AppliedDiscount.nullable();

export const CartResponse = z.object({
  id: z.string().uuid(),
  status: z.enum(['open', 'checked_out', 'expired']),
  currency: z.string().openapi({ example: 'INR' }),
  customer_email: z.string().email(),
  items: z.array(CartItem),
  discount: CartDiscount.optional(),
  totals: CartTotals.optional(),
  expires_at: z.string().datetime(),
}).openapi('Cart');

export const CreateCartBody = z.object({
  customer_email: z.string().email().openapi({ example: 'customer@example.com' }),
}).openapi('CreateCart');

export const AddCartItemsBody = z.object({
  items: z.array(z.object({
    sku: z.string().min(1).openapi({ example: 'TEE-BLK-M' }),
    qty: z.number().int().positive().openapi({ example: 2 }),
  })).min(1),
}).openapi('AddCartItems');

// The checkout page sends the customer to these, so javascript: and similar must not pass.
const WebUrl = z.string().url().regex(/^https?:\/\//i, 'Must be an http or https URL');

export const CheckoutBody = z.object({
  success_url: WebUrl.openapi({ example: 'https://example.com/success' }),
  cancel_url: WebUrl.openapi({ example: 'https://example.com/cancel' }),
  collect_shipping: z.boolean().optional().default(false).openapi({
    description: 'Ask for a delivery address and offer the shipping rates from store settings',
  }),
}).openapi('Checkout');

export const CheckoutResponse = z.object({
  checkout_url: z.string().url(),
  checkout_session_id: z.string(),
}).openapi('CheckoutResult');

export const ApplyDiscountBody = z.object({
  code: z.string().min(1).openapi({ example: 'SAVE10' }),
}).openapi('ApplyDiscount');

export const ApplyDiscountResponse = z.object({
  discount: AppliedDiscount,
  totals: CartTotals,
}).openapi('ApplyDiscountResult');

export const CartIdParam = z.object({
  cartId: z.string().uuid().openapi({ param: { name: 'cartId', in: 'path' } }),
});

// ============================================================
// ORDER SCHEMAS
// ============================================================

export const OrderStatus = z.enum(['pending', 'paid', 'processing', 'shipped', 'delivered', 'refunded', 'canceled']);

export const OrderItem = z.object({
  sku: z.string(),
  title: z.string(),
  qty: z.number().int(),
  unit_price_cents: z.number().int(),
  kind: z.enum([...ProductKind.options, 'custom']).openapi({ description: 'custom is not in the catalogue: staff typed it at the point of sale' }),
  returned_qty: z.number().int(),
  full_price_cents: z.number().int().nullable().openapi({ description: 'The price before staff changed it' }),
  note: z.string().nullable(),
});

export const ShippingAddress = z.object({
  line1: z.string(),
  line2: z.string().nullable().optional(),
  city: z.string(),
  state: z.string().nullable().optional(),
  postal_code: z.string(),
  country: z.string(),
}).nullable();

export const ReturnResponse = z.object({
  id: z.string(),
  items: z.array(z.object({ sku: z.string(), title: z.string(), qty: z.number().int() })),
  reason: z.string(),
  note: z.string(),
  reply: z.string(),
  status: z.enum(['requested', 'approved', 'rejected', 'received']),
  created_at: z.string(),
}).openapi('Return');

export const ShipmentResponse = z.object({
  id: z.string(),
  courier: z.string().nullable(),
  awb: z.string().nullable(),
  status: z.string(),
  label_url: z.string().nullable(),
  created_at: z.string(),
}).openapi('Shipment');

export const OrderResponse = z.object({
  id: z.string().uuid(),
  number: z.string().openapi({ example: 'ORD-241231-A7K2' }),
  status: OrderStatus,
  channel: z.enum(['online', 'link', 'manual', 'in_store']),
  customer_email: z.string().openapi({ description: 'Empty for a walk-in customer' }),
  customer_id: z.string().uuid().nullable(),
  shipping: z.object({
    name: z.string().nullable(),
    phone: z.string().nullable(),
    method: z.string().nullable(),
    address: ShippingAddress,
  }),
  amounts: z.object({
    subtotal_cents: z.number().int(),
    discount_cents: z.number().int(),
    tax_cents: z.number().int(),
    shipping_cents: z.number().int(),
    cod_fee_cents: z.number().int(),
    total_cents: z.number().int(),
    gift_card_cents: z.number().int(),
    payable_cents: z.number().int().openapi({ description: 'The total less what a gift card paid' }),
    currency: z.string(),
  }),
  buyer: z.object({ gstin: z.string(), company: z.string().nullable() }).nullable(),
  discount: z.object({
    code: z.string(),
    amount_cents: z.number().int(),
  }).nullable(),
  tracking: z.object({
    courier: z.string().nullable(),
    number: z.string().nullable(),
    url: z.string().nullable(),
    shipped_at: z.string().nullable(),
    delivered_at: z.string().nullable(),
  }),
  payment: z.object({
    gateway: z.string().openapi({ example: 'razorpay' }),
    gateway_order_id: z.string().nullable(),
    payment_id: z.string().nullable(),
    paid: z.boolean().openapi({ description: 'False for cash on delivery until it is delivered' }),
    paid_at: z.string().nullable(),
    by_hand: z.boolean().openapi({ description: 'True when no gateway took the money, so refunds are only recorded' }),
  }).nullable(),
  invoice: z.object({ number: z.string(), path: z.string() }).nullable(),
  items: z.array(OrderItem),
  note: z.string().nullable(),
  whatsapp_opt_in: z.boolean(),
  downloads: z.array(z.object({ name: z.string(), size: z.number(), path: z.string() })),
  gift_cards: z.array(z.object({ code: z.string(), amount_cents: z.number().int() })),
  returns: z.array(ReturnResponse),
  refunds: z.array(z.object({
    id: z.string(),
    amount_cents: z.number().int(),
    status: z.string(),
    method: z.string().openapi({ description: 'gateway, or manual when staff returned the money' }),
    created_at: z.string(),
    credit_note: z.object({ number: z.string(), path: z.string() }).nullable(),
  })),
  shipments: z.array(ShipmentResponse),
  till: z.object({
    staff: z.string().nullable(),
    register: z.string().nullable(),
    location: z.string().nullable(),
    payments: z.array(z.object({
      method: z.string(),
      amount_cents: z.number().int().openapi({ description: 'Negative when it went back to the customer' }),
      received_cents: z.number().int().nullable(),
      reference: z.string().nullable(),
      refund_id: z.string().nullable(),
      staff: z.string(),
      created_at: z.string(),
    })),
  }).nullable().openapi({ description: 'Null when it was not sold at the point of sale' }),
  created_at: z.string().datetime(),
}).openapi('Order');

export const OrderListResponse = z.object({
  items: z.array(OrderResponse),
  pagination: PaginationResponse,
}).openapi('OrderList');

export const OrderQuery = PaginationQuery.extend({
  status: z
    .string()
    .refine((list) => list.split(',').every((s) => OrderStatus.safeParse(s).success), `Use ${OrderStatus.options.join(', ')}, or several with commas`)
    .optional()
    .openapi({ param: { name: 'status', in: 'query' }, example: 'paid,processing', description: `One or more of ${OrderStatus.options.join(', ')}, with commas between them` }),
  email: z.string().email().optional().openapi({ param: { name: 'email', in: 'query' } }),
  q: z.string().trim().max(100).optional().openapi({ param: { name: 'q', in: 'query' }, description: 'Order number, name, email or phone' }),
});

export const UpdateOrderBody = z.object({
  status: OrderStatus.optional(),
  tracking_courier: z.string().trim().max(60).nullable().optional().openapi({
    example: 'Blue Dart',
    description: 'Who carries the parcel. For a courier the store knows, the tracking link is made from the number',
  }),
  tracking_number: z.string().trim().max(100).nullable().optional(),
  tracking_url: z.string().url().regex(/^https?:/i, 'Must be a web address').nullable().optional(),
  paid_with: z.enum(OFFLINE_METHODS).optional().openapi({ description: 'Records payment for an order that is not paid yet' }),
  note: z.string().trim().max(1000).nullable().optional().openapi({ description: 'Only staff see it' }),
}).openapi('UpdateOrder');

/** Someone whose details staff type in. */
export const CustomerDetails = z.object({
  email: z.string().trim().toLowerCase().email().or(z.literal('')).default(''),
  name: z.string().trim().max(100).default(''),
  phone: z.string().trim().transform((v) => v.replace(/\D/g, '').replace(/^(?:0|91)(?=\d{10}$)/, ''))
    .refine((v) => /^([6-9]\d{9})?$/.test(v), 'Enter a 10-digit Indian mobile number').default(''),
  gstin: Gstin.default(''),
  company: z.string().trim().max(120).default(''),
  address: z.object({
    line1: z.string().trim().min(3).max(200),
    line2: z.string().trim().max(200).default(''),
    city: z.string().trim().min(2).max(100),
    state: z.enum(INDIAN_STATES),
    postal_code: z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit PIN code'),
  }).nullable().default(null),
});

export const CreateManualOrderBody = z.object({
  items: z.array(z.object({ sku: z.string(), qty: z.number().int().positive().max(1000) })).min(1).max(100),
  customer: CustomerDetails.default({}),
  discount_cents: z.number().int().min(0).default(0),
  shipping_cents: z.number().int().min(0).default(0),
  payment: z.enum([...OFFLINE_METHODS, 'unpaid', 'link']).openapi({
    description: 'How it was paid. "unpaid" records it as pending, "link" returns a page where the customer pays online',
  }),
  in_store: z.boolean().default(false).openapi({ description: 'The customer takes the items now' }),
  location_id: z.string().nullable().optional().openapi({ description: 'Null is the main location. Omit to choose automatically' }),
  note: z.string().trim().max(1000).default(''),
}).openapi('CreateManualOrder');

export const RefundOrderBody = z.object({
  amount_cents: z.number().int().positive().optional().openapi({ description: 'Omit for full refund' }),
  restock: z.boolean().optional().openapi({ description: 'Put the items back in stock' }),
}).openapi('RefundOrder');

export const RefundResponse = z.object({
  refund_id: z.string(),
  gateway_refund_id: z.string().nullable(),
  method: z.enum(['gateway', 'manual']).openapi({ description: 'manual means staff must send the money themselves' }),
  gift_card_cents: z.number().int().openapi({ description: 'The part that went back to the gift card' }),
  amount_cents: z.number().int(),
  status: z.enum(['pending', 'succeeded', 'failed']),
}).openapi('RefundResult');

export const CreateTestOrderBody = z.object({
  customer_email: z.string().email().openapi({ example: 'test@example.com' }),
  items: z.array(z.object({
    sku: z.string(),
    qty: z.number().int().positive(),
  })).min(1),
  discount_code: z.string().optional(),
}).openapi('CreateTestOrder');

export const OrderIdParam = z.object({
  orderId: z.string().uuid().openapi({ param: { name: 'orderId', in: 'path' } }),
});

// ============================================================
// CUSTOMER SCHEMAS
// ============================================================

export const CustomerResponse = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  name: z.string().nullable(),
  phone: z.string().nullable(),
  has_account: z.boolean(),
  accepts_marketing: z.boolean(),
  stats: z.object({
    order_count: z.number().int(),
    total_spent_cents: z.number().int(),
    last_order_at: z.string().datetime().nullable(),
  }),
  metadata: z.record(z.unknown()).nullable(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
}).openapi('Customer');

export const CustomerWithAddresses = CustomerResponse.extend({
  addresses: z.array(z.object({
    id: z.string().uuid(),
    label: z.string().nullable(),
    is_default: z.boolean(),
    name: z.string().nullable(),
    company: z.string().nullable(),
    line1: z.string(),
    line2: z.string().nullable(),
    city: z.string(),
    state: z.string().nullable(),
    postal_code: z.string(),
    country: z.string(),
    phone: z.string().nullable(),
  })),
}).openapi('CustomerWithAddresses');

export const CustomerListResponse = z.object({
  items: z.array(CustomerResponse),
  pagination: PaginationResponse,
}).openapi('CustomerList');

export const CustomerQuery = PaginationQuery.extend({
  search: z.string().optional().openapi({ param: { name: 'search', in: 'query' } }),
});

export const UpdateCustomerBody = z.object({
  name: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  accepts_marketing: z.boolean().optional(),
  metadata: z.record(z.unknown()).nullable().optional(),
}).openapi('UpdateCustomer');

export const CreateAddressBody = z.object({
  label: z.string().optional(),
  is_default: z.boolean().optional(),
  name: z.string().optional(),
  company: z.string().optional(),
  line1: z.string().min(1),
  line2: z.string().optional(),
  city: z.string().min(1),
  state: z.string().optional(),
  postal_code: z.string().min(1),
  country: z.string().optional().default('IN'),
  phone: z.string().optional(),
}).openapi('CreateAddress');

export const AddressResponse = z.object({
  id: z.string().uuid(),
  label: z.string().nullable(),
  is_default: z.boolean(),
  name: z.string().nullable(),
  company: z.string().nullable(),
  line1: z.string(),
  line2: z.string().nullable(),
  city: z.string(),
  state: z.string().nullable(),
  postal_code: z.string(),
  country: z.string(),
  phone: z.string().nullable(),
}).openapi('Address');

export const AddressIdParam = z.object({
  id: z.string().uuid().openapi({ param: { name: 'id', in: 'path' } }),
  addressId: z.string().uuid().openapi({ param: { name: 'addressId', in: 'path' } }),
});

// ============================================================
// DISCOUNT SCHEMAS
// ============================================================

export const DiscountType = z.enum(['percentage', 'fixed_amount']);
export const DiscountStatus = z.enum(['active', 'inactive']);

export const DiscountResponse = z.object({
  id: z.string().uuid(),
  code: z.string().nullable().openapi({ example: 'SAVE20' }),
  type: DiscountType,
  value: z.number().int().openapi({ example: 20, description: 'Percentage (0-100) or paise' }),
  status: DiscountStatus,
  title: z.string().nullable(),
  automatic: z.boolean(),
  free_shipping: z.boolean(),
  category_id: z.string().nullable(),
  buy_qty: z.number().int().nullable(),
  get_qty: z.number().int().nullable(),
  min_purchase_cents: z.number().int(),
  max_discount_cents: z.number().int().nullable(),
  starts_at: z.string().datetime().nullable(),
  expires_at: z.string().datetime().nullable(),
  usage_limit: z.number().int().nullable(),
  usage_limit_per_customer: z.number().int().nullable(),
  usage_count: z.number().int(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime().optional(),
}).openapi('Discount');

export const DiscountListResponse = z.object({
  items: z.array(DiscountResponse),
}).openapi('DiscountList');

const DiscountRules = {
  title: z.string().trim().max(60).nullable().optional().openapi({ description: 'Shown to customers. Needed for automatic offers' }),
  automatic: z.boolean().optional().openapi({ description: 'Applies by itself, without a code' }),
  free_shipping: z.boolean().optional(),
  category_id: z.string().nullable().optional().openapi({ description: 'Only for products in this collection and those inside it' }),
  buy_qty: z.number().int().min(1).max(100).nullable().optional().openapi({ description: 'Buy this many...' }),
  get_qty: z.number().int().min(1).max(100).nullable().optional().openapi({ description: '...and value % comes off this many of the cheapest' }),
};

export const CreateDiscountBody = z.object({
  code: z.string().nullable().optional().openapi({ example: 'SAVE20' }),
  type: DiscountType,
  value: z.number().int().min(0).openapi({ example: 20 }),
  min_purchase_cents: z.number().int().min(0).optional(),
  max_discount_cents: z.number().int().positive().nullable().optional(),
  starts_at: z.string().datetime().nullable().optional(),
  expires_at: z.string().datetime().nullable().optional(),
  usage_limit: z.number().int().positive().nullable().optional(),
  usage_limit_per_customer: z.number().int().positive().nullable().optional(),
  ...DiscountRules,
}).openapi('CreateDiscount');

export const UpdateDiscountBody = z.object({
  status: DiscountStatus.optional(),
  code: z.string().nullable().optional(),
  value: z.number().int().min(0).optional(),
  min_purchase_cents: z.number().int().min(0).optional(),
  max_discount_cents: z.number().int().positive().nullable().optional(),
  starts_at: z.string().datetime().nullable().optional(),
  expires_at: z.string().datetime().nullable().optional(),
  usage_limit: z.number().int().positive().nullable().optional(),
  usage_limit_per_customer: z.number().int().positive().nullable().optional(),
  ...DiscountRules,
}).openapi('UpdateDiscount');

// ============================================================
// WEBHOOK SCHEMAS
// ============================================================

export const WebhookEvent = z.enum([
  'order.created',
  'order.updated',
  'order.shipped',
  'order.refunded',
  'inventory.low',
  'order.*',
  '*',
]);

export const WebhookStatus = z.enum(['active', 'disabled']);

export const WebhookResponse = z.object({
  id: z.string().uuid(),
  url: z.string().url(),
  events: z.array(z.string()),
  status: WebhookStatus,
  has_secret: z.boolean(),
  created_at: z.string().datetime(),
}).openapi('Webhook');

export const WebhookWithSecret = WebhookResponse.extend({
  secret: z.string().openapi({ example: 'whsec_abc123...' }),
}).omit({ has_secret: true }).openapi('WebhookWithSecret');

export const WebhookListResponse = z.object({
  items: z.array(WebhookResponse),
}).openapi('WebhookList');

export const WebhookDetailResponse = WebhookResponse.extend({
  recent_deliveries: z.array(z.object({
    id: z.string().uuid(),
    event_type: z.string(),
    status: z.enum(['pending', 'success', 'failed']),
    attempts: z.number().int(),
    response_code: z.number().int().nullable(),
    created_at: z.string().datetime(),
    last_attempt_at: z.string().datetime().nullable(),
  })),
}).openapi('WebhookDetail');

export const CreateWebhookBody = z.object({
  url: z.string().url().openapi({ example: 'https://example.com/webhook' }),
  events: z.array(WebhookEvent).min(1).openapi({ example: ['order.created', 'order.shipped'] }),
}).openapi('CreateWebhook');

export const UpdateWebhookBody = z.object({
  url: z.string().url().optional(),
  events: z.array(WebhookEvent).min(1).optional(),
  status: WebhookStatus.optional(),
}).openapi('UpdateWebhook');

export const WebhookDeliveryResponse = z.object({
  id: z.string().uuid(),
  event_type: z.string(),
  payload: z.record(z.unknown()),
  status: z.enum(['pending', 'success', 'failed']),
  attempts: z.number().int(),
  response_code: z.number().int().nullable(),
  response_body: z.string().nullable(),
  created_at: z.string().datetime(),
  last_attempt_at: z.string().datetime().nullable(),
}).openapi('WebhookDelivery');

export const DeliveryIdParam = z.object({
  id: z.string().uuid().openapi({ param: { name: 'id', in: 'path' } }),
  deliveryId: z.string().uuid().openapi({ param: { name: 'deliveryId', in: 'path' } }),
});

export const RotateSecretResponse = z.object({
  secret: z.string(),
}).openapi('RotateSecretResult');

export const RetryResponse = z.object({
  status: z.string(),
  message: z.string(),
}).openapi('RetryResult');

// ============================================================
// SHARED RESPONSES
// ============================================================

export const OkResponse = z.object({
  ok: z.literal(true),
}).openapi('Ok');

export const DeletedResponse = z.object({
  deleted: z.literal(true),
}).openapi('Deleted');

// ============================================================
// IMAGE SCHEMAS
// ============================================================

export const ImageUploadResponse = z.object({
  url: z.string().url(),
  key: z.string(),
}).openapi('ImageUpload');

// ============================================================
// TYPE EXPORTS
// ============================================================

export type Product = z.infer<typeof ProductResponse>;
export type Variant = z.infer<typeof VariantResponse>;
export type Order = z.infer<typeof OrderResponse>;
export type Customer = z.infer<typeof CustomerResponse>;
export type Discount = z.infer<typeof DiscountResponse>;
export type Webhook = z.infer<typeof WebhookResponse>;
export type InventoryItemType = z.infer<typeof InventoryItem>;
export type CartType = z.infer<typeof CartResponse>;
