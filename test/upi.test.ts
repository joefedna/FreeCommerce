import { createHash } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ORIGIN, PAYTM, PHONEPE, RAZORPAY, UPI, createStore, paytmSign, type Store } from './harness';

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
beforeEach(() => {
  s.gateways.refundStatus = null;
  s.gateways.rejectRefunds = false;
  s.gateways.emails = [];
});

let n = 0;
/** A checkout for one new product, up to the point of paying. */
async function buy(price = 99900) {
  const sku = `ITEM${++n}`;
  await s.addProduct(sku, price, 5);
  const { path } = await s.startCheckout(sku);
  return { sku, path };
}
const orderOf = async (path: string) => {
  const { redirect_url } = await s.session(path);
  const number = new URL(redirect_url).searchParams.get('order');
  return (await s.orders()).find((o) => o.number === number);
};
const age = (path: string, minutes: number) =>
  s.sql(
    `UPDATE payment_attempts SET created_at = ? WHERE session_id = ?`,
    [new Date(Date.now() - minutes * 60_000).toISOString(), path.split('/').pop()]
  );
const expire = (path: string) =>
  s.sql(`UPDATE checkout_sessions SET expires_at = ? WHERE id = ?`, [new Date(Date.now() - 60_000).toISOString(), path.split('/').pop()]);

describe('phonepe', () => {
  it('checks keys before saving them', async () => {
    const wrong = await s.connect('phonepe', { ...PHONEPE, client_secret: 'nope' });
    expect(wrong.status).toBe(400);
    expect(wrong.data.error.message).toContain('Client is not valid');
    const res = await s.connect('phonepe', PHONEPE);
    expect(res.data).toMatchObject({ connected: true, active: true, mode: 'test', manual: false });
    expect(JSON.stringify(res.data)).not.toContain(PHONEPE.client_secret);
    expect(JSON.stringify(res.data)).not.toContain(PHONEPE.webhook_password);
  });

  it('sends the customer to PhonePe, and makes the order when they come back', async () => {
    const { path } = await buy();
    const pay = await s.pay(path);
    const url: string = pay.data.client.url;
    const id = url.split('/').pop()!;
    expect(s.gateways.orders.get(id)!.body).toMatchObject({
      amount: 104800,
      paymentFlow: { type: 'PG_CHECKOUT', merchantUrls: { redirectUrl: `${ORIGIN}${path}?returned=1` } },
    });
    expect(s.gateways.orders.get(id)!.body.expireAfter).toBeLessThanOrEqual(3600);
    expect((await s.confirm(path)).data.status).toBe('unpaid');
    s.gateways.pay(id, 'PENDING');
    expect((await s.confirm(path)).data.status).toBe('pending');
    const paid = s.gateways.pay(id, 'COMPLETED');
    expect((await s.confirm(path)).data.status).toBe('paid');
    expect((await orderOf(path)).payment).toMatchObject({ gateway: 'phonepe', payment_id: paid, by_hand: false });
  });

  it('makes a new PhonePe order after one failed or expired', async () => {
    const { path } = await buy();
    const first = (await s.pay(path)).data.client.url;
    expect((await s.pay(path)).data.client.url).toBe(first);
    s.gateways.pay(first.split('/').pop(), 'FAILED');
    expect((await s.confirm(path)).data.status).toBe('unpaid');
    const second = (await s.pay(path)).data.client.url;
    expect(second).not.toBe(first);
    await s.sql(`UPDATE payment_attempts SET expires_at = '2020-01-01'`);
    expect((await s.pay(path)).data.client.url).not.toBe(second);
  });

  it('gets a new token when the old one stops working', async () => {
    const { path } = await buy();
    s.gateways.tokens.push('replaced');
    expect((await s.pay(path)).status).toBe(200);
  });

  const hook = (payload: object, secret = PHONEPE.webhook_password) =>
    s.mf.dispatchFetch(`${ORIGIN}/v1/webhooks/payments/phonepe`, {
      method: 'POST',
      headers: { Authorization: createHash('sha256').update(`${PHONEPE.webhook_username}:${secret}`).digest('hex') },
      body: JSON.stringify(payload),
    });

  it('believes PhonePe, not what a webhook says', async () => {
    const { path } = await buy();
    const id = (await s.pay(path)).data.client.url.split('/').pop();
    const event = { event: 'checkout.order.completed', payload: { merchantOrderId: id, state: 'COMPLETED' } };
    expect((await hook(event, 'wrong')).status).toBe(400);
    expect((await hook(event)).status).toBe(200);
    expect((await s.session(path)).state).toBe('open');
    s.gateways.pay(id, 'COMPLETED');
    expect((await hook(event)).status).toBe(200);
    const order = await orderOf(path);
    expect(order.status).toBe('paid');

    const refund = (await s.admin('POST', `/v1/orders/${order.id}/refund`, {})).data;
    expect(refund).toMatchObject({ method: 'gateway', status: 'pending' });
    const status = async () => (await s.sql(`SELECT status FROM refunds WHERE id = ?`, [refund.refund_id]))[0].status;
    const done = { event: 'pg.refund.completed', payload: { merchantRefundId: refund.refund_id, state: 'COMPLETED' } };
    expect((await hook(done)).status).toBe(200);
    expect(await status()).toBe('pending');
    s.gateways.refundStatus = 'COMPLETED';
    expect((await hook(done)).status).toBe(200);
    expect(await status()).toBe('succeeded');
    expect((await hook({ event: 'pg.refund.completed', payload: { merchantRefundId: 'made-elsewhere' } })).status).toBe(200);
  });

  it('puts the order back when a refund is refused', async () => {
    const { path } = await buy();
    s.gateways.pay((await s.pay(path)).data.client.url.split('/').pop(), 'COMPLETED');
    await s.confirm(path);
    const order = await orderOf(path);
    s.gateways.rejectRefunds = true;
    const res = await s.admin('POST', `/v1/orders/${order.id}/refund`, {});
    expect(res.data.error.message).toContain('Refund not allowed');
    expect((await orderOf(path)).status).toBe('paid');
  });
});

describe('paytm', () => {
  it('checks keys before saving them', async () => {
    const wrong = await s.connect('paytm', { ...PAYTM, merchant_key: 'x'.repeat(16) });
    expect(wrong.data.error.message).toContain('Checksum provided is invalid');
    expect((await s.connect('paytm', { ...PAYTM, mid: 'Another123' })).data.error.message).toContain('Mid is invalid');
    expect((await s.connect('paytm', { ...PAYTM, merchant_key: 'short' })).data.error.details.field).toBe('merchant_key');
    expect((await s.connect('paytm', PAYTM)).data).toMatchObject({ active: true, mode: 'test' });
  });

  it('takes a payment in the popup, and gives the refund back', async () => {
    const { path } = await buy();
    const { client } = (await s.pay(path)).data;
    expect(client).toMatchObject({ token: `txn-${client.orderId}`, amount: '1048.00' });
    expect(client.script).toBe(`https://securestage.paytmpayments.com/merchantpgpui/checkoutjs/merchants/${PAYTM.mid}.js`);
    expect((await s.confirm(path)).data.status).toBe('unpaid');
    s.gateways.pay(client.orderId, 'PENDING');
    expect((await s.confirm(path)).data.status).toBe('pending');
    const paid = s.gateways.pay(client.orderId, 'TXN_SUCCESS');
    expect((await s.confirm(path)).data.status).toBe('paid');
    const order = await orderOf(path);
    expect(order.payment).toMatchObject({ gateway: 'paytm', payment_id: paid });

    const refund = (await s.admin('POST', `/v1/orders/${order.id}/refund`, { amount_cents: 10050 })).data;
    expect(refund.status).toBe('pending');
    expect(s.gateways.refunds.at(-1)).toMatchObject({ gateway: 'paytm', payment: paid, amount: '100.50' });
    // Paytm's answer comes later, and the store asks for it.
    s.gateways.refundStatus = 'TXN_SUCCESS';
    await s.sql(`UPDATE refunds SET created_at = ? WHERE id = ?`, [new Date(Date.now() - 10 * 60_000).toISOString(), refund.refund_id]);
    await s.cron();
    expect((await s.sql(`SELECT status FROM refunds WHERE id = ?`, [refund.refund_id]))[0].status).toBe('succeeded');
  });

  it('accepts signed payment updates only', async () => {
    const { path } = await buy();
    const { client } = (await s.pay(path)).data;
    s.gateways.pay(client.orderId, 'TXN_SUCCESS');
    const params: Record<string, string> = { ORDERID: client.orderId, MID: PAYTM.mid, STATUS: 'TXN_SUCCESS', TXNAMOUNT: '1048.00', BANKTXNID: 'null' };
    const text = ['', PAYTM.mid, client.orderId, 'TXN_SUCCESS', '1048.00'].join('|');
    const send = (CHECKSUMHASH: string) =>
      s.mf.dispatchFetch(`${ORIGIN}/v1/webhooks/payments/paytm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ ...params, CHECKSUMHASH }).toString(),
      });
    expect((await send('bm90IHJpZ2h0')).status).toBe(400);
    expect((await send(paytmSign(text, 'y'.repeat(16)))).status).toBe(400);
    expect((await send(paytmSign(text.replace('1048', '1')))).status).toBe(400);
    expect((await s.session(path)).state).toBe('open');
    expect((await send(paytmSign(text))).status).toBe(200);
    expect((await orderOf(path)).status).toBe('paid');
  });

  it('brings customers back who return with a form post', async () => {
    const { path } = await buy();
    const res = await s.call('POST', path, 'STATUS=TXN_SUCCESS');
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe(`${path}?returned=1`);
  });
});

describe('upi qr code', () => {
  const claims = async () => (await s.admin('GET', '/v1/manual-payments')).data.items as any[];
  const claim = (path: string, attempt_id: string, utr: string) => s.call('POST', `${path}/claim`, { attempt_id, utr });
  const decide = (id: string, what: 'approve' | 'reject', body: object = {}) => s.admin('POST', `/v1/manual-payments/${id}/${what}`, body);
  /** A checkout whose customer says that they paid. */
  async function claimed(utr: string) {
    const bought = await buy();
    const { upi } = (await s.pay(bought.path)).data;
    expect((await claim(bought.path, upi.attempt_id, utr)).status).toBe(200);
    return { ...bought, id: upi.attempt_id as string, upi };
  }

  it('needs only a UPI ID and a name', async () => {
    expect((await s.connect('upi_qr', { ...UPI, upi_id: 'no-at-sign' })).data.error.details.field).toBe('upi_id');
    expect((await s.connect('upi_qr', { ...UPI, upi_id: 'a@b&am=1' })).status).toBe(400);
    expect((await s.connect('upi_qr', UPI)).data).toMatchObject({ active: true, manual: true, webhook: null });
    expect((await s.mf.dispatchFetch(`${ORIGIN}/v1/webhooks/payments/upi_qr`, { method: 'POST', body: '{}' })).status).toBe(404);
    await s.admin('PUT', '/v1/settings/email', { api_key: 're_test', from: 'Kochi Tees <hi@example.com>', owner_email: 'owner@example.com' });
  });

  it('shows a QR code for the exact amount, and keeps it after a reload', async () => {
    const { path } = await buy();
    expect((await s.session(path)).gateway).toMatchObject({ manual: true, test_mode: false });
    const { upi } = (await s.pay(path)).data;
    expect(upi.uri).toBe(
      `upi://pay?pa=kochi.tees@okicici&pn=Kochi%20Tees%20%26%20Co&am=1048.00&cu=INR&tr=${upi.reference}&tn=Order%20${upi.reference}`
    );
    expect(upi.reference).toMatch(/^[A-Z2-9]{8}$/);
    expect(upi.apps.map((a: any) => a.url.split('?')[0])).toContain('phonepe://pay');
    expect((await s.session(path)).upi).toMatchObject({ reference: upi.reference, status: 'unpaid', over: false, totals: { shipping_cents: 4900 } });
    // Another shipping method costs more, so it gets its own code.
    expect((await s.pay(path, { shipping_rate_id: 'express' })).data.upi).toMatchObject({ amount_cents: 114800 });
    expect((await s.confirm(path)).data.status).toBe('unpaid');
  });

  it('keeps a screenshot for staff only, until it is not needed', async () => {
    const bucket = await s.mf.getR2Bucket('IMAGES');
    const kept = async () => (await bucket.list({ prefix: 'screenshots/' })).objects.length;
    const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3];
    const { path } = await buy();
    const { upi } = (await s.pay(path)).data;
    const send = (bytes: number[], utr = '412345678931') => {
      const [edge, line] = ['----shot', '\r\n'];
      const field = (name: string, value: string) => `--${edge}${line}Content-Disposition: form-data; name="${name}"${line}${line}${value}${line}`;
      const head = `${field('attempt_id', upi.attempt_id)}${field('utr', utr)}--${edge}${line}Content-Disposition: form-data; name="screenshot"; filename="a.png"${line}Content-Type: image/png${line}${line}`;
      const body = Buffer.concat([Buffer.from(head), Buffer.from(bytes), Buffer.from(`${line}--${edge}--${line}`)]);
      return s.mf.dispatchFetch(`${ORIGIN}${path}/claim`, { method: 'POST', headers: { 'Content-Type': `multipart/form-data; boundary=${edge}` }, body });
    };

    // A page that only says that it is an image.
    const refused = await send([...Buffer.from('<html><script>')]);
    expect(refused.status).toBe(400);
    expect(((await refused.json()) as any).error.details.field).toBe('screenshot');
    expect((await send(PNG, '123')).status).toBe(400);
    expect(await kept()).toBe(0);

    expect((await send(PNG)).status).toBe(200);
    expect(await kept()).toBe(1);
    // Once the store has it, nobody can add more.
    expect((await send(PNG)).status).toBe(409);
    expect(await kept()).toBe(1);
    expect((await s.session(path)).upi).toMatchObject({ status: 'waiting', screenshot: true });

    const id = upi.attempt_id as string;
    expect((await claims()).find((c) => c.id === id).screenshot).toBe(true);
    const address = `/v1/manual-payments/${id}/screenshot`;
    expect((await s.call('GET', address)).status).toBe(401);
    expect((await s.shop('GET', address)).status).toBe(403);
    const [{ key }] = (await bucket.list({ prefix: 'screenshots/' })).objects;
    expect((await s.call('GET', `/v1/images/${encodeURIComponent(key)}`)).status).toBe(400);
    const image = await s.mf.dispatchFetch(ORIGIN + address, { headers: { Authorization: 'Bearer sk_test' } });
    expect(image.headers.get('content-type')).toBe('image/png');
    expect([...new Uint8Array(await image.arrayBuffer())]).toEqual(PNG);

    // Another one takes the place of the first.
    await decide(id, 'reject');
    await s.cron();
    expect(await kept()).toBe(1);
    expect((await send([...PNG, 4])).status).toBe(200);
    await expect.poll(kept).toBe(1);

    await decide(id, 'approve');
    await s.cron();
    await expect.poll(kept).toBe(0);
    expect((await s.admin('GET', address)).status).toBe(409);
  });

  it('places the order only after staff approve', async () => {
    const { path, sku, upi, id } = await claimed('412345678901');
    expect(await s.orders()).not.toContainEqual(expect.objectContaining({ payment: expect.objectContaining({ payment_id: '412345678901' }) }));
    expect((await s.session(path)).upi).toMatchObject({ status: 'waiting', utr: '412345678901' });
    expect((await s.pay(path)).status).toBe(409);
    expect((await s.pay(path, { payment_method: 'cod' })).status).toBe(409);
    expect((await claim(path, id, '999999999999')).status).toBe(409);
    expect(s.gateways.emails.map((m) => [m.to[0], m.subject])).toEqual(
      expect.arrayContaining([
        ['asha@example.com', 'We are checking your payment'],
        ['owner@example.com', 'UPI payment to check: ₹1,048.00'],
      ])
    );
    expect((await s.admin('GET', '/v1/analytics')).data.todo.payments_to_check).toBe(1);
    expect((await claims())[0]).toMatchObject({ id, status: 'waiting', utr: '412345678901', reference: upi.reference, amount_cents: 104800, name: 'Asha Menon' });

    const done = await decide(id, 'approve');
    expect(done.data.status).toBe('approved');
    const order = await orderOf(path);
    expect(order).toMatchObject({
      id: done.data.order.id,
      status: 'paid',
      payment: { gateway: 'upi_qr', payment_id: '412345678901', gateway_order_id: upi.reference, paid: true, by_hand: true },
    });
    expect(await s.stock(sku)).toEqual({ on_hand: 4, reserved: 0 });
    expect(await claims()).toEqual([]);

    const listed = async (status: string) => (await s.admin('GET', `/v1/orders?limit=100&status=${status}`)).data.items as any[];
    expect((await listed('paid')).map((o) => o.id)).toContain(order.id);
    expect((await listed('processing,paid')).map((o) => o.id)).toContain(order.id);
    expect((await listed('shipped,delivered')).map((o) => o.id)).not.toContain(order.id);
    expect((await s.admin('GET', '/v1/orders?status=paid,lost')).status).toBe(400);
    expect((await decide(id, 'approve')).status).toBe(409);
    expect((await decide(id, 'reject')).status).toBe(409);
    expect((await s.orders()).filter((o) => o.payment?.payment_id === '412345678901')).toHaveLength(1);

    // There is nobody to send the refund, so it is only recorded.
    const sent = s.gateways.refunds.length;
    expect((await s.admin('POST', `/v1/orders/${order.id}/refund`, {})).data).toMatchObject({ method: 'manual', status: 'succeeded' });
    expect(s.gateways.refunds).toHaveLength(sent);
  });

  it('keeps the items reserved until someone decides', async () => {
    const waiting = await claimed('412345678902');
    const quiet = await buy();
    await s.pay(quiet.path);
    for (const { path } of [waiting, quiet]) {
      await age(path, 3 * 24 * 60);
      await expire(path);
    }
    await s.cron();
    expect(await s.stock(waiting.sku)).toEqual({ on_hand: 5, reserved: 1 });
    expect(await s.stock(quiet.sku)).toEqual({ on_hand: 5, reserved: 0 });
    expect((await s.session(waiting.path)).upi.status).toBe('waiting');
    expect((await decide(waiting.id, 'approve')).data.status).toBe('approved');
    expect(await s.stock(waiting.sku)).toEqual({ on_hand: 4, reserved: 0 });
  });

  it('releases an unpaid checkout as soon as it expires', async () => {
    const { path, sku } = await buy();
    await s.pay(path);
    await age(path, 65);
    await expire(path);
    await s.cron();
    expect(await s.stock(sku)).toEqual({ on_hand: 5, reserved: 0 });
  });

  it('lets a customer who paid at the last minute still report it', async () => {
    const { path, sku } = await buy();
    const { upi } = (await s.pay(path)).data;
    await age(path, 65);
    await expire(path);
    await s.cron();
    expect(await s.session(path)).toMatchObject({ state: 'open', upi: { status: 'unpaid', over: true } });
    expect((await claim(path, upi.attempt_id, '4123 4567 8903')).status).toBe(200);
    expect((await decide(upi.attempt_id, 'approve')).data.status).toBe('approved');
    expect(await s.stock(sku)).toEqual({ on_hand: 4, reserved: 0 });
  });

  it('rejects, tells the customer why, and lets them correct the number', async () => {
    const { path, sku, id } = await claimed('412345678904');
    expect((await decide(id, 'reject', { note: 'Nothing arrived <b>today</b>' })).status).toBe(200);
    expect(await s.stock(sku)).toEqual({ on_hand: 5, reserved: 0 });
    expect((await s.session(path)).upi).toMatchObject({ status: 'rejected', note: 'Nothing arrived <b>today</b>' });
    const email = s.gateways.emails.find((m) => m.subject === 'We could not find your payment')!;
    expect(email.html).toContain('Nothing arrived &lt;b&gt;today');
    expect((await decide(id, 'reject')).status).toBe(409);
    expect((await claims()).find((c) => c.id === id).status).toBe('rejected');

    expect((await claim(path, id, '412345678905')).status).toBe(200);
    expect((await claims()).find((c) => c.id === id)).toMatchObject({ status: 'waiting', utr: '412345678905', note: null });
    expect((await decide(id, 'approve')).data.status).toBe('approved');
  });

  it('does not let one payment pay for two orders', async () => {
    const first = await claimed('412345678906');
    const second = await claimed('412345678906');
    expect((await claims()).filter((c) => c.shared)).toHaveLength(2);
    await decide(first.id, 'approve');
    expect((await claims()).find((c) => c.id === second.id).used_by_order).toBe((await orderOf(first.path)).number);
    const refused = await decide(second.id, 'approve');
    expect(refused.status).toBe(409);
    expect((await s.session(second.path)).state).toBe('open');
    await decide(second.id, 'reject');
  });

  it('refuses numbers that are not a UPI reference, and payments of other checkouts', async () => {
    const { path } = await buy();
    const { upi } = (await s.pay(path)).data;
    for (const utr of ['', '12345', 'abcdefghijkl', '1234567890123']) expect((await claim(path, upi.attempt_id, utr)).status).toBe(400);
    const other = await buy();
    expect((await claim(other.path, upi.attempt_id, '412345678907')).status).toBe(409);
    expect(await claims()).not.toContainEqual(expect.objectContaining({ id: upi.attempt_id }));
  });

  it('says so when a checkout was paid twice', async () => {
    await s.connect('razorpay', RAZORPAY);
    const { path } = await buy();
    const razorpay = (await s.pay(path)).data.client.order_id;
    await s.connect('upi_qr', UPI);
    const { upi } = (await s.pay(path)).data;
    await claim(path, upi.attempt_id, '412345678908');
    s.gateways.pay(razorpay, 'captured');
    expect((await s.confirm(path)).data.status).toBe('paid');
    const before = (await s.orders()).length;
    expect((await decide(upi.attempt_id, 'approve')).data).toMatchObject({ status: 'duplicate', order: { number: (await orderOf(path)).number } });
    expect(await s.orders()).toHaveLength(before);
    expect(await claims()).not.toContainEqual(expect.objectContaining({ id: upi.attempt_id }));
  });

  it('is for staff who handle orders', async () => {
    expect((await s.shop('GET', '/v1/manual-payments')).status).toBe(403);
    expect((await s.call('GET', '/v1/manual-payments')).status).toBe(401);
    for (const [role, status] of [['orders', 200], ['manager', 200], ['catalog', 403]] as const) {
      const { data } = await s.admin('POST', '/v1/staff', { email: `${role}@shop.in`, name: role, role });
      const { token } = (await s.call('POST', '/v1/staff/join', { invite: data.invite, password: 'long enough password' })).data;
      expect((await s.call('GET', '/v1/manual-payments', undefined, token)).status).toBe(status);
      const decided = await s.call('POST', '/v1/manual-payments/none/approve', {}, token);
      expect(decided.status).toBe(status === 200 ? 404 : 403);
    }
  });
});
