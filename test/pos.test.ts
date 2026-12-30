import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BUYER, RAZORPAY, UPI, createStore, type Store } from './harness';

let s: Store;
const { address } = BUYER;
const people: Record<string, { id: string; token: string }> = {};
const PASSWORD = 'a-long-password';

const sale = (body: object, key = people.meera.token) =>
  s.call('POST', '/v1/pos/sales', { ref: crypto.randomUUID(), ...body }, key);
const cash = (amount_cents: number, received_cents?: number) => ({ method: 'cash', amount_cents, received_cents });
const settings = async (changes: object) => {
  const { data } = await s.admin('GET', '/v1/settings');
  expect((await s.admin('PUT', '/v1/settings', { ...data, ...changes })).status).toBe(200);
};

beforeAll(async () => {
  s = await createStore();
  await settings({ gst_rate_percent: 18, business: { legal_name: 'Kochi Tees LLP', gstin: '32ABCDE1234F1Z5', address: 'MG Road', state: 'Kerala', invoice_prefix: 'KT' } });
  await s.addProduct('MUG', 20000, 10, 'Mug');
  await s.addProduct('CUP', 11800, 2, 'Cup');
  for (const [name, role] of [['meera', 'orders'], ['arun', 'manager'], ['stock', 'catalog'], ['devi', 'store_staff'], ['kiran', 'store_manager']]) {
    const { data } = await s.admin('POST', '/v1/staff', { email: `${name}@example.com`, name, role });
    const joined = await s.call('POST', '/v1/staff/join', { invite: data.invite, password: PASSWORD });
    people[name] = { id: data.staff.id, token: joined.data.token };
  }
});
afterAll(() => s.close());

describe('selling', () => {
  it('sells catalogue and custom items, takes cash and prints a bill', async () => {
    const { status, data } = await sale({
      items: [
        { sku: 'MUG', qty: 2 },
        { custom: true, title: 'Gift wrap <b>', qty: 1, price_cents: 5000, gst_rate_percent: 5, note: 'Red paper' },
      ],
      payments: [cash(45000, 50000)],
      customer: { name: 'Ravi', phone: '98765 43210' },
    });
    expect(status, JSON.stringify(data)).toBe(200);
    expect(data).toMatchObject({ status: 'delivered', channel: 'in_store', payment: { gateway: 'cash', paid: true }, till: { staff: 'meera', register: 'Register 1' } });
    expect(data.items[1]).toMatchObject({ kind: 'custom', unit_price_cents: 5000, note: 'Red paper' });
    // 18% within 400 and 5% within 50.
    expect(data.amounts).toMatchObject({ total_cents: 45000, tax_cents: 6102 + 238 });
    expect(data.invoice.number).toMatch(/^KT\/\d\d-\d\d\/00001$/);
    expect(await s.stock('MUG')).toEqual({ on_hand: 8, reserved: 0 });

    const bill = (await s.call('GET', `/invoices/${data.id}/receipt`)).data;
    for (const text of ['Tax invoice', 'Gift wrap &lt;b&gt;', 'CGST 9%', 'CGST 2.5%', '32ABCDE1234F1Z5', 'Change', '₹50.00', 'Served by']) expect(bill).toContain(text);
    const gift = (await s.call('GET', `/invoices/${data.id}/receipt?gift=1`)).data;
    expect(gift).toContain('Gift receipt');
    expect(gift).not.toContain('₹');
    expect((await s.call('GET', '/invoices/nothing/receipt')).status).toBe(404);
    expect(s.gateways.cloudflare).toHaveLength(0);
  });

  it('does not sell twice when the till sends a sale again', async () => {
    const before = await s.stock('MUG');
    const body = { ref: crypto.randomUUID(), items: [{ sku: 'MUG', qty: 1 }], payments: [cash(20000)] };
    const all = await Promise.all([sale(body), sale(body), sale(body)]);
    expect(new Set(all.map((r) => r.data.id)).size).toBe(1);
    expect((await sale(body)).data.id).toBe(all[0].data.id);
    expect((await s.stock('MUG')).on_hand).toBe(before.on_hand - 1);
  });

  it('changes a price, gives a discount and mixes payments', async () => {
    const { status, data } = await sale({
      items: [{ sku: 'MUG', qty: 1, price_cents: 15000 }],
      discount: { percent: 10 },
      payments: [cash(3500), { method: 'upi', amount_cents: 10000, reference: '412345678901' }],
    });
    expect(status, JSON.stringify(data)).toBe(200);
    expect(data.items[0]).toMatchObject({ unit_price_cents: 15000, full_price_cents: 20000 });
    expect(data).toMatchObject({ payment: { gateway: 'split' }, discount: { code: '10% off', amount_cents: 1500 } });
    expect(data.till.payments.map((p: any) => [p.method, p.amount_cents])).toEqual([['cash', 3500], ['upi', 10000]]);
    expect((await s.call('GET', `/invoices/${data.id}/receipt`)).data).toContain('You saved ₹65.00');
  });

  it('refuses what does not add up', async () => {
    const items = [{ sku: 'MUG', qty: 1 }];
    const wrong = await sale({ items, payments: [cash(100)] });
    expect(wrong).toMatchObject({ status: 409, data: { error: { code: 'total_changed', details: { total_cents: 20000 } } } });
    expect((await sale({ items, payments: [cash(20000, 100)] })).status).toBe(400);
    expect((await sale({ items: [...items, ...items], payments: [cash(40000)] })).status).toBe(400);
    expect((await sale({ items, discount: { amount_cents: 20001 }, payments: [] })).status).toBe(400);
    expect((await sale({ items, discount: { code: 'NOPE' }, payments: [cash(20000)] })).status).toBe(400);
    expect((await sale({ items, location_id: 'nowhere', payments: [cash(20000)] })).status).toBe(400);
    expect((await sale({ items: [], payments: [] })).status).toBe(400);
  });

  it('sells more than the stock only when asked to', async () => {
    const body = { items: [{ sku: 'CUP', qty: 3 }], payments: [cash(35400)] };
    expect((await sale(body)).data.error.code).toBe('insufficient_inventory');
    expect((await sale({ ...body, oversell: true })).status).toBe(200);
    expect((await s.stock('CUP')).on_hand).toBe(0);
    const late = await sale({ ...body, offline_at: '2026-12-01T10:00:00.000Z' });
    expect(late.data.note).toContain('Sold without network');
  });

  it('uses codes, automatic offers and gift cards', async () => {
    await s.admin('POST', '/v1/discounts', { code: 'TILL20', type: 'percentage', value: 20, usage_limit: 1 });
    const items = [{ sku: 'MUG', qty: 1 }];
    const quote = await s.call('POST', '/v1/pos/quote', { items, discount: { code: 'till20' } }, people.meera.token);
    expect(quote.data).toMatchObject({ discount: { code: 'TILL20', amount_cents: 4000 }, totals: { total_cents: 16000 } });
    const card = (await s.admin('POST', '/v1/gift-cards', { amount_cents: 10000 })).data;
    const code = card.code ?? card.items?.[0].code;
    expect((await s.call('GET', `/v1/pos/gift-card?code=${code.replaceAll('-', '')}`, undefined, people.meera.token)).data.balance_cents).toBe(10000);
    const body = { items, discount: { code: 'TILL20' }, gift_card: { code, amount_cents: 10000 }, payments: [cash(6000)] };
    const { status, data } = await sale(body);
    expect(status, JSON.stringify(data)).toBe(200);
    expect(data.amounts).toMatchObject({ gift_card_cents: 10000, payable_cents: 6000 });
    expect((await sale(body)).data.error.message).toContain('limit');
    expect((await sale({ items, gift_card: { code, amount_cents: 10000 }, payments: [cash(10000)] })).status).toBe(400);

    const offer = await s.admin('POST', '/v1/discounts', { title: 'Shop day', automatic: true, type: 'fixed_amount', value: 1000 });
    expect(offer.status, JSON.stringify(offer.data)).toBeLessThan(300);
    expect((await sale({ items, payments: [cash(19000)] })).data.discount).toEqual({ code: 'Shop day', amount_cents: 1000 });
    await s.sql(`UPDATE discounts SET status = 'inactive'`);
  });

  it('sends items to an address instead', async () => {
    const { data } = await sale({
      items: [{ custom: true, title: 'Table', qty: 1, price_cents: 100000 }],
      customer: { name: 'Ravi', phone: '9876543210', address },
      shipping_cents: 5000,
      payments: [{ method: 'card', amount_cents: 105000 }],
    });
    expect(data).toMatchObject({ status: 'paid', invoice: null, amounts: { shipping_cents: 5000, total_cents: 105000 } });
  });
});

describe('returns', () => {
  const back = (id: string, body: object, key = people.arun.token) => s.call('POST', `/v1/pos/orders/${id}/return`, body, key);

  it('takes items back for cash or store credit, which pays for the next sale', async () => {
    const { data: order } = await sale({
      items: [{ sku: 'MUG', qty: 2 }, { custom: true, title: 'Ribbon', qty: 1, price_cents: 10000 }],
      discount: { amount_cents: 5000 },
      payments: [cash(45000)],
    });
    const stock = (await s.stock('MUG')).on_hand;
    expect((await back(order.id, { items: [{ sku: 'MUG', qty: 1 }], method: 'cash' }, people.meera.token)).status).toBe(403);
    expect((await back(order.id, { items: [{ sku: 'MUG', qty: 3 }], method: 'cash' })).status).toBe(409);

    // 200 of 500, less its share of the discount of 50.
    const first = await back(order.id, { items: [{ sku: 'MUG', qty: 1 }], method: 'cash' });
    expect(first.data, JSON.stringify(first.data)).toMatchObject({ refund: { amount_cents: 18000, method: 'manual' }, credit: null });
    expect((await s.stock('MUG')).on_hand).toBe(stock + 1);
    expect(first.data.order.refunds[0].credit_note.number).toMatch(/^CN\//);
    expect(first.data.order.returns[0]).toMatchObject({ status: 'received' });
    const paper = (await s.call('GET', `/invoices/${order.id}/receipt?refund=${first.data.refund.refund_id}`)).data;
    expect(paper).toContain('Money returned');
    expect(paper).toContain('₹180.00');

    const custom = first.data.order.items[1].sku;
    const second = await back(order.id, { items: [{ sku: 'MUG', qty: 1, restock: false }, { sku: custom, qty: 1 }], method: 'credit' });
    expect(second.data.credit.amount_cents).toBe(27000);
    expect(second.data.order.status).toBe('refunded');
    expect((await s.stock('MUG')).on_hand).toBe(stock + 1);
    const next = await sale({ items: [{ sku: 'MUG', qty: 1 }], gift_card: { code: second.data.credit.code, amount_cents: 20000 }, payments: [] });
    expect(next.status, JSON.stringify(next.data)).toBe(200);
    expect((await back(order.id, { items: [{ sku: 'MUG', qty: 1 }], method: 'cash' })).status).toBe(409);
  });

  it('keeps the items returnable when a gateway refuses the refund', async () => {
    await s.connect('razorpay', RAZORPAY);
    await s.admin('PUT', '/v1/payments/active', { gateway: 'razorpay' });
    const { path } = await s.startCheckout('MUG');
    const paid = await s.pay(path);
    s.gateways.pay(paid.data.client.order_id, 'captured');
    await s.confirm(path);
    const [order] = (await s.call('GET', '/v1/pos/orders?q=asha', undefined, people.arun.token)).data.items;
    s.gateways.rejectRefunds = true;
    expect((await back(order.id, { items: [{ sku: 'MUG', qty: 1 }], method: 'original' })).status).toBe(502);
    s.gateways.rejectRefunds = false;
    const done = await back(order.id, { items: [{ sku: 'MUG', qty: 1 }], method: 'original' });
    expect(done.data).toMatchObject({ refund: { method: 'gateway', amount_cents: 20000 } });
    expect(done.data.order.items[0].returned_qty).toBe(1);
  });
});

describe('the drawer', () => {
  const pos = (method: string, path: string, body?: object, key = people.meera.token) => s.call(method, `/v1/pos${path}`, body, key);

  it('knows how much cash should be in it', async () => {
    const register = 'Counter 2';
    const { data: shift } = await pos('POST', '/shifts', { register, opening_cents: 50000 });
    expect((await pos('POST', '/shifts', { register, opening_cents: 0 })).status).toBe(409);
    const { data: order } = await sale({ register, items: [{ sku: 'MUG', qty: 1 }], payments: [cash(15000, 20000), { method: 'upi', amount_cents: 5000 }] });
    await s.call('POST', `/v1/pos/orders/${order.id}/return`, { register, items: [{ sku: 'MUG', qty: 1 }], method: 'cash', amount_cents: 2000 }, people.arun.token);
    await pos('POST', `/shifts/${shift.id}/cash`, { amount_cents: -10000, reason: 'Tea' });
    expect((await pos('POST', `/shifts/${shift.id}/cash`, { amount_cents: -100000, reason: 'Bank' })).status).toBe(400);
    expect((await pos('GET', `?register=${encodeURIComponent(register)}`)).data.shift).toMatchObject({ expected_cents: 53000, sales: 1 });
    const closed = await pos('POST', `/shifts/${shift.id}/close`, { counted_cents: 52000, note: 'Short' });
    expect(closed.data).toMatchObject({ expected_cents: 53000, counted_cents: 52000, closed_by: 'meera' });
    expect((await pos('POST', `/shifts/${shift.id}/close`, { counted_cents: 1 })).status).toBe(409);
    expect((await pos('GET', '/shifts')).data.items[0].id).toBe(shift.id);
    const day = (await pos('GET', `/summary?from=2020-01-01T00:00:00.000Z&to=2100-01-01T00:00:00.000Z`)).data;
    expect(day.sales).toBeGreaterThan(5);
    expect(day.staff[0].staff).toBe('meera');
  });

  it('sets sales aside for any register', async () => {
    const { data } = await pos('POST', '/carts', { name: 'Blue shirt', total_cents: 100, data: { lines: [] } });
    expect((await pos('GET', '/carts')).data.items[0]).toMatchObject({ name: 'Blue shirt', data: { lines: [] }, staff: 'meera' });
    expect((await pos('DELETE', `/carts/${data.id}`)).status).toBe(200);
    expect((await pos('DELETE', `/carts/${data.id}`)).status).toBe(409);
  });

  it('counts stock where the till is', async () => {
    const { data } = await s.admin('POST', '/v1/locations', { name: 'Mall' });
    const mall = data.items[0].id;
    await s.sql(`INSERT INTO location_stock (location_id, sku, on_hand) VALUES (?, 'MUG', 1)`, [mall]);
    const total = (await s.stock('MUG')).on_hand;
    const mug = async (place: string) =>
      (await pos('GET', `/products?location_id=${place}`)).data.items.find((p: any) => p.title === 'Mug').variants[0];
    expect(await mug(mall)).toMatchObject({ stock: 1, elsewhere: total - 1 });
    expect(await mug('')).toMatchObject({ stock: total - 1, elsewhere: 1 });
    const { data: order } = await sale({ location_id: mall, items: [{ sku: 'MUG', qty: 1 }], payments: [cash(20000)] });
    expect(order.till.location).toBe('Mall');
    expect((await mug(mall)).stock).toBe(0);
    expect((await sale({ location_id: mall, items: [{ sku: 'MUG', qty: 1 }], payments: [cash(20000)] })).status).toBe(409);
  });

  it('finds people by phone, with or without an email address', async () => {
    const found = (await pos('GET', '/customers?q=98765')).data.items;
    expect(found.some((p: any) => p.name === 'Ravi' && p.email === '')).toBe(true);
    expect((await pos('GET', '/customers?q=%25%25')).data.items).toHaveLength(0);
  });

  it('emails a bill, and shows the UPI ID to pay to', async () => {
    const [order] = (await pos('GET', '/orders')).data.items;
    expect((await pos('POST', `/orders/${order.id}/email`, { email: 'x@example.com' })).status).toBe(400);
    await s.connect('upi_qr', UPI);
    expect((await pos('GET', '')).data.upi).toEqual(UPI);
  });
});

describe('who may use it', () => {
  const switchTo = (id: string, pin: string, key: string) => s.call('POST', '/v1/pos/switch', { staff_id: id, pin }, key);

  it('keeps stock staff and shoppers out, and lets cashiers sell but not refund or change settings', async () => {
    expect((await s.call('GET', '/v1/pos', undefined, people.stock.token)).status).toBe(403);
    expect((await s.shop('GET', '/v1/pos')).status).toBe(403);
    expect((await s.call('PUT', '/v1/pos/settings', { paper_mm: 58 }, people.meera.token)).status).toBe(403);
    expect((await s.call('PUT', '/v1/pos/settings', { paper_mm: 58, footer: 'Bye' }, people.arun.token)).data).toMatchObject({ paper_mm: 58, footer: 'Bye' });
  });

  it('gives store staff the till at the prices of the store, and nothing else', async () => {
    const devi = people.devi.token;
    const as = (method: string, path: string, body?: object) => s.call(method, path, body, devi);
    await s.addProduct('PEN', 10000, 10, 'Pen');
    expect((await as('GET', '/v1/pos')).status).toBe(200);
    const pen = (more: object, amount = 10000) => ({ items: [{ sku: 'PEN', qty: 1 }], payments: [cash(amount)], ...more });
    const { data: sold } = await sale(pen({}), devi);
    expect(sold.till.staff).toBe('devi');

    expect((await sale(pen({ items: [{ sku: 'PEN', qty: 1, price_cents: 5000 }] }, 5000), devi)).status).toBe(403);
    expect((await sale(pen({ discount: { percent: 50 } }, 5000), devi)).status).toBe(403);
    expect((await sale(pen({ discount: { amount_cents: 1000 } }, 9000), devi)).status).toBe(403);
    // The same price as in the store is no change, and codes and custom items are fine.
    expect((await sale(pen({ items: [{ sku: 'PEN', qty: 1, price_cents: 10000 }] }), devi)).status).toBe(200);
    expect((await s.admin('POST', '/v1/discounts', { code: 'STAFF10', type: 'percentage', value: 10 })).status).toBe(201);
    expect((await sale(pen({ discount: { code: 'STAFF10' } }, 9000), devi)).status).toBe(200);
    expect((await sale(pen({ items: [{ custom: true, title: 'Gift wrap', qty: 1, price_cents: 2000 }] }, 2000), devi)).status).toBe(200);
    // What was sold without network is already gone.
    const offline = pen({ items: [{ sku: 'PEN', qty: 1, price_cents: 9500 }], discount: { amount_cents: 500 }, offline_at: new Date().toISOString() }, 9000);
    expect((await sale(offline, devi)).status).toBe(200);

    for (const [method, path, body] of [
      ['POST', `/v1/pos/orders/${sold.id}/return`, { items: [{ sku: 'PEN', qty: 1 }], method: 'cash' }],
      ['PUT', '/v1/pos/settings', { paper_mm: 58 }],
      ['GET', `/v1/pos/summary?from=${new Date(0).toISOString()}&to=${new Date().toISOString()}`, undefined],
      ['GET', '/v1/pos/shifts', undefined],
      ['GET', '/v1/orders', undefined],
      ['GET', '/v1/customers', undefined],
      ['GET', '/v1/products?status=draft', undefined],
      ['GET', '/v1/settings', undefined],
      ['GET', '/v1/staff', undefined],
    ] as const) {
      expect((await as(method, path, body)).status, `${method} ${path}`).toBe(403);
    }
    expect((await as('GET', '/v1/staff/me')).data.role).toBe('store_staff');

    const shift = await as('POST', '/v1/pos/shifts', { register: 'Counter 9', opening_cents: 5000 });
    expect(shift.status).toBe(200);
    expect((await as('POST', `/v1/pos/shifts/${shift.data.id}/close`, { counted_cents: 5000 })).status).toBe(200);
  });

  it('only lets store staff find what was sold in the shop', async () => {
    const online = (await s.orders()).find((o: any) => o.channel === 'online');
    expect(online, 'an online order from an earlier test').toBeTruthy();
    const find = async (key: string) => (await s.call('GET', `/v1/pos/orders?q=${online.number}`, undefined, key)).data.items.length;
    expect(await find(people.kiran.token)).toBe(1);
    expect(await find(people.devi.token)).toBe(0);
  });

  it('lets store managers run the till, without the dashboard', async () => {
    const as = (method: string, path: string, body?: object) => s.call(method, path, body, people.kiran.token);
    const { status, data } = await sale({ items: [{ sku: 'PEN', qty: 1, price_cents: 8000 }], discount: { percent: 50 }, payments: [cash(4000)] }, people.kiran.token);
    expect(status).toBe(200);
    expect((await as('POST', `/v1/pos/orders/${data.id}/return`, { items: [{ sku: 'PEN', qty: 1 }], method: 'cash' })).data.refund.amount_cents).toBe(4000);
    expect((await as('GET', '/v1/pos/shifts')).status).toBe(200);
    expect((await as('PUT', '/v1/pos/settings', { paper_mm: 80 })).status).toBe(200);
    for (const path of ['/v1/orders', '/v1/settings', '/v1/products', '/v1/analytics', '/v1/staff']) {
      expect((await as('GET', path)).status, path).toBe(403);
    }
  });

  it('switches people with a PIN that opens nothing else', async () => {
    expect((await s.call('PUT', '/v1/pos/pin', { pin: '12' }, people.arun.token)).status).toBe(400);
    await s.call('PUT', '/v1/pos/pin', { pin: '4821' }, people.arun.token);
    const { data } = await switchTo(people.arun.id, '4821', people.meera.token);
    expect(data.token).toMatch(/^st_/);
    // The cashier's own session has ended on this till.
    expect((await s.call('GET', '/v1/pos', undefined, people.meera.token)).status).toBe(401);
    expect((await s.call('GET', '/v1/pos', undefined, data.token)).status).toBe(200);
    expect((await s.call('GET', '/v1/staff/me', undefined, data.token)).data.pos_only).toBe(true);
    for (const path of ['/v1/orders', '/v1/products?status=draft', '/v1/customers', '/v1/posters']) {
      expect((await s.call('GET', path, undefined, data.token)).status, path).not.toBe(200);
    }
    expect((await s.call('PUT', '/v1/pos/pin', { pin: '1111' }, data.token)).status).toBe(403);
    expect((await switchTo(people.arun.id, '4821', 'pk_test')).status).toBe(403);

    for (let i = 0; i < 5; i++) expect((await switchTo(people.arun.id, '0000', data.token)).status).toBe(400);
    expect((await switchTo(people.arun.id, '4821', data.token)).status).toBe(429);
  });
});
