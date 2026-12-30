import { GatewayError, type Credentials, type PaymentGateway, type RefundStatus } from './types';
import { gatewayRequest, safeEqual, sha256Hex } from './util';

// Docs: https://developer.phonepe.com/payment-gateway/website-integration/standard-checkout

const HOSTS = {
  test: {
    token: 'https://api-preprod.phonepe.com/apis/pg-sandbox/v1/oauth/token',
    api: 'https://api-preprod.phonepe.com/apis/pg-sandbox',
  },
  live: {
    token: 'https://api.phonepe.com/apis/identity-manager/v1/oauth/token',
    api: 'https://api.phonepe.com/apis/pg',
  },
};
const hosts = (credentials: Credentials) => HOSTS[credentials.environment === 'live' ? 'live' : 'test'];
const errorMessage = (body: any) => body?.message || body?.code;

/** Tokens last about an hour. Kept in memory only, so a new Worker simply asks for its own. */
const tokens = new Map<string, { value: string; expiresAt: number }>();
const tokenKey = (c: Credentials) => [c.environment, c.client_id, c.client_version, c.client_secret].join('\n');

async function newToken(credentials: Credentials): Promise<string> {
  const token = await gatewayRequest<{ access_token: string; expires_at: number }>(
    'PhonePe',
    hosts(credentials).token,
    {
      method: 'POST',
      body: new URLSearchParams({
        client_id: credentials.client_id,
        client_version: credentials.client_version,
        client_secret: credentials.client_secret,
        grant_type: 'client_credentials',
      }),
    },
    errorMessage
  );
  if (!token.access_token) throw new GatewayError('PhonePe did not accept the keys', 401);
  if (tokens.size > 500) tokens.clear();
  tokens.set(tokenKey(credentials), { value: token.access_token, expiresAt: token.expires_at * 1000 });
  return token.access_token;
}

async function call<T>(credentials: Credentials, path: string, body?: object): Promise<T> {
  const send = (token: string) =>
    gatewayRequest<T>(
      'PhonePe',
      hosts(credentials).api + path,
      {
        method: body ? 'POST' : 'GET',
        headers: { Authorization: `O-Bearer ${token}`, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
      },
      errorMessage
    );
  const saved = tokens.get(tokenKey(credentials));
  if (!saved || saved.expiresAt < Date.now() + 60_000) return send(await newToken(credentials));
  try {
    return await send(saved.value);
  } catch (err) {
    if (!(err instanceof GatewayError && err.status === 401)) throw err;
    return send(await newToken(credentials));
  }
}

function refundStatus(state: string): RefundStatus {
  if (state === 'COMPLETED') return 'succeeded';
  return state === 'FAILED' ? 'failed' : 'pending';
}

type Refund = { refundId?: string; state: string };
const findRefund = (credentials: Credentials, reference: string) =>
  call<Refund>(credentials, `/payments/v2/refund/${encodeURIComponent(reference)}/status`);

export const phonepe: PaymentGateway = {
  id: 'phonepe',
  name: 'PhonePe',
  description: 'UPI, cards and netbanking on a PhonePe page. Customers come back to your store after paying.',
  docsUrl: 'https://developer.phonepe.com/payment-gateway/website-integration/standard-checkout',

  fields: [
    {
      key: 'environment',
      label: 'Environment',
      help: 'Must match the keys. PhonePe gives you separate keys for test mode.',
      options: [
        { value: 'test', label: 'Test (sandbox)' },
        { value: 'live', label: 'Live (production)' },
      ],
      secret: false,
    },
    { key: 'client_id', label: 'Client ID', help: 'Shown with your API keys.', pattern: '\\S+', secret: false },
    {
      key: 'client_version',
      label: 'Client version',
      help: 'A number shown with your API keys. It is usually 1.',
      placeholder: '1',
      pattern: '\\d{1,6}',
      secret: false,
    },
    { key: 'client_secret', label: 'Client secret', help: 'Shown with your API keys.', pattern: '\\S+', secret: true },
    {
      key: 'webhook_username',
      label: 'Webhook username',
      help: 'You choose it. Enter the same one in PhonePe when you add the webhook.',
      placeholder: 'mystore',
      pattern: '[^\\s:]{5,20}',
      secret: false,
    },
    {
      key: 'webhook_password',
      label: 'Webhook password',
      help: 'Enter this same value in PhonePe when you add the webhook. Letters and numbers only.',
      pattern: '[A-Za-z0-9]{8,20}',
      secret: true,
      generate: 16,
    },
  ],

  setupSteps: [
    {
      title: 'Create a PhonePe Business account',
      text: 'Sign up for the payment gateway. Live payments need KYC approval.',
      url: 'https://business.phonepe.com',
    },
    {
      title: 'Copy your API keys',
      text: 'Turn Test Mode on or off in the dashboard, then open Developer Settings > API Keys. Copy the client ID, client version and client secret.',
      url: 'https://business.phonepe.com',
    },
    {
      title: 'Paste the keys here',
      text: 'Pick the matching environment, choose a webhook username and password, and save. Your keys are checked with PhonePe before they are stored.',
    },
  ],

  webhook: {
    required: true,
    events: ['checkout.order.completed', 'checkout.order.failed', 'pg.refund.completed', 'pg.refund.failed'],
    steps: [
      {
        title: 'Add the webhook',
        text: 'In the same mode as your keys, open Developer Settings > Webhook and create one. Paste the URL shown here, and the username and password you saved above.',
        url: 'https://business.phonepe.com',
      },
      { title: 'Select the events', text: 'Choose every event listed here, then save.' },
    ],
  },

  mode: (credentials) => (credentials.environment === 'live' ? 'live' : 'test'),

  async verifyCredentials(credentials) {
    await newToken(credentials);
  },

  async createPayment(credentials, input) {
    // PhonePe allows 5 minutes to 1 hour.
    const seconds = Math.floor((Date.parse(input.expiresAt) - Date.now()) / 1000);
    const expireAfter = Math.min(Math.max(seconds, 300), 3600);
    const order = await call<{ redirectUrl: string }>(credentials, '/checkout/v2/pay', {
      merchantOrderId: input.reference,
      amount: input.amount,
      expireAfter,
      paymentFlow: { type: 'PG_CHECKOUT', merchantUrls: { redirectUrl: input.returnUrl } },
    });
    return {
      gatewayOrderId: input.reference,
      client: { url: order.redirectUrl },
      expiresAt: new Date(Date.now() + expireAfter * 1000).toISOString(),
    };
  },

  async fetchPayment(credentials, order) {
    const { state, paymentDetails = [] } = await call<{
      state: string;
      paymentDetails?: { transactionId: string; state: string }[];
    }>(credentials, `/checkout/v2/order/${encodeURIComponent(order.gatewayOrderId)}/status?details=false`);
    if (state === 'COMPLETED') {
      const paid = paymentDetails.find((p) => p.state === 'COMPLETED') ?? paymentDetails[0];
      return { status: 'paid', paymentId: paid?.transactionId ?? order.gatewayOrderId };
    }
    if (state === 'FAILED') return { status: 'unpaid', closed: true };
    // An order is also "pending" while nobody has tried to pay it.
    return { status: paymentDetails.some((p) => p.state === 'PENDING') ? 'pending' : 'unpaid' };
  },

  async refund(credentials, input) {
    let refund: Refund;
    try {
      refund = await call<Refund>(credentials, '/payments/v2/refund', {
        merchantRefundId: input.reference,
        originalMerchantOrderId: input.gatewayOrderId,
        amount: input.amount,
      });
    } catch (err) {
      if (!(err instanceof GatewayError && err.rejected)) throw err;
      // An earlier try with this reference may have been accepted.
      refund = await findRefund(credentials, input.reference).catch(() => {
        throw err;
      });
    }
    return { gatewayRefundId: refund.refundId ?? input.reference, status: refundStatus(refund.state) };
  },

  async fetchRefund(credentials, { reference }) {
    return refundStatus((await findRefund(credentials, reference)).state);
  },

  async parseWebhook(credentials, headers, rawBody) {
    const expected = await sha256Hex(`${credentials.webhook_username}:${credentials.webhook_password}`);
    const given = (headers.get('authorization') ?? '').replace(/^SHA256[\s(]*|\)$/gi, '').trim().toLowerCase();
    if (!safeEqual(given, expected)) return null;

    const { event, type, payload } = JSON.parse(rawBody);
    const name = String(event ?? type);
    const reference = payload?.merchantRefundId;
    if (!name.startsWith('pg.refund')) {
      return { eventId: null, type: name, gatewayOrderId: payload?.merchantOrderId ?? undefined };
    }
    // The header proves who is calling, but not that the message is unchanged. So ask.
    const status = reference
      ? await phonepe.fetchRefund!(credentials, { reference, gatewayOrderId: '' }).catch((err) => {
          // Refunds made in PhonePe's dashboard are not ours.
          if (err instanceof GatewayError && err.rejected) return null;
          throw err;
        })
      : null;
    return { eventId: null, type: name, refund: status ? { reference: String(reference), status } : undefined };
  },

  browser: {
    // Never resolves, because the page is on its way to PhonePe.
    launch: `(client) => {
      location.assign(client.url);
      return new Promise(() => {});
    }`,
  },
};
