import { GatewayError, type Credentials, type PaymentGateway, type RefundStatus } from './types';
import { gatewayRequest, hmacBase64, safeEqual } from './util';

// Docs: https://www.cashfree.com/docs/api-reference/payments/overview

const API_VERSION = '2026-01-01';

type CashfreeRefund = { cf_refund_id: string | number; refund_status: string };

function call<T>(credentials: Credentials, path: string, init: RequestInit = {}): Promise<T> {
  const host = credentials.environment === 'live' ? 'api.cashfree.com' : 'sandbox.cashfree.com';
  return gatewayRequest<T>(
    'Cashfree',
    `https://${host}/pg${path}`,
    {
      ...init,
      headers: {
        'x-api-version': API_VERSION,
        'x-client-id': credentials.app_id,
        'x-client-secret': credentials.secret_key,
        'Content-Type': 'application/json',
        ...init.headers,
      },
    },
    (body) => body?.message
  );
}

function refundStatus(status: string): RefundStatus {
  if (status === 'SUCCESS') return 'succeeded';
  return ['CANCELLED', 'REJECTED', 'FAILED'].includes(status) ? 'failed' : 'pending';
}

export const cashfree: PaymentGateway = {
  id: 'cashfree',
  name: 'Cashfree Payments',
  description: 'UPI, cards, netbanking, wallets, EMI and pay later in a popup on your checkout page.',
  docsUrl: 'https://www.cashfree.com/docs/payments/online/web/redirect',

  fields: [
    {
      key: 'environment',
      label: 'Environment',
      help: 'Must match the keys. Test keys only work in the test environment.',
      options: [
        { value: 'test', label: 'Test (sandbox)' },
        { value: 'live', label: 'Live (production)' },
      ],
      secret: false,
    },
    {
      key: 'app_id',
      label: 'App ID',
      help: 'Also called the client ID.',
      pattern: '\\S+',
      secret: false,
    },
    {
      key: 'secret_key',
      label: 'Secret key',
      help: 'Also called the client secret. Webhooks are signed with this key, so there is no separate webhook secret.',
      pattern: '\\S+',
      secret: true,
    },
  ],

  setupSteps: [
    {
      title: 'Create a Cashfree account',
      text: 'The test environment works right away. Live mode needs KYC approval.',
      url: 'https://merchant.cashfree.com/merchants/signup',
    },
    {
      title: 'Generate API keys',
      text: 'Choose Test or Production in the dashboard, then open Payment Gateway > Developers > API Keys and generate a key.',
      url: 'https://merchant.cashfree.com/auth/login',
    },
    {
      title: 'Paste the keys here',
      text: 'Pick the matching environment and save. Your keys are checked with Cashfree before they are stored.',
    },
    {
      title: 'Before going live, whitelist your domain',
      text: 'Cashfree only opens its live checkout on approved domains. Go to Developers > Whitelisting and add the domain of this API, because that is where the checkout page is served.',
      url: 'https://www.cashfree.com/docs/payments/online/go-live/whitelist',
    },
  ],

  webhook: {
    required: false,
    events: ['success payment', 'failed payment', 'refund'],
    steps: [
      {
        title: 'Payments need no setup',
        text: 'On an https address, the store sends Cashfree this webhook URL with every order.',
      },
      {
        title: 'Add it for refund updates',
        text: 'Go to Payment Gateway > Developers, choose Add Webhook Endpoint, paste the URL shown here, pick the latest version and select the events listed.',
        url: 'https://merchant.cashfree.com/auth/login',
      },
    ],
  },

  mode: (credentials) => (credentials.environment === 'live' ? 'live' : 'test'),

  async verifyCredentials(credentials) {
    try {
      // There is no "who am I" endpoint. Good keys get "order not found" here.
      await call(credentials, '/orders/merchant-credential-check');
    } catch (err) {
      if (!(err instanceof GatewayError && err.status === 404)) throw err;
    }
  },

  async createPayment(credentials, input) {
    // Cashfree only accepts https callback URLs.
    const https = (url: string) => (url.startsWith('https://') ? url : undefined);

    const order = await call<{ order_id: string; payment_session_id: string }>(
      credentials,
      '/orders',
      {
        method: 'POST',
        headers: { 'x-idempotency-key': input.reference },
        body: JSON.stringify({
          order_id: input.reference,
          order_amount: input.amount / 100,
          order_currency: input.currency,
          order_expiry_time: input.expiresAt,
          customer_details: {
            customer_id: input.customer.phone,
            customer_name: input.customer.name,
            customer_email: input.customer.email,
            customer_phone: input.customer.phone,
          },
          order_meta: {
            return_url: https(input.returnUrl),
            notify_url: https(input.webhookUrl),
          },
        }),
      }
    );

    return {
      gatewayOrderId: order.order_id,
      client: {
        mode: credentials.environment === 'live' ? 'production' : 'sandbox',
        paymentSessionId: order.payment_session_id,
      },
    };
  },

  async fetchPayment(credentials, order) {
    const payments = await call<
      { cf_payment_id: string | number; payment_status: string; is_captured?: boolean }[]
    >(credentials, `/orders/${encodeURIComponent(order.gatewayOrderId)}/payments`);

    const paid = payments.find((p) => p.payment_status === 'SUCCESS' && p.is_captured !== false);
    if (paid) return { status: 'paid', paymentId: String(paid.cf_payment_id) };

    const pending = payments.some((p) => ['PENDING', 'SUCCESS'].includes(p.payment_status));
    return { status: pending ? 'pending' : 'unpaid' };
  },

  async refund(credentials, input) {
    const path = `/orders/${encodeURIComponent(input.gatewayOrderId)}/refunds`;
    let refund: CashfreeRefund;
    try {
      refund = await call<CashfreeRefund>(credentials, path, {
        method: 'POST',
        headers: { 'x-idempotency-key': input.reference },
        body: JSON.stringify({ refund_id: input.reference, refund_amount: input.amount / 100 }),
      });
    } catch (err) {
      // 409: this refund_id was already accepted on an earlier try.
      if (!(err instanceof GatewayError && err.status === 409)) throw err;
      refund = await call<CashfreeRefund>(credentials, `${path}/${input.reference}`);
    }
    return {
      gatewayRefundId: String(refund.cf_refund_id),
      status: refundStatus(refund.refund_status),
    };
  },

  async parseWebhook(credentials, headers, rawBody) {
    const signature = headers.get('x-webhook-signature');
    const timestamp = headers.get('x-webhook-timestamp');
    if (!signature || !timestamp) return null;
    const expected = await hmacBase64(credentials.secret_key, timestamp + rawBody);
    if (!safeEqual(signature, expected)) return null;

    const body = JSON.parse(rawBody);
    const refund = body.data?.refund;

    return {
      eventId: headers.get('x-idempotency-key'),
      type: String(body.type),
      gatewayOrderId: refund ? undefined : (body.data?.order?.order_id ?? undefined),
      refund: refund?.refund_id
        ? { reference: String(refund.refund_id), status: refundStatus(refund.refund_status) }
        : undefined,
    };
  },

  browser: {
    scriptUrl: 'https://sdk.cashfree.com/js/v3/cashfree.js',
    launch: `async (client) => {
      const result = await Cashfree({ mode: client.mode }).checkout({
        paymentSessionId: client.paymentSessionId,
        redirectTarget: '_modal',
      });
      // In-app browsers cannot show the popup. The page is about to be redirected.
      if (result.redirect) return new Promise(() => {});
      return result.error ? null : {};
    }`,
  },
};
