import { Hono } from 'hono';
import { getDb } from '../db';
import { storeAddress } from '../lib/address';
import { findProducts, formatProducts } from '../lib/catalog';
import { renderMessagePage } from '../lib/message-page';
import { getSettings } from '../lib/settings';
import { escapeHtml as e } from '../lib/text';
import type { HonoEnv } from '../types';

// Files that search engines and chat apps read. They point at the storefront, whose address
// comes from the settings. They hold nothing that the public catalog does not.
export const seo = new Hono<HonoEnv>();

const xml = (body: string) =>
  new Response(`<?xml version="1.0" encoding="UTF-8"?>\n${body}`, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
  });

seo.get('/sitemap.xml', async (c) => {
  const db = getDb(c.var.db);
  const base = storeAddress(c, (await getSettings(db, c.env.STORE_NAME)).storefront.url);
  if (!base) return c.text('Set the address of your storefront with PUT /v1/settings, as storefront.url.', 404);
  const [products, categories, pages] = await Promise.all([
    db.query<{ slug: string }>(
      `SELECT slug FROM products p WHERE status = 'active' AND unlisted = 0
         AND EXISTS (SELECT 1 FROM variants v WHERE v.product_id = p.id AND v.status = 'active')
       ORDER BY created_at DESC LIMIT 45000`
    ),
    db.query<{ slug: string }>(`SELECT slug FROM categories`),
    db.query<{ slug: string; updated_at: string }>(`SELECT slug, updated_at FROM pages WHERE published = 1`),
  ]);
  const url = (path: string, date?: string) =>
    `<url><loc>${e(base + path)}</loc>${date ? `<lastmod>${date.slice(0, 10)}</lastmod>` : ''}</url>`;
  return xml(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[
  url('/'),
  ...(categories.length ? [url('/collections')] : []),
  ...categories.map((x) => url(`/collections/${encodeURIComponent(x.slug)}`)),
  ...products.map((x) => url(`/product/${encodeURIComponent(x.slug)}`)),
  ...pages.map((x) => url(`/pages/${encodeURIComponent(x.slug)}`, x.updated_at)),
].join('\n')}
</urlset>`);
});

/** Google Merchant Center product feed. https://support.google.com/merchants/answer/7052112 */
seo.get('/feeds/google.xml', async (c) => {
  const db = getDb(c.var.db);
  const settings = await getSettings(db, c.env.STORE_NAME);
  const base = storeAddress(c, settings.storefront.url);
  if (!base) return c.text('Set the address of your storefront with PUT /v1/settings, as storefront.url.', 404);
  const { items } = await findProducts(db, { limit: 2000, offset: 0 }, false);
  const tag = (name: string, value: unknown) => (value ? `<g:${name}>${e(value)}</g:${name}>` : '');
  const price = (paise: number) => `${(paise / 100).toFixed(2)} INR`;
  const option = (p: (typeof items)[number], v: (typeof items)[number]['variants'][number], name: RegExp) => {
    const i = p.option_names.findIndex((n) => name.test(n));
    return i < 0 ? '' : v.option_values[i];
  };
  const entries = items
    .filter((p) => p.kind !== 'gift_card' && p.image_url)
    .flatMap((p) =>
      p.variants.map(
        (v) => `<item>${tag('id', v.sku)}${tag('title', p.variants.length > 1 ? `${p.title} - ${v.title}` : p.title)}${tag('description', p.description || p.title)}
${tag('link', `${base}/product/${encodeURIComponent(p.slug)}`)}${tag('image_link', v.image_url || p.image_url)}
${tag('availability', v.in_stock ? 'in_stock' : 'out_of_stock')}${tag('price', price(v.compare_at_cents && v.compare_at_cents > v.price_cents ? v.compare_at_cents : v.price_cents))}${
          v.compare_at_cents && v.compare_at_cents > v.price_cents ? tag('sale_price', price(v.price_cents)) : ''
        }
${tag('condition', 'new')}${tag('brand', p.vendor || settings.store_name)}${v.barcode ? tag('gtin', v.barcode) : tag('identifier_exists', 'no')}${p.variants.length > 1 ? tag('item_group_id', p.slug) : ''}
${tag('color', option(p, v, /^colou?r$/i))}${tag('size', option(p, v, /^size$/i))}${tag('product_type', p.product_type || p.categories[0]?.name)}${v.weight_g ? tag('shipping_weight', `${v.weight_g} g`) : ''}</item>`
      )
    );
  return xml(`<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel>
<title>${e(settings.store_name)}</title><link>${e(base)}</link><description>${e(settings.store_name)}</description>
${entries.join('\n')}
</channel></rss>`);
});

/**
 * A link to share. Chat apps do not run scripts, so they see the product's picture and
 * title here, while people go straight on to the storefront.
 */
seo.get('/share/:slug', async (c) => {
  const db = getDb(c.var.db);
  const settings = await getSettings(db, c.env.STORE_NAME);
  const base = storeAddress(c, settings.storefront.url);
  const [product] = await formatProducts(
    db,
    await db.query(`SELECT * FROM products WHERE slug = ? AND status = 'active'`, [c.req.param('slug')]),
    false
  );
  if (!product || !base) return c.html(renderMessagePage('Product not found', 'Check the link.', base || undefined), 404);
  const target = `${base}/product/${encodeURIComponent(product.slug)}`;
  const text = product.seo_description || product.description?.slice(0, 200) || settings.store_name;
  const og = (name: string, value: string | null) =>
    value ? `<meta property="${name}" content="${e(value)}">` : '';
  c.header('Cache-Control', 'public, max-age=300');
  return c.html(`<!doctype html><html lang="en-IN"><head><meta charset="utf-8">
<title>${e(product.seo_title || product.title)}</title><meta name="description" content="${e(text)}">
<link rel="canonical" href="${e(target)}"><meta http-equiv="refresh" content="0;url=${e(target)}">
${og('og:type', 'product')}${og('og:title', product.seo_title || product.title)}${og('og:description', text)}${og('og:image', product.image_url)}${og('og:url', target)}${og('og:site_name', settings.store_name)}
<meta name="twitter:card" content="summary_large_image"></head>
<body><a href="${e(target)}">${e(product.title)}</a></body></html>`);
});
