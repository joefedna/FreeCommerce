import type { Database, Statement } from '../db';
import { ApiError, now, uuid } from '../types';
import { formatProducts } from './catalog';
import { parseCsv, toCsv } from './csv';
import { statusColumns } from './product-save';
import { description, plainText } from './rich-text';
import { slugify } from './text';
import { UnitPrice } from '../schemas';

// Uses Shopify's product CSV columns, so a Shopify export can be imported as it is.
// https://help.shopify.com/en/manual/products/import-export/using-csv

const HEADER = [
  'Handle', 'Title', 'Body (HTML)', 'Vendor', 'Type', 'Tags', 'Published',
  'Option1 Name', 'Option1 Value', 'Option2 Name', 'Option2 Value', 'Option3 Name', 'Option3 Value',
  'Variant SKU', 'Variant Grams', 'Variant Inventory Tracker', 'Variant Inventory Qty', 'Variant Inventory Policy', 'Variant Price',
  'Variant Compare At Price', 'Variant Requires Shipping', 'Variant Barcode', 'Image Src', 'Variant Image', 'Gift Card',
  'SEO Title', 'SEO Description', 'Cost per item', 'Status', 'Collection',
  'Unit Price Total Measure', 'Unit Price Total Measure Unit', 'Unit Price Base Measure', 'Unit Price Base Measure Unit',
  'HSN Code', 'GST Rate', 'Country of Origin',
];
const MAX_ROWS = 2000;

export async function exportProducts(db: Database): Promise<string> {
  const rows = await db.query<any>(`SELECT * FROM products ORDER BY created_at`);
  const products = await formatProducts(db, rows, true);
  const rupees = (paise: number | null) => (paise === null ? '' : (paise / 100).toFixed(2));
  return toCsv(
    HEADER,
    products.flatMap((p) =>
      Array.from({ length: Math.max(p.variants.length, p.images.length, 1) }, (_, i) => {
        const v = p.variants[i] as (typeof p.variants)[number] & { available?: number; cost_cents?: number | null };
        const product = i === 0;
        return [
          p.slug,
          product ? p.title : '',
          product ? (p.description_html ?? p.description) : '',
          product ? p.vendor : '',
          product ? p.product_type : '',
          product ? p.tags.join(', ') : '',
          product ? String(p.status === 'active' || p.status === 'unlisted').toUpperCase() : '',
          ...[0, 1, 2].flatMap((n) => {
            // Shopify calls the only option of a product without options "Title".
            const names = p.option_names.length ? p.option_names : ['Title'];
            const values = p.option_names.length ? (v?.option_values ?? []) : [v?.title];
            return v && names[n] ? [product ? names[n] : '', values[n]] : ['', ''];
          }),
          v?.sku,
          v?.weight_g,
          v?.tracked ? 'shopify' : '',
          v?.available,
          v ? (v.sell_when_empty ? 'continue' : 'deny') : '',
          v ? rupees(v.price_cents) : '',
          v ? rupees(v.compare_at_cents) : '',
          v ? String(p.kind === 'physical').toUpperCase() : '',
          v?.barcode,
          p.images[i],
          v?.image_url,
          product ? String(p.kind === 'gift_card').toUpperCase() : '',
          product ? p.seo_title : '',
          product ? p.seo_description : '',
          v ? rupees(v.cost_cents ?? null) : '',
          product ? p.status : '',
          product ? p.categories[0]?.name : '',
          v?.unit_price?.amount,
          v?.unit_price?.unit,
          v?.unit_price?.per,
          v?.unit_price?.per_unit,
          product ? p.hsn_code : '',
          product ? p.gst_rate_percent : '',
          product ? p.country_of_origin : '',
        ];
      })
    )
  );
}

/** A description without tags is plain text, and keeps its line breaks. */
const readDescription = (text: string) =>
  /<\/?[a-z][^>]*>/i.test(text) ? description(text) : { description: plainText(text) || null, description_html: null };

function readUnitPrice(row: Record<string, string>): string | null {
  const parsed = UnitPrice.safeParse({
    amount: Number(row['unit price total measure']),
    unit: row['unit price total measure unit']?.toLowerCase(),
    per: Number(row['unit price base measure']),
    per_unit: row['unit price base measure unit']?.toLowerCase(),
  });
  return parsed.success ? JSON.stringify(parsed.data) : null;
}

const paise = (value: string) => {
  const n = Number(value.replace(/[₹,\s]/g, ''));
  return value && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
};
const isTrue = (value?: string) => (value ?? '').toLowerCase() === 'true';
const webUrl = (value: string) => (/^https?:\/\//i.test(value) ? value : null);

/**
 * Creates products, and updates those whose handle already exists. All or nothing.
 * Stock is only set for new variants, so importing an old file cannot undo sales.
 */
export async function importProducts(db: Database, text: string) {
  const rows = parseCsv(text);
  if (rows.length === 0) throw ApiError.invalidRequest('The file has no rows');
  if (rows.length > MAX_ROWS) {
    throw ApiError.invalidRequest(`Import at most ${MAX_ROWS} rows at a time`);
  }
  if (!('handle' in rows[0]) || !('title' in rows[0])) {
    throw ApiError.invalidRequest('The file needs Handle and Title columns');
  }

  const groups = new Map<string, { line: number; row: Record<string, string> }[]>();
  rows.forEach((row, i) => {
    const handle = slugify(row.handle || row.title);
    if (!handle) throw ApiError.invalidRequest(`Row ${i + 2}: Handle is empty`);
    groups.set(handle, [...(groups.get(handle) ?? []), { line: i + 2, row }]);
  });

  const products = new Map(
    (await db.query<any>(`SELECT id, slug FROM products`)).map((p) => [p.slug, p.id as string])
  );
  const variants = new Map(
    (await db.query<any>(`SELECT id, sku, product_id FROM variants`)).map((v) => [v.sku, v])
  );
  const categories = new Map(
    (await db.query<any>(`SELECT id, slug FROM categories`)).map((c) => [c.slug, c.id as string])
  );

  const time = now();
  const statements: Statement[] = [];
  const seen = new Set<string>();
  let created = 0;
  let updated = 0;

  for (const [slug, group] of groups) {
    const { row: first, line } = group[0];
    let id = products.get(slug);
    const isNew = !id;
    if (isNew && !first.title) throw ApiError.invalidRequest(`Row ${line}: Title is empty`);
    id ??= uuid();
    if (isNew) created++;
    else updated++;

    const images = [...new Set(group.map((g) => webUrl(g.row['image src'] ?? '')).filter(Boolean))];
    const tags = (first.tags ?? '').split(',').map((t) => t.trim()).filter(Boolean);
    const named = (first.status ?? '').toLowerCase();
    const status =
      named === 'archived' || named === 'draft' || named === 'unlisted'
        ? named
        : (named && named !== 'active') || (first.published ?? '').toLowerCase() === 'false'
          ? 'draft'
          : 'active';
    const rate = first['gst rate'] ? Number(first['gst rate']) : null;
    if (rate !== null && !(rate >= 0 && rate <= 100)) {
      throw ApiError.invalidRequest(`Row ${line}: GST Rate must be between 0 and 100`);
    }
    const options = ['option1 name', 'option2 name', 'option3 name']
      .map((k) => first[k])
      .filter((name) => name && name.toLowerCase() !== 'title');
    const kind = isTrue(first['gift card'])
      ? 'gift_card'
      : (first['variant requires shipping'] ?? '').toLowerCase() === 'false'
        ? 'digital'
        : isNew || first['variant requires shipping']
          ? 'physical'
          : null;
    const values: Record<string, unknown> = {
      title: first.title,
      kind,
      option_names: options.length ? JSON.stringify(options) : null,
      description: null,
      vendor: first.vendor || null,
      product_type: first.type || null,
      country_of_origin: first['country of origin'] || null,
      images: images.length ? JSON.stringify(images) : null,
      tags: tags.length ? JSON.stringify(tags) : null,
      seo_title: first['seo title'] || null,
      seo_description: first['seo description'] || null,
      hsn_code: first['hsn code'] || null,
      gst_rate_percent: rate,
    };
    if (first['body (html)']) Object.assign(values, readDescription(first['body (html)']));
    if (isNew || named || first.published) Object.assign(values, statusColumns(status), { publish_at: null });
    if (isNew) {
      const columns = Object.keys(values);
      statements.push({
        sql: `INSERT INTO products (id, slug, created_at, ${columns.join(', ')})
              VALUES (?, ?, ?, ${columns.map(() => '?').join(', ')})`,
        params: [id, slug, time, ...Object.values(values)],
      });
    } else {
      // A blank cell leaves the saved value alone.
      const changes = Object.entries(values).filter(
        ([key, v]) => (v !== null && v !== '') || (key === 'description_html' && values.description) || key === 'publish_at'
      );
      if (changes.length) {
        statements.push({
          sql: `UPDATE products SET ${changes.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ?`,
          params: [...changes.map(([, v]) => v), id],
        });
      }
    }

    // Files without collections put products in a category by their type.
    const category = first.collection ?? first.type ?? '';
    if (slugify(category)) {
      const categorySlug = slugify(category);
      let categoryId = categories.get(categorySlug);
      if (!categoryId) {
        categoryId = uuid();
        categories.set(categorySlug, categoryId);
        statements.push({
          sql: `INSERT INTO categories (id, slug, name, created_at) VALUES (?, ?, ?, ?)`,
          params: [categoryId, categorySlug, category, time],
        });
      }
      statements.push({
        sql: `INSERT OR IGNORE INTO product_categories (product_id, category_id) SELECT ?, id FROM categories WHERE id = ? AND rules IS NULL`,
        params: [id, categoryId],
      });
    }

    let n = 0;
    for (const { line, row } of group) {
      const price = paise(row['variant price'] ?? '');
      // Rows without a price only add images.
      if (price === null) {
        if (row['variant sku']) throw ApiError.invalidRequest(`Row ${line}: Variant Price is not valid`);
        continue;
      }
      n++;
      const sku = row['variant sku'] || (n === 1 ? slug : `${slug}-${n}`).toUpperCase();
      if (seen.has(sku)) throw ApiError.invalidRequest(`Row ${line}: SKU ${sku} appears twice`);
      seen.add(sku);
      const chosen = ['option1 value', 'option2 value', 'option3 value'].map((k) => row[k]).filter(Boolean);
      const title = chosen.join(' / ') || 'Default';
      const optionValues = options.length ? JSON.stringify(chosen.slice(0, options.length)) : null;
      const grams = row['variant grams'] ? Math.max(0, Math.round(Number(row['variant grams']) || 0)) : null;
      const policy = (row['variant inventory policy'] ?? '').toLowerCase();
      const compareAt = paise(row['variant compare at price'] ?? '');
      const image = webUrl(row['variant image'] ?? '');
      const barcode = row['variant barcode']?.replace(/^'/, '') || null;
      const cost = paise(row['cost per item'] ?? '');
      const unitPrice = readUnitPrice(row);
      const position = n - 1;
      // Shopify leaves the tracker empty for what it does not count.
      const untracked = row['variant inventory tracker'] === '' || kind === 'digital' || kind === 'gift_card';
      const existing = variants.get(sku);
      if (existing && existing.product_id !== id) {
        throw ApiError.invalidRequest(`Row ${line}: SKU ${sku} belongs to another product`);
      }
      if (existing) {
        statements.push({
          sql: `UPDATE variants SET title = ?, price_cents = ?, compare_at_cents = ?,
                image_url = COALESCE(?, image_url), option_values = COALESCE(?, option_values),
                weight_g = COALESCE(?, weight_g), barcode = COALESCE(?, barcode), cost_cents = COALESCE(?, cost_cents),
                unit_price = COALESCE(?, unit_price), position = ?, status = 'active' WHERE id = ?`,
          params: [title, price, compareAt, image, optionValues, grams, barcode, cost, unitPrice, position, existing.id],
        });
        if (untracked) statements.push({ sql: `UPDATE inventory SET tracked = 0, sell_when_empty = 1 WHERE sku = ?`, params: [sku] });
        else if (row['variant inventory tracker']) statements.push({ sql: `UPDATE inventory SET tracked = 1 WHERE sku = ?`, params: [sku] });
        if (policy && !untracked) {
          statements.push({
            sql: `UPDATE inventory SET sell_when_empty = CASE WHEN tracked = 0 THEN 1 ELSE ? END WHERE sku = ?`,
            params: [policy === 'continue' ? 1 : 0, sku],
          });
        }
        continue;
      }
      const stock = Math.max(0, Math.trunc(Number(row['variant inventory qty']) || 0));
      statements.push(
        {
          sql: `INSERT INTO variants (id, product_id, sku, title, price_cents, compare_at_cents, weight_g, option_values, image_url,
                  barcode, cost_cents, unit_price, position, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          params: [uuid(), id, sku, title, price, compareAt, grams ?? 0, optionValues, image, barcode, cost, unitPrice, position, time],
        },
        {
          sql: `INSERT INTO inventory (id, sku, on_hand, reserved, tracked, sell_when_empty, updated_at) VALUES (?, ?, ?, 0, ?, ?, ?)`,
          params: [uuid(), sku, stock, Number(!untracked), Number(untracked || policy === 'continue'), time],
        }
      );
    }
    if (isNew && n === 0 && status === 'active') {
      throw ApiError.invalidRequest(`Row ${line}: "${first.title}" has no Variant Price`);
    }
  }

  await db.batch(statements);
  return { created, updated };
}
