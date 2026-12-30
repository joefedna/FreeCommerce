// A product list is described by its address, so a filtered list can be shared and the
// back button works.
export const PAGE_SIZE = 24;
export const SORTS = {
  newest: 'Newest',
  best_selling: 'Best selling',
  price_asc: 'Price, low to high',
  price_desc: 'Price, high to low',
  rating: 'Top rated',
  title: 'Name, A to Z',
  title_desc: 'Name, Z to A',
  oldest: 'Oldest',
} as const;

export const collectionPath = ({ slug }: { slug: string }) => `/collections/${encodeURIComponent(slug)}`;

export type Filters = Partial<Record<'q' | 'tag' | 'min' | 'max' | 'in_stock' | 'on_sale' | 'sort', string>>;
export type SearchParams = Record<string, string | string[] | undefined>;

export function readFilters(params: SearchParams): Filters {
  const one = (name: string) => {
    const value = params[name];
    return (Array.isArray(value) ? value[0] : value)?.trim() || undefined;
  };
  const rupees = (name: string) => (Number(one(name)) > 0 ? one(name) : undefined);
  const yes = (name: string) => (one(name) === 'true' ? 'true' : undefined);
  const sort = one('sort');
  return {
    q: one('q'),
    tag: one('tag'),
    min: rupees('min'),
    max: rupees('max'),
    in_stock: yes('in_stock'),
    on_sale: yes('on_sale'),
    sort: sort && sort in SORTS ? sort : undefined,
  };
}

const clean = (values: Record<string, string | number | undefined>) =>
  new URLSearchParams(Object.entries(values).flatMap(([k, v]) => (v === undefined || v === '' ? [] : [[k, String(v)]]))).toString();

export const listAddress = (path: string, filters: Filters) => {
  const query = clean(filters);
  return query ? `${path}?${query}` : path;
};

/** Prices are typed in rupees and sent in paise. */
export const apiQuery = ({ min, max, ...rest }: Filters, category?: string, offset = 0) =>
  clean({
    ...rest,
    category,
    min_price: min && Math.round(Number(min) * 100),
    max_price: max && Math.round(Number(max) * 100),
    limit: PAGE_SIZE,
    cursor: offset,
  });
