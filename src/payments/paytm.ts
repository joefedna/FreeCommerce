import { GatewayError, type Credentials, type PaymentGateway, type RefundStatus } from './types';
import { gatewayRequest, sha256Hex } from './util';

// Docs: https://www.paytmpayments.com/docs/jscheckout-initiate-payment

const host = (credentials: Credentials) =>
  credentials.environment === 'live' ? 'https://secure.paytmpayments.com' : 'https://securestage.paytmpayments.com';
const rupees = (paise: number) => (paise / 100).toFixed(2);

// ---------- Checksums, as in Paytm's own library ----------

const encoder = new TextEncoder();
const IV = encoder.encode('@@@@&&&&####$$$$');
const aesKey = (merchantKey: string) =>
  crypto.subtle.importKey('raw', encoder.encode(merchantKey), 'AES-CBC', false, ['encrypt', 'decrypt']);

export async function sign(text: string, merchantKey: string): Promise<string> {
  const salt = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(3))));
  const hash = (await sha256Hex(`${text}|${salt}`)) + salt;
  const sealed = await crypto.subtle.encrypt({ name: 'AES-CBC', iv: IV }, await aesKey(merchantKey), encoder.encode(hash));
  return btoa(String.fromCharCode(...new Uint8Array(sealed)));
}

export async function isSigned(text: string, merchantKey: string, checksum: string): Promise<boolean> {
  try {
    const sealed = Uint8Array.from(atob(checksum), (c) => c.charCodeAt(0));
    const open = await crypto.subtle.decrypt({ name: 'AES-CBC', iv: IV }, await aesKey(merchantKey), sealed);
    const hash = new TextDecoder().decode(open);
    return hash.length === 68 && hash === (await sha256Hex(`${text}|${hash.slice(-4)}`)) + hash.slice(-4);
  } catch {
    // Not base64, or sealed with another key.
    return false;
  }
}

/** The text that is signed for form posts: the values in the order of their names. */
export const formText = (params: Record<string, string>) =>
  Object.keys(params)
    .sort()
    .map((key) => (params[key].toLowerCase() === 'null' ? '' : params[key]))
    .join('|');

// ---------- Requests ----------

type Result = { resultCode?: string; resultStatus?: string; resultMsg?: string };
type Answer = { resultInfo: Result; txnToken?: string; txnId?: string; refundId?: string };

async function call(credentials: Credentials, path: string, body: object): Promise<Answer> {
  // The signature covers these exact characters.
  const text = JSON.stringify(body);
  const signature = await sign(text, credentials.merchant_key);
  const answer = await gatewayRequest<{ body?: Answer }>(
    'Paytm',
    host(credentials) + path,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: `{"body":${text},"head":{"signature":${JSON.stringify(signature)}}}`,
    },
    (body) => body?.body?.resultInfo?.resultMsg
  );
  if (!answer.body?.resultInfo) throw new GatewayError('Paytm sent an unreadable response', null);
  // Errors come with HTTP 200 too. This one says that Paytm itself is down.
  if (answer.body.resultInfo.resultCode === '501') throw new GatewayError('Paytm is not available right now', null);
  return answer.body;
}

const refused = (result: Result) => new GatewayError(result.resultMsg || `Paytm error ${result.resultCode}`, 400);

function refundStatus(status: string | undefined): RefundStatus {
  if (status === 'TXN_SUCCESS') return 'succeeded';
  return status === 'TXN_FAILURE' ? 'failed' : 'pending';
}

const findRefund = (credentials: Credentials, reference: string, orderId: string) =>
  call(credentials, '/v2/refund/status', { mid: credentials.mid, orderId, refId: reference });
/** No such refund. */
const UNKNOWN_REFUND = '631';

export const paytm: PaymentGateway = {
  id: 'paytm',
  name: 'Paytm',
  description: 'UPI, Paytm wallet, cards and netbanking in a popup on your checkout page.',
  docsUrl: 'https://www.paytmpayments.com/docs/getting-started',

  fields: [
    {
      key: 'environment',
      label: 'Environment',
      help: 'Must match the keys. Paytm gives you separate test and production API details.',
      options: [
        { value: 'test', label: 'Test (staging)' },
        { value: 'live', label: 'Live (production)' },
      ],
      secret: false,
    },
    { key: 'mid', label: 'Merchant ID', help: 'Also called the MID.', pattern: '[A-Za-z0-9]{6,40}', secret: false },
    {
      key: 'merchant_key',
      label: 'Merchant key',
      help: 'It has 16 characters. Payment updates are signed with it, so there is no separate webhook secret.',
      pattern: '[\\x21-\\x7e]{16}',
      secret: true,
    },
  ],

  setupSteps: [
    {
      title: 'Create a Paytm for Business account',
      text: 'Test API details work right away. Production needs an activated account.',
      url: 'https://dashboard.paytmpayments.com',
    },
    {
      title: 'Copy your API keys',
      text: 'Open Developer Settings > API Keys, and copy the merchant ID and merchant key for test or production.',
      url: 'https://dashboard.paytmpayments.com/next/apikeys',
    },
    {
      title: 'Paste the keys here',
      text: 'Pick the matching environment and save. Your keys are checked with Paytm before they are stored.',
    },
    {
      title: 'Before going live, ask for refunds',
      text: 'Paytm may have to turn on the refund API for your account. Ask its support, or refunds from this dashboard are refused.',
    },
  ],

  webhook: {
    required: true,
    events: ['Payment Status'],
    steps: [
      {
        title: 'Add the payment status webhook',
        text: 'In the Paytm dashboard, open the webhook settings under Developer Settings and paste the URL shown here for Payment Status.',
        url: 'https://dashboard.paytmpayments.com',
      },
      {
        title: 'Refunds need no webhook',
        text: 'The store asks Paytm about unfinished refunds every 15 minutes.',
      },
    ],
  },

  mode: (credentials) => (credentials.environment === 'live' ? 'live' : 'test'),

  async verifyCredentials(credentials) {
    // There is no "who am I" endpoint. Good keys get "no record found" here.
    const { resultInfo } = await call(credentials, '/v3/order/status', {
      mid: credentials.mid,
      orderId: 'merchantCredentialCheck',
    });
    const known = resultInfo.resultStatus === 'NO_RECORD_FOUND' || ['331', '334'].includes(resultInfo.resultCode ?? '');
    if (!known) throw refused(resultInfo);
  },

  async createPayment(credentials, input) {
    const orderId = input.reference.replaceAll('-', '');
    const { resultInfo, txnToken } = await call(
      credentials,
      `/theia/api/v1/initiateTransaction?mid=${encodeURIComponent(credentials.mid)}&orderId=${orderId}`,
      {
        requestType: 'Payment',
        mid: credentials.mid,
        websiteName: credentials.environment === 'live' ? 'DEFAULT' : 'WEBSTAGING',
        orderId,
        callbackUrl: input.returnUrl,
        txnAmount: { value: rupees(input.amount), currency: input.currency },
        userInfo: { custId: input.customer.phone, mobile: input.customer.phone, email: input.customer.email },
      }
    );
    if (!txnToken) throw refused(resultInfo);
    return {
      gatewayOrderId: orderId,
      client: {
        script: `${host(credentials)}/merchantpgpui/checkoutjs/merchants/${encodeURIComponent(credentials.mid)}.js`,
        orderId,
        token: txnToken,
        amount: rupees(input.amount),
      },
      // The token lasts 15 minutes. Leave time to pay with it.
      expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    };
  },

  async fetchPayment(credentials, order) {
    const { resultInfo, txnId } = await call(credentials, '/v3/order/status', {
      mid: credentials.mid,
      orderId: order.gatewayOrderId,
    });
    switch (resultInfo.resultStatus) {
      case 'TXN_SUCCESS':
        return { status: 'paid', paymentId: txnId ?? order.gatewayOrderId };
      case 'PENDING':
        return { status: 'pending' };
      case 'NO_RECORD_FOUND':
        return { status: 'unpaid' };
      case 'TXN_FAILURE':
        // Wrong keys are also reported as a failed payment.
        if (['330', '335'].includes(resultInfo.resultCode ?? '')) throw refused(resultInfo);
        return { status: 'unpaid', closed: true };
      default:
        throw refused(resultInfo);
    }
  },

  async refund(credentials, input) {
    let refund = await call(credentials, '/refund/apply', {
      mid: credentials.mid,
      txnType: 'REFUND',
      orderId: input.gatewayOrderId,
      txnId: input.paymentId,
      refId: input.reference,
      refundAmount: rupees(input.amount),
    });
    if (refundStatus(refund.resultInfo.resultStatus) === 'failed') {
      // An earlier try with this reference may have been accepted.
      const earlier = await findRefund(credentials, input.reference, input.gatewayOrderId);
      if (refundStatus(earlier.resultInfo.resultStatus) === 'failed') throw refused(refund.resultInfo);
      if (earlier.resultInfo.resultStatus === 'NO_RECORD_FOUND') throw refused(refund.resultInfo);
      refund = earlier;
    }
    return {
      gatewayRefundId: refund.refundId ?? input.reference,
      status: refundStatus(refund.resultInfo.resultStatus),
    };
  },

  async fetchRefund(credentials, { reference, gatewayOrderId }) {
    const { resultInfo } = await findRefund(credentials, reference, gatewayOrderId);
    // Wrong keys and unknown refunds say nothing about the refund itself.
    if (['330', '335', UNKNOWN_REFUND].includes(resultInfo.resultCode ?? '')) throw refused(resultInfo);
    return refundStatus(resultInfo.resultStatus);
  },

  async parseWebhook(credentials, _headers, rawBody) {
    const { CHECKSUMHASH, ...params } = Object.fromEntries(new URLSearchParams(rawBody));
    if (!CHECKSUMHASH || !(await isSigned(formText(params), credentials.merchant_key, CHECKSUMHASH))) return null;
    return { eventId: null, type: `payment.${params.STATUS}`, gatewayOrderId: params.ORDERID || undefined };
  },

  browser: {
    // The script has the merchant ID in its address, so it cannot be a fixed "scriptUrl".
    launch: `async (client) => {
      const ready = () => window.Paytm && window.Paytm.CheckoutJS;
      if (!ready()) {
        await new Promise((resolve, reject) => {
          const el = document.createElement('script');
          el.src = client.script;
          el.crossOrigin = 'anonymous';
          el.onload = () => (ready() ? window.Paytm.CheckoutJS.onLoad(resolve) : reject(new Error('The payment window could not load. Please try again.')));
          el.onerror = () => {
            el.remove();
            reject(new Error('The payment window could not load. Check your connection or ad blocker, then try again.'));
          };
          document.head.appendChild(el);
        });
      }
      return new Promise((resolve, reject) => {
        window.Paytm.CheckoutJS.init({
          root: '',
          flow: 'DEFAULT',
          data: { orderId: client.orderId, token: client.token, tokenType: 'TXN_TOKEN', amount: client.amount },
          merchant: { redirect: false },
          handler: {
            notifyMerchant: (event) => {
              if (event === 'APP_CLOSED') resolve(null);
              if (event === 'SESSION_EXPIRED') reject(new Error('This payment took too long. Please try again.'));
            },
            transactionStatus: () => {
              window.Paytm.CheckoutJS.close();
              resolve({});
            },
          },
        }).then(() => window.Paytm.CheckoutJS.invoke(), () => reject(new Error('The payment window could not open. Please try again.')));
      });
    }`,
  },
};
