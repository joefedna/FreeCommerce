import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createStore, type Store } from './harness';

let s: Store;
beforeAll(async () => {
  s = await createStore();
});
afterAll(() => s.close());

const PHOTO = 'https://cdn.example.com/a.jpg';
const make = async (body: object) => {
  const res = await s.admin('POST', '/v1/products', body);
  expect(res.data.error).toBeUndefined();
  return res.data;
};
const save = (id: string, body: object) => s.admin('PATCH', `/v1/products/${id}`, body);
const load = async (id: string) => (await s.admin('GET', `/v1/products/${id}`)).data;
const level = async (sku: string) => (await s.admin('GET', `/v1/inventory?sku=${sku}`)).data.items[0];
const history = async (sku: string) => (await s.admin('GET', `/v1/inventory/${sku}/history`)).data.items;
/** A sale in the shop, so that the SKU is part of an order. */
const sell = async (sku: string) => {
  const res = await s.admin('POST', '/v1/orders/manual', {
    items: [{ sku, qty: 1 }],
    customer: { email: '', name: '', phone: '', gstin: '', company: '', address: null },
    discount_cents: 0,
    shipping_cents: 0,
    payment: 'cash',
    in_store: true,
    note: '',
  });
  expect(res.data.order?.number).toBeTruthy();
  return res.data.order;
};
/** The variants of a saved product, as the editor sends them back. */
const lines = (product: any) =>
  product.variants.map(({ id, sku, option_values, price_cents }: any) => ({ id, sku, option_values, price_cents }));

describe('products', () => {
  it('saves a product with all its variants and stock at once', async () => {
    const kochi = (await s.admin('POST', '/v1/locations', { name: 'Kochi', address: '', position: 0 })).data.items[0];
    const p = await make({
      title: 'Kasavu Saree',
      vendor: 'Kochi Looms',
      product_type: 'Saree',
      country_of_origin: 'India',
      details: [{ name: 'Fabric', value: 'Cotton' }],
      option_names: ['Colour', 'Size'],
      images: [PHOTO],
      variants: [
        { option_values: ['Gold', 'Free'], price_cents: 250000, cost_cents: 140000, barcode: '8901234567890', image_url: PHOTO, stock: [{ location_id: null, change: 4 }, { location_id: kochi.id, change: 3 }] },
        { option_values: ['Silver', 'Free'], price_cents: 240000, sku: 'KS-SILVER', unit_price: { amount: 5.5, unit: 'm', per: 1, per_unit: 'm' } },
        { option_values: ['Red', 'Free'], price_cents: 240000, tracked: false },
      ],
    });
    expect(p).toMatchObject({ vendor: 'Kochi Looms', product_type: 'Saree', country_of_origin: 'India', details: [{ name: 'Fabric', value: 'Cotton' }] });
    expect(p.variants.map((v: any) => [v.sku, v.title, v.available, v.tracked])).toEqual([
      ['KASAVU-SAREE-GOLD-FREE', 'Gold / Free', 7, true],
      ['KS-SILVER', 'Silver / Free', 0, true],
      ['KASAVU-SAREE-RED-FREE', 'Red / Free', 0, false],
    ]);
    expect(p.variants[0].locations.map((l: any) => l.on_hand)).toEqual([4, 3]);

    // Shoppers see what helps them choose, and not what the store pays.
    const { data } = await s.shop('GET', '/v1/products/kasavu-saree');
    expect(data.variants[0]).toMatchObject({ barcode: '8901234567890', in_stock: true });
    expect(data.variants[2].in_stock).toBe(true);
    for (const key of ['cost_cents', 'available', 'unavailable', 'locations']) expect(data.variants[0]).not.toHaveProperty(key);
    const search = (q: string) => s.shop('GET', `/v1/products?${q}`).then((r) => r.data.items.map((i: any) => i.title));
    expect(await search('q=8901234567890')).toEqual(['Kasavu Saree']);
    expect(await search('vendor=kochi looms&type=saree')).toEqual(['Kasavu Saree']);
    expect(await search('vendor=someone')).toEqual([]);
  });

  it('reorders, renames, swaps SKUs and removes variants, and keeps what was sold', async () => {
    const p = await make({
      title: 'Tee',
      option_names: ['Size'],
      variants: ['S', 'M', 'L'].map((size) => ({ sku: `TEE-${size}`, option_values: [size], price_cents: 50000, stock: [{ location_id: null, change: size === 'S' ? 1 : 5 }] })),
    });
    await sell('TEE-L');
    const [small, medium, large] = lines(p);

    // L was sold, so it is only hidden. S was not, and is gone.
    const swapped = (await save(p.id, { option_names: ['Fit'], variants: [{ ...medium, sku: 'TEE-S', option_values: ['Medium'] }] })).data;
    expect(swapped.option_names).toEqual(['Fit']);
    expect(swapped.variants.map((v: any) => [v.id, v.sku, v.title, v.available])).toEqual([[medium.id, 'TEE-S', 'Medium', 5]]);
    expect(await level('TEE-S')).toMatchObject({ on_hand: 5 });
    const all = (await s.admin('GET', '/v1/inventory')).data.items.map((i: any) => i.sku);
    expect(all).not.toContain('TEE-L');

    // Adding the SKU again brings the old one back with its stock.
    const back = (await save(p.id, { variants: [...lines(swapped), { sku: 'TEE-L', option_values: ['Large'], price_cents: 60000 }] })).data;
    expect(back.variants[1]).toMatchObject({ id: large.id, title: 'Large', available: 4, price_cents: 60000 });

    // Two SKUs change places, with their stock.
    const [a, b] = lines(back);
    const twice = (await save(p.id, { variants: [{ ...b, sku: a.sku }, { ...a, sku: b.sku }] })).data;
    expect(twice.variants.map((v: any) => [v.id, v.sku, v.available])).toEqual([[b.id, 'TEE-S', 4], [a.id, 'TEE-L', 5]]);
    expect(small.sku).toBe('TEE-S');
  });

  it('refuses a list that makes no sense, and then changes nothing', async () => {
    const p = await make({ title: 'Cap', option_names: ['Size'], variants: [{ sku: 'CAP-1', option_values: ['One'], price_cents: 100, stock: [{ location_id: null, change: 2 }] }] });
    const [one] = lines(p);
    const refuse = async (body: object, status: number) => {
      expect((await save(p.id, body)).status).toBe(status);
      expect(await load(p.id)).toEqual(p);
    };
    await refuse({ title: 'New', variants: [one, { option_values: ['one'], price_cents: 1 }] }, 400);
    await refuse({ title: 'New', variants: [{ ...one, option_values: [] }] }, 400);
    await refuse({ title: 'New', variants: [{ ...one, sku: 'TEE-S' }] }, 409);
    await refuse({ title: 'New', variants: [one, { sku: 'CAP-1', option_values: ['Two'], price_cents: 1 }] }, 409);
    await refuse({ title: 'New', variants: [{ ...one, stock: [{ location_id: null, change: -3 }] }] }, 409);
    await refuse({ title: 'New', option_names: ['Size', 'size'], variants: [] }, 400);
    await refuse({ title: 'New', publish_at: '2030-01-01T00:00:00Z', status: 'active' }, 400);
  });

  it('keeps formatting in descriptions and nothing dangerous', async () => {
    const p = await make({
      title: 'Formatted',
      variants: [{ price_cents: 100 }],
      description_html:
        '<h1>Care</h1><p onclick="x()">Wash <b>cold</b> &amp; dry<script>alert(1)</script></p><a href="javascript:alert(1)">bad</a><a href="https://a.in/?a=1&amp;b=2">good</a><img src=x onerror=alert(1)><iframe src="https://b.in"></iframe><ul><li>One',
    });
    expect(p.description_html).toBe(
      '<h2>Care</h2><p>Wash <strong>cold</strong> &amp; dry</p>bad<a href="https://a.in/?a=1&amp;b=2" rel="noopener">good</a><ul><li>One</li></ul>'
    );
    expect(p.description).toContain('Wash cold & dry');
    expect((await save(p.id, { description: 'Only text' })).data).toMatchObject({ description: 'Only text', description_html: null });
    expect((await save(p.id, { description_html: '<p><br></p>' })).data).toMatchObject({ description: null, description_html: null });
  });

  it('shows each status where it belongs, and publishes a draft on time', async () => {
    const p = await make({ title: 'Quiet Vase', variants: [{ sku: 'VASE', price_cents: 1000, stock: [{ location_id: null, change: 1 }] }] });
    const seen = async () => [
      (await s.shop('GET', '/v1/products?q=vase')).data.total,
      (await s.shop('GET', '/v1/products/quiet-vase')).status,
    ];
    expect(await seen()).toEqual([1, 200]);
    await save(p.id, { status: 'unlisted' });
    expect(await seen()).toEqual([0, 200]);
    expect((await s.shop('GET', '/sitemap.xml')).data).not.toContain('quiet-vase');
    await save(p.id, { status: 'archived' });
    expect(await seen()).toEqual([0, 404]);
    expect((await s.admin('GET', '/v1/products?status=archived')).data.items.map((i: any) => i.title)).toEqual(['Quiet Vase']);
    expect((await s.admin('GET', '/v1/products?status=draft&q=vase')).data.total).toBe(0);

    const soon = new Date(Date.now() + 1500).toISOString();
    expect((await save(p.id, { status: 'draft', publish_at: soon })).data).toMatchObject({ status: 'draft', publish_at: soon });
    expect(await seen()).toEqual([0, 404]);
    await vi.waitFor(async () => expect(await seen()).toEqual([1, 200]), { timeout: 6000, interval: 200 });
    expect((await load(p.id)).publish_at).toBeNull();
  });

  it('copies a product as a draft without stock', async () => {
    const p = await load('kasavu-saree');
    const { data } = await s.admin('POST', `/v1/products/${p.id}/duplicate`, { title: 'Kasavu Saree 2', images: false });
    expect(data).toMatchObject({ status: 'draft', vendor: 'Kochi Looms', images: [], option_names: ['Colour', 'Size'] });
    expect(data.variants.map((v: any) => [v.title, v.price_cents, v.cost_cents, v.barcode, v.available, v.tracked])).toEqual([
      ['Gold / Free', 250000, 140000, null, 0, true],
      ['Silver / Free', 240000, null, null, 0, true],
      ['Red / Free', 240000, null, null, 0, false],
    ]);
    expect(new Set([...p.variants, ...data.variants].map((v: any) => v.sku)).size).toBe(6);
  });

  it('changes several products at once', async () => {
    const a = await make({ title: 'Bulk A', tags: ['old'], variants: [{ sku: 'BULK-A', price_cents: 100, stock: [{ location_id: null, change: 1 }] }] });
    const b = await make({ title: 'Bulk B', variants: [{ sku: 'BULK-B', price_cents: 100 }] });
    const ids = [a.id, b.id];
    const bulk = async (action: string, value?: string) => (await s.admin('POST', '/v1/products/bulk', { ids, action, value })).data;
    const category = (await s.admin('POST', '/v1/categories', { name: 'Bulk' })).data;
    expect(await bulk('add_tags', 'new, sale')).toEqual({ changed: 2, kept: [] });
    await bulk('remove_tags', 'OLD');
    await bulk('vendor', 'Acme');
    await bulk('type', 'Thing');
    await bulk('add_category', category.id);
    await bulk('archived');
    expect(await load(a.id)).toMatchObject({ tags: ['new', 'sale'], vendor: 'Acme', product_type: 'Thing', status: 'archived', categories: [{ name: 'Bulk' }] });
    const { data } = await s.admin('GET', '/v1/products/facets');
    expect(data).toMatchObject({ vendors: ['Acme', 'Kochi Looms'], types: ['Saree', 'Thing'] });
    expect(data.tags).toContain('sale');
    expect((await s.shop('GET', '/v1/products/facets')).status).toBe(403);

    await bulk('active');
    await sell('BULK-A');
    expect(await bulk('delete')).toEqual({ changed: 1, kept: ['Bulk A'] });
    expect((await s.admin('GET', `/v1/products/${b.id}`)).status).toBe(404);
  });
});

describe('stock', () => {
  it('sets stock aside, puts it back, throws it away, and remembers it all', async () => {
    await make({ title: 'Lamp', variants: [{ sku: 'LAMP', price_cents: 1000, stock: [{ location_id: null, change: 10 }] }] });
    const aside = (action: string, qty: number) => s.admin('POST', '/v1/inventory/LAMP/unavailable', { action, qty, note: 'Cracked' });
    expect((await aside('hold', 4)).data).toMatchObject({ on_hand: 10, unavailable: 4, available: 6 });
    expect((await aside('release', 1)).data).toMatchObject({ on_hand: 10, unavailable: 3, available: 7 });
    expect((await aside('discard', 2)).data).toMatchObject({ on_hand: 8, unavailable: 1, available: 7 });
    expect((await aside('discard', 2)).status).toBe(400);
    expect((await aside('hold', 8)).status).toBe(400);
    expect(await level('LAMP')).toMatchObject({ on_hand: 8, unavailable: 1, available: 7 });
    const order = await sell('LAMP');
    const log = await history('LAMP');
    expect(log.map((h: any) => [h.reason, h.detail, h.delta])).toEqual([
      ['sale', null, -1],
      ['damaged', 'discard', -2],
      ['correction', 'release', 1],
      ['correction', 'hold', -4],
      ['restock', null, 10],
    ]);
    expect(log[0].note).toBe(order.number);
    expect(log[1]).toMatchObject({ note: 'Cracked', actor: 'API key' });
  });

  it('changes many at once, or none', async () => {
    const change = (changes: object[]) => s.admin('POST', '/v1/inventory/bulk', { changes });
    expect((await change([{ sku: 'LAMP', delta: 3 }, { sku: 'CAP-1', delta: 1 }])).data).toEqual({ changed: 2 });
    expect((await level('LAMP')).available).toBe(9);
    const refused = await change([{ sku: 'LAMP', delta: 5 }, { sku: 'CAP-1', delta: -50 }]);
    expect(refused.status).toBe(400);
    expect(refused.data.error.message).toContain('CAP-1');
    expect((await level('LAMP')).available).toBe(9);
    expect((await change([{ sku: 'NOPE', delta: 1 }])).status).toBe(404);
  });

  it('counts what is ordered from suppliers, and adds what arrives', async () => {
    const lamp = await load('lamp');
    const cap = await load('cap');
    const { items: places } = (await s.admin('GET', '/v1/locations')).data;
    const kochi = places.find((l: any) => l.name === 'Kochi');
    const body = {
      supplier: 'Lights & Co',
      location_id: kochi.id,
      expected_at: '2030-01-31',
      items: [
        { variant_id: lamp.variants[0].id, qty: 10, cost_cents: 40000 },
        { variant_id: cap.variants[0].id, qty: 2 },
      ],
    };
    const { data: po } = await s.admin('POST', '/v1/purchase-orders', body);
    const act = (action: string, data?: object) => s.admin('POST', `/v1/purchase-orders/${po.id}/${action}`, data);
    expect(po).toMatchObject({ number: 'PO-1', status: 'draft', total_cents: 400000, location: 'Kochi' });
    expect((await level('LAMP')).incoming).toBe(0);
    expect((await act('receive', { items: [{ id: po.items[0].id, accept: 1 }] })).status).toBe(409);

    await act('order');
    expect(await level('LAMP')).toMatchObject({ incoming: 10, available: 9 });
    const partly = (await act('receive', { items: [{ id: po.items[0].id, accept: 6, reject: 1 }] })).data;
    expect(partly).toMatchObject({ status: 'ordered', items: [{ received: 6, rejected: 1 }, { received: 0 }] });
    expect(await level('LAMP')).toMatchObject({ incoming: 3, available: 15, cost_cents: 40000 });
    expect((await level('LAMP')).locations.find((l: any) => l.name === 'Kochi').on_hand).toBe(6);
    expect((await history('LAMP'))[0]).toMatchObject({ detail: 'purchase_order', note: 'PO-1', delta: 6, location: 'Kochi' });
    expect((await s.admin('PUT', `/v1/purchase-orders/${po.id}`, body)).status).toBe(409);
    expect((await s.admin('DELETE', `/v1/purchase-orders/${po.id}`)).status).toBe(409);

    const done = (await act('receive', { items: [{ id: po.items[0].id, accept: 3 }, { id: po.items[1].id, accept: 2 }] })).data;
    expect(done.status).toBe('received');
    expect((await level('LAMP')).incoming).toBe(0);

    const second = (await s.admin('POST', '/v1/purchase-orders', body)).data;
    expect(second.number).toBe('PO-2');
    expect((await s.admin('PUT', `/v1/purchase-orders/${second.id}`, { ...body, supplier: 'Other', items: body.items.slice(1) })).data).toMatchObject({ supplier: 'Other', items: [{ title: 'Cap, One' }] });
    expect((await s.admin('GET', '/v1/purchase-orders')).data.items.map((o: any) => [o.number, o.units, o.received])).toEqual([['PO-2', 2, 0], ['PO-1', 12, 11]]);
    expect((await s.admin('DELETE', `/v1/purchase-orders/${second.id}`)).status).toBe(200);
    expect((await s.shop('GET', '/v1/purchase-orders')).status).toBe(403);
  });
});

describe('CSV', () => {
  it('carries every product field to another store', async () => {
    const other = await createStore();
    try {
      const { data: csv } = await s.admin('GET', '/v1/products/export');
      const res = await other.admin('POST', '/v1/products/import', { csv });
      expect(res.data.error).toBeUndefined();
      const FIELDS = ['title', 'description', 'description_html', 'vendor', 'product_type', 'country_of_origin', 'status', 'tags', 'option_names', 'images'];
      const COLUMNS = ['sku', 'title', 'price_cents', 'cost_cents', 'barcode', 'tracked', 'unit_price', 'image_url', 'sell_when_empty', 'available'];
      const pick = (o: any, keys: string[]) => Object.fromEntries(keys.map((k) => [k, o[k]]));
      for (const slug of ['kasavu-saree', 'tee', 'bulk-a', 'formatted']) {
        const there = (await other.admin('GET', `/v1/products/${slug}`)).data;
        const here = await load(slug);
        expect(pick(there, FIELDS)).toEqual(pick(here, FIELDS));
        expect(there.variants.map((v: any) => pick(v, COLUMNS))).toEqual(here.variants.map((v: any) => pick(v, COLUMNS)));
      }
    } finally {
      await other.close();
    }
  });
});
