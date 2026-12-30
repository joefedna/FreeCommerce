import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CASHFREE, ORIGIN, RAZORPAY, capturedEvent, createStore, type Store } from './harness';

let s: Store;
beforeAll(async () => {
  s = await createStore();
  await s.admin('PUT', '/v1/settings', {
    store_name: 'Kochi Tees',
    gst_rate_percent: 18,
    shipping_rates: [
      { id: 'standard', name: 'Standard', description: '', amount_cents: 4900 },
      { id: 'express', name: 'Express', description: '', amount_cents: 14900 },
    ],
  });
});
afterAll(() => s.close());

describe('gateway setup', () => {
  it('refuses checkout until a gateway is connected', async () => {
    await s.addProduct('EARLY', 10000, 5);
    const res = await s.startCheckout('EARLY');
    expect(res.status).toBe(400);
    expect(res.data.error.message).toContain('No payment gateway');
    expect(await s.stock('EARLY')).toEqual({ on_hand: 5, reserved: 0 });
  });

  it('is admin only', async () => {
    expect((await s.shop('GET', '/v1/payments/gateways')).status).toBe(403);
    expect((await s.shop('GET', '/v1/settings')).status).toBe(403);
  });

  it('checks keys before saving them', async () => {
    const wrong = await s.connect('razorpay', { ...RAZORPAY, key_secret: 'nope' });
    expect(wrong.status).toBe(400);
    expect(wrong.data.error.message).toContain('Authentication failed');
    const malformed = await s.connect('razorpay', { ...RAZORPAY, key_id: 'sk_test_1' });
    expect(malformed.data.error.details.field).toBe('key_id');
    const cashfree = await s.connect('cashfree', { ...CASHFREE, secret_key: 'nope' });
    expect(cashfree.status).toBe(400);
    const { data } = await s.admin('GET', '/v1/payments/gateways');
    expect(data.items.every((g: any) => !g.connected)).toBe(true);
  });

  it('connects, never returns secrets, and keeps saved secrets on update', async () => {
    const res = await s.connect('razorpay', RAZORPAY);
    expect(res.data).toMatchObject({ connected: true, active: true, mode: 'test' });
    expect(res.data.webhook.url).toBe(`${ORIGIN}/v1/webhooks/payments/razorpay`);
    const list = JSON.stringify((await s.admin('GET', '/v1/payments/gateways')).data);
    expect(list).not.toContain(RAZORPAY.key_secret);
    expect(list).not.toContain(RAZORPAY.webhook_secret);
    expect((await s.connect('razorpay', { key_id: RAZORPAY.key_id })).status).toBe(200);
  });
});

describe('razorpay', () => {
  it('takes a payment and creates the order', async () => {
    await s.addProduct('TEE', 99900, 10);
    const { path } = await s.startCheckout('TEE', 2);
    expect(await s.stock('TEE')).toEqual({ on_hand: 10, reserved: 2 });

    const pay = await s.pay(path, { shipping_rate_id: 'express' });
    expect(pay.status).toBe(200);
    expect(pay.data.client).toMatchObject({ key: RAZORPAY.key_id, amount: 214700, currency: 'INR' });
    expect(JSON.stringify(pay.data)).not.toContain(RAZORPAY.key_secret);

    const orderId = pay.data.client.order_id;
    expect((await s.confirm(path)).data).toEqual({ status: 'unpaid' });

    const paymentId = s.gateways.pay(orderId, 'captured');
    const payload = (signature: string) => ({
      attempt_id: pay.data.attempt_id,
      payload: { razorpay_payment_id: paymentId, razorpay_signature: signature },
    });
    expect((await s.confirm(path, payload('forged'))).status).toBe(400);
    const signature = createHmac('sha256', RAZORPAY.key_secret).update(`${orderId}|${paymentId}`).digest('hex');
    const done = await s.confirm(path, payload(signature));

    const [order] = await s.orders();
    expect(done.data).toEqual({
      status: 'paid',
      redirect_url: `https://shop.example.com/success?order=${order.number}`,
    });
    expect(order).toMatchObject({
      status: 'paid',
      customer_email: 'asha@example.com',
      amounts: { subtotal_cents: 199800, shipping_cents: 14900, total_cents: 214700, tax_cents: 32751, currency: 'INR' },
      payment: { gateway: 'razorpay', gateway_order_id: orderId, payment_id: paymentId },
      shipping: { phone: '9876543210', method: 'Express', address: { state: 'Kerala', country: 'IN' } },
      items: [{ sku: 'TEE', qty: 2 }],
    });
    expect(await s.stock('TEE')).toEqual({ on_hand: 8, reserved: 0 });
    expect(await s.session(path)).toEqual({ state: 'paid', redirect_url: done.data.redirect_url });
  });

  it('creates one order when the browser and several webhooks arrive together', async () => {
    await s.addProduct('RACE', 50000, 5);
    const { path } = await s.startCheckout('RACE');
    const orderId = (await s.pay(path)).data.client.order_id;
    s.gateways.pay(orderId, 'captured');
    const before = (await s.orders()).length;
    const results = await Promise.all([
      s.confirm(path),
      s.webhook('razorpay', capturedEvent(orderId)),
      s.confirm(path),
      s.webhook('razorpay', capturedEvent(orderId)),
    ]);
    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect((await s.orders()).length).toBe(before + 1);
    expect(await s.stock('RACE')).toEqual({ on_hand: 4, reserved: 0 });
    expect(s.gateways.refunds).toEqual([]);
  });

  it('rejects forged webhooks, and one alone cannot mark an unpaid order paid', async () => {
    const { path } = await s.startCheckout('RACE');
    const orderId = (await s.pay(path)).data.client.order_id;
    const before = (await s.orders()).length;
    expect((await s.webhook('razorpay', capturedEvent(orderId), { secret: 'wrong' })).status).toBe(400);
    expect((await s.webhook('razorpay', capturedEvent(orderId))).status).toBe(200);
    expect((await s.orders()).length).toBe(before);
    // Events for other products on the same account are accepted and ignored.
    expect((await s.webhook('razorpay', capturedEvent('order_unknown'))).status).toBe(200);
  });

  it('asks for a retry when the gateway cannot be reached', async () => {
    const { path } = await s.startCheckout('RACE');
    const orderId = (await s.pay(path)).data.client.order_id;
    s.gateways.pay(orderId, 'captured');
    s.gateways.down = true;
    expect((await s.webhook('razorpay', capturedEvent(orderId), { id: 'evt_retry' })).status).toBe(500);
    expect((await s.confirm(path)).data).toEqual({ status: 'pending' });
    s.gateways.down = false;
    const before = (await s.orders()).length;
    expect((await s.webhook('razorpay', capturedEvent(orderId), { id: 'evt_retry' })).status).toBe(200);
    expect((await s.orders()).length).toBe(before + 1);
  });

  it('captures payments that were only authorized', async () => {
    const { path } = await s.startCheckout('RACE');
    const orderId = (await s.pay(path)).data.client.order_id;
    const paymentId = s.gateways.pay(orderId, 'authorized');
    expect((await s.confirm(path)).data.status).toBe('paid');
    expect(s.gateways.captures).toEqual([paymentId]);
  });

  it('refunds the second payment when a customer pays twice', async () => {
    await s.addProduct('TWICE', 50000, 5);
    const { path } = await s.startCheckout('TWICE');
    const first = (await s.pay(path)).data.client.order_id;
    // Same details reuse the gateway order. New details need a new one.
    expect((await s.pay(path)).data.client.order_id).toBe(first);
    const second = (await s.pay(path, { shipping_rate_id: 'express' })).data.client.order_id;
    expect(second).not.toBe(first);

    s.gateways.pay(first, 'captured');
    const duplicate = s.gateways.pay(second, 'captured');
    await s.webhook('razorpay', capturedEvent(first));
    await s.webhook('razorpay', capturedEvent(second));
    await s.webhook('razorpay', capturedEvent(second));

    expect((await s.orders())[0].amounts.shipping_cents).toBe(4900);
    expect(s.gateways.refunds).toMatchObject([{ payment: duplicate, amount: 64900 }]);
    expect(await s.stock('TWICE')).toEqual({ on_hand: 4, reserved: 0 });
    s.gateways.refunds.length = 0;
  });
});

describe('refunds', () => {
  async function paidOrder() {
    const { path } = await s.startCheckout('TEE');
    const orderId = (await s.pay(path)).data.client.order_id;
    s.gateways.pay(orderId, 'captured');
    await s.confirm(path);
    return (await s.orders())[0];
  }
  const refund = (id: string, body: object = {}) => s.admin('POST', `/v1/orders/${id}/refund`, body);
  const status = async (id: string) => (await s.admin('GET', `/v1/orders/${id}`)).data.status;

  it('tracks partial refunds and never exceeds the total', async () => {
    const order = await paidOrder(); // 999 + 49 = 1048
    expect((await refund(order.id, { amount_cents: 100000 })).status).toBe(200);
    expect(await status(order.id)).toBe('paid');
    expect((await refund(order.id, { amount_cents: 4801 })).status).toBe(400);
    expect((await refund(order.id)).data.amount_cents).toBe(4800);
    expect(await status(order.id)).toBe('refunded');
    expect((await refund(order.id)).status).toBe(409);
    expect(s.gateways.refunds.map((r) => r.amount)).toEqual([100000, 4800]);
  });

  it('refunds once when asked twice at the same time', async () => {
    const order = await paidOrder();
    s.gateways.refunds.length = 0;
    await Promise.all([refund(order.id), refund(order.id)]);
    expect(s.gateways.refunds.length).toBe(1);
  });

  it('can be retried after the gateway refuses', async () => {
    const order = await paidOrder();
    s.gateways.rejectRefunds = true;
    const res = await refund(order.id);
    expect(res.status).toBe(502);
    expect(res.data.error.message).toContain('Not enough balance');
    s.gateways.rejectRefunds = false;
    expect((await refund(order.id)).status).toBe(200);
  });

  it('restores the order when a pending refund fails later', async () => {
    const order = await paidOrder();
    s.gateways.refundStatus = 'pending';
    const { data } = await refund(order.id);
    s.gateways.refundStatus = null;
    expect(data.status).toBe('pending');
    expect(await status(order.id)).toBe('refunded');
    await s.webhook('razorpay', {
      event: 'refund.failed',
      payload: { refund: { entity: { status: 'failed', notes: { merchant_refund_id: data.refund_id } } } },
    });
    expect(await status(order.id)).toBe('paid');
  });
});

describe('cashfree', () => {
  it('takes payments in rupees and confirms by webhook, after switching gateways', async () => {
    const old = (await s.orders()).find((o) => o.status === 'paid')!;
    expect((await s.connect('cashfree', CASHFREE)).data.active).toBe(true);

    const { path } = await s.startCheckout('TEE');
    const pay = await s.pay(path);
    expect(pay.data.client).toEqual({
      mode: 'sandbox',
      paymentSessionId: `session_${pay.data.attempt_id}`,
    });
    const order = s.gateways.orders.get(pay.data.attempt_id)!;
    expect(order.body).toMatchObject({
      order_amount: 1048,
      customer_details: { customer_phone: '9876543210' },
      order_meta: { notify_url: `${ORIGIN}/v1/webhooks/payments/cashfree` },
    });

    s.gateways.pay(order.id, 'PENDING');
    expect((await s.confirm(path)).data).toEqual({ status: 'pending' });
    s.gateways.pay(order.id, 'SUCCESS', '5551');
    const event = { type: 'PAYMENT_SUCCESS_WEBHOOK', data: { order: { order_id: order.id } } };
    expect((await s.webhook('cashfree', event, { secret: 'wrong' })).status).toBe(400);
    expect((await s.webhook('cashfree', event)).status).toBe(200);
    const [created] = await s.orders();
    expect(created.payment).toMatchObject({ gateway: 'cashfree', gateway_order_id: order.id, payment_id: '5551', paid: true });

    // Each order is refunded through the gateway that took it.
    s.gateways.refunds.length = 0;
    await s.admin('POST', `/v1/orders/${created.id}/refund`, { amount_cents: 10050 });
    await s.admin('POST', `/v1/orders/${old.id}/refund`, { amount_cents: 100 });
    expect(s.gateways.refunds).toMatchObject([
      { gateway: 'cashfree', amount: 100.5 },
      { gateway: 'razorpay', amount: 100 },
    ]);
  });

  it('cannot be removed while customers are paying', async () => {
    const { path } = await s.startCheckout('TEE');
    await s.pay(path);
    expect((await s.admin('DELETE', '/v1/payments/gateways/cashfree')).status).toBe(409);
  });
});
