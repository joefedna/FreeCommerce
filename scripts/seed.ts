#!/usr/bin/env npx tsx
/**
 * Seed script - creates demo data via the API
 *
 * Usage:
 *   npx tsx scripts/seed.ts <api_url> <admin_key>
 *   npx tsx scripts/seed.ts http://localhost:8787 sk_...
 */

const API_URL = process.argv[2] || 'http://localhost:8787';
const API_KEY = process.argv[3];

if (!API_KEY) {
  console.log(`
Seed Script - Create demo data

Usage:
  npx tsx scripts/seed.ts <api_url> <admin_key>

Example:
  npx tsx scripts/seed.ts http://localhost:8787 sk_abc123...

Start the store with npm run dev, set it up at /admin, and make an admin key under Settings > API keys.
`);
  process.exit(1);
}

async function api(path: string, body?: any, method = body ? 'POST' : 'GET') {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const err: any = await res.json().catch(() => ({}));
    throw new Error(`${path}: ${err.error?.message || res.statusText}`);
  }

  return res.json() as Promise<any>;
}

const categories = [
  { slug: 'clothing', name: 'Clothing', description: 'Soft cotton basics for every day.' },
  { slug: 't-shirts', name: 'T-shirts', parent: 'clothing' },
  { slug: 'hoodies', name: 'Hoodies', parent: 'clothing' },
  { slug: 'accessories', name: 'Accessories' },
  { slug: 'home', name: 'Home' },
];

const sizes = (sku: string, color: string, names: string[], price: object, stock: number) =>
  names.map((size) => ({ sku: `${sku}-${size}`, title: `${color} / ${size}`, option_values: [color, size], weight_g: 300, stock, ...price }));

const tee = { price_cents: 79900, compare_at_cents: 99900 };
const hoodie = { price_cents: 179900 };

// The HSN codes and GST rates here are examples. Check the right ones for your own products.
const products = [
  {
    title: 'Classic Tee',
    option_names: ['Colour', 'Size'],
    description: 'Premium cotton t-shirt. Soft, breathable, and built to last.',
    category: 't-shirts',
    tags: ['cotton', 'bestseller'],
    hsn_code: '6109',
    gst_rate_percent: 5,
    variants: [
      ...sizes('TEE-BLK', 'Black', ['S', 'M', 'L'], tee, 60),
      ...sizes('TEE-WHT', 'White', ['S', 'M', 'L'], tee, 45),
    ],
  },
  {
    title: 'Hoodie',
    option_names: ['Colour', 'Size'],
    description: 'Cozy pullover hoodie. Perfect for coding sessions.',
    category: 'hoodies',
    tags: ['cotton', 'winter'],
    hsn_code: '6110',
    gst_rate_percent: 5,
    variants: [
      ...sizes('HOOD-BLK', 'Black', ['M', 'L'], hoodie, 25),
      ...sizes('HOOD-GRY', 'Gray', ['M', 'L'], hoodie, 15),
    ],
  },
  {
    title: 'Cap',
    description: 'Embroidered baseball cap. One size fits most.',
    category: 'accessories',
    tags: ['cotton', 'summer'],
    variants: [
      { sku: 'CAP-BLK', title: 'Black', price_cents: 49900, stock: 100 },
      { sku: 'CAP-NVY', title: 'Navy', price_cents: 49900, stock: 80 },
    ],
  },
  {
    title: 'Sticker Pack',
    description: 'Set of 5 die-cut vinyl stickers. Waterproof and durable.',
    category: 'accessories',
    tags: ['gifts'],
    variants: [{ sku: 'STICKER-5PK', title: '5 Pack', price_cents: 19900, stock: 200 }],
  },
  {
    title: 'Canvas Tote',
    description: 'Heavy cotton canvas bag with long handles and an inside pocket.',
    category: 'accessories',
    tags: ['cotton', 'gifts'],
    variants: [
      { sku: 'TOTE', title: 'Natural', price_cents: 39900, compare_at_cents: 54900, stock: 40 },
    ],
  },
  {
    title: 'Ceramic Mug',
    description: 'Holds 350 ml. Safe in the microwave and dishwasher.',
    category: 'home',
    tags: ['gifts'],
    variants: [
      { sku: 'MUG-WHT', title: 'White', price_cents: 34900, stock: 30 },
      { sku: 'MUG-BLU', title: 'Blue', price_cents: 34900, stock: 0 },
    ],
  },
  {
    title: 'Knitting Pattern',
    description: 'A pattern for the winter scarf, as a file you keep.',
    category: 'home',
    kind: 'digital',
    file: { name: 'pattern.txt', text: 'This is an example file. Replace it with your own.\n' },
    variants: [{ sku: 'PATTERN', title: 'Download', price_cents: 14900, stock: 0 }],
  },
  {
    title: 'Gift Card',
    description: 'For when you cannot choose.',
    category: 'accessories',
    kind: 'gift_card',
    variants: [
      { sku: 'GIFT-500', title: '₹500', price_cents: 50000, stock: 0 },
      { sku: 'GIFT-1000', title: '₹1,000', price_cents: 100000, stock: 0 },
    ],
  },
];

type DemoProduct = {
  title: string;
  category: string;
  option_names?: string[];
  file?: { name: string; text: string };
  variants: Array<{ sku: string; title: string; stock: number; option_values?: string[]; compare_at_cents?: number }>;
};

const pages = [
  {
    slug: 'shipping-and-returns',
    title: 'Shipping and returns',
    body: 'This is example text. Replace it with your own policy before you sell.\n\nSay how long delivery takes, who pays for returns, and how many days customers have to send something back.',
  },
  {
    slug: 'contact',
    title: 'Contact',
    body: 'This is example text. Add your email address, phone number and business address.',
  },
];

async function seed() {
  console.log('Seeding demo data...\n');

  // Anything already there is kept, so this can be run again on an older demo store.
  const categoryIds: Record<string, string> = {};
  for (const c of (await api('/v1/categories')).items) categoryIds[c.slug] = c.id;
  for (const { parent, ...category } of categories) {
    if (categoryIds[category.slug]) continue;
    const created = await api('/v1/categories', {
      ...category,
      parent_id: parent ? categoryIds[parent] : null,
      position: categories.findIndex((c) => c.slug === category.slug),
    });
    categoryIds[category.slug] = created.id;
  }
  console.log(`${categories.length} collections`);

  const { items: existing } = await api('/v1/products?limit=100');
  for (const { category, variants, file, ...details } of products as DemoProduct[]) {
    const body = { ...details, category_ids: [categoryIds[category]] };
    const found = existing.find((p: any) => p.title === details.title);
    if (found) {
      // Demo products made before categories existed only need the new details.
      if (found.categories.length === 0) {
        await api(`/v1/products/${found.id}`, body, 'PATCH');
        for (const v of found.variants) {
          const sale = variants.find((d) => d.sku === v.sku) as { compare_at_cents?: number };
          if (!sale?.compare_at_cents || v.price_cents >= sale.compare_at_cents) continue;
          await api(
            `/v1/products/${found.id}/variants/${v.id}`,
            { compare_at_cents: sale.compare_at_cents },
            'PATCH'
          );
        }
      }
      // Demo products made before there were separate colours and sizes.
      if (details.option_names && !found.option_names.length) {
        for (const v of found.variants) {
          const option_values = variants.find((d) => d.sku === v.sku)?.option_values;
          if (option_values) await api(`/v1/products/${found.id}/variants/${v.id}`, { option_values }, 'PATCH');
        }
        await api(`/v1/products/${found.id}`, { option_names: details.option_names }, 'PATCH');
      }
      continue;
    }
    console.log(`Creating ${details.title}...`);
    const product = await api('/v1/products', body);
    if (file) {
      const res = await fetch(`${API_URL}/v1/files?product_id=${product.id}&name=${file.name}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${API_KEY}` },
        body: file.text,
      });
      if (!res.ok) console.log('   (its file was not uploaded: R2 storage is not set up)');
    }
    for (const { stock, ...variant } of variants) {
      console.log(`   ${variant.sku}`);
      await api(`/v1/products/${product.id}/variants`, variant);
      if (stock) {
        await api(`/v1/inventory/${encodeURIComponent(variant.sku)}/adjust`, {
          delta: stock,
          reason: 'restock',
        });
      }
    }
  }

  const { items: savedPages } = await api('/v1/pages');
  for (const { slug, ...page } of pages) {
    if (!savedPages.some((p: any) => p.slug === slug)) await api(`/v1/pages/${slug}`, page, 'PUT');
  }

  const { items: discounts } = await api('/v1/discounts');
  if (!discounts.some((d: any) => d.code === 'WELCOME10')) {
    await api('/v1/discounts', { code: 'WELCOME10', type: 'percentage', value: 10 });
  }
  console.log('Discount code WELCOME10');

  if ((await api('/v1/orders?limit=1')).items.length) {
    console.log('\nDone. The store already has orders, so no test orders were added.\n');
    return;
  }

  // Create test orders
  console.log('\nCreating test orders...');

  const testOrders = [
    {
      customer_email: 'sarah@example.com',
      items: [
        { sku: 'TEE-BLK-M', qty: 2 },
        { sku: 'CAP-BLK', qty: 1 },
      ],
    },
    {
      customer_email: 'mike@example.com',
      items: [{ sku: 'HOOD-BLK-L', qty: 1 }],
    },
    {
      customer_email: 'emma@example.com',
      items: [
        { sku: 'TEE-WHT-S', qty: 1 },
        { sku: 'TEE-WHT-M', qty: 1 },
        { sku: 'CAP-NVY', qty: 2 },
      ],
    },
    {
      customer_email: 'james@example.com',
      items: [
        { sku: 'HOOD-GRY-M', qty: 1 },
        { sku: 'TEE-BLK-L', qty: 3 },
      ],
    },
    {
      customer_email: 'olivia@example.com',
      items: [{ sku: 'CAP-BLK', qty: 1 }],
    },
    {
      customer_email: 'noah@example.com',
      items: [
        { sku: 'TEE-BLK-S', qty: 1 },
        { sku: 'TEE-WHT-L', qty: 1 },
        { sku: 'HOOD-BLK-M', qty: 1 },
      ],
    },
    {
      customer_email: 'ava@example.com',
      items: [{ sku: 'HOOD-GRY-L', qty: 2 }],
    },
    {
      customer_email: 'liam@example.com',
      items: [
        { sku: 'TEE-BLK-M', qty: 1 },
        { sku: 'CAP-NVY', qty: 1 },
      ],
    },
  ];

  for (const order of testOrders) {
    const result = await api('/v1/orders/test', order);
    const itemsSummary = order.items.map((i) => `${i.qty}x ${i.sku}`).join(', ');
    console.log(`   ${result.number}: ${order.customer_email} (${itemsSummary})`);
  }

  console.log('\nDone! Demo data created.\n');

  // Show summary
  const { items: allProducts } = await api('/v1/products?limit=100');
  const { items: allOrders } = await api('/v1/orders');
  console.log(`Products: ${allProducts.length}`);
  console.log(
    `Variants: ${allProducts.reduce((sum: number, p: any) => sum + p.variants.length, 0)}`
  );
  console.log(`Orders: ${allOrders.length}`);

  const totalRevenue = allOrders.reduce((sum: number, o: any) => sum + o.amounts.total_cents, 0);
  console.log(`Revenue: ₹${(totalRevenue / 100).toFixed(2)}`);

  console.log(`\nDashboard: ${API_URL}/admin`);
  console.log(`   Connect with: ${API_URL}`);
}

seed().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
