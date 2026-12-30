import type { Statement } from '../db';

// Collections are the rows of `categories`. One without rules is filled by hand. One with rules
// fills itself: its rows in `product_categories` are kept up to date by the triggers below, so
// everything that reads that table (lists, discounts, the feed) treats both kinds the same.

export const FIELDS = {
  title: ['contains', 'not_contains', 'is', 'is_not'],
  type: ['is', 'is_not', 'contains', 'not_contains'],
  vendor: ['is', 'is_not', 'contains', 'not_contains'],
  tag: ['is', 'is_not'],
  price: ['less_than', 'more_than', 'is'],
  on_sale: ['is'],
  in_stock: ['is'],
} as const;
export type RuleField = keyof typeof FIELDS;
export type RuleOp = 'contains' | 'not_contains' | 'is' | 'is_not' | 'less_than' | 'more_than';
export type Rule = { field: RuleField; op: RuleOp; value: string };
export type Rules = { match: 'all' | 'any'; conditions: Rule[] };

const get = (name: string) => `json_extract(r.value, '$.${name}')`;
const OWN = `v.product_id = p.id AND v.status = 'active'`;
const TEXT = `lower(COALESCE(CASE ${get('field')} WHEN 'title' THEN p.title WHEN 'type' THEN p.product_type ELSE p.vendor END, ''))`;
const VALUE = `lower(${get('value')})`;

/** 1 when product `p` fits the rules of category `c`. */
const FITS = `(SELECT CASE json_extract(c.rules, '$.match') WHEN 'any' THEN MAX(fits) ELSE MIN(fits) END FROM (SELECT
  CASE ${get('field')}
    WHEN 'price' THEN EXISTS (SELECT 1 FROM variants v WHERE ${OWN} AND CASE ${get('op')}
      WHEN 'less_than' THEN v.price_cents < CAST(${get('value')} AS INTEGER)
      WHEN 'more_than' THEN v.price_cents > CAST(${get('value')} AS INTEGER)
      ELSE v.price_cents = CAST(${get('value')} AS INTEGER) END)
    WHEN 'on_sale' THEN EXISTS (SELECT 1 FROM variants v WHERE ${OWN} AND v.compare_at_cents > v.price_cents) = (${get('value')} = 'true')
    WHEN 'in_stock' THEN EXISTS (SELECT 1 FROM variants v JOIN inventory i ON i.sku = v.sku
      WHERE ${OWN} AND (i.sell_when_empty = 1 OR i.on_hand > i.reserved)) = (${get('value')} = 'true')
    WHEN 'tag' THEN EXISTS (SELECT 1 FROM json_each(COALESCE(p.tags, '[]')) t WHERE lower(t.value) = ${VALUE}) = (${get('op')} = 'is')
    ELSE CASE ${get('op')}
      WHEN 'is' THEN ${TEXT} = ${VALUE}
      WHEN 'is_not' THEN ${TEXT} != ${VALUE}
      WHEN 'contains' THEN instr(${TEXT}, ${VALUE}) > 0
      ELSE instr(${TEXT}, ${VALUE}) = 0 END
  END AS fits FROM json_each(c.rules, '$.conditions') r))`;

/** Takes out what no longer fits, and puts in what does. A product that stays keeps its place. */
const refill = (which: string) => [
  `DELETE FROM product_categories WHERE EXISTS (
     SELECT 1 FROM products p, categories c WHERE p.id = product_categories.product_id AND c.id = product_categories.category_id
       AND c.rules IS NOT NULL AND ${which} AND NOT ${FITS})`,
  // Not INSERT OR IGNORE: inside a trigger, the statement that set it off decides about conflicts.
  `INSERT INTO product_categories (product_id, category_id)
   SELECT p.id, c.id FROM products p, categories c WHERE c.rules IS NOT NULL AND ${which} AND ${FITS}
     AND NOT EXISTS (SELECT 1 FROM product_categories x WHERE x.product_id = p.id AND x.category_id = c.id)`,
];

/** After the rules of a collection changed. */
export const refillCollection = (id: string): Statement[] => refill(`c.id = ?`).map((sql) => ({ sql, params: [id] }));

const uses = (...fields: RuleField[]) =>
  `EXISTS (SELECT 1 FROM categories WHERE rules IS NOT NULL${fields.length ? ` AND (${fields.map((f) => `instr(rules, '"${f}"') > 0`).join(' OR ')})` : ''})`;
const trigger = (name: string, event: string, when: string, product: string) =>
  // A trigger that exists is not replaced, so give it another number when you change it.
  `CREATE TRIGGER IF NOT EXISTS collections_1_${name} AFTER ${event} WHEN ${when} BEGIN ${refill(`p.id = ${product}`).join('; ')}; END`;
const ofSku = (row: string) => `(SELECT product_id FROM variants WHERE sku = ${row}.sku)`;
const PRICES = uses('price', 'on_sale', 'in_stock');
const STOCK = uses('in_stock');

export const COLLECTION_TRIGGERS = [
  trigger('product_added', 'INSERT ON products', uses(), 'NEW.id'),
  trigger('product_changed', 'UPDATE OF title, tags, vendor, product_type ON products', uses(), 'NEW.id'),
  trigger('variant_added', 'INSERT ON variants', PRICES, 'NEW.product_id'),
  trigger('variant_changed', 'UPDATE OF price_cents, compare_at_cents, status, sku ON variants', PRICES, 'NEW.product_id'),
  trigger('variant_deleted', 'DELETE ON variants', PRICES, 'OLD.product_id'),
  trigger('stock_added', 'INSERT ON inventory', STOCK, ofSku('NEW')),
  trigger('stock_changed', 'UPDATE OF on_hand, reserved, sell_when_empty, sku ON inventory', STOCK, ofSku('NEW')),
];
