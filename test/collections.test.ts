import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RAZORPAY, createStore, type Store } from './harness';

let s: Store;
beforeAll(async () => {
  s = await createStore();
  await s.connect('razorpay', RAZORPAY);
});
afterAll(() => s.close());

let n = 0;
/** One product with one variant. Prices are in paise. */
const product = async (title: string, more: Record<string, unknown> = {}, variant: Record<string, unknown> = {}) => {
  const { status, data } = await s.admin('POST', '/v1/products', {
    title,
    ...more,
    variants: [{ sku: `C-${++n}`, title: 'Default', price_cents: 50000, stock: [{ location_id: null, change: 5 }], ...variant }],
  });
  expect(status, JSON.stringify(data)).toBe(201);
  return data;
};
const collection = async (name: string, more: Record<string, unknown> = {}) => {
  const { status, data } = await s.admin('POST', '/v1/categories', { name, ...more });
  expect(status, JSON.stringify(data)).toBe(200);
  return data;
};
const titles = async (slug: string, more = '') =>
  ((await s.shop('GET', `/v1/products?category=${slug}${more}`)).data.items as any[]).map((p) => p.title);
const rules = (...conditions: [string, string, string][]) => ({ match: 'all', conditions: conditions.map(([field, op, value]) => ({ field, op, value })) });

describe('collections that fill themselves', () => {
  it('take in every kind of condition, when they are made', async () => {
    await product('Silk Saree', { tags: ['Wedding', 'silk'], vendor: 'Kochi Looms', product_type: 'Saree' }, { price_cents: 250000 });
    await product('Cotton Saree', { tags: ['daily'], vendor: 'Kochi Looms', product_type: 'Saree' }, { price_cents: 90000, compare_at_cents: 120000 });
    await product('Clay Mug', { tags: ['home'], vendor: "D'Souza", product_type: 'Mug' }, { price_cents: 30000, stock: [{ location_id: null, change: 0 }] });
    const found = async (name: string, conditions: [string, string, string][], match = 'all') => {
      const { slug } = await collection(name, { sort: 'title', rules: { ...rules(...conditions), match } });
      return titles(slug);
    };
    expect(await found('a', [['tag', 'is', 'wedding']])).toEqual(['Silk Saree']);
    expect(await found('b', [['tag', 'is_not', 'wedding']])).toEqual(['Clay Mug', 'Cotton Saree']);
    expect(await found('c', [['title', 'contains', 'SAREE'], ['price', 'less_than', '100000']])).toEqual(['Cotton Saree']);
    expect(await found('d', [['price', 'more_than', '200000'], ['type', 'is', 'mug']], 'any')).toEqual(['Clay Mug', 'Silk Saree']);
    expect(await found('e', [['vendor', 'is', "d'souza"]])).toEqual(['Clay Mug']);
    expect(await found('f', [['on_sale', 'is', 'true']])).toEqual(['Cotton Saree']);
    expect(await found('g', [['in_stock', 'is', 'false']])).toEqual(['Clay Mug']);
    expect(await found('h', [['title', 'not_contains', 'saree']])).toEqual(['Clay Mug']);
    expect(await found('i', [['price', 'is', '30000']])).toEqual(['Clay Mug']);
  });

  it('follow what happens to the products', async () => {
    await collection('Offers', { rules: rules(['on_sale', 'is', 'true'], ['in_stock', 'is', 'true'], ['tag', 'is', 'follow']) });
    const p = await product('Follower', { tags: ['follow'] }, { compare_at_cents: 60000 });
    expect(await titles('offers')).toEqual(['Follower']);

    const { sku, id } = p.variants[0];
    await s.admin('POST', `/v1/inventory/${sku}/adjust`, { delta: -5, reason: 'correction' });
    expect(await titles('offers')).toEqual([]);
    await s.admin('POST', `/v1/inventory/${sku}/adjust`, { delta: 1, reason: 'restock' });
    expect(await titles('offers')).toEqual(['Follower']);

    await s.admin('PATCH', `/v1/products/${p.id}/variants/${id}`, { compare_at_cents: null });
    expect(await titles('offers')).toEqual([]);
    await s.admin('PATCH', `/v1/products/${p.id}/variants/${id}`, { compare_at_cents: 70000 });
    await s.admin('POST', '/v1/products/bulk', { ids: [p.id], action: 'remove_tags', value: 'follow' });
    expect(await titles('offers')).toEqual([]);
    await s.admin('PATCH', `/v1/products/${p.id}`, { tags: ['follow'] });
    expect(await titles('offers')).toEqual(['Follower']);
    // The last one is sold.
    expect((await s.startCheckout(sku)).status).toBe(200);
    expect(await titles('offers')).toEqual([]);
    expect((await s.admin('DELETE', `/v1/products/${(await product('Gone', { tags: ['follow'] }, { compare_at_cents: 60000 })).id}`)).status).toBe(200);
    expect(await titles('offers')).toEqual([]);
  });

  it('cannot be filled by hand', async () => {
    const auto = await collection('Auto', { rules: rules(['tag', 'is', 'auto']) });
    const p = await product('By hand', { category_ids: [auto.id] });
    expect(p.categories.map((x: any) => x.name)).not.toContain('Auto');
    expect((await s.admin('POST', '/v1/products/bulk', { ids: [p.id], action: 'add_category', value: auto.id })).status).toBe(400);
    const csv = 'Handle,Title,Collection,Variant SKU,Variant Price\nfrom-file,From file,Auto,FILE-1,100';
    expect((await s.admin('POST', '/v1/products/import', { csv })).status).toBe(200);
    expect(await titles('auto')).toEqual([]);

    // Saving a product does not take it out either.
    await s.admin('PATCH', `/v1/products/${p.id}`, { tags: ['auto'], category_ids: [] });
    expect(await titles('auto')).toEqual(['By hand']);
    // Back to choosing by hand, with what the rules had found.
    await s.admin('PATCH', `/v1/categories/${auto.id}`, { rules: null });
    await s.admin('PATCH', `/v1/products/${p.id}`, { tags: [] });
    expect(await titles('auto')).toEqual(['By hand']);
  });

  it('refuse conditions that make no sense, and keep them from shoppers', async () => {
    const make = (...c: [string, string, string][]) => s.admin('POST', '/v1/categories', { name: 'x', rules: rules(...c) });
    expect((await make(['price', 'contains', '5'])).status).toBe(400);
    expect((await make(['price', 'is', 'cheap'])).status).toBe(400);
    expect((await make(['on_sale', 'is', 'maybe'])).status).toBe(400);
    expect((await make()).status).toBe(400);
    expect(JSON.stringify((await s.shop('GET', '/v1/store')).data.categories)).not.toContain('conditions');
    expect(JSON.stringify((await s.shop('GET', '/v1/categories')).data)).not.toContain('conditions');
    expect(JSON.stringify((await s.admin('GET', '/v1/categories')).data)).toContain('conditions');
  });
});

describe('the order of a collection', () => {
  it('is made by hand, or by a rule that shoppers can change', async () => {
    const [a, b, c] = [await product('Aa', {}, { price_cents: 300 }), await product('Bb', {}, { price_cents: 100 }), await product('Cc', {}, { price_cents: 200 })];
    const own = await collection('Picked', { sort: 'manual' });
    const put = (ids: string[]) => s.admin('PUT', `/v1/categories/${own.id}/products`, { product_ids: ids });
    expect((await put([c.id, a.id, b.id])).data).toEqual({ products: 3 });
    expect(await titles('picked')).toEqual(['Cc', 'Aa', 'Bb']);
    expect(await titles('picked', '&sort=price_asc')).toEqual(['Bb', 'Cc', 'Aa']);
    expect((await s.shop('GET', '/v1/products?category=picked')).data.sort).toBe('manual');

    // Saving a product keeps its place, and a new one comes last.
    await s.admin('PATCH', `/v1/products/${a.id}`, { title: 'Aa', category_ids: [own.id] });
    await product('Dd', { category_ids: [own.id] });
    expect(await titles('picked')).toEqual(['Cc', 'Aa', 'Bb', 'Dd']);

    await put([b.id, c.id]);
    expect((await s.admin('GET', `/v1/categories/${own.id}/products`)).data.items.map((p: any) => p.title)).toEqual(['Bb', 'Cc']);
    expect((await put(['nothing'])).status).toBe(404);
    expect((await s.shop('PUT', `/v1/categories/${own.id}/products`, { product_ids: [] })).status).toBe(403);
    await s.admin('PATCH', `/v1/categories/${own.id}`, { sort: 'title_desc' });
    expect(await titles('picked')).toEqual(['Cc', 'Bb']);
  });

  it('can be made by hand for one with rules, without changing what is in it', async () => {
    const [a, b] = [await product('One', { tags: ['order'] }), await product('Two', { tags: ['order'] })];
    const other = await product('Other');
    const auto = await collection('Ordered', { sort: 'manual', rules: rules(['tag', 'is', 'order']) });
    await s.admin('PUT', `/v1/categories/${auto.id}/products`, { product_ids: [a.id, other.id, b.id] });
    expect(await titles('ordered')).toEqual(['One', 'Two']);
    // A change that keeps a product in keeps its place.
    await s.admin('PATCH', `/v1/products/${a.id}`, { vendor: 'New' });
    expect(await titles('ordered')).toEqual(['One', 'Two']);
  });
});
