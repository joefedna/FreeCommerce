import { cleanHtml } from '@/src/lib/rich-text';
import { escapeHtml } from '@/src/lib/text';
import type { Product, ProductInput, ProductKind, ProductStatus, VariantLine } from './api';

// What the product editor holds while someone types. Values of options have an ID of their own, so
// that renaming one, letter by letter, never mixes up the variants.

export type Option = { id: string; name: string; values: { id: string; text: string }[] };
export type Row = {
  key: string;
  /** Not there for a variant that is not saved yet. */
  id?: string;
  /** The ID of a value for each option, or '' while an option has none. */
  values: string[];
  title: string;
  sku: string;
  barcode: string;
  price: string;
  compare: string;
  cost: string;
  weight: string;
  tracked: boolean;
  sellEmpty: boolean;
  image: string | null;
  unit: { amount: string; unit: string; per: string; per_unit: string };
  /** How many there are at each location. The main one is ''. */
  stock: Record<string, string>;
  saved: Record<string, number>;
};
export type ProductForm = {
  title: string;
  html: string;
  status: ProductStatus;
  /** The time of a datetime-local field, or ''. */
  publishAt: string;
  kind: ProductKind;
  images: string[];
  category_ids: string[];
  tags: string[];
  vendor: string;
  product_type: string;
  country: string;
  details: { name: string; value: string }[];
  hsn: string;
  taxed: boolean;
  gst: string;
  slug: string;
  seo_title: string;
  seo_description: string;
  options: Option[];
  rows: Row[];
};

let count = 0;
const newId = () => `n${++count}`;

/** Money is typed in rupees and stored in paise. An empty box is null. */
export const toPaise = (rupees: string) => (rupees.trim() === '' ? null : Math.round(Number(rupees) * 100));
export const toRupees = (paise: number | null | undefined) => (paise === null || paise === undefined ? '' : String(paise / 100));

const NO_UNIT = { amount: '', unit: 'g', per: '1', per_unit: 'kg' };
export const emptyRow = (): Row => ({
  key: newId(), values: [], title: '', sku: '', barcode: '', price: '', compare: '', cost: '', weight: '',
  tracked: true, sellEmpty: false, image: null, unit: NO_UNIT, stock: {}, saved: {},
});

const localTime = (iso: string) => {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
/** Plain descriptions from before there was formatting, the way the editor shows them. */
const asHtml = (text: string) =>
  text
    .split(/\n{2,}/)
    .map((part) => `<p>${escapeHtml(part).replace(/\n/g, '<br>')}</p>`)
    .join('');

function readVariants(p: Product): { options: Option[]; rows: Row[] } {
  // Older products can have several named variants without any options. Their names become one.
  const names = p.option_names.length ? p.option_names : p.variants.length > 1 ? [p.kind === 'gift_card' ? 'Amount' : 'Option'] : [];
  const options: Option[] = names.map((name) => ({ id: newId(), name, values: [] }));
  const taken = new Set<string>();
  const rows = p.variants.map((v): Row => {
    const own = names.map((_, i) => (p.option_names.length ? v.option_values[i] : v.title) || (i === 0 ? v.title : '-'));
    for (let n = 2, first = own[0]; names.length && taken.has(own.join('\n').toLowerCase()); n++) own[0] = `${first} ${n}`;
    taken.add(own.join('\n').toLowerCase());
    const saved = Object.fromEntries((v.locations ?? []).map((l) => [l.id ?? '', l.on_hand]));
    return {
      key: v.id,
      id: v.id,
      values: own.map((text, i) => {
        const value = options[i].values.find((o) => o.text.toLowerCase() === text.toLowerCase()) ?? { id: newId(), text };
        if (!options[i].values.includes(value)) options[i].values.push(value);
        return value.id;
      }),
      title: names.length ? '' : v.title,
      sku: v.sku,
      barcode: v.barcode ?? '',
      price: toRupees(v.price_cents),
      compare: toRupees(v.compare_at_cents),
      cost: toRupees(v.cost_cents),
      weight: v.weight_g ? String(v.weight_g) : '',
      tracked: v.tracked,
      sellEmpty: v.tracked && v.sell_when_empty,
      image: v.image_url,
      unit: v.unit_price
        ? { ...v.unit_price, amount: String(v.unit_price.amount), per: String(v.unit_price.per) }
        : NO_UNIT,
      stock: Object.fromEntries(Object.entries(saved).map(([id, n]) => [id, String(n)])),
      saved,
    };
  });
  return { options, rows: rows.length ? rows : [emptyRow()] };
}

export function readProduct(p: Product | null): ProductForm {
  return {
    title: p?.title ?? '',
    html: p?.description_html ?? (p?.description ? asHtml(p.description) : ''),
    status: p?.status ?? 'active',
    publishAt: p?.publish_at ? localTime(p.publish_at) : '',
    kind: p?.kind ?? 'physical',
    images: p?.images ?? [],
    category_ids: p?.categories.map((c) => c.id) ?? [],
    tags: p?.tags ?? [],
    vendor: p?.vendor ?? '',
    product_type: p?.product_type ?? '',
    country: p?.country_of_origin ?? '',
    details: p?.details ?? [],
    hsn: p?.hsn_code ?? '',
    taxed: p?.gst_rate_percent !== 0,
    gst: p?.gst_rate_percent ? String(p.gst_rate_percent) : '',
    slug: p?.slug ?? '',
    seo_title: p?.seo_title ?? '',
    seo_description: p?.seo_description ?? '',
    ...(p ? readVariants(p) : { options: [], rows: [emptyRow()] }),
  };
}

type Variants = Pick<ProductForm, 'options' | 'rows'>;

/** In the order of the options, and each combination once. */
function tidy({ options, rows }: Variants): Variants {
  const place = options.map((o) => new Map(o.values.map((v, i) => [v.id, i])));
  const seen = new Set<string>();
  const sorted = [...rows]
    .sort((a, b) => {
      for (let i = 0; i < options.length; i++) {
        const difference = (place[i].get(a.values[i]) ?? -1) - (place[i].get(b.values[i]) ?? -1);
        if (difference) return difference;
      }
      return 0;
    })
    .filter((r) => {
      const key = r.values.join(' ');
      return !seen.has(key) && seen.add(key);
    });
  return { options, rows: sorted };
}

export const addOption = ({ options, rows }: Variants, name = ''): Variants => ({
  options: [...options, { id: newId(), name, values: [] }],
  rows: rows.map((r) => ({ ...r, values: [...r.values, ''] })),
});

export const removeOption = ({ options, rows }: Variants, at: number): Variants => {
  const left = options.filter((_, i) => i !== at);
  const next = tidy({ options: left, rows: rows.map((r) => ({ ...r, values: r.values.filter((_, i) => i !== at) })) });
  return { ...next, rows: next.rows.length ? next.rows : [emptyRow()] };
};

export const moveOption = ({ options, rows }: Variants, at: number, by: number): Variants => {
  const swap = <T>(list: T[]) => list.map((x, i) => (i === at ? list[at + by] : i === at + by ? list[at] : x));
  return tidy({ options: swap(options), rows: rows.map((r) => ({ ...r, values: swap(r.values) })) });
};

export const changeOption = ({ options, rows }: Variants, at: number, changes: Partial<Option>): Variants => ({
  options: options.map((o, i) => (i === at ? { ...o, ...changes } : o)),
  rows,
});

/** The first value goes to the variants that are there. Each later one makes new ones, like those there are. */
export function addValues({ options, rows }: Variants, at: number, texts: string[]): Variants {
  for (const text of texts) {
    const option = options[at];
    if (!text || option.values.some((v) => v.text.toLowerCase() === text.toLowerCase())) continue;
    const value = { id: newId(), text };
    options = options.map((o, i) => (i === at ? { ...o, values: [...o.values, value] } : o));
    if (!option.values.length) {
      const all = rows.length ? rows : [{ ...emptyRow(), values: options.map(() => '') }];
      rows = all.map((r) => ({ ...r, title: '', values: r.values.map((v, i) => (i === at ? value.id : v)) }));
      continue;
    }
    const others = tidy({ options, rows: rows.map((r) => ({ ...r, values: r.values.map((v, i) => (i === at ? value.id : v)) })) }).rows;
    rows = [
      ...rows,
      ...others.map((r) => ({ ...r, key: newId(), id: undefined, sku: '', barcode: '', image: null, stock: {}, saved: {} })),
    ];
  }
  return tidy({ options, rows });
}

export function removeValue({ options, rows }: Variants, at: number, id: string): Variants {
  const values = options[at].values.filter((v) => v.id !== id);
  const next = options.map((o, i) => (i === at ? { ...o, values } : o));
  if (values.length) return { options: next, rows: rows.filter((r) => r.values[at] !== id) };
  return tidy({ options: next, rows: rows.map((r) => ({ ...r, values: r.values.map((v, i) => (i === at ? '' : v)) })) });
}

export const moveValue = (variants: Variants, at: number, index: number, by: number): Variants => {
  const values = [...variants.options[at].values];
  [values[index], values[index + by]] = [values[index + by], values[index]];
  return tidy(changeOption(variants, at, { values }));
};

/** Combinations that were removed one by one, so that they can come back. */
export function missingRows({ options, rows }: Variants): string[][] {
  if (!options.length || options.some((o) => !o.values.length)) return [];
  if (options.reduce((n, o) => n * o.values.length, 1) > MAX_VARIANTS) return [];
  const have = new Set(rows.map((r) => r.values.join(' ')));
  return options
    .reduce<string[][]>((all, o) => all.flatMap((c) => o.values.map((v) => [...c, v.id])), [[]])
    .filter((c) => !have.has(c.join(' ')));
}
export const addMissing = (variants: Variants): Variants => {
  const like = variants.rows[0] ?? emptyRow();
  const added = missingRows(variants).map((values) => ({ ...like, key: newId(), id: undefined, values, sku: '', barcode: '', image: null, stock: {}, saved: {} }));
  return tidy({ ...variants, rows: [...variants.rows, ...added] });
};

export const MAX_VARIANTS = 2000;

export const rowTitle = ({ options }: Pick<ProductForm, 'options'>, row: Row) =>
  options.map((o, i) => o.values.find((v) => v.id === row.values[i])?.text).filter(Boolean).join(' / ') || 'Default';

export const totalStock = (row: Row) => Object.values(row.stock).reduce((sum, n) => sum + (Number(n) || 0), 0);

export const unitOf = (row: Row) =>
  Number(row.unit.amount) > 0 ? { ...row.unit, amount: Number(row.unit.amount), per: Number(row.unit.per) || 1 } : null;

/** What is wrong with the form, in words. Null when it can be saved. */
export function problem(form: ProductForm): string | null {
  if (!form.title.trim()) return 'Give the product a title.';
  if (form.hsn && !/^(\d{4}|\d{6}|\d{8})$/.test(form.hsn)) return 'An HSN code has 4, 6 or 8 digits.';
  for (const o of form.options) {
    if (!o.values.length) return `Add at least one value to ${o.name || 'the new option'}, or remove it.`;
    if (!o.name.trim()) return 'Give each option a name, such as Size.';
    const texts = o.values.map((v) => v.text.trim().toLowerCase());
    if (texts.some((t) => !t)) return `A value of ${o.name} is empty.`;
    if (new Set(texts).size !== texts.length) return `${o.name} has the same value twice.`;
  }
  const names = form.options.map((o) => o.name.trim().toLowerCase());
  if (new Set(names).size !== names.length) return 'Two options have the same name.';
  if (!form.rows.length) return 'Keep at least one variant.';
  if (form.rows.length > MAX_VARIANTS) return `A product can have up to ${MAX_VARIANTS} variants.`;
  const several = form.options.length > 0;
  const about = (row: Row) => (several ? ` of ${rowTitle(form, row)}` : '');
  const skus = new Map<string, Row>();
  for (const row of form.rows) {
    if (row.price.trim() === '') return several ? `Set the price of ${rowTitle(form, row)}.` : 'Set a price.';
    for (const [name, text] of [['price', row.price], ['price before the sale', row.compare], ['cost', row.cost], ['weight', row.weight], ...Object.values(row.stock).map((n) => ['quantity', n])]) {
      if (text.trim() !== '' && !(Number(text) >= 0)) return `The ${name}${about(row)} is not a valid number.`;
    }
    if (Object.values(row.stock).some((n) => !Number.isInteger(Number(n)))) return `The quantity${about(row)} must be a whole number.`;
    const sku = row.sku.trim();
    if (sku && skus.has(sku)) return `${rowTitle(form, skus.get(sku)!)} and ${rowTitle(form, row)} have the same SKU.`;
    skus.set(sku, row);
  }
  if (form.details.some((d) => Boolean(d.name.trim()) !== Boolean(d.value.trim()))) return 'Each product detail needs a name and a value.';
  return null;
}

function writeRow(form: ProductForm, row: Row): VariantLine {
  const physical = form.kind === 'physical';
  const stock =
    physical && row.tracked
      ? Object.entries(row.stock)
          .map(([id, n]) => ({ location_id: id || null, change: (Number(n) || 0) - (row.saved[id] ?? 0) }))
          .filter((s) => s.change)
      : [];
  return {
    ...(row.id && { id: row.id }),
    sku: row.sku.trim(),
    ...(!form.options.length && { title: row.title }),
    option_values: form.options.map((o, i) => o.values.find((v) => v.id === row.values[i])!.text.trim()),
    price_cents: toPaise(row.price)!,
    compare_at_cents: toPaise(row.compare),
    cost_cents: toPaise(row.cost),
    barcode: row.barcode.trim() || null,
    image_url: row.image,
    weight_g: Math.round(Number(row.weight) || 0),
    unit_price: unitOf(row),
    ...(physical && { tracked: row.tracked, sell_when_empty: !row.tracked || row.sellEmpty }),
    ...(stock.length && { stock }),
  };
}

export function writeProduct(form: ProductForm): ProductInput {
  return {
    title: form.title.trim(),
    description_html: cleanHtml(form.html) || null,
    status: form.status,
    ...(form.status === 'draft' && form.publishAt && { publish_at: new Date(form.publishAt).toISOString() }),
    kind: form.kind,
    images: form.images,
    category_ids: form.category_ids,
    tags: form.tags,
    vendor: form.vendor.trim() || null,
    product_type: form.product_type.trim() || null,
    country_of_origin: form.country.trim() || null,
    details: form.details.filter((d) => d.name.trim()),
    hsn_code: form.hsn || null,
    gst_rate_percent: !form.taxed ? 0 : form.gst.trim() === '' ? null : Number(form.gst),
    ...(form.slug.trim() && { slug: form.slug.trim() }),
    seo_title: form.seo_title.trim() || null,
    seo_description: form.seo_description.trim() || null,
    option_names: form.options.map((o) => o.name.trim()),
    variants: form.rows.map((row) => writeRow(form, row)),
  };
}
