import { GMAIL_SCRIPT } from '../src/lib/mailers';
import { existsSync, readdirSync } from 'node:fs';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Miniflare, Response as MfResponse } from 'miniflare';

// Runs the real worker, with the test addresses of the payment gateways replaced by
// small in-memory ones. Any other outbound request fails the test.

export const RAZORPAY = {
  key_id: 'rzp_test_abc123',
  key_secret: 'razorpay-secret',
  webhook_secret: 'razorpay-webhook-secret',
};
export const CASHFREE = { environment: 'test', app_id: 'TEST123', secret_key: 'cashfree-secret' };

export const PHONEPE = {
  environment: 'test',
  client_id: 'SHOP_TEST',
  client_version: '1',
  client_secret: 'phonepe-secret',
  webhook_username: 'kochitees',
  webhook_password: 'hookpass1234',
};
export const PAYTM = { environment: 'test', mid: 'KochiTees12345', merchant_key: 'abcd&1234#EFGH%z' };
export const UPI = { upi_id: 'kochi.tees@okicici', payee_name: 'Kochi Tees & Co' };

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');
/** Paytm's checksum, written from its library and apart from src/payments/paytm.ts. */
export const paytmSign = (text: string, key = PAYTM.merchant_key) => {
  const salt = randomBytes(3).toString('base64');
  const cipher = createCipheriv('aes-128-cbc', key, '@@@@&&&&####$$$$');
  return cipher.update(sha256(`${text}|${salt}`) + salt, 'utf8', 'base64') + cipher.final('base64');
};
const paytmVerify = (text: string, checksum: string) => {
  const decipher = createDecipheriv('aes-128-cbc', PAYTM.merchant_key, '@@@@&&&&####$$$$');
  const hash = decipher.update(checksum, 'base64', 'utf8') + decipher.final('utf8');
  return hash === sha256(`${text}|${hash.slice(-4)}`) + hash.slice(-4);
};

type Payment = { id: string; status: string; is_captured?: boolean };
type MockOrder = { id: string; amount: number; body: any; payments: Payment[] };

export class MockGateways {
  orders = new Map<string, MockOrder>();
  refunds: { gateway: string; payment: string; amount: number; reference: string }[] = [];
  captures: string[] = [];
  down = false;
  refundStatus: string | null = null;
  rejectRefunds = false;
  /** PhonePe access tokens handed out. The last one works. */
  tokens: string[] = [];
  gmail: { sent: any[]; answer: string; error?: string; page?: { status: number; html: string } } = { sent: [], answer: '' };
  emails: { to: string[]; subject: string; html: string; reply_to?: string }[] = [];
  /** Sent through Cloudflare, and what it answers instead when set. */
  cloudflare: any[] = [];
  emailError: { code: string; message: string } | null = null;
  /** Set to a list to take email through the other companies. */
  mail: { url: string; headers: Record<string, string>; body: string }[] | null = null;
  mailError: object | null = null;
  whatsapp: any[] = [];
  /** Requests to Shiprocket, and what it answers. */
  courier = { calls: [] as { path: string; body: any }[], refuseAwb: false, status: 42, logins: 0 };
  /** What the model of the design assistant answers, one after the other, and what it was asked. */
  model = { answers: [] as (string | object)[], calls: [] as { host: string; body: any }[], decisions: [] as any[], work: { exact: 0, part: 0, design: 1 } as Record<string, number> | null };
  /** What the theme store lists. Null when it cannot be reached. */
  themeStore: { theme: object; kind?: string; tier: string; price_cents: number; buy_url: string | null }[] | null = [];
  /** The newest list of updates. Null when it cannot be reached. */
  updates: object[] | null = null;
  /** The key that works there. */
  themeKey = 'fct_right';
  private n = 0;

  pay(orderId: string, status: string, id = `pay_${++this.n}`) {
    this.orders.get(orderId)!.payments.push({ id, status });
    return id;
  }

  handle = async (request: any): Promise<any> => {
    const url = new URL(request.url);
    const json = (body: unknown, status = 200) => MfResponse.json(body as any, { status });
    if (this.down) return json({ error: { description: 'down' }, message: 'down' }, 503);
    const text = request.method === 'POST' ? await request.text() : '';
    const form = request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded');
    const body = !text ? null : form ? Object.fromEntries(new URLSearchParams(text)) : JSON.parse(text);

    if (url.host === 'api.razorpay.com') {
      const auth = `Basic ${btoa(`${RAZORPAY.key_id}:${RAZORPAY.key_secret}`)}`;
      if (request.headers.get('authorization') !== auth) {
        return json({ error: { description: 'Authentication failed' } }, 401);
      }
      const path = url.pathname.split('/').slice(2);
      if (path[0] === 'orders' && request.method === 'POST') {
        const order = { id: `order_${++this.n}`, amount: body.amount, body, payments: [] };
        this.orders.set(order.id, order);
        return json({ id: order.id });
      }
      if (path[0] === 'orders' && path[2] === 'payments') {
        return json({ items: this.orders.get(path[1])!.payments });
      }
      if (path[0] === 'orders') return json({ items: [] });
      if (path[2] === 'capture') {
        this.captures.push(path[1]);
        for (const o of this.orders.values()) {
          for (const p of o.payments) if (p.id === path[1]) p.status = 'captured';
        }
        return json({ id: path[1] });
      }
      if (path[2] === 'refund') {
        if (this.rejectRefunds) return json({ error: { description: 'Not enough balance' } }, 400);
        const reference = request.headers.get('x-refund-idempotency');
        this.refunds.push({ gateway: 'razorpay', payment: path[1], amount: body.amount, reference });
        return json({ id: `rfnd_${++this.n}`, status: this.refundStatus ?? 'processed' });
      }
    }

    if (url.host === 'sandbox.cashfree.com') {
      if (
        request.headers.get('x-client-id') !== CASHFREE.app_id ||
        request.headers.get('x-client-secret') !== CASHFREE.secret_key
      ) {
        return json({ message: 'authentication Failed' }, 401);
      }
      const path = url.pathname.split('/').slice(2);
      if (request.method === 'POST' && path.length === 1) {
        this.orders.set(body.order_id, { id: body.order_id, amount: body.order_amount, body, payments: [] });
        return json({ order_id: body.order_id, payment_session_id: `session_${body.order_id}` });
      }
      if (path[2] === 'payments') {
        return json(
          this.orders.get(path[1])!.payments.map((p) => ({
            cf_payment_id: p.id,
            payment_status: p.status,
          }))
        );
      }
      if (path[2] === 'refunds') {
        const order = this.orders.get(path[1])!;
        this.refunds.push({
          gateway: 'cashfree',
          payment: order.id,
          amount: body.refund_amount,
          reference: body.refund_id,
        });
        return json({ cf_refund_id: ++this.n, refund_status: this.refundStatus ?? 'SUCCESS' });
      }
      return json({ message: 'order not found' }, 404);
    }

    if (url.host === 'api-preprod.phonepe.com') {
      const path = url.pathname.replace('/apis/pg-sandbox', '');
      if (path === '/v1/oauth/token') {
        if (body.client_id !== PHONEPE.client_id || body.client_secret !== PHONEPE.client_secret) {
          return json({ code: 'INVALID_CLIENT', message: 'Client is not valid' }, 401);
        }
        this.tokens.push(`token-${++this.n}`);
        return json({ access_token: this.tokens.at(-1), expires_at: Math.floor(Date.now() / 1000) + 3600 });
      }
      if (request.headers.get('authorization') !== `O-Bearer ${this.tokens.at(-1)}`) return json({ code: 'UNAUTHORIZED' }, 401);
      if (path === '/checkout/v2/pay') {
        this.orders.set(body.merchantOrderId, { id: body.merchantOrderId, amount: body.amount, body, payments: [] });
        return json({ orderId: `OMO${++this.n}`, state: 'PENDING', redirectUrl: `https://mercury.example/${body.merchantOrderId}` });
      }
      if (path === '/payments/v2/refund') {
        if (this.rejectRefunds) return json({ message: 'Refund not allowed' }, 400);
        const { merchantRefundId: reference, originalMerchantOrderId: payment, amount } = body;
        this.refunds.push({ gateway: 'phonepe', payment, amount, reference });
        return json({ refundId: `OMR${++this.n}`, amount, state: this.refundStatus ?? 'PENDING' });
      }
      if (path.startsWith('/payments/v2/refund/')) {
        const known = this.refunds.some((r) => r.reference === path.split('/')[4]);
        return known ? json({ state: this.refundStatus ?? 'PENDING' }) : json({ code: 'REFUND_NOT_FOUND' }, 404);
      }
      if (path.startsWith('/checkout/v2/order/')) {
        const payments = this.orders.get(path.split('/')[4])!.payments;
        const state = payments.find((p) => p.status !== 'PENDING')?.status ?? 'PENDING';
        return json({ state, paymentDetails: payments.map((p) => ({ transactionId: p.id, state: p.status })) });
      }
      throw new Error(`Unexpected PhonePe request ${path}`);
    }

    if (url.host === 'securestage.paytmpayments.com') {
      const answer = (resultCode: string, resultStatus: string, resultMsg: string, more = {}) =>
        json({ head: {}, body: { resultInfo: { resultCode, resultStatus, resultMsg }, ...more } });
      // The signature is over the text of the body as it was sent.
      const signed = text.slice('{"body":'.length, text.lastIndexOf(',"head":'));
      if (body.body.mid !== PAYTM.mid) return answer('335', 'TXN_FAILURE', 'Mid is invalid');
      let good = false;
      try {
        good = paytmVerify(signed, body.head.signature);
      } catch {}
      if (!good) return answer('330', 'TXN_FAILURE', 'Checksum provided is invalid');
      const { orderId, refId, txnId, refundAmount } = body.body;
      const order = this.orders.get(orderId);
      if (url.pathname === '/theia/api/v1/initiateTransaction') {
        if (url.searchParams.get('orderId') !== orderId) return answer('1001', 'F', 'Request parameters are not valid');
        this.orders.set(orderId, { id: orderId, amount: Number(body.body.txnAmount.value), body: body.body, payments: [] });
        return answer('0000', 'S', 'Success', { txnToken: `txn-${orderId}` });
      }
      if (url.pathname === '/v3/order/status') {
        const last = order?.payments.at(-1);
        if (!last) return answer('331', 'NO_RECORD_FOUND', 'No record found');
        return answer(last.status === 'TXN_SUCCESS' ? '01' : '227', last.status, last.status, { txnId: last.id });
      }
      if (url.pathname === '/refund/apply') {
        if (this.rejectRefunds) return answer('600', 'TXN_FAILURE', 'Invalid refund request');
        if (this.refunds.some((r) => r.reference === refId)) return answer('617', 'TXN_FAILURE', 'Refund already raised');
        this.refunds.push({ gateway: 'paytm', payment: txnId, amount: refundAmount, reference: refId });
        return answer('601', 'PENDING', 'Refund request was raised', { refundId: `PTR${++this.n}` });
      }
      if (url.pathname === '/v2/refund/status') {
        if (!this.refunds.some((r) => r.reference === refId)) return answer('631', 'TXN_FAILURE', 'Record not found');
        return answer('10', this.refundStatus ?? 'PENDING', 'Refund', { refundId: 'PTR' });
      }
    }

    if (url.host === 'api.anthropic.com') {
      if (request.headers.get('x-api-key') !== 'sk-test-model-key' || !request.headers.get('anthropic-version')) return json({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }, 401);
      if (request.method === 'GET') return json({ id: url.pathname.split('/').pop() });
      this.model.calls.push({ host: url.host, body });
      const next = this.model.answers.shift();
      if (next === undefined) return json({ stop_reason: 'refusal', content: [] });
      return json({ stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: typeof next === 'string' ? next : JSON.stringify(next) }] });
    }

    if (['openrouter.ai', 'api.openai.com', 'api.typesafe.ai'].includes(url.host)) {
      if (request.headers.get('authorization') !== 'Bearer sk-test-model-key') return json({ error: { code: 401, message: 'No auth' } }, 401);
      if (request.method === 'GET') return json({ data: {} });
      if (/\/(decisions|systemone)$/.test(url.pathname)) {
        this.model.decisions.push({ ...body, host: url.host });
        return this.model.work === null ? json({ error: { code: 503, message: 'Down' } }, 503) : json({ answers: { work: { type: 'choice', probabilities: this.model.work } } });
      }
      this.model.calls.push({ host: url.host, body });
      const next = this.model.answers.shift();
      if (next === undefined) return json({ error: { code: 402, message: 'Insufficient credits' } }, 402);
      return json({ choices: [{ finish_reason: 'stop', message: { content: typeof next === 'string' ? next : JSON.stringify(next) } }] });
    }

    if (url.host === 'graph.facebook.com') {
      if (request.headers.get('authorization') !== 'Bearer whatsapp-access-token') {
        return json({ error: { code: 190, message: 'Invalid OAuth access token' } }, 401);
      }
      this.whatsapp.push(body);
      return json({ messages: [{ id: `wamid.${++this.n}` }] });
    }

    if (url.host === 'apiv2.shiprocket.in') {
      const path = url.pathname.replace('/v1/external', '');
      if (path === '/auth/login') {
        this.courier.logins++;
        return body.password === 'ship-pass' ? json({ token: 'ship-token' }) : json({ message: 'Wrong' }, 400);
      }
      if (request.headers.get('authorization') !== 'Bearer ship-token') return json({ message: 'Token' }, 401);
      this.courier.calls.push({ path: path + url.search, body });
      if (path === '/settings/company/pickup') {
        return json({ data: { shipping_address: [{ pickup_location: 'Shop', pin_code: 682001 }] } });
      }
      if (path === '/courier/serviceability/') {
        return json({
          status: 200,
          data: {
            available_courier_companies: [
              { courier_company_id: 2, courier_name: 'Fast', rate: 120.5, estimated_delivery_days: '2' },
              { courier_company_id: 1, courier_name: 'Cheap', rate: 60, estimated_delivery_days: '5' },
            ],
          },
        });
      }
      if (path === '/orders/create/adhoc') return json({ order_id: 700 + ++this.n, shipment_id: 900 + this.n });
      if (path === '/courier/assign/awb') {
        return this.courier.refuseAwb
          ? json({ awb_assign_status: 0, response: { data: { awb_assign_error: 'Please recharge your wallet' } } })
          : json({ awb_assign_status: 1, response: { data: { awb_code: `AWB${++this.n}`, courier_name: 'Cheap' } } });
      }
      if (path === '/courier/generate/pickup') return json({ pickup_status: 1 });
      if (path === '/courier/generate/label') return json({ label_created: 1, label_url: 'https://labels.example.com/1.pdf' });
      if (path === '/orders/cancel') return new MfResponse(null, { status: 204 });
      if (path.startsWith('/courier/track/awb/')) {
        return json({ tracking_data: { shipment_status: this.courier.status } });
      }
    }

    // The script that owners paste into Google, with its two services. The answer comes after a redirect.
    if (url.host === 'script.google.com') {
      if (this.gmail.page) return new MfResponse(this.gmail.page.html, { status: this.gmail.page.status, headers: { 'Content-Type': 'text/html' } });
      const MailApp = {
        sendEmail: (message: any) => {
          if (this.gmail.error) throw new Error(this.gmail.error);
          this.gmail.sent.push(message);
        },
      };
      const ContentService = { MimeType: { JSON: 'json' }, createTextOutput: (text: string) => ({ text, setMimeType: () => ({ text }) }) };
      const doPost = new Function('MailApp', 'ContentService', `${GMAIL_SCRIPT}; return doPost;`)(MailApp, ContentService);
      this.gmail.answer = doPost({ postData: { contents: text } }).text;
      return new MfResponse(null, { status: 302, headers: { Location: 'https://script.googleusercontent.com/macros/echo?user_content_key=x' } });
    }
    if (url.host === 'script.googleusercontent.com') {
      if (request.method !== 'GET') return new MfResponse(null, { status: 405 });
      return new MfResponse(this.gmail.answer, { headers: { 'Content-Type': 'application/json' } });
    }

    if (url.host === 'email.test') {
      if (this.emailError) return json(this.emailError, 400);
      this.cloudflare.push(body);
      return json({ messageId: `m_${++this.n}` });
    }

    if (url.host === 'api.resend.com') {
      if (request.headers.get('authorization') !== 'Bearer re_test') {
        return json({ message: 'API key is invalid' }, 401);
      }
      this.emails.push(body);
      return json({ id: `email_${++this.n}` });
    }

    if (this.mail) {
      this.mail.push({ url: request.url, headers: Object.fromEntries(request.headers), body: text });
      return this.mailError ? json(this.mailError, 400) : new MfResponse(null, { status: 202 });
    }

    if (url.host === 'freecommerce.in') {
      if (url.pathname === '/updates.json') return this.updates ? json({ version: 1, updates: this.updates }) : json({}, 503);
      if (!this.themeStore) return json({}, 503);
      if (request.method === 'POST') return json({}, body.key === this.themeKey ? 200 : 403);
      if (url.pathname === '/theme-store.json') return json({ version: 1, themes: this.themeStore });
    }
    throw new Error(`Unexpected outbound request: ${request.method} ${request.url}`);
  };
}

let bundle: Promise<string> | undefined;
const buildWorker = () =>
  (bundle ??= build({
    entryPoints: [fileURLToPath(new URL('../src/index.ts', import.meta.url))],
    bundle: true,
    format: 'esm',
    write: false,
    external: ['cloudflare:*'],
    logLevel: 'error',
  }).then((r) => r.outputFiles[0].text));

/** The API with the storefront, checkout and dashboard, as "npm run build" leaves it. */
function builtWorker() {
  const dist = fileURLToPath(new URL('../dist/', import.meta.url));
  if (!existsSync(`${dist}server/index.js`)) throw new Error('Run "npm run build" first');
  const files = readdirSync(`${dist}server`, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.js'));
  // The first one is the entry.
  const modules = ['index.js', ...files.filter((f) => f !== 'index.js')];
  return {
    modulesRoot: `${dist}server`,
    modules: modules.map((path) => ({ type: 'ESModule', path: `${dist}server/${path}` })),
    assets: { directory: `${dist}client`, binding: 'ASSETS', routerConfig: { has_user_worker: true } },
  };
}

/** Stands in for Cloudflare Email Service. A wrapped binding keeps the code of an error, as the real one does. */
export const emailWorker = (handle: unknown) => ({
  name: 'email',
  modules: true,
  serviceBindings: { OUT: handle },
  script: `export default (env) => ({
    async send(message) {
      const res = await env.OUT.fetch('https://email.test/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(message) });
      const data = await res.json();
      if (!res.ok) throw Object.assign(new Error(data.message), { code: data.code });
      return data;
    },
  })`,
});

export const SETUP_CODE = 'a-long-setup-code-1';
export const ORIGIN = 'https://store.example.com';

export async function createStore(options: { port?: number; persist?: string; vars?: Record<string, string>; fresh?: boolean; noEmail?: boolean; pages?: boolean } = {}) {
  const gateways = new MockGateways();
  const store_worker = {
    name: 'store',
    ...(options.pages ? builtWorker() : { modules: true, script: await buildWorker() }),
    compatibilityDate: '2025-12-01',
    compatibilityFlags: ['nodejs_compat'],
    r2Buckets: ['IMAGES'],
    bindings: { SETUP_CODE, ...options.vars },
    durableObjects: { MERCHANT: { className: 'MerchantDO', useSQLite: true } },
    outboundService: gateways.handle,
    ...(options.noEmail ? {} : { wrappedBindings: { EMAIL: 'email' } }),
  };
  const mf = new Miniflare({
    workers: [store_worker, emailWorker(gateways.handle)],
    ...(options.port ? { port: options.port } : {}),
    ...(options.persist ? { durableObjectsPersist: options.persist } : {}),
  } as any);

  let ip = 0;
  async function call(method: string, path: string, body?: unknown, key?: string) {
    const res = await mf.dispatchFetch(`${ORIGIN}${path}`, {
      method,
      redirect: 'manual',
      headers: {
        'Content-Type': 'application/json',
        // Rate limits are per address, and tests share one worker.
        'CF-Connecting-IP': `10.0.0.${++ip}`,
        ...(key && { Authorization: `Bearer ${key}` }),
      },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const text = await res.text();
    let data: any = text;
    try {
      data = JSON.parse(text);
    } catch {}
    return { status: res.status, data, headers: res.headers };
  }

  const hash = (key: string) => createHash('sha256').update(key).digest('hex');
  if (!options.fresh) await call('POST', '/v1/setup/init', {
    setup_code: SETUP_CODE,
    keys: (['pk_test', 'sk_test'] as const).map((key) => ({
      id: crypto.randomUUID(),
      key_hash: hash(key),
      key_prefix: key.slice(0, 3),
      role: key === 'pk_test' ? 'public' : 'admin',
    })),
  });

  const admin = (method: string, path: string, body?: unknown) => call(method, path, body, 'sk_test');
  const shop = (method: string, path: string, body?: unknown) => call(method, path, body, 'pk_test');

  const ns: any = await mf.getDurableObjectNamespace('MERCHANT');
  const db = ns.get(ns.idFromName('default'));

  const store = {
    mf,
    gateways,
    call,
    admin,
    shop,
    sql: (sql: string, params: unknown[] = []): Promise<any[]> => db.query(sql, params),
    cron: async () => (await mf.getWorker()).scheduled({ cron: '*/15 * * * *' } as any),
    connect: (id: string, credentials: object) =>
      admin('PUT', `/v1/payments/gateways/${id}`, { credentials }),

    async addProduct(sku: string, price: number, stock: number, title = sku) {
      const { data } = await admin('POST', '/v1/products', { title });
      await admin('POST', `/v1/products/${data.id}/variants`, {
        sku,
        title,
        price_cents: price,
        weight_g: 100,
      });
      await admin('POST', `/v1/inventory/${sku}/adjust`, { delta: stock, reason: 'restock' });
    },
    async stock(sku: string) {
      const [row] = await db.query(`SELECT on_hand, reserved FROM inventory WHERE sku = ?`, [sku]);
      return { on_hand: row.on_hand, reserved: row.reserved };
    },
    async startCheckout(sku: string, qty = 1, options: { code?: string; shipping?: boolean } = {}) {
      const cart = (await shop('POST', '/v1/carts', { customer_email: 'asha@example.com' })).data;
      await shop('POST', `/v1/carts/${cart.id}/items`, { items: [{ sku, qty }] });
      if (options.code) {
        await shop('POST', `/v1/carts/${cart.id}/apply-discount`, { code: options.code });
      }
      const result = await shop('POST', `/v1/carts/${cart.id}/checkout`, {
        success_url: 'https://shop.example.com/success',
        cancel_url: 'https://shop.example.com/cart',
        collect_shipping: options.shipping ?? true,
      });
      return { ...result, path: result.data.checkout_url?.replace(ORIGIN, '') as string };
    },
    /** What the checkout page shows. */
    session: async (path: string) => (await call('GET', `${path}/session`)).data,
    pay: (path: string, changes: object = {}) => call('POST', `${path}/pay`, { ...BUYER, ...changes }),
    confirm: (path: string, body: object = {}) => call('POST', `${path}/confirm`, body),

    webhook(gateway: 'razorpay' | 'cashfree', payload: object, options: { id?: string; secret?: string } = {}) {
      const body = JSON.stringify(payload);
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (gateway === 'razorpay') {
        const secret = options.secret ?? RAZORPAY.webhook_secret;
        headers['x-razorpay-signature'] = createHmac('sha256', secret).update(body).digest('hex');
        headers['x-razorpay-event-id'] = options.id ?? crypto.randomUUID();
      } else {
        const secret = options.secret ?? CASHFREE.secret_key;
        const timestamp = String(Date.now());
        headers['x-webhook-timestamp'] = timestamp;
        headers['x-webhook-signature'] = createHmac('sha256', secret).update(timestamp + body).digest('base64');
        headers['x-idempotency-key'] = options.id ?? crypto.randomUUID();
      }
      return mf.dispatchFetch(`${ORIGIN}/v1/webhooks/payments/${gateway}`, { method: 'POST', headers, body });
    },
    orders: async () => (await admin('GET', '/v1/orders')).data.items as any[],
    close: () => mf.dispose(),
  };
  return store;
}

export type Store = Awaited<ReturnType<typeof createStore>>;

export const BUYER = {
  name: 'Asha Menon',
  phone: '+91 98765 43210',
  shipping_rate_id: 'standard',
  address: {
    line1: '12 MG Road',
    city: 'Kochi',
    state: 'Kerala',
    postal_code: '682016',
  },
};

export const capturedEvent = (orderId: string) => ({
  event: 'payment.captured',
  payload: { payment: { entity: { id: 'pay_x', order_id: orderId, status: 'captured' } } },
});
