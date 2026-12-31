import { signAws } from '../src/lib/mail-send';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { RAZORPAY, createStore, type Store } from './harness';

let s: Store;
beforeAll(async () => {
  s = await createStore();
});
afterAll(() => s.close());

const list = async (query: string, as: 'shop' | 'admin' = 'shop') =>
  (await s[as]('GET', `/v1/products?${query}`)).data;
const titles = async (query: string) => (await list(query)).items.map((p: any) => p.title);
const settings = async (changes: object) => {
  const { data } = await s.admin('GET', '/v1/settings');
  const res = await s.admin('PUT', '/v1/settings', { ...data, ...changes });
  expect(res.status).toBe(200);
};
const bySku = async (sku: string) => (await list(`q=${sku}`, 'admin')).items[0];

/** Signs in as the customer the harness buys as. */
async function signIn(email = 'asha@example.com') {
  await s.admin('PUT', '/v1/settings/email', { api_key: 're_test', from: 'Shop <hi@shop.in>' });
  expect((await s.shop('POST', '/v1/account/login', { email })).data).toEqual({ sent: true });
  const code = s.gateways.emails.at(-1)!.subject.slice(0, 6);
  const { data } = await s.shop('POST', '/v1/account/verify', { email, code });
  return data.token as string;
}

describe('catalog', () => {
  let clothing: any;
  let shirts: any;

  beforeAll(async () => {
    clothing = (await s.admin('POST', '/v1/categories', { name: 'Clothing' })).data;
    shirts = (await s.admin('POST', '/v1/categories', { name: 'Shirts', parent_id: clothing.id })).data;
    await s.addProduct('LINEN', 150000, 5, 'Linen Shirt');
    await s.addProduct('MUG', 30000, 0, 'Clay Mug');
    await s.addProduct('KURTA', 90000, 2, 'Cotton Kurta');
    const linen = await bySku('LINEN');
    await s.admin('PATCH', `/v1/products/${linen.id}`, {
      category_ids: [shirts.id],
      tags: ['Summer'],
      description: 'Breathable, 100% handwoven',
    });
    await s.admin('PATCH', `/v1/products/${(await bySku('KURTA')).id}`, { category_ids: [clothing.id] });
    await s.admin('PATCH', `/v1/products/${linen.id}/variants/${linen.variants[0].id}`, {
      compare_at_cents: 200000,
    });
  });

  it('searches titles, descriptions, categories and SKUs', async () => {
    expect(await titles('q=shirt linen')).toEqual(['Linen Shirt']);
    expect(await titles('q=100%25')).toEqual(['Linen Shirt']);
    expect(await titles('q=mug')).toEqual(['Clay Mug']);
    expect(await titles('q=clothing')).toEqual(['Cotton Kurta']);
    expect(await titles(`q=${'nothing like this '.repeat(5)}`)).toEqual([]);
    expect(await titles(`q=${encodeURIComponent(`'; DROP TABLE products; --`)}`)).toEqual([]);
  });

  it('filters and sorts', async () => {
    expect((await titles('category=clothing')).sort()).toEqual(['Cotton Kurta', 'Linen Shirt']);
    expect(await titles('category=shirts')).toEqual(['Linen Shirt']);
    expect(await titles('tag=summer')).toEqual(['Linen Shirt']);
    expect(await titles('on_sale=true')).toEqual(['Linen Shirt']);
    expect(await titles('in_stock=true&sort=price_asc')).toEqual(['Cotton Kurta', 'Linen Shirt']);
    expect(await titles('min_price=20000&max_price=90000&sort=title')).toEqual(['Clay Mug', 'Cotton Kurta']);
    expect((await s.shop('GET', '/v1/products?sort=nope')).status).toBe(400);
  });

  it('counts products in subcategories and pages through results', async () => {
    const { data } = await s.shop('GET', '/v1/store');
    expect(data.categories.find((c: any) => c.id === clothing.id).product_count).toBe(2);
    const first = await list('limit=2&sort=title');
    expect(first).toMatchObject({ total: 3, pagination: { has_more: true } });
    const second = await list(`limit=2&sort=title&cursor=${first.pagination.next_cursor}`);
    expect(second.items).toHaveLength(1);
    expect(second.pagination.has_more).toBe(false);
  });

  it('hides drafts and stock counts from shoppers', async () => {
    await s.addProduct('SECRET', 5000, 5, 'Secret');
    const secret = await bySku('SECRET');
    await s.admin('PATCH', `/v1/products/${secret.id}`, { status: 'draft' });
    expect((await s.shop('GET', `/v1/products/${secret.id}`)).status).toBe(404);
    expect((await s.shop('GET', '/v1/products/secret')).status).toBe(404);
    expect((await s.admin('GET', '/v1/products/secret')).status).toBe(200);
    expect(await titles('q=secret&status=draft')).toEqual([]);
    const cart = (await s.shop('POST', '/v1/carts', { customer_email: 'A@Example.com' })).data;
    expect(cart.customer_email).toBe('a@example.com');
    const items = [{ sku: 'SECRET', qty: 1 }];
    expect((await s.shop('POST', `/v1/carts/${cart.id}/items`, { items })).status).toBe(400);
    const { data } = await s.shop('GET', '/v1/products/linen-shirt');
    expect(data.variants[0]).toMatchObject({ in_stock: true, compare_at_cents: 200000 });
    expect(data.variants[0].available).toBeUndefined();
  });

  it('keeps addresses unique and rejects category loops', async () => {
    const { data } = await s.admin('POST', '/v1/products', { title: 'Linen shirt' });
    expect(data.slug).toBe('linen-shirt-2');
    const loop = await s.admin('PATCH', `/v1/categories/${clothing.id}`, { parent_id: shirts.id });
    expect(loop.status).toBe(400);
    expect((await s.shop('POST', '/v1/categories', { name: 'x' })).status).toBe(403);
  });
});

describe('CSV', () => {
  const csv = [
    'Handle,Title,Body (HTML),Vendor,Type,Tags,Published,Option1 Name,Option1 Value,Option2 Name,Option2 Value,Variant SKU,Variant Inventory Qty,Variant Price,Variant Compare At Price,Image Src,Status,HSN Code,GST Rate',
    'saree,"Silk ""Banarasi"" Saree","<p>Soft &amp; light</p><p>Line, two</p>",Us,Sarees,"silk, festive",TRUE,Colour,Red,Size,Free,SAREE-RED,4,2499.50,2999,https://cdn.example.com/1.jpg,active,5007,5',
    'saree,,,,,,,,Blue,,Free,SAREE-BLUE,0,2499.50,,https://cdn.example.com/2.jpg,,,',
  ].join('\r\n');

  it('imports a Shopify export, updates it, and exports it again', async () => {
    expect((await s.admin('POST', '/v1/products/import', { csv })).data).toEqual({ created: 1, updated: 0 });
    const { data } = await s.admin('GET', '/v1/products/saree');
    expect(data).toMatchObject({
      title: 'Silk "Banarasi" Saree',
      description: 'Soft & light\nLine, two',
      tags: ['silk', 'festive'],
      categories: [{ slug: 'sarees' }],
      images: ['https://cdn.example.com/1.jpg', 'https://cdn.example.com/2.jpg'],
      hsn_code: '5007',
      gst_rate_percent: 5,
    });
    expect(data.variants.map((v: any) => [v.sku, v.title, v.price_cents, v.available])).toEqual([
      ['SAREE-RED', 'Red / Free', 249950, 4],
      ['SAREE-BLUE', 'Blue / Free', 249950, 0],
    ]);

    // Selling one, then importing the old file, does not bring the stock back.
    await s.admin('POST', '/v1/inventory/SAREE-RED/adjust', { delta: -1, reason: 'correction' });
    const exported = (await s.admin('GET', '/v1/products/export')).data as string;
    const edited = csv.replaceAll('2499.50', '1999');
    expect((await s.admin('POST', '/v1/products/import', { csv: edited })).data).toEqual({ created: 0, updated: 1 });
    const again = (await s.admin('GET', '/v1/products/saree')).data;
    expect(again.variants[0]).toMatchObject({ price_cents: 199900, available: 3 });
    await s.admin('POST', '/v1/products/import', { csv: exported });
    expect((await s.admin('GET', '/v1/products/saree')).data.variants[0].price_cents).toBe(249950);
  });

  it('changes nothing when a row is wrong', async () => {
    const bad = `Handle,Title,Variant SKU,Variant Price\ngood,Good,GOOD,10\nbad,Bad,BAD,ten`;
    const res = await s.admin('POST', '/v1/products/import', { csv: bad });
    expect(res.status).toBe(400);
    expect(res.data.error.message).toContain('Row 3');
    expect((await s.admin('GET', '/v1/products/good')).status).toBe(404);
  });
});

describe('cash on delivery', () => {
  it('works without a gateway, and is paid when delivered', async () => {
    await s.addProduct('COD', 60000, 5, 'Lamp');
    expect((await s.startCheckout('COD')).status).toBe(400);
    await settings({
      gst_rate_percent: 18,
      shipping_rates: [{ id: 'standard', name: 'Standard', amount_cents: 4900, free_above_cents: 100000 }],
      cod: { enabled: true, fee_cents: 3000, max_order_cents: 100000 },
    });
    const { path } = await s.startCheckout('COD');
    expect(await s.session(path)).toMatchObject({ gateway: null, quote: { cod: { fee_cents: 3000 } } });
    expect((await s.pay(path)).status).toBe(400);
    const { data } = await s.pay(path, { payment_method: 'cod' });
    expect(data.redirect_url).toContain('order=ORD-');

    const [order] = await s.orders();
    expect(order).toMatchObject({
      status: 'processing',
      payment: { gateway: 'cod', paid: false, payment_id: null },
      amounts: { shipping_cents: 4900, cod_fee_cents: 3000, total_cents: 67900 },
      items: [{ title: 'Lamp' }],
    });
    expect(await s.stock('COD')).toEqual({ on_hand: 4, reserved: 0 });
    expect((await s.admin('GET', '/v1/analytics')).data.todo.cod_to_collect_cents).toBe(67900);
    expect((await s.admin('POST', `/v1/orders/${order.id}/refund`, {})).status).toBe(400);

    const delivered = await s.admin('PATCH', `/v1/orders/${order.id}`, { status: 'delivered' });
    expect(delivered.data.payment.paid).toBe(true);
    expect((await s.admin('GET', '/v1/analytics')).data.todo.cod_to_collect_cents).toBe(0);
  });

  it('is refused above the limit, and shipping is free above the threshold', async () => {
    await s.connect('razorpay', RAZORPAY);
    const { path } = await s.startCheckout('COD', 2);
    expect((await s.session(path)).quote.cod).toBeNull();
    expect((await s.pay(path, { payment_method: 'cod' })).status).toBe(400);
    const { data } = await s.pay(path);
    expect(s.gateways.orders.get(data.client.order_id)!.amount).toBe(120000);
  });

  it('refunds an online payment that arrives after choosing cash', async () => {
    await s.addProduct('BOTH', 50000, 5);
    const { path } = await s.startCheckout('BOTH');
    const online = (await s.pay(path)).data;
    expect((await s.pay(path, { payment_method: 'cod' })).data.redirect_url).toBeTruthy();
    s.gateways.refunds.length = 0;
    s.gateways.pay(online.client.order_id, 'captured');
    await s.confirm(path, { attempt_id: online.attempt_id });
    expect(s.gateways.refunds).toHaveLength(1);
    expect(await s.stock('BOTH')).toEqual({ on_hand: 4, reserved: 0 });
  });

  it('puts stock back once when an order is canceled', async () => {
    const [order] = await s.orders();
    for (let i = 0; i < 2; i++) await s.admin('PATCH', `/v1/orders/${order.id}`, { status: 'canceled' });
    expect(await s.stock('BOTH')).toEqual({ on_hand: 5, reserved: 0 });
    expect((await s.admin('PATCH', `/v1/orders/${order.id}`, { status: 'shipped' })).status).toBe(400);
    expect((await s.admin('POST', `/v1/orders/${order.id}/invoice`)).status).toBe(400);
  });
});

describe('GST and invoices', () => {
  it('uses each product’s rate and numbers invoices without gaps', async () => {
    await settings({
      cod: { enabled: true },
      shipping_rates: [{ id: 'standard', name: 'Standard', amount_cents: 0 }],
      business: { legal_name: 'Asha <Traders>', gstin: '32ABCDE1234F1Z5', state: 'Kerala', address: 'Kochi' },
    });
    await s.addProduct('BOOK', 105000, 9, 'Atlas');
    await s.admin('PATCH', `/v1/products/${(await bySku('BOOK')).id}`, { gst_rate_percent: 5, hsn_code: '4901' });
    await s.addProduct('PEN', 11800, 9, 'Pen');
    const cart = (await s.shop('POST', '/v1/carts', { customer_email: 'asha@example.com' })).data;
    const items = [{ sku: 'BOOK', qty: 1 }, { sku: 'PEN', qty: 1 }];
    const { data } = await s.shop('POST', `/v1/carts/${cart.id}/items`, { items });
    expect(data.totals).toMatchObject({ tax_cents: 5000 + 1800, total_cents: 116800 });

    const buy = async (state: string) => {
      const { path } = await s.startCheckout('BOOK');
      const address = { line1: '1 Road', city: 'City', state, postal_code: '600001' };
      await s.pay(path, { payment_method: 'cod', address });
      return (await s.orders())[0];
    };
    const a = await buy('Kerala');
    const b = await buy('Tamil Nadu');
    expect((await s.call('GET', `/invoices/${a.id}`)).status).toBe(404);
    const issue = (id: string) => s.admin('POST', `/v1/orders/${id}/invoice`);
    const [first, second] = await Promise.all([issue(a.id), issue(b.id)]);
    const numbers = [first, second].map((r) => Number(r.data.invoice.number.split('/')[2])).sort();
    expect(numbers[1]).toBe(numbers[0] + 1);
    expect(first.data.invoice.number.length).toBeLessThanOrEqual(16);
    expect((await issue(a.id)).data.invoice).toEqual(first.data.invoice);

    await settings({ business: { legal_name: 'Renamed' } });
    const local = (await s.call('GET', `/invoices/${a.id}`)).data;
    expect(local).toContain('Tax invoice');
    expect(local).toContain('Asha &lt;Traders&gt;');
    expect(local).toContain('CGST');
    expect(local).toContain('4901');
    expect((await s.call('GET', `/invoices/${b.id}`)).data).toContain('IGST');
  });
});

describe('customer account', () => {
  it('signs in with an emailed code and shows only that customer’s orders', async () => {
    const token = await signIn('Asha@Example.com');
    const orders = await s.call('GET', '/v1/account/orders', undefined, token);
    expect(orders.data.items.length).toBeGreaterThan(0);
    expect(new Set(orders.data.items.map((o: any) => o.customer_email))).toEqual(new Set(['asha@example.com']));
    expect((await s.call('GET', '/v1/account/me', undefined, token)).data.addresses.length).toBeGreaterThan(0);
    expect((await s.call('GET', '/v1/orders', undefined, token)).status).toBe(403);
    expect((await s.shop('GET', '/v1/account/me')).status).toBe(401);

    const other = await signIn('new@example.com');
    expect((await s.call('GET', '/v1/account/orders', undefined, other)).data.items).toEqual([]);
    await s.call('POST', '/v1/account/logout', {}, token);
    expect((await s.call('GET', '/v1/account/me', undefined, token)).status).toBe(401);
  });

  it('limits guesses and codes, and uses each code once', async () => {
    const email = 'guess@example.com';
    await s.shop('POST', '/v1/account/login', { email });
    const code = s.gateways.emails.at(-1)!.subject.slice(0, 6);
    const verify = (value: string) => s.shop('POST', '/v1/account/verify', { email, code: value });
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) expect((await verify(wrong)).status).toBe(400);
    expect((await verify(code)).status).toBe(400);
    for (let i = 0; i < 4; i++) await s.shop('POST', '/v1/account/login', { email });
    expect((await s.shop('POST', '/v1/account/login', { email })).status).toBe(429);
    const last = s.gateways.emails.at(-1)!.subject.slice(0, 6);
    expect((await verify(last)).status).toBe(200);
    expect((await verify(last)).status).toBe(400);
  });

  it('never shows a code or sign-in link on a public address', async () => {
    await s.admin('DELETE', '/v1/settings/email');
    const res = await s.shop('POST', '/v1/account/login', { email: 'asha@example.com' });
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.data)).not.toMatch(/\d{6}/);

    const id = crypto.randomUUID();
    await s.sql(
      `INSERT INTO oauth_authorizations (id, client_id, redirect_uri, scope, code_challenge, expires_at)
       VALUES (?, 'agent', 'https://agent.example.com', 'openid', 'x', '2999')`,
      [id]
    );
    const form = await s.mf.dispatchFetch('https://store.example.com/oauth/authorize', {
      method: 'POST',
      body: new URLSearchParams({ auth_id: id, email: 'asha@example.com' }),
    } as any);
    expect(form.status).toBe(400);
    expect(await form.text()).not.toContain('verify?token');
  });

  it('lets a customer in with a link that staff send by hand, once and without email', async () => {
    const { items } = (await s.admin('GET', '/v1/customers?search=asha@example.com')).data;
    const make = async () => (await s.admin('POST', `/v1/customers/${items[0].id}/sign-in-link`, {})).data.code as string;
    const open = (code: string) => s.shop('POST', '/v1/account/link', { code });
    expect((await s.shop('POST', `/v1/customers/${items[0].id}/sign-in-link`, {})).status).toBe(403);

    const replaced = await make();
    const code = await make();
    expect((await open(replaced)).status).toBe(400);
    const results = await Promise.all([open(code), open(code)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    const { token } = results.find((r) => r.status === 200)!.data;
    expect((await s.call('GET', '/v1/account/me', undefined, token)).data.email).toBe('asha@example.com');
    expect((await s.call('GET', '/v1/account/orders', undefined, token)).data.items.length).toBeGreaterThan(0);

    const late = await make();
    await s.sql(`UPDATE login_links SET expires_at = '2020-01-01T00:00:00.000Z'`, []);
    expect((await open(late)).status).toBe(400);
    expect((await open('')).status).toBe(400);
  });

  it('tracks an order by number and email, without private details', async () => {
    const [order] = await s.orders();
    const track = (email: string) => s.shop('POST', '/v1/account/track', { number: order.number.toLowerCase(), email });
    expect((await track('other@example.com')).status).toBe(404);
    const { data } = await track('ASHA@example.com');
    expect(data.status).toBe(order.status);
    expect(JSON.stringify(data)).not.toContain('MG Road');
    expect(data.shipping).toBeUndefined();
  });
});

describe('reviews', () => {
  it('come from buyers and wait for approval', async () => {
    const buyer = await signIn();
    const stranger = await signIn('new@example.com');
    const product_id = (await bySku('BOOK')).id;
    const review = (token: string, rating: number) =>
      s.call('POST', '/v1/reviews', { product_id, rating, body: 'Lovely maps' }, token);
    expect((await review(stranger, 1)).status).toBe(403);
    expect((await s.shop('POST', '/v1/reviews', { product_id, rating: 5 })).status).toBe(401);
    expect((await review(buyer, 3)).status).toBe(200);
    expect((await review(buyer, 4)).status).toBe(200);
    const visible = async () => (await s.shop('GET', `/v1/reviews?product_id=${product_id}`)).data.items;
    expect(await visible()).toEqual([]);
    const [pending] = (await s.admin('GET', '/v1/reviews?status=pending')).data.items;
    expect(pending).toMatchObject({ rating: 4, author: 'Asha' });
    await s.admin('PATCH', `/v1/reviews/${pending.id}`, { status: 'approved' });
    expect(await visible()).toHaveLength(1);
    expect((await s.shop('GET', `/v1/products/${product_id}`)).data.rating).toEqual({ average: 4, count: 1 });
  });
});

describe('email', () => {
  it('is off until it is set up, and then each one can be turned off alone', async () => {
    const shop = await createStore();
    const setup = async () => (await shop.admin('GET', '/v1/settings/email')).data;
    const turn = (id: string, on: boolean) => shop.admin('PUT', `/v1/settings/email/${id}`, { on });
    expect(new Set(Object.values((await setup()).emails))).toEqual(new Set([null]));
    expect((await turn('order_shipped', true)).status).toBe(400);
    await shop.admin('PUT', '/v1/settings/email', { api_key: 're_test', from: 'Shop <hi@shop.in>', owner_email: 'owner@shop.in' });
    const { cart_reminder, ...others } = (await setup()).emails;
    expect([cart_reminder, ...new Set(Object.values(others))]).toEqual([false, true]);

    expect((await turn('no_such_email', false)).status).toBe(400);
    expect((await shop.shop('PUT', '/v1/settings/email/order_shipped', { on: false })).status).toBe(403);
    await Promise.all([turn('order_confirmed', false), turn('order_shipped', false), turn('cart_reminder', true)]);
    expect((await setup()).emails).toMatchObject({ order_confirmed: false, order_shipped: false, order_delivered: true, cart_reminder: true });
    expect((await shop.admin('GET', '/v1/settings')).data.abandoned_cart_emails).toBe(true);

    // The owner still hears about the order, and the customer only that it arrived.
    const { data: cup } = await shop.admin('POST', '/v1/products', { title: 'Cup' });
    await shop.admin('POST', `/v1/products/${cup.id}/variants`, { sku: 'CUP', title: 'One', price_cents: 10000 });
    await shop.admin('POST', '/v1/inventory/CUP/adjust', { delta: 5, reason: 'restock' });
    const { data: order } = await shop.admin('POST', '/v1/orders/test', { customer_email: 'asha@example.com', items: [{ sku: 'CUP', qty: 1 }] });
    for (const status of ['shipped', 'delivered']) expect((await shop.admin('PATCH', `/v1/orders/${order.id}`, { status })).status).toBe(200);
    await vi.waitFor(() => expect(shop.gateways.emails.some((e) => /delivered/.test(e.subject))).toBe(true));
    expect(shop.gateways.emails.filter((e) => e.to[0] === 'asha@example.com').map((e) => e.subject)).toEqual([expect.stringContaining('delivered')]);

    // Without codes, the store does not offer to sign in.
    await turn('customer_code', false);
    expect((await shop.shop('GET', '/v1/store')).data.login_available).toBe(false);
    expect((await shop.shop('POST', '/v1/account/login', { email: 'asha@example.com' })).status).toBe(400);
    await turn('customer_code', true);
    expect((await shop.shop('POST', '/v1/account/login', { email: 'asha@example.com' })).data).toEqual({ sent: true });
    await shop.close();
  });

  it('confirms orders to the customer and the owner, and reports shipping', async () => {
    await s.admin('PUT', '/v1/settings/email', { from: 'Shop <hi@shop.in>', owner_email: 'owner@shop.in' });
    expect(JSON.stringify((await s.admin('GET', '/v1/settings/email')).data)).not.toContain('re_test');
    s.gateways.emails.length = 0;
    const { path } = await s.startCheckout('PEN');
    await s.pay(path, { payment_method: 'cod', name: 'Asha <b>Menon</b>' });
    await vi.waitFor(() => expect(s.gateways.emails.map((e) => e.to[0])).toEqual(['asha@example.com', 'owner@shop.in']));
    expect(s.gateways.emails[0].html).not.toContain('<b>Menon');
    const [order] = await s.orders();
    await s.admin('PATCH', `/v1/orders/${order.id}`, { status: 'shipped', tracking_number: 'BD123' });
    await vi.waitFor(() => expect(s.gateways.emails.at(-1)!.html).toContain('BD123'));
  });

  it('goes through Cloudflare without a key, and keeps Resend as a choice', async () => {
    const put = (body: object) => s.admin('PUT', '/v1/settings/email', body);
    const test = () => s.admin('POST', '/v1/settings/email/test', { to: 'me@shop.in' });
    const sent = s.gateways.emails.length;
    const { data } = await put({ provider: 'cloudflare', from: 'Tea & Co <hi@shop.in>', reply_to: 'help@shop.in' });
    expect(data).toMatchObject({ configured: true, provider: 'cloudflare', cloudflare: true, hosted: null, credentials: { resend: { api_key: '...test' } } });
    expect((await test()).data).toEqual({ sent: true, simulated: false });
    const mail = s.gateways.cloudflare.at(-1);
    expect(mail).toMatchObject({ from: { name: 'Tea & Co', email: 'hi@shop.in' }, to: 'me@shop.in', replyTo: 'help@shop.in' });
    expect(mail.text).toContain('Your store can send email.');
    expect(mail.text).not.toMatch(/[<>]/);
    expect(s.gateways.emails).toHaveLength(sent);

    // Its errors say what to do.
    for (const [code, says] of [
      ['E_SENDER_DOMAIN_NOT_AVAILABLE', /^shop\.in is not set up.*Onboard Domain/],
      ['E_RECIPIENT_PLAN_RESTRICTED', /Workers Paid/],
      ['E_SOMETHING_NEW', /^from Cloudflare$/],
    ] as const) {
      s.gateways.emailError = { code, message: 'from Cloudflare' };
      const res = await test();
      expect(res.status).toBe(502);
      expect(res.data.error.message).toMatch(says);
    }
    s.gateways.emailError = null;

    // The saved key is still there.
    expect((await put({ provider: 'resend', from: 'hi@shop.in', reply_to: 'help@shop.in' })).data.provider).toBe('resend');
    await test();
    expect(s.gateways.emails.at(-1)).toMatchObject({ to: ['me@shop.in'], reply_to: 'help@shop.in' });
    expect((await put({})).status).toBe(400);
  });

  it('goes through the other companies with the key of the owner', async () => {
    const shop = await createStore({ noEmail: true });
    shop.gateways.mail = [];
    const put = (body: object) => shop.admin('PUT', '/v1/settings/email', { from: 'Tea & Co <hi@shop.in>', reply_to: 'help@shop.in', ...body });
    const test = () => shop.admin('POST', '/v1/settings/email/test', { to: 'me@home.in' });
    const key = { api_key: 'key-12345678' };
    const cases: [string, Record<string, string>, string, string, string, object][] = [
      ['brevo', key, 'https://api.brevo.com/v3/smtp/email', 'api-key', 'key-12345678', { sender: { name: 'Tea & Co', email: 'hi@shop.in' }, to: [{ email: 'me@home.in' }], replyTo: { email: 'help@shop.in' } }],
      ['zeptomail', { api_key: 'Zoho-enczapikey key-12345678' }, 'https://api.zeptomail.in/v1.1/email', 'authorization', 'Zoho-enczapikey key-12345678', { from: { name: 'Tea & Co', address: 'hi@shop.in' }, to: [{ email_address: { address: 'me@home.in' } }], reply_to: [{ address: 'help@shop.in' }] }],
      ['sendgrid', { ...key, region: 'eu' }, 'https://api.eu.sendgrid.com/v3/mail/send', 'authorization', 'Bearer key-12345678', { personalizations: [{ to: [{ email: 'me@home.in' }] }], reply_to: { email: 'help@shop.in' } }],
      ['postmark', key, 'https://api.postmarkapp.com/email', 'x-postmark-server-token', 'key-12345678', { From: '"Tea & Co" <hi@shop.in>', To: 'me@home.in', ReplyTo: 'help@shop.in' }],
      ['mailersend', key, 'https://api.mailersend.com/v1/email', 'authorization', 'Bearer key-12345678', { from: { name: 'Tea & Co', email: 'hi@shop.in' }, reply_to: { email: 'help@shop.in' } }],
    ];
    for (const [provider, credentials, url, header, value, body] of cases) {
      const { data } = await put({ provider, credentials });
      expect(data, provider).toMatchObject({ provider, configured: true, credentials: { [provider]: { api_key: '...5678' } } });
      expect((await test()).status, provider).toBe(200);
      const sent = shop.gateways.mail.at(-1)!;
      expect(sent.url).toBe(url);
      expect(sent.headers[header]).toBe(value);
      expect(JSON.parse(sent.body)).toMatchObject(body);
      expect(sent.body).toContain('Your store can send email.');
    }

    await put({ provider: 'mailgun', credentials: key });
    await test();
    const mailgun = shop.gateways.mail.at(-1)!;
    expect(mailgun.url).toBe('https://api.mailgun.net/v3/shop.in/messages');
    expect(Object.fromEntries(new URLSearchParams(mailgun.body))).toMatchObject({ from: '"Tea & Co" <hi@shop.in>', to: 'me@home.in', 'h:Reply-To': 'help@shop.in' });
    // What is left out stays, and what can be left out can be emptied.
    expect((await put({ provider: 'mailgun', credentials: { domain: 'mg.shop.in', region: 'eu' } })).data.credentials.mailgun).toEqual({ api_key: '...5678', domain: 'mg.shop.in', region: 'eu' });
    await test();
    expect(shop.gateways.mail.at(-1)!.url).toBe('https://api.eu.mailgun.net/v3/mg.shop.in/messages');
    expect((await put({ provider: 'mailgun', credentials: { domain: '' } })).data.credentials.mailgun).toEqual({ api_key: '...5678', region: 'eu' });

    const aws = { access_key_id: 'AKIDEXAMPLE12345', secret_access_key: 'very-secret-1234', region: 'ap-south-1' };
    expect((await put({ provider: 'ses', credentials: aws, from: 'चाय <hi@shop.in>' })).data.credentials.ses).toEqual({ ...aws, secret_access_key: '...1234' });
    await test();
    const ses = shop.gateways.mail.at(-1)!;
    expect(ses.url).toBe('https://email.ap-south-1.amazonaws.com/v2/email/outbound-emails');
    expect(ses.headers.authorization).toMatch(/^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE12345\/\d{8}\/ap-south-1\/ses\/aws4_request, /);
    expect(JSON.parse(ses.body)).toMatchObject({ FromEmailAddress: '=?UTF-8?B?4KSa4KS+4KSv?= <hi@shop.in>', Destination: { ToAddresses: ['me@home.in'] } });

    // What the owner typed cannot send the keys anywhere else.
    for (const region of ['evil.com/', 'ap-south-1.evil.com#', 'x']) expect((await put({ provider: 'ses', credentials: { ...aws, region } })).status).toBe(400);
    for (const domain of ['a/../b', 'a.in?x', 'nodots']) expect((await put({ provider: 'mailgun', credentials: { domain } })).status).toBe(400);
    expect((await put({ provider: 'zeptomail', credentials: { region: 'evil.com' } })).status).toBe(400);
    expect((await put({ provider: 'resend' })).data.error.message).toBe('Resend: enter the API key');

    // Each company puts its reason somewhere else.
    for (const error of [{ message: 'No.' }, { Message: 'No.' }, { errors: [{ message: 'No.' }] }, { error: { message: 'Denied', details: [{ message: 'No.' }] } }, { data: { message: 'No.' }, message: 'error' }]) {
      shop.gateways.mailError = error;
      expect((await test()).data.error.message).toBe('Amazon SES: No.');
    }
    await shop.close();
  });

  it('goes through the Gmail of the owner, without a domain', async () => {
    const shop = await createStore({ noEmail: true });
    const { gmail } = shop.gateways;
    const url = 'https://script.google.com/macros/s/AKfycb_x-1234/exec';
    const put = (body: object) => shop.admin('PUT', '/v1/settings/email', { provider: 'gmail', ...body });
    const test = () => shop.admin('POST', '/v1/settings/email/test', { to: 'me@home.in' });
    for (const wrong of ['http://script.google.com/macros/s/x/exec', 'https://script.google.com/macros/s/x/dev', 'https://script.google.com.evil.com/macros/s/x/exec', 'https://script.google.com/macros/s/x/exec?a=b', 'https://evil.com/exec']) {
      expect((await put({ credentials: { url: wrong } })).status, wrong).toBe(400);
    }
    expect((await put({ credentials: { url: 'https://script.google.com/a/macros/shop.in/s/AKfycb_x/exec' } })).status).toBe(200);
    const { data } = await put({ credentials: { url }, reply_to: 'help@shop.in' });
    expect(data).toMatchObject({ provider: 'gmail', configured: true, from: null, credentials: { gmail: { url: '...exec' } } });

    expect((await test()).status).toBe(200);
    const { data: settings } = await shop.admin('GET', '/v1/settings');
    expect(gmail.sent).toHaveLength(1);
    expect(gmail.sent[0]).toMatchObject({ to: 'me@home.in', name: settings.store_name, replyTo: 'help@shop.in', subject: `Test email from ${settings.store_name}` });
    expect(gmail.sent[0].htmlBody).toContain('Your store can send email.');
    expect(gmail.sent[0].body).not.toContain('<');
    await put({});
    await test();
    expect(gmail.sent[1]).not.toHaveProperty('replyTo');

    // Customers can sign in with it.
    expect((await shop.shop('POST', '/v1/account/login', { email: 'asha@example.com' })).data).toEqual({ sent: true });
    expect(gmail.sent.at(-1)).toMatchObject({ to: 'asha@example.com', subject: expect.stringMatching(/^\d{6} is your/) });

    for (const [error, says] of [
      ['Service invoked too many times for one day: email.', /as many emails as Google allows/],
      ['You do not have permission to call MailApp.sendEmail.', /press Run/],
      ['Invalid email: x', /^Gmail: Invalid email: x$/],
    ] as const) {
      gmail.error = error;
      const res = await test();
      expect(res.status).toBe(502);
      expect(res.data.error.message).toMatch(says);
    }
    gmail.error = undefined;
    for (const [status, says] of [[200, /"Who has access" to "Anyone"/], [401, /"Who has access" to "Anyone"/], [404, /does not know this address/]] as const) {
      gmail.page = { status, html: '<html>Sign in</html>' };
      expect((await test()).data.error.message).toMatch(says);
    }
    // The others still need an address.
    expect((await shop.admin('PUT', '/v1/settings/email', { provider: 'resend', credentials: { api_key: 're_test' } })).status).toBe(400);
    await shop.close();
  });

  it("signs for Amazon as Amazon's own library does", async () => {
    const keys = { access_key_id: 'AKIDEXAMPLE', secret_access_key: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY', region: 'ap-south-1' };
    const signed = await signAws('https://email.ap-south-1.amazonaws.com/v2/email/outbound-emails', '{"a":"b"}', keys, new Date('2026-01-01T00:00:00Z'));
    expect(signed.Authorization).toContain('Signature=787fccd43ee4d7c99b025ee1673f339137932a299e06e44c74ea477506c3aa7f');
  });

  it('works for stores that saved Resend earlier, or were deployed without Cloudflare email', async () => {
    const old = await createStore({ noEmail: true });
    await old.sql(`INSERT INTO config (key, value, updated_at) VALUES ('email.resend', ?, '')`, [
      JSON.stringify({ api_key: 're_test', from: 'hi@shop.in', owner_email: null }),
    ]);
    expect((await old.admin('GET', '/v1/settings/email')).data).toMatchObject({ provider: 'resend', configured: true, cloudflare: false });
    await old.admin('POST', '/v1/settings/email/test', { to: 'me@shop.in' });
    expect(old.gateways.emails).toHaveLength(1);
    expect((await old.admin('PUT', '/v1/settings/email', { provider: 'cloudflare', from: 'hi@shop.in' })).data.error.message).toContain('send_email');
    await old.close();
  });

  it('reminds each customer once about an abandoned checkout, only if turned on', async () => {
    const abandon = async () => {
      const cart = (await s.shop('POST', '/v1/carts', { customer_email: 'late@example.com' })).data;
      await s.shop('POST', `/v1/carts/${cart.id}/items`, { items: [{ sku: 'PEN', qty: 1 }] });
      const { data } = await s.shop('POST', `/v1/carts/${cart.id}/checkout`, {
        success_url: 'https://shop.example.com/ok',
        cancel_url: 'https://shop.example.com/cart',
        collect_shipping: true,
      });
      await s.sql(`UPDATE checkout_sessions SET expires_at = '2020' WHERE id = ?`, [data.checkout_session_id]);
    };
    s.gateways.emails.length = 0;
    await abandon();
    await s.cron();
    expect(s.gateways.emails).toHaveLength(0);
    await settings({ abandoned_cart_emails: true });
    await abandon();
    await s.cron();
    await s.cron();
    expect(s.gateways.emails.map((e) => e.to[0])).toEqual(['late@example.com']);
    expect(s.gateways.emails[0].html).toContain('https://shop.example.com/cart');
  });
});

describe('analytics and pages', () => {
  it('leaves out canceled orders and refunds', async () => {
    const orders = await s.orders();
    const { data } = await s.admin('GET', '/v1/analytics?days=7');
    const counted = orders.filter((o) => o.status !== 'canceled');
    expect(data.daily).toHaveLength(7);
    expect(data.orders).toBe(counted.length);
    expect(data.sales_cents).toBe(counted.reduce((sum, o) => sum + o.amounts.total_cents, 0));
    expect(data.checkouts.completed).toBe(orders.length);
    expect((await s.shop('GET', '/v1/analytics')).status).toBe(403);
  });

  it('serves policy pages', async () => {
    await s.admin('PUT', '/v1/pages/returns', { title: 'Returns', body: 'Within 7 days' });
    expect((await s.shop('GET', '/v1/pages/returns')).data.body).toBe('Within 7 days');
    expect((await s.shop('GET', '/v1/store')).data.pages).toEqual([{ slug: 'returns', title: 'Returns' }]);
    expect((await s.shop('PUT', '/v1/pages/returns', { title: 'x', body: '' })).status).toBe(403);
  });
});

describe('upgrade', () => {
  it('adds new columns to a store made by the first release', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'freecommerce-'));
    try {
      const old = await createStore({ persist: dir });
      await old.addProduct('OLD-1', 10000, 5, 'Same Name');
      await old.addProduct('OLD-2', 10000, 5, 'Same Name');
      await old.admin('POST', '/v1/orders/test', { customer_email: 'a@example.com', items: [{ sku: 'OLD-1', qty: 1 }] });
      await old.sql(`DROP INDEX idx_products_slug`);
      await old.sql(`DROP INDEX idx_orders_invoice`);
      const added: Record<string, string[]> = {
        products: ['slug', 'images', 'tags', 'hsn_code', 'gst_rate_percent', 'seo_title', 'seo_description'],
        variants: ['compare_at_cents'],
        orders: ['cod_fee_cents', 'tax_lines', 'paid_at', 'restocked_at', 'invoice_number', 'invoice_date', 'invoice_seller'],
        order_items: ['hsn_code', 'gst_rate_percent'],
        checkout_sessions: ['reminded_at'],
      };
      for (const { name } of await old.sql(`SELECT name FROM sqlite_master WHERE type = 'trigger'`)) await old.sql(`DROP TRIGGER ${name}`);
      for (const [table, columns] of Object.entries(added)) {
        for (const column of columns) await old.sql(`ALTER TABLE ${table} DROP COLUMN ${column}`);
      }
      await old.close();

      const store = await createStore({ persist: dir });
      const { data } = await store.shop('GET', '/v1/products');
      expect(new Set(data.items.map((p: any) => p.slug)).size).toBe(2);
      const [order] = await store.orders();
      const [row] = await store.sql(`SELECT paid_at, created_at FROM orders`);
      expect(row.paid_at).toBe(row.created_at);
      const shipped = await store.admin('PATCH', `/v1/orders/${order.id}`, { status: 'shipped' });
      expect((await store.call('GET', shipped.data.invoice.path)).status).toBe(200);
      await store.close();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
