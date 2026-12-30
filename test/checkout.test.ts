import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ORIGIN, RAZORPAY, createStore, type Store } from './harness';

let s: Store;
beforeAll(async () => {
  s = await createStore();
  await s.connect('razorpay', RAZORPAY);
});
afterAll(() => s.close());

const past = () => new Date(Date.now() - 60_000).toISOString();

describe('stock', () => {
  it('sells the last item once', async () => {
    await s.addProduct('LAST', 10000, 1);
    const results = await Promise.all([s.startCheckout('LAST'), s.startCheckout('LAST')]);
    expect(results.map((r) => r.status).sort()).not.toEqual([200, 200]);
    expect(await s.stock('LAST')).toEqual({ on_hand: 1, reserved: 1 });
  });

  it('is returned when the customer goes back', async () => {
    await s.addProduct('BACK', 10000, 3);
    const { path } = await s.startCheckout('BACK', 2);
    const res = await s.call('POST', `${path}/cancel`);
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('https://shop.example.com/cart');
    expect(await s.stock('BACK')).toEqual({ on_hand: 3, reserved: 0 });
    expect((await s.pay(path)).status).toBe(409);
  });

  it('is returned by cron after an abandoned checkout, but not from open carts', async () => {
    await s.addProduct('GONE', 10000, 3);
    const { path } = await s.startCheckout('GONE', 2);
    const { data: cart } = await s.shop('POST', '/v1/carts', { customer_email: 'x@example.com' });
    await s.shop('POST', `/v1/carts/${cart.id}/items`, { items: [{ sku: 'GONE', qty: 1 }] });
    await s.sql(`UPDATE carts SET expires_at = ? WHERE id = ?`, [past(), cart.id]);
    await s.cron();
    expect(await s.stock('GONE')).toEqual({ on_hand: 3, reserved: 2 });
    await s.sql(`UPDATE checkout_sessions SET expires_at = ? WHERE id = ?`, [past(), path.split('/')[2]]);
    await s.cron();
    expect(await s.stock('GONE')).toEqual({ on_hand: 3, reserved: 0 });
    expect((await s.session(path)).state).toBe('expired');
  });
});

describe('missed webhooks', () => {
  async function unconfirmed(sku: string) {
    await s.addProduct(sku, 10000, 3);
    const { path } = await s.startCheckout(sku);
    const { data } = await s.pay(path);
    const old = new Date(Date.now() - 10 * 60_000).toISOString();
    await s.sql(`UPDATE payment_attempts SET created_at = ? WHERE id = ?`, [old, data.attempt_id]);
    return { id: path.split('/')[2], path, orderId: data.client.order_id };
  }

  it('are caught by cron, even for a checkout that has expired', async () => {
    const { id, orderId } = await unconfirmed('MISSED');
    s.gateways.pay(orderId, 'captured');
    await s.sql(`UPDATE checkout_sessions SET expires_at = ? WHERE id = ?`, [past(), id]);
    await s.cron();
    expect((await s.orders())[0].items[0].sku).toBe('MISSED');
    expect(await s.stock('MISSED')).toEqual({ on_hand: 2, reserved: 0 });
  });

  it('keep stock reserved while the gateway is unreachable', async () => {
    const { id } = await unconfirmed('DOWN');
    await s.sql(`UPDATE checkout_sessions SET expires_at = ? WHERE id = ?`, [past(), id]);
    s.gateways.down = true;
    await s.cron();
    s.gateways.down = false;
    expect(await s.stock('DOWN')).toEqual({ on_hand: 3, reserved: 1 });
    await s.cron();
    expect(await s.stock('DOWN')).toEqual({ on_hand: 3, reserved: 0 });
  });

  it('still create an order when payment lands after stock was released', async () => {
    const { id, path, orderId } = await unconfirmed('LATE');
    await s.sql(`UPDATE checkout_sessions SET expires_at = ? WHERE id = ?`, [past(), id]);
    await s.cron();
    s.gateways.pay(orderId, 'captured');
    expect((await s.confirm(path)).data.status).toBe('paid');
    expect(await s.stock('LATE')).toEqual({ on_hand: 2, reserved: 0 });
  });
});

describe('checkout page', () => {
  it('validates the buyer', async () => {
    await s.addProduct('FORM', 10000, 50);
    const { path } = await s.startCheckout('FORM');
    const message = async (changes: object) => (await s.pay(path, changes)).data.error?.message;
    expect(await message({ phone: '12345' })).toContain('10-digit');
    expect(await message({ shipping_rate_id: 'free-lunch' })).toContain('shipping method');
    expect(await message({ address: null })).toContain('address');
    const address = { line1: '1 Road', city: 'Pune', state: 'Maharashtra', postal_code: '01234' };
    expect(await message({ address })).toContain('PIN');
    expect(await message({ address: { ...address, postal_code: '411001', state: 'Texas' } })).toContain('state');
  });

  it('refuses script URLs', async () => {
    const { data: cart } = await s.shop('POST', '/v1/carts', { customer_email: 'x@example.com' });
    const res = await s.shop('POST', `/v1/carts/${cart.id}/checkout`, {
      success_url: 'javascript:alert(1)',
      cancel_url: 'https://shop.example.com',
    });
    expect(res.status).toBe(400);
  });

  it('skips the gateway when there is nothing to pay', async () => {
    await s.admin('POST', '/v1/discounts', { code: 'FREE', type: 'percentage', value: 100, usage_limit: 1 });
    const { path } = await s.startCheckout('FORM', 1, { code: 'FREE' });
    const res = await s.pay(path);
    expect(res.data.redirect_url).toContain('/success?order=');
    const [order] = await s.orders();
    expect(order).toMatchObject({ payment: null, amounts: { total_cents: 0, discount_cents: 10000 } });
    expect((await s.admin('POST', `/v1/orders/${order.id}/refund`, {})).status).toBe(400);
  });

  it('gives a limited discount back when checkout is cancelled', async () => {
    await s.admin('POST', '/v1/discounts', { code: 'ONCE', type: 'fixed_amount', value: 1000, usage_limit: 1 });
    const { path } = await s.startCheckout('FORM', 1, { code: 'ONCE' });
    const uses = async () => (await s.sql(`SELECT usage_count AS n FROM discounts WHERE code = 'ONCE'`))[0].n;
    expect(await uses()).toBe(1);
    await s.call('POST', `${path}/cancel`);
    expect(await uses()).toBe(0);
  });
});

describe('UCP', () => {
  const create = (quantity: number, currency = 'INR') =>
    s.call('POST', '/ucp/v1/checkout-sessions', {
      currency,
      line_items: [{ item: { id: 'AGENT' }, quantity }],
    });

  it('pays through the active gateway and completes the session', async () => {
    await s.addProduct('AGENT', 25000, 5);
    const profile = (await s.call('GET', '/.well-known/ucp')).data;
    expect(profile.payment.handlers).toMatchObject([{ id: 'razorpay_checkout' }]);

    const { data: session } = await create(2);
    const complete = await s.call('POST', `/ucp/v1/checkout-sessions/${session.id}/complete`, {
      payment_data: { handler_id: 'razorpay_checkout' },
    });
    expect(complete.data.status).toBe('requires_escalation');
    const path = complete.data.continue_url.replace(ORIGIN, '');

    expect((await s.pay(path)).data.error.message).toContain('email');
    const { data: pay } = await s.pay(path, { email: 'buyer@example.com' });
    s.gateways.pay(pay.client.order_id, 'captured');
    await s.confirm(path);

    const { data: done } = await s.call('GET', `/ucp/v1/checkout-sessions/${session.id}`);
    const [order] = await s.orders();
    expect(done).toMatchObject({ status: 'completed', order: { number: order.number } });
    expect(order).toMatchObject({ customer_email: 'buyer@example.com', items: [{ sku: 'AGENT', qty: 2 }] });
    expect(await s.stock('AGENT')).toEqual({ on_hand: 3, reserved: 0 });
  });

  it('rejects other currencies and impossible quantities', async () => {
    expect((await create(1, 'USD')).status).toBe(400);
    expect((await create(-3)).status).toBe(400);
    expect((await create(0.5)).status).toBe(400);
  });

  it('gives stock back when the agent cancels', async () => {
    const { data: session } = await create(1);
    await s.call('POST', `/ucp/v1/checkout-sessions/${session.id}/complete`, {
      payment_data: { handler_id: 'razorpay_checkout' },
    });
    expect((await s.stock('AGENT')).reserved).toBe(1);
    await s.call('DELETE', `/ucp/v1/checkout-sessions/${session.id}`);
    expect((await s.stock('AGENT')).reserved).toBe(0);
  });
});

describe('rate limits', () => {
  it('counts shoppers separately though they share the public key', async () => {
    for (let i = 0; i < 40; i++) {
      const res = await s.shop('POST', '/v1/carts', { customer_email: 'asha@example.com' });
      expect(res.status).toBe(200);
    }
  });

  it('lets the owner look at a design far more often than a shopper opens pages', async () => {
    const { token } = (await s.admin('GET', '/v1/settings/design')).data;
    const ask = async (ip: string, preview?: string) => {
      const answers = await Promise.all(Array.from({ length: 150 }, () => s.mf.dispatchFetch('http://localhost/v1/store', { headers: { Authorization: 'Bearer pk_test', 'CF-Connecting-IP': ip, ...(preview && { 'X-Store-Preview': preview }) } }).then(async (r) => (await r.arrayBuffer(), r.status))));
      return answers.filter((status) => status === 429).length;
    };
    expect(await ask('10.9.0.1', token)).toBe(0);
    expect(await ask('10.9.0.2')).toBeGreaterThan(0);
    // A made-up token gives nothing.
    expect(await ask('10.9.0.3', 'made-up')).toBeGreaterThan(0);
  });
});
