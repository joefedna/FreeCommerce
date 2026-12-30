import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BUYER, ORIGIN, RAZORPAY, createStore, type Store } from './harness';

let s: Store;
const { address } = BUYER;

const settings = async (changes: object) => {
  const { data } = await s.admin('GET', '/v1/settings');
  const res = await s.admin('PUT', '/v1/settings', { ...data, ...changes });
  expect(res.status, JSON.stringify(res.data)).toBe(200);
};
const order = async (id: string) => (await s.admin('GET', `/v1/orders/${id}`)).data;
const variantOf = async (sku: string) =>
  (await s.admin('GET', `/v1/products?q=${sku}`)).data.items.find((p: any) => p.variants.some((v: any) => v.sku === sku));
/** Pays online and returns the order. */
async function buy(sku: string, qty = 1, changes: object = {}, options: object = {}) {
  const { path } = await s.startCheckout(sku, qty, options);
  const { data } = await s.pay(path, changes);
  if (data.error) throw new Error(data.error.message);
  if (!data.redirect_url) {
    const gatewayOrder = data.client.order_id;
    s.gateways.pay(gatewayOrder, 'captured');
    expect((await s.confirm(path)).data.status).toBe('paid');
  }
  return (await s.orders())[0];
}
const status = (id: string, body: object) => s.admin('PATCH', `/v1/orders/${id}`, body);

beforeAll(async () => {
  s = await createStore();
  await s.connect('razorpay', RAZORPAY);
  await s.admin('PUT', '/v1/payments/active', { gateway: 'razorpay' });
  await settings({ gst_rate_percent: 18 });
});
afterAll(() => s.close());

describe('shipping zones', () => {
  beforeAll(async () => {
    await s.addProduct('HEAVY', 100000, 50);
    const p = await variantOf('HEAVY');
    await s.admin('PATCH', `/v1/products/${p.id}/variants/${p.variants[0].id}`, { weight_g: 600 });
  });
  const quote = async (sku: string, qty: number, to: object) => {
    const { path } = await s.startCheckout(sku, qty);
    return { path, ...(await s.call('POST', `${path}/quote`, to)).data };
  };

  it('prices by weight, state and PIN code, and keeps cash on delivery away from some areas', async () => {
    await settings({
      shipping_rates: [
        { id: 'local', name: 'Kerala', amount_cents: 3000, states: ['Kerala'], weight_step_g: 500, step_cents: 1000 },
        { id: 'north', name: 'Delhi', amount_cents: 9000, pins: ['11'] },
      ],
      cod: { enabled: true, blocked_pins: ['6820'] },
      blocked_pins: ['744'],
    });
    const kochi = await quote('HEAVY', 2, { state: 'Kerala', postal_code: '682016' });
    // 1200 g is three steps of 500 g.
    expect(kochi.rates.map((r: any) => [r.id, r.amount_cents])).toEqual([['local', 5000]]);
    expect(kochi.cod).toBeNull();
    const delhi = await quote('HEAVY', 1, { state: 'Delhi', postal_code: '110001' });
    expect(delhi.rates.map((r: any) => r.id)).toEqual(['north']);
    expect(delhi.cod).toEqual({ fee_cents: 0 });
    expect((await quote('HEAVY', 1, { state: 'Goa', postal_code: '403001' })).rates).toEqual([]);

    // The page cannot be talked into another zone's price, or cash where it is blocked.
    expect((await s.pay(delhi.path, { shipping_rate_id: 'north' })).status).toBe(400);
    expect((await s.pay(kochi.path, { shipping_rate_id: 'local', payment_method: 'cod' })).status).toBe(400);
    const paid = await s.pay(kochi.path, { shipping_rate_id: 'local' });
    expect(s.gateways.orders.get(paid.data.client.order_id)!.amount).toBe(205000);

    expect((await s.shop('GET', '/v1/store/delivery?pin=744101')).data).toEqual({ delivers: false, cod: false });
    expect((await s.shop('GET', '/v1/store/delivery?pin=110001')).data).toEqual({ delivers: true, cod: true });
  });

  it('never ships to a blocked PIN code, even at a rate for all of India', async () => {
    await settings({ shipping_rates: [{ id: 'all', name: 'All India', amount_cents: 0 }], blocked_pins: ['744'] });
    const to = { state: 'Andaman and Nicobar Islands', postal_code: '744101' };
    const { path, rates } = await quote('HEAVY', 1, to);
    expect(rates).toEqual([]);
    expect((await s.pay(path, { shipping_rate_id: 'all', address: { ...address, ...to } })).status).toBe(400);
    expect((await s.shop('GET', '/v1/store/delivery?pin=744101')).data.delivers).toBe(false);
    expect((await quote('HEAVY', 1, { state: 'Goa', postal_code: '403001' })).rates).toHaveLength(1);
  });

  afterAll(() =>
    settings({
      shipping_rates: [{ id: 'standard', name: 'Standard', amount_cents: 0 }],
      cod: { enabled: true },
      blocked_pins: [],
    })
  );
});

describe('discounts', () => {
  const cartWith = async (items: object[]) => {
    const cart = (await s.shop('POST', '/v1/carts', { customer_email: 'deal@example.com' })).data;
    return (await s.shop('POST', `/v1/carts/${cart.id}/items`, { items })).data;
  };
  const make = async (body: object) => {
    const res = await s.admin('POST', '/v1/discounts', body);
    expect(res.status, JSON.stringify(res.data)).toBe(201);
    return res.data;
  };

  it('gives the best automatic offer, and lets a code replace it', async () => {
    await s.addProduct('SHIRT', 50000, 50);
    await s.addProduct('SOCK', 10000, 50);
    const ten = await make({ title: '10% off', automatic: true, type: 'percentage', value: 10 });
    const b2g1 = await make({ title: 'Buy 2 get 1', automatic: true, type: 'percentage', value: 100, buy_qty: 2, get_qty: 1 });
    // Three items: the cheapest is free, which beats 10%... unless it is only a sock.
    expect((await cartWith([{ sku: 'SHIRT', qty: 3 }])).discount).toMatchObject({ code: 'Buy 2 get 1', amount_cents: 50000 });
    const mixed = await cartWith([{ sku: 'SHIRT', qty: 2 }, { sku: 'SOCK', qty: 1 }]);
    expect(mixed.discount).toMatchObject({ code: '10% off', amount_cents: 11000 });

    await make({ code: 'HALF', type: 'percentage', value: 50 });
    const applied = await s.shop('POST', `/v1/carts/${mixed.id}/apply-discount`, { code: 'half' });
    expect(applied.data.discount).toMatchObject({ code: 'HALF', amount_cents: 55000 });
    const removed = await s.shop('DELETE', `/v1/carts/${mixed.id}/discount`);
    expect(removed.data.discount.code).toBe('10% off');

    for (const d of [ten, b2g1]) await s.admin('DELETE', `/v1/discounts/${d.id}`);
    expect((await cartWith([{ sku: 'SHIRT', qty: 3 }])).discount).toBeNull();
  });

  it('limits a discount to a category, and can make shipping free', async () => {
    const category = (await s.admin('POST', '/v1/categories', { name: 'Socks' })).data;
    await s.admin('PATCH', `/v1/products/${(await variantOf('SOCK')).id}`, { category_ids: [category.id] });
    await make({ code: 'SOCKS', type: 'percentage', value: 50, category_id: category.id });
    const cart = await cartWith([{ sku: 'SHIRT', qty: 1 }, { sku: 'SOCK', qty: 2 }]);
    const applied = await s.shop('POST', `/v1/carts/${cart.id}/apply-discount`, { code: 'SOCKS' });
    expect(applied.data.discount.amount_cents).toBe(10000);
    const other = await cartWith([{ sku: 'SHIRT', qty: 1 }]);
    expect((await s.shop('POST', `/v1/carts/${other.id}/apply-discount`, { code: 'SOCKS' })).status).toBe(400);

    await settings({ shipping_rates: [{ id: 'standard', name: 'Standard', amount_cents: 5000 }] });
    await make({ code: 'SHIPFREE', type: 'percentage', value: 0, free_shipping: true });
    const bought = await buy('SHIRT', 1, {}, { code: 'SHIPFREE' });
    expect(bought.amounts).toMatchObject({ total_cents: 50000, shipping_cents: 0, discount_cents: 0 });
    await settings({ shipping_rates: [{ id: 'standard', name: 'Standard', amount_cents: 0 }] });
  });

  it('refuses rules that make no sense', async () => {
    const bad = (body: object) => s.admin('POST', '/v1/discounts', body).then((r) => r.status);
    expect(await bad({ type: 'percentage', value: 10, automatic: true })).toBe(400);
    expect(await bad({ code: 'X1', type: 'percentage', value: 10, buy_qty: 2 })).toBe(400);
    expect(await bad({ code: 'X2', type: 'fixed_amount', value: 10, buy_qty: 2, get_qty: 1 })).toBe(400);
  });
});

describe('gift cards', () => {
  const card = async (amount_cents: number) => (await s.admin('POST', '/v1/gift-cards', { amount_cents })).data;
  const balance = async (id: string) => (await s.admin('GET', `/v1/gift-cards/${id}`)).data.balance_cents;
  beforeAll(() => s.addProduct('LAMP', 100000, 20));

  it('pays part of an order, and gets its share back last in a refund', async () => {
    const gift = await card(30000);
    const paid = await buy('LAMP', 1, { gift_card_code: gift.code.toLowerCase().replaceAll('-', ' ') });
    expect(paid.amounts).toMatchObject({ total_cents: 100000, gift_card_cents: 30000, payable_cents: 70000 });
    expect(paid.amounts.tax_cents).toBe(15254);
    expect(await balance(gift.id)).toBe(0);

    const first = await s.admin('POST', `/v1/orders/${paid.id}/refund`, { amount_cents: 80000 });
    expect(first.data).toMatchObject({ method: 'gateway', gift_card_cents: 10000 });
    expect(s.gateways.refunds.at(-1)!.amount).toBe(70000);
    expect(await balance(gift.id)).toBe(10000);
    const rest = await s.admin('POST', `/v1/orders/${paid.id}/refund`, {});
    expect(rest.data).toMatchObject({ method: 'manual', amount_cents: 20000, gift_card_cents: 20000 });
    expect(await balance(gift.id)).toBe(30000);
    expect((await order(paid.id)).status).toBe('refunded');
  });

  it('covers a whole order without a gateway', async () => {
    const gift = await card(150000);
    const paid = await buy('LAMP', 1, { gift_card_code: gift.code });
    expect(paid.amounts.payable_cents).toBe(0);
    expect(paid.payment).toBeNull();
    expect(await balance(gift.id)).toBe(50000);
  });

  it('cannot be spent twice at the same time, and an abandoned checkout gives it back', async () => {
    const gift = await card(100000);
    const [a, b] = [await s.startCheckout('LAMP'), await s.startCheckout('LAMP')];
    const results = await Promise.all([a, b].map((x) => s.pay(x.path, { gift_card_code: gift.code })));
    // The loser is refused by the balance check or by the write itself, depending on timing.
    const [won, lost] = results.map((r) => r.status).sort();
    expect(won).toBe(200);
    expect([400, 409]).toContain(lost);

    const half = await card(50000);
    const { path } = await s.startCheckout('LAMP');
    await s.pay(path, { gift_card_code: half.code });
    expect((await s.sql(`SELECT balance_cents FROM gift_cards WHERE id = ?`, [half.id]))[0].balance_cents).toBe(0);
    await s.sql(`UPDATE checkout_sessions SET expires_at = '2020-01-01' WHERE status = 'open'`);
    await s.sql(`UPDATE payment_attempts SET created_at = '2020-01-01' WHERE status = 'created'`);
    await s.cron();
    expect(await balance(half.id)).toBe(50000);
  });

  it('are sold as a product, sent at once, and stop working after a refund', async () => {
    const p = (await s.admin('POST', '/v1/products', { title: 'Gift card', kind: 'gift_card' })).data;
    await s.admin('POST', `/v1/products/${p.id}/variants`, { sku: 'GIFT500', title: 'Rs 500', price_cents: 50000 });
    const { path } = await s.startCheckout('GIFT500', 2);
    expect((await s.call('GET', path)).data).not.toContain('Delivery address');
    const bought = await buy('GIFT500', 2, { address: null });
    expect(bought).toMatchObject({ status: 'delivered', invoice: null });
    expect(bought.amounts.tax_cents).toBe(0);
    expect(bought.gift_cards).toHaveLength(2);
    const [{ code }] = bought.gift_cards;
    await s.admin('POST', `/v1/orders/${bought.id}/refund`, {});
    const after = await s.startCheckout('LAMP');
    expect((await s.call('POST', `${after.path}/gift-card`, { code })).status).toBe(400);
  });

  it('is returned when a cash on delivery order is canceled before the cash was collected', async () => {
    const gift = await card(40000);
    const cod = await buy('LAMP', 1, { gift_card_code: gift.code, payment_method: 'cod' });
    expect(cod.payment).toMatchObject({ gateway: 'cod', paid: false });
    await status(cod.id, { status: 'canceled' });
    const refund = await s.admin('POST', `/v1/orders/${cod.id}/refund`, {});
    expect(refund.data).toMatchObject({ amount_cents: 40000, gift_card_cents: 40000, method: 'manual' });
    expect(await balance(gift.id)).toBe(40000);
  });
});

describe('digital products', () => {
  it('gives the file to people who paid for it, and to nobody else', async () => {
    const p = (await s.admin('POST', '/v1/products', { title: 'Pattern book', kind: 'digital' })).data;
    await s.admin('POST', `/v1/products/${p.id}/variants`, { sku: 'EBOOK', title: 'PDF', price_cents: 20000 });
    const upload = await s.mf.dispatchFetch(`${ORIGIN}/v1/files?product_id=${p.id}&name=${encodeURIComponent('Pattern "1".pdf')}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer sk_test' },
      body: 'the pdf',
    });
    expect(upload.status).toBe(200);
    const file: any = await upload.json();

    const bought = await buy('EBOOK', 1, { address: null });
    expect(bought).toMatchObject({ status: 'delivered', shipping: { address: null } });
    expect(bought.invoice).not.toBeNull();
    const [{ path }] = bought.downloads;
    const get = () => s.mf.dispatchFetch(ORIGIN + path);
    const res = await get();
    expect(await res.text()).toBe('the pdf');
    expect(res.headers.get('content-disposition')).toContain('Pattern%20%221%22.pdf');

    const other = await buy('LAMP');
    expect((await s.call('GET', `/downloads/${other.id}/${file.id}`)).status).toBe(404);
    // The public image address must not reach files in the same bucket.
    expect((await s.call('GET', `/v1/images/files%2F${file.id}`)).status).toBe(400);
    await s.admin('POST', `/v1/orders/${bought.id}/refund`, {});
    expect((await get()).status).toBe(404);
  });
});

describe('orders made by staff', () => {
  const manual = (body: object) => s.admin('POST', '/v1/orders/manual', body);
  beforeAll(() => s.addProduct('POT', 59000, 10));

  it('records a sale in the shop, with its invoice', async () => {
    const { data } = await manual({ items: [{ sku: 'POT', qty: 2 }], payment: 'upi', in_store: true, discount_cents: 1000 });
    expect(data.order).toMatchObject({ status: 'delivered', channel: 'in_store', customer_email: '', amounts: { total_cents: 117000 } });
    expect(data.order.payment).toMatchObject({ gateway: 'upi', paid: true });
    expect(data.order.invoice).not.toBeNull();
    expect(await s.stock('POT')).toEqual({ on_hand: 8, reserved: 0 });
    const refund = await s.admin('POST', `/v1/orders/${data.order.id}/refund`, { restock: true });
    expect(refund.data).toMatchObject({ method: 'manual', status: 'succeeded', gateway_refund_id: null });
    expect(await s.stock('POT')).toEqual({ on_hand: 10, reserved: 0 });
  });

  it('keeps an order unpaid until staff record the payment', async () => {
    const { data } = await manual({ items: [{ sku: 'POT', qty: 1 }], payment: 'unpaid', customer: { name: 'Ravi', phone: '98765 43210', address } });
    expect(data.order).toMatchObject({ status: 'pending', payment: { paid: false } });
    expect((await s.admin('POST', `/v1/orders/${data.order.id}/refund`, {})).status).toBe(400);
    const paid = await status(data.order.id, { paid_with: 'bank' });
    expect(paid.data).toMatchObject({ status: 'paid', payment: { gateway: 'bank', paid: true } });
    expect((await status(data.order.id, { paid_with: 'cash' })).status).toBe(409);
  });

  it('makes a payment link with a price the customer cannot change', async () => {
    const { data } = await manual({ items: [{ sku: 'POT', qty: 1 }], payment: 'link', discount_cents: 9000 });
    expect(data.order).toBeNull();
    const path = data.checkout_url.replace(ORIGIN, '');
    const paid = await s.pay(path, { email: 'link@example.com' });
    expect(s.gateways.orders.get(paid.data.client.order_id)!.amount).toBe(50000);
    s.gateways.pay(paid.data.client.order_id, 'captured');
    const done = (await s.confirm(path)).data.redirect_url;
    expect(done).toMatch(/\/checkout\/done\?order=ORD-/);
    expect((await s.orders())[0]).toMatchObject({ channel: 'link', customer_email: 'link@example.com' });
  });

  it('refuses to sell what is not there', async () => {
    expect((await manual({ items: [{ sku: 'POT', qty: 99 }], payment: 'cash', in_store: true })).status).toBe(409);
    expect((await manual({ items: [{ sku: 'POT', qty: 1 }], payment: 'unpaid', in_store: true })).status).toBe(400);
    expect((await manual({ items: [{ sku: 'POT', qty: 1 }], payment: 'cash', discount_cents: 60000 })).status).toBe(400);
  });
});

describe('stock locations', () => {
  it('sells from where the items are, and puts returns back there', async () => {
    await s.addProduct('VASE', 10000, 2);
    const [shop] = (await s.admin('POST', '/v1/locations', { name: 'Shop' })).data.items;
    await s.admin('POST', '/v1/inventory/VASE/adjust', { delta: 5, reason: 'restock', location_id: shop.id });
    const spread = async () =>
      (await s.admin('GET', '/v1/inventory?sku=VASE')).data.items[0].locations.map((l: any) => l.on_hand);
    expect(await spread()).toEqual([2, 5]);
    // The main location has too few, so these leave from the shop.
    const bought = await buy('VASE', 4);
    expect(await spread()).toEqual([2, 1]);
    await status(bought.id, { status: 'canceled' });
    expect(await spread()).toEqual([2, 5]);

    const move = (from: string | null, to: string | null, qty: number) =>
      s.admin('POST', '/v1/inventory/VASE/transfer', { from, to, qty });
    expect((await move(null, shop.id, 3)).status).toBe(400);
    expect((await move(shop.id, null, 5)).data.locations.map((l: any) => l.on_hand)).toEqual([7, 0]);
    expect((await s.admin('POST', '/v1/inventory/VASE/adjust', { delta: -1, reason: 'damaged', location_id: shop.id })).status).toBe(400);
    const sale = await s.admin('POST', '/v1/orders/manual', { items: [{ sku: 'VASE', qty: 1 }], payment: 'cash', in_store: true, location_id: shop.id });
    expect(sale.status).toBe(409);
    await s.admin('DELETE', `/v1/locations/${shop.id}`);
    expect(await spread()).toEqual([7]);
  });
});

describe('returns', () => {
  it('lets a customer send back what they bought, once, while the store accepts it', async () => {
    await settings({ returns: { enabled: true, days: 7 } });
    await s.addProduct('BAG', 80000, 5);
    await s.admin('PUT', '/v1/settings/email', { api_key: 're_test', from: 'Shop <hi@shop.in>', owner_email: 'owner@shop.in' });
    await s.shop('POST', '/v1/account/login', { email: 'asha@example.com' });
    const code = s.gateways.emails.at(-1)!.subject.slice(0, 6);
    const { token } = (await s.shop('POST', '/v1/account/verify', { email: 'asha@example.com', code })).data;
    const mine = (method: string, path: string, body?: object) => s.call(method, `/v1/account${path}`, body, token);

    const bought = await buy('BAG', 2);
    const ask = (qty: number) =>
      mine('POST', `/orders/${bought.number}/returns`, { items: [{ sku: 'BAG', qty }], reason: 'does_not_fit' });
    expect((await ask(1)).status).toBe(400);
    await status(bought.id, { status: 'delivered' });
    const listed = (await mine('GET', '/orders')).data.items.find((o: any) => o.id === bought.id);
    expect(listed.returnable_items).toEqual([{ sku: 'BAG', title: 'BAG', qty: 2 }]);
    expect(listed).not.toHaveProperty('note');
    expect((await ask(3)).status).toBe(400);
    expect((await ask(1)).status).toBe(200);
    expect((await ask(2)).status).toBe(400);
    await vi.waitFor(() => expect(s.gateways.emails.at(-1)!.to).toEqual(['owner@shop.in']));

    const [asked] = (await s.admin('GET', '/v1/returns?status=requested')).data.items;
    expect(asked.suggested_refund_cents).toBe(80000);
    const answer = (body: object) => s.admin('PATCH', `/v1/returns/${asked.id}`, body);
    await answer({ status: 'approved', reply: 'Post it to <us>.' });
    await vi.waitFor(() => expect(s.gateways.emails.at(-1)!.html).toContain('Post it to &lt;us&gt;.'));
    const before = (await s.stock('BAG')).on_hand;
    expect((await answer({ status: 'received' })).data.status).toBe('received');
    expect((await answer({ status: 'received' })).status).toBe(409);
    expect((await s.stock('BAG')).on_hand).toBe(before + 1);
    // Refunding the order with its items only puts back the bag that is still out.
    await s.admin('POST', `/v1/orders/${bought.id}/refund`, { restock: true });
    expect((await s.stock('BAG')).on_hand).toBe(before + 2);

    const late = await buy('BAG', 1);
    await status(late.id, { status: 'delivered' });
    await s.sql(`UPDATE orders SET delivered_at = '2020-01-01T00:00:00.000Z' WHERE id = ?`, [late.id]);
    expect((await mine('POST', `/orders/${late.number}/returns`, { items: [{ sku: 'BAG', qty: 1 }], reason: 'other' })).status).toBe(400);
  });
});

describe('staff', () => {
  const as = (token: string) => (method: string, path: string, body?: object) => s.call(method, path, body, token);
  const invite = async (email: string, role: string) => {
    const { data } = await s.admin('POST', '/v1/staff', { email, name: role, role });
    const joined = await s.call('POST', '/v1/staff/join', { invite: data.invite, password: 'long enough password' });
    return { id: data.staff.id, invite: data.invite, token: joined.data.token as string };
  };

  it('limits what each role can do', async () => {
    const packer = await invite('packer@shop.in', 'orders');
    const p = as(packer.token);
    expect((await p('GET', '/v1/orders')).status).toBe(200);
    expect((await p('GET', '/v1/products')).status).toBe(200);
    expect((await p('GET', '/v1/settings')).status).toBe(200);
    const [some] = await s.orders();
    for (const [method, path, body] of [
      ['POST', `/v1/orders/${some.id}/refund`, {}],
      ['POST', '/v1/products', { title: 'X' }],
      ['PUT', '/v1/settings', {}],
      ['GET', '/v1/settings/email', undefined],
      ['GET', '/v1/payments/gateways', undefined],
      ['GET', '/v1/staff', undefined],
      ['GET', '/v1/gift-cards', undefined],
      ['GET', '/v1/analytics', undefined],
      ['GET', '/v1/webhooks', undefined],
    ] as const) {
      expect((await p(method, path, body)).status, path).toBe(403);
    }
    const manager = as((await invite('manager@shop.in', 'manager')).token);
    expect((await manager('GET', '/v1/reports/gst?month=2026-08')).status).toBe(200);
    expect((await manager('POST', '/v1/discounts', { code: 'BYMANAGER', type: 'percentage', value: 5 })).status).toBe(201);
    expect((await manager('PUT', '/v1/payments/active', { gateway: 'razorpay' })).status).toBe(403);
    await vi.waitFor(async () => {
      const { items } = (await s.admin('GET', '/v1/staff/activity')).data;
      expect(items[0]).toMatchObject({ actor: 'manager', path: '/v1/discounts' });
    });
    expect((await s.shop('GET', '/v1/staff/me')).status).toBe(403);
  });

  it('uses each invitation once, and ends access when someone leaves', async () => {
    const cook = await invite('cook@shop.in', 'catalog');
    const again = await s.call('POST', '/v1/staff/join', { invite: cook.invite, password: 'another password' });
    expect(again.status).toBe(400);
    expect((await as(cook.token)('GET', '/v1/staff/me')).data.role).toBe('catalog');
    await s.admin('DELETE', `/v1/staff/${cook.id}`);
    expect((await as(cook.token)('GET', '/v1/products')).status).toBe(401);
  });

  it('locks an account after too many wrong passwords', async () => {
    const { id } = await invite('guess@shop.in', 'catalog');
    const login = (password: string) => s.call('POST', '/v1/staff/login', { email: 'guess@shop.in', password });
    expect((await login('long enough password')).status).toBe(200);
    expect((await login('wrong')).status).toBe(401);
    await s.sql(`UPDATE staff SET failed_logins = 9 WHERE id = ?`, [id]);
    expect((await login('wrong')).status).toBe(401);
    expect((await login('long enough password')).status).toBe(429);
    expect((await s.call('POST', '/v1/staff/login', { email: 'nobody@shop.in', password: 'x' })).status).toBe(401);
  });
});

describe('couriers', () => {
  let key: string;
  beforeAll(async () => {
    expect((await s.admin('PUT', '/v1/settings/courier', { email: 'api@shop.in', password: 'nope' })).status).toBe(400);
    const { data } = await s.admin('PUT', '/v1/settings/courier', { email: 'api@shop.in', password: 'ship-pass' });
    expect(data).toMatchObject({ pickup_location: 'Shop', pickup_pin: '682001' });
    expect(JSON.stringify(data)).not.toContain('ship-pass');
    key = data.webhook_key;
    await s.addProduct('TABLE', 200000, 10);
  });
  const webhook = (awb: string, shipment_status_id: number, token = key) =>
    s.mf.dispatchFetch(`${ORIGIN}/v1/webhooks/shipping`, {
      method: 'POST',
      headers: { 'x-api-key': token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ awb, shipment_status_id }),
    });

  it('books the courier, and follows the parcel to the door', async () => {
    const cod = await buy('TABLE', 1, { payment_method: 'cod' });
    const options = (await s.admin('GET', `/v1/shipments/options?order_id=${cod.id}`)).data;
    expect(options).toMatchObject({ weight_g: 500, cod: true });
    expect(options.items[0]).toEqual({ id: 1, name: 'Cheap', price_cents: 6000, days: '5' });

    const book = () => s.admin('POST', '/v1/shipments', { order_id: cod.id, courier_id: 1, weight_g: 700 });
    s.gateways.courier.refuseAwb = true;
    expect((await book()).data.error.message).toContain('recharge your wallet');
    s.gateways.courier.refuseAwb = false;
    const { data } = await book();
    expect(data.warnings).toEqual([]);
    const created = s.gateways.courier.calls.filter((c) => c.path === '/orders/create/adhoc');
    // The second try finishes the first parcel.
    expect(created).toHaveLength(1);
    expect(created[0].body).toMatchObject({
      order_id: cod.number, payment_method: 'COD', sub_total: 2000, weight: 0.7, billing_phone: '9876543210', pickup_location: 'Shop',
    });
    const awb = data.order.tracking.number;
    expect(data.order).toMatchObject({ status: 'processing', tracking: { courier: 'Cheap' }, shipments: [{ awb, status: 'booked', courier: 'Cheap' }] });
    expect((await book()).status).toBe(409);

    expect((await webhook(awb, 42, 'wrong')).status).toBe(401);
    expect((await webhook('SOMEONE-ELSES', 42)).status).toBe(200);
    await webhook(awb, 42);
    expect(await order(cod.id)).toMatchObject({ status: 'shipped', invoice: { number: expect.any(String) } });
    await webhook(awb, 7);
    expect(await order(cod.id)).toMatchObject({ status: 'delivered', payment: { paid: true } });
    // A late message does not undo it.
    await webhook(awb, 17);
    expect((await order(cod.id)).shipments[0].status).toBe('delivered');
  });

  it('asks the courier when no webhook arrives, and can cancel before pickup', async () => {
    const a = await buy('TABLE');
    const book = (id: string) => s.admin('POST', '/v1/shipments', { order_id: id, courier_id: 1, weight_g: 700 });
    await book(a.id);
    s.gateways.courier.status = 6;
    await s.cron();
    expect((await order(a.id)).status).toBe('shipped');

    const b = await buy('TABLE');
    const { shipments } = (await book(b.id)).data.order;
    const canceled = await s.admin('POST', `/v1/shipments/${shipments[0].id}/cancel`);
    expect(canceled.data).toMatchObject({ status: 'paid', tracking: { courier: null, number: null, url: null } });
    await book(b.id);
    expect(s.gateways.courier.calls.filter((c) => c.path === '/orders/create/adhoc').at(-1)!.body.order_id).toBe(`${b.number}-2`);
  });
});

describe('parcels the store sends itself', () => {
  const patch = async (id: string, body: object) => (await s.admin('PATCH', `/v1/orders/${id}`, body)).data;

  it('makes the tracking link, and tells the shopper', async () => {
    const { id } = await buy('TABLE');
    const shipped = await patch(id, { status: 'shipped', tracking_courier: 'blue dart', tracking_number: '123 45' });
    const url = 'https://www.bluedart.com/trackdartresultthirdparty?trackFor=0&trackNo=123%2045';
    expect(shipped).toMatchObject({ status: 'shipped', tracking: { courier: 'Blue Dart', number: '123 45', url } });
    await vi.waitFor(() => expect(s.gateways.emails.at(-1)!.html).toContain('Courier: <b>Blue Dart</b>'));
    expect(s.gateways.emails.at(-1)!.html).toContain('trackNo=123%2045');

    // A corrected number corrects the link, and a courier without one leads to its page.
    expect((await patch(id, { tracking_number: '678' })).tracking.url).toMatch(/trackNo=678$/);
    expect((await patch(id, { tracking_courier: 'India Post' })).tracking).toMatchObject({ number: '678', url: 'https://www.indiapost.gov.in/' });
  });

  it('takes any other courier, with a link of its own', async () => {
    const { id } = await buy('TABLE');
    await patch(id, { tracking_courier: 'DTDC', tracking_number: 'D1' });
    // The link of the courier before it does not stay behind.
    expect((await patch(id, { tracking_courier: 'Ravi Cargo' })).tracking).toMatchObject({ courier: 'Ravi Cargo', number: 'D1', url: null });
    const own = { tracking_courier: 'Ravi Cargo', tracking_number: '9', tracking_url: 'https://ravi.example/9' };
    expect((await patch(id, own)).tracking).toMatchObject({ courier: 'Ravi Cargo', number: '9', url: 'https://ravi.example/9' });
    expect((await patch(id, { tracking_number: '10' })).tracking.url).toBe('https://ravi.example/9');
    expect((await s.admin('PATCH', `/v1/orders/${id}`, { tracking_url: 'javascript:alert(1)' })).status).toBe(400);
  });
});

describe('WhatsApp', () => {
  it('messages only customers who agreed', async () => {
    const setup = { phone_number_id: '1234567890', access_token: 'whatsapp-access-token' };
    const { data } = await s.admin('PUT', '/v1/settings/whatsapp', setup);
    expect(JSON.stringify(data)).not.toContain('whatsapp-access-token');
    await buy('LAMP');
    const yes = await buy('LAMP', 1, { whatsapp_opt_in: 'on' });
    await vi.waitFor(() => expect(s.gateways.whatsapp).toHaveLength(1));
    expect(s.gateways.whatsapp[0]).toMatchObject({ to: '+919876543210', template: { name: 'order_confirmed', language: { code: 'en' } } });
    const texts = s.gateways.whatsapp[0].template.components[0].parameters.map((p: any) => p.text);
    expect(texts.slice(0, 2)).toEqual(['Asha', yes.number]);
    expect(texts.every((t: string) => t && !/\n/.test(t))).toBe(true);
  });
});

describe('GST', () => {
  let g: Store;
  const month = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 7);
  const csv = async (section: string) =>
    ((await g.admin('GET', `/v1/reports/gst.csv?month=${month}&section=${section}`)).data as string).split('\r\n').map((l) => l.split(','));

  beforeAll(async () => {
    g = await createStore();
    const { data } = await g.admin('GET', '/v1/settings');
    await g.admin('PUT', '/v1/settings', {
      ...data,
      gst_rate_percent: 18,
      business: { legal_name: 'Shop', gstin: '32ABCDE1234F1Z5', state: 'Kerala', address: 'Kochi' },
    });
    await g.addProduct('CHAIR', 118000, 500);
    const { items } = (await g.admin('GET', '/v1/products')).data;
    await g.admin('PATCH', `/v1/products/${items[0].id}`, { hsn_code: '9401' });
  });
  afterAll(() => g.close());

  it('sorts invoices and credit notes into the tables of GSTR-1', async () => {
    const sell = async (qty: number, state: string, more: object = {}) =>
      (
        await g.admin('POST', '/v1/orders/manual', {
          items: [{ sku: 'CHAIR', qty }],
          payment: 'bank',
          customer: { name: 'Buyer', address: { ...address, state }, ...more },
        })
      ).data.order;
    const ship = async (o: any) => {
      await g.admin('PATCH', `/v1/orders/${o.id}`, { status: 'shipped' });
      return o;
    };
    const local = await ship(await sell(1, 'Kerala'));
    await ship(await sell(1, 'Kerala'));
    const large = await ship(await sell(100, 'Delhi'));
    const business = await ship(await sell(2, 'Delhi', { gstin: '07ABCDE1234F1Z5', company: 'Office, Ltd' }));
    await g.admin('POST', `/v1/orders/${local.id}/refund`, { amount_cents: 59000 });
    await g.admin('POST', `/v1/orders/${large.id}/refund`, { amount_cents: 1180000 });
    await g.admin('POST', `/v1/orders/${business.id}/refund`, { amount_cents: 118000 });

    expect((await csv('b2cs')).slice(1)).toEqual([['OE', '32-Kerala', '18', '', '1500.00', '', '']]);
    expect((await csv('b2cl'))[1].slice(2, 7)).toEqual(['118000.00', '07-Delhi', '', '18', '100000.00']);
    expect((await csv('b2b'))[1][0]).toBe('07ABCDE1234F1Z5');
    expect((await csv('b2b'))[0][0]).toBe('GSTIN/UIN of Recipient');
    expect((await csv('cdnr')).slice(1)).toHaveLength(1);
    expect((await csv('cdnur'))[1][0]).toBe('B2CL');
    const docs = await csv('docs');
    expect(docs[1].slice(3)).toEqual(['4', '0']);
    expect(docs[2]).toEqual(['Credit Note', expect.stringMatching(/^CN\/\d\d-\d\d\/00001$/), expect.stringMatching(/00003$/), '3', '0']);

    const report = (await g.admin('GET', `/v1/reports/gst?month=${month}`)).data;
    // 102 chairs to Delhi and 2 to Kerala, less the refunds.
    expect(report.totals).toMatchObject({ igst_cents: 1836000 - 198000, cgst_cents: 13500, sgst_cents: 13500, invoices: 4, credit_notes: 3 });
    expect(report.problems).toEqual([]);

    const [refund] = (await g.admin('GET', `/v1/orders/${business.id}`)).data.refunds;
    const note = (await g.call('GET', refund.credit_note.path)).data;
    for (const text of ['Credit note', 'GSTIN: 07ABCDE1234F1Z5', 'Office, Ltd', 'IGST', '₹1,000.00', '₹180.00']) expect(note).toContain(text);
  });

  it('leaves gift card sales out of GST', async () => {
    const p = (await g.admin('POST', '/v1/products', { title: 'Gift card', kind: 'gift_card' })).data;
    await g.admin('POST', `/v1/products/${p.id}/variants`, { sku: 'G1', title: '500', price_cents: 50000 });
    const before = (await g.admin('GET', `/v1/reports/gst?month=${month}`)).data.totals;
    const { data } = await g.admin('POST', '/v1/orders/manual', {
      items: [{ sku: 'G1', qty: 1 }, { sku: 'CHAIR', qty: 1 }], payment: 'cash', in_store: true, customer: { email: 'g@example.com' },
    });
    expect(data.order.amounts).toMatchObject({ total_cents: 168000, tax_cents: 18000 });
    const after = (await g.admin('GET', `/v1/reports/gst?month=${month}`)).data.totals;
    expect(after.sales_cents - before.sales_cents).toBe(118000);
  });

  it('exports orders without letting a name run as a formula', async () => {
    await g.admin('POST', '/v1/orders/manual', { items: [{ sku: 'CHAIR', qty: 1 }], payment: 'cash', customer: { name: '=HYPERLINK("x")' } });
    expect((await g.admin('GET', `/v1/reports/orders.csv?month=${month}`)).data).toContain(`"'=HYPERLINK(""x"")"`);
  });
});

describe('search engines', () => {
  it('lists products at the storefront address', async () => {
    expect((await s.call('GET', '/sitemap.xml')).status).toBe(404);
    await settings({ storefront: { url: 'https://shop.example.com/', accent: '#112233' } });
    await s.admin('PATCH', `/v1/products/${(await variantOf('BAG')).id}`, { title: 'Bag & <b>', images: ['https://img.example.com/b.jpg'] });
    const sitemap = (await s.call('GET', '/sitemap.xml')).data;
    expect(sitemap).toContain('<loc>https://shop.example.com/product/bag</loc>');
    const feed = (await s.call('GET', '/feeds/google.xml')).data;
    expect(feed).toContain('<g:title>Bag &amp; &lt;b&gt;</g:title>');
    expect(feed).toContain('<g:price>800.00 INR</g:price>');
    const share = (await s.call('GET', '/share/bag')).data;
    expect(share).toContain('<meta property="og:image" content="https://img.example.com/b.jpg">');
    expect((await s.shop('GET', '/v1/store')).data.appearance.accent).toBe('#112233');
  });
});
