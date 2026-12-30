import type { z } from '@hono/zod-openapi';
import type { UnitPrice as UnitPriceSchema } from '../schemas';
import type { Database } from '../db';
import { slugify } from './text';

const OWN = `v.product_id = p.id AND v.status = 'active'`;
const MIN_PRICE = `(SELECT MIN(price_cents) FROM variants v WHERE ${OWN})`;
const IN_STOCK = `EXISTS (SELECT 1 FROM variants v JOIN inventory i ON i.sku = v.sku
  WHERE ${OWN} AND (i.sell_when_empty = 1 OR i.on_hand > i.reserved))`;
const SEARCH_TEXT = `lower(p.title || ' ' || COALESCE(p.description, '') || ' ' || COALESCE(p.tags, '')
  || ' ' || COALESCE(p.vendor, '') || ' ' || COALESCE(p.product_type, '')
  || ' ' || COALESCE((SELECT group_concat(v.sku || ' ' || v.title || ' ' || COALESCE(v.barcode, ''), ' ') FROM variants v WHERE v.product_id = p.id), '')
  || ' ' || COALESCE((SELECT group_concat(c.name, ' ') FROM product_categories pc
       JOIN categories c ON c.id = pc.category_id WHERE pc.product_id = p.id), ''))`;

const STATUS = `CASE WHEN p.archived = 1 THEN 'archived' WHEN p.unlisted = 1 AND p.status = 'active' THEN 'unlisted' ELSE p.status END`;

const SORTS = {
  newest: `p.created_at DESC`,
  price_asc: `${MIN_PRICE} ASC`,
  price_desc: `${MIN_PRICE} DESC`,
  title: `p.title COLLATE NOCASE ASC`,
  title_desc: `p.title COLLATE NOCASE DESC`,
  oldest: `p.created_at ASC`,
  best_selling: `(SELECT COALESCE(SUM(oi.qty), 0) FROM order_items oi
     JOIN variants v ON v.sku = oi.sku WHERE v.product_id = p.id) DESC`,
  rating: `(SELECT COALESCE(AVG(rating), 0) FROM reviews r
     WHERE r.product_id = p.id AND r.status = 'approved') DESC`,
};
export const SORT_NAMES = Object.keys(SORTS) as [keyof typeof SORTS, ...(keyof typeof SORTS)[]];

/** `manual` is the order in which someone put the products of a collection. */
export const COLLECTION_SORTS = [...SORT_NAMES, 'manual'] as const;
export type Sort = (typeof COLLECTION_SORTS)[number];

export type ProductState = 'active' | 'draft' | 'unlisted' | 'archived';
export type ProductFilter = {
  q?: string;
  category?: string;
  tag?: string;
  vendor?: string;
  type?: string;
  status?: string;
  minPrice?: number;
  maxPrice?: number;
  inStock?: boolean;
  onSale?: boolean;
  /** Without it, a collection is in its own order. */
  sort?: Sort;
  limit: number;
  offset: number;
};

export async function findProducts(db: Database, filter: ProductFilter, admin: boolean) {
  const where: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, ...values: unknown[]) => {
    where.push(sql);
    params.push(...values);
  };

  // Shoppers only see what they can buy.
  if (!admin) add(`p.status = 'active' AND p.unlisted = 0 AND EXISTS (SELECT 1 FROM variants v WHERE ${OWN})`);
  else if (filter.status) add(`${STATUS} = ?`, filter.status);
  if (filter.vendor) add(`lower(p.vendor) = ?`, filter.vendor.toLowerCase());
  if (filter.type) add(`lower(p.product_type) = ?`, filter.type.toLowerCase());

  // instr, not LIKE: Durable Objects limit LIKE patterns to 50 bytes.
  const words = (filter.q ?? '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
  for (const word of words) add(`instr(${SEARCH_TEXT}, ?) > 0`, word);

  let sort = filter.sort;
  let place = '';
  if (filter.category) {
    const [collection] = await db.query<{ id: string; sort: Sort }>(`SELECT id, sort FROM categories WHERE slug = ? OR id = ?`, [
      filter.category,
      filter.category,
    ]);
    if (!words.length) sort ??= collection?.sort;
    place = collection?.id ?? '';
    add(
      `p.id IN (
         WITH RECURSIVE tree(id) AS (
           SELECT id FROM categories WHERE slug = ? OR id = ?
           UNION SELECT c.id FROM categories c JOIN tree ON c.parent_id = tree.id
         )
         SELECT product_id FROM product_categories WHERE category_id IN (SELECT id FROM tree))`,
      filter.category,
      filter.category
    );
  }
  if (filter.tag) {
    add(
      `EXISTS (SELECT 1 FROM json_each(COALESCE(p.tags, '[]')) WHERE lower(value) = ?)`,
      filter.tag.toLowerCase()
    );
  }
  if (filter.minPrice !== undefined || filter.maxPrice !== undefined) {
    add(
      `EXISTS (SELECT 1 FROM variants v WHERE ${OWN} AND v.price_cents BETWEEN ? AND ?)`,
      filter.minPrice ?? 0,
      filter.maxPrice ?? Number.MAX_SAFE_INTEGER
    );
  }
  if (filter.inStock) add(IN_STOCK);
  if (filter.onSale) {
    add(`EXISTS (SELECT 1 FROM variants v WHERE ${OWN} AND v.compare_at_cents > v.price_cents)`);
  }

  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [{ total }] = await db.query<{ total: number }>(
    `SELECT COUNT(*) AS total FROM products p ${clause}`,
    params
  );

  const order = [SORTS.newest, 'p.id'];
  const orderParams: unknown[] = [];
  if (sort === 'manual') {
    // Those without a place, which are new or from a collection inside this one, come last.
    order.unshift(`COALESCE((SELECT position FROM product_categories WHERE product_id = p.id AND category_id = ?), 1e9)`);
    orderParams.push(place);
  } else if (sort) order.unshift(SORTS[sort]);
  if (words.length && !filter.sort) {
    // Matches in the title come first.
    order.unshift(`instr(lower(p.title), ?) = 0`);
    orderParams.push(words[0]);
  }
  const rows = await db.query<any>(
    `SELECT p.* FROM products p ${clause} ORDER BY ${order.join(', ')} LIMIT ? OFFSET ?`,
    [...params, ...orderParams, filter.limit, filter.offset]
  );
  return { items: await formatProducts(db, rows, admin), total, sort: sort ?? 'newest' };
}

export async function formatProducts(db: Database, rows: any[], admin: boolean) {
  if (rows.length === 0) return [];
  const ids = JSON.stringify(rows.map((r) => r.id));
  const [variants, categories, ratings] = await Promise.all([
    db.query<any>(
      `SELECT v.*, COALESCE(i.on_hand - i.reserved, 0) AS available, i.sell_when_empty, i.tracked, i.unavailable
       FROM variants v LEFT JOIN inventory i ON i.sku = v.sku
       WHERE v.product_id IN (SELECT value FROM json_each(?)) AND v.status = 'active'
       ORDER BY v.position, v.created_at, v.rowid`,
      [ids]
    ),
    db.query<any>(
      `SELECT pc.product_id, c.id, c.slug, c.name FROM product_categories pc
       JOIN categories c ON c.id = pc.category_id
       WHERE pc.product_id IN (SELECT value FROM json_each(?)) ORDER BY c.position, c.name`,
      [ids]
    ),
    db.query<any>(
      `SELECT product_id, AVG(rating) AS average, COUNT(*) AS count FROM reviews
       WHERE status = 'approved' AND product_id IN (SELECT value FROM json_each(?)) GROUP BY product_id`,
      [ids]
    ),
  ]);

  return rows.map((p) => {
    const own = variants.filter((v) => v.product_id === p.id);
    const rating = ratings.find((r) => r.product_id === p.id);
    const images: string[] = JSON.parse(p.images || '[]');
    return {
      id: p.id as string,
      slug: p.slug as string,
      title: p.title as string,
      description: (p.description || null) as string | null,
      /** With formatting. Null when it was written as plain text. */
      description_html: (p.description_html ?? null) as string | null,
      status: (p.archived ? 'archived' : p.unlisted && p.status === 'active' ? 'unlisted' : p.status) as ProductState,
      publish_at: (p.publish_at ?? null) as string | null,
      vendor: (p.vendor ?? null) as string | null,
      product_type: (p.product_type ?? null) as string | null,
      country_of_origin: (p.country_of_origin ?? null) as string | null,
      details: JSON.parse(p.details || '[]') as { name: string; value: string }[],
      kind: (p.kind ?? 'physical') as 'physical' | 'digital' | 'gift_card',
      option_names: JSON.parse(p.option_names || '[]') as string[],
      images,
      image_url: (images[0] ?? own.find((v) => v.image_url)?.image_url ?? null) as string | null,
      tags: JSON.parse(p.tags || '[]') as string[],
      categories: categories
        .filter((c) => c.product_id === p.id)
        .map((c) => ({ id: c.id as string, slug: c.slug as string, name: c.name as string })),
      hsn_code: (p.hsn_code ?? null) as string | null,
      gst_rate_percent: (p.gst_rate_percent ?? null) as number | null,
      seo_title: (p.seo_title ?? null) as string | null,
      seo_description: (p.seo_description ?? null) as string | null,
      rating: {
        average: rating ? Math.round(rating.average * 10) / 10 : null,
        count: (rating?.count ?? 0) as number,
      },
      in_stock: own.some(inStock),
      created_at: p.created_at as string,
      variants: own.map((v) => ({ ...formatVariant(v), ...(admin && adminFields(v)) })),
    };
  });
}

const inStock = (v: any) => Boolean(v.sell_when_empty) || (v.available ?? 0) > 0;

const adminFields = (v: any) => ({
  available: v.available as number,
  unavailable: (v.unavailable ?? 0) as number,
  cost_cents: (v.cost_cents ?? null) as number | null,
});

export type UnitPrice = z.infer<typeof UnitPriceSchema>;

export function formatVariant(v: any) {
  return {
    id: v.id as string,
    sku: v.sku as string,
    title: v.title as string,
    price_cents: v.price_cents as number,
    compare_at_cents: (v.compare_at_cents ?? null) as number | null,
    image_url: (v.image_url ?? null) as string | null,
    option_values: JSON.parse(v.option_values || '[]') as string[],
    weight_g: (v.weight_g ?? 0) as number,
    in_stock: inStock(v),
    sell_when_empty: Boolean(v.sell_when_empty),
    tracked: v.tracked !== 0,
    barcode: (v.barcode ?? null) as string | null,
    unit_price: JSON.parse(v.unit_price || 'null') as UnitPrice | null,
  };
}

export async function uniqueSlug(
  db: Database,
  table: 'products' | 'categories',
  text: string,
  exceptId = ''
): Promise<string> {
  const base = slugify(text) || (table === 'products' ? 'product' : 'category');
  const rows = await db.query<{ slug: string }>(
    `SELECT slug FROM ${table} WHERE id != ? AND (slug = ? OR substr(slug, 1, ?) = ?)`,
    [exceptId, base, base.length + 1, `${base}-`]
  );
  const taken = new Set(rows.map((r) => r.slug));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

/** A variant the way staff see it. */
export const formatStaffVariant = (v: any) => ({ ...formatVariant(v), ...adminFields(v) });
