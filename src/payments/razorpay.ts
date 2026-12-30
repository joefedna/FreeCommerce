import { GatewayError, type Credentials, type PaymentGateway, type RefundStatus } from './types';
import { gatewayRequest, hmacHex, safeEqual } from './util';

// Docs: https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/

type RazorpayPayment = { id: string; status: string };

function call<T>(credentials: Credentials, path: string, init: RequestInit = {}): Promise<T> {
  return gatewayRequest<T>(
    'Razorpay',
    `https://api.razorpay.com/v1${path}`,
    {
      ...init,
      headers: {
        Authorization: `Basic ${btoa(`${credentials.key_id}:${credentials.key_secret}`)}`,
        'Content-Type': 'application/json',
        ...init.headers,
      },
    },
    (body) => body?.error?.description
  );
}

function refundStatus(status: string): RefundStatus {
  if (status === 'processed') return 'succeeded';
  return status === 'failed' ? 'failed' : 'pending';
}

export const razorpay: PaymentGateway = {
  id: 'razorpay',
  name: 'Razorpay',
  description: 'UPI, cards, netbanking, wallets and EMI in a popup on your checkout page.',
  docsUrl: 'https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/',

  fields: [
    {
      key: 'key_id',
      label: 'Key ID',
      help: 'Starts with rzp_test_ or rzp_live_. The prefix decides whether you are in test or live mode.',
      placeholder: 'rzp_test_...',
      pattern: 'rzp_(test|live)_[A-Za-z0-9]+',
      secret: false,
    },
    {
      key: 'key_secret',
      label: 'Key secret',
      help: 'Shown once, when you generate the key.',
      secret: true,
    },
    {
      key: 'webhook_secret',
      label: 'Webhook secret',
      help: 'Paste this same value into Razorpay when you add the webhook. It is not your key secret.',
      pattern: '\\S{8,}',
      secret: true,
      generate: 48,
    },
  ],

  setupSteps: [
    {
      title: 'Create a Razorpay account',
      text: 'Test mode works right away. Live mode needs KYC approval and your website added under business website details.',
      url: 'https://dashboard.razorpay.com/signup',
    },
    {
      title: 'Generate API keys',
      text: 'Choose Test or Live mode in the dashboard, then open Account & Settings > API Keys and generate a key.',
      url: 'https://dashboard.razorpay.com/app/website-app-settings/api-keys',
    },
    {
      title: 'Paste the keys here',
      text: 'Generate a webhook secret in the form, copy it, then save. Your keys are checked with Razorpay before they are stored.',
    },
  ],

  webhook: {
    required: true,
    events: ['payment.captured', 'order.paid', 'refund.processed', 'refund.failed'],
    steps: [
      {
        title: 'Open webhooks',
        text: 'In the same mode as your keys, go to Account & Settings > Webhooks and choose Add New Webhook.',
        url: 'https://dashboard.razorpay.com/app/website-app-settings/webhooks',
      },
      {
        title: 'Enter the URL and secret',
        text: 'Paste the webhook URL shown here, and the webhook secret you saved above. Test and live mode each need their own webhook.',
      },
      {
        title: 'Select the events',
        text: 'Tick every event listed here, then create the webhook. In test mode, Razorpay may ask for an OTP: enter 754081.',
      },
    ],
  },

  mode: (credentials) => (credentials.key_id.startsWith('rzp_live_') ? 'live' : 'test'),

  async verifyCredentials(credentials) {
    await call(credentials, '/orders?count=1');
  },

  async createPayment(credentials, input) {
    const order = await call<{ id: string }>(credentials, '/orders', {
      method: 'POST',
      body: JSON.stringify({
        amount: input.amount,
        currency: input.currency,
        receipt: input.reference,
      }),
    });

    return {
      gatewayOrderId: order.id,
      client: {
        key: credentials.key_id,
        order_id: order.id,
        amount: input.amount,
        currency: input.currency,
        name: input.storeName,
        prefill: {
          name: input.customer.name,
          email: input.customer.email,
          contact: `+91${input.customer.phone}`,
        },
      },
    };
  },

  async fetchPayment(credentials, order) {
    const list = async () =>
      (
        await call<{ items: RazorpayPayment[] }>(
          credentials,
          `/orders/${encodeURIComponent(order.gatewayOrderId)}/payments`
        )
      ).items;
    const captured = (payments: RazorpayPayment[]) => payments.find((p) => p.status === 'captured');

    const payments = await list();
    let paid = captured(payments);
    const authorized = payments.find((p) => p.status === 'authorized');

    // Razorpay refunds payments that are never captured. Capturing here means the
    // store works whatever the account's auto-capture setting is.
    if (!paid && authorized) {
      try {
        await call(credentials, `/payments/${authorized.id}/capture`, {
          method: 'POST',
          body: JSON.stringify({ amount: order.amount, currency: order.currency }),
        });
        paid = authorized;
      } catch (err) {
        // Auto-capture may have got there first.
        if (!(err instanceof GatewayError && err.rejected)) throw err;
        paid = captured(await list());
        if (!paid) throw err;
      }
    }

    if (paid) return { status: 'paid', paymentId: paid.id };
    return { status: payments.some((p) => p.status === 'created') ? 'pending' : 'unpaid' };
  },

  async refund(credentials, input) {
    const refund = await call<{ id: string; status: string }>(
      credentials,
      `/payments/${encodeURIComponent(input.paymentId)}/refund`,
      {
        method: 'POST',
        headers: { 'X-Refund-Idempotency': input.reference },
        body: JSON.stringify({
          amount: input.amount,
          speed: 'normal',
          notes: { merchant_refund_id: input.reference },
        }),
      }
    );
    return { gatewayRefundId: refund.id, status: refundStatus(refund.status) };
  },

  async parseWebhook(credentials, headers, rawBody) {
    const signature = headers.get('x-razorpay-signature');
    if (!signature) return null;
    if (!safeEqual(signature, await hmacHex(credentials.webhook_secret, rawBody))) return null;

    const body = JSON.parse(rawBody);
    const refund = body.payload?.refund?.entity;
    const reference = refund?.notes?.merchant_refund_id;

    return {
      eventId: headers.get('x-razorpay-event-id'),
      type: String(body.event),
      gatewayOrderId: refund
        ? undefined
        : (body.payload?.order?.entity?.id ?? body.payload?.payment?.entity?.order_id ?? undefined),
      refund: reference
        ? { reference: String(reference), status: refundStatus(refund.status) }
        : undefined,
    };
  },

  async verifyReturn(credentials, gatewayOrderId, payload) {
    const expected = await hmacHex(
      credentials.key_secret,
      `${gatewayOrderId}|${payload.razorpay_payment_id}`
    );
    return safeEqual(expected, String(payload.razorpay_signature ?? ''));
  },

  browser: {
    scriptUrl: 'https://checkout.razorpay.com/v1/checkout.js',
    launch: `(client) => new Promise((resolve) => {
      new Razorpay({
        ...client,
        handler: (response) => resolve(response),
        modal: { ondismiss: () => resolve(null) },
      }).open();
    })`,
  },
};
