// ============================================================
// PAYMENT GATEWAY CONTRACT
// ============================================================
// Every gateway is one file, listed in registry.ts. Nothing outside src/payments
// knows which gateway is in use. There are two kinds:
//   PaymentGateway   has an API that says whether an order was paid
//   ManualGateway    staff look for the money themselves and approve the order
// All amounts are integers in the smallest currency unit (paise).

export type Credentials = Record<string, string>;
export type GatewayMode = 'test' | 'live';

/** One input on the admin setup form. */
export interface CredentialField {
  key: string;
  label: string;
  help: string;
  secret: boolean;
  placeholder?: string;
  /** Regex source the value must fully match. */
  pattern?: string;
  options?: { value: string; label: string }[];
  /** The store may generate this value, this many characters long. The merchant pastes it into the gateway's dashboard. */
  generate?: number;
}

export interface SetupStep {
  title: string;
  text: string;
  url?: string;
}

export interface WebhookGuide {
  /** False when the gateway is told the URL with every order, so the dashboard step is only a backup. */
  required: boolean;
  events: string[];
  steps: SetupStep[];
}

export interface CreatePaymentInput {
  /** Unique per attempt. Safe to use as the gateway's own order ID. */
  reference: string;
  amount: number;
  currency: string;
  storeName: string;
  customer: { name: string; email: string; phone: string };
  expiresAt: string;
  returnUrl: string;
  webhookUrl: string;
}

export interface CreatedPayment {
  gatewayOrderId: string;
  /** Sent to the browser and passed to the `launch` function. Must not contain secrets. */
  client: Record<string, unknown>;
  /** When `client` stops working. Leave out if it lasts as long as `expiresAt` in the input. */
  expiresAt?: string;
}

export type PaymentState =
  | { status: 'paid'; paymentId: string }
  /** The customer has tried, and the bank has not given a final answer. */
  | { status: 'pending' }
  /** `closed` means that this gateway order cannot be tried again, so the next try needs a new one. */
  | { status: 'unpaid'; closed?: boolean };

export interface RefundInput {
  /** Idempotency key: retrying with the same reference must not refund twice. */
  reference: string;
  gatewayOrderId: string;
  paymentId: string;
  amount: number;
}

export type RefundStatus = 'pending' | 'succeeded' | 'failed';

export interface WebhookEvent {
  /** Unique per event when the gateway supplies one. */
  eventId: string | null;
  type: string;
  gatewayOrderId?: string;
  refund?: { reference: string; status: RefundStatus };
}

interface GatewayInfo {
  id: string;
  name: string;
  description: string;
  docsUrl: string;
  fields: CredentialField[];
  setupSteps: SetupStep[];
}

/** Takes payments that no API can confirm. The checkout page shows a QR code and asks for the bank's reference number. */
export interface ManualGateway extends GatewayInfo {
  manual: true;
  /** `reference` is short, for people to compare with their bank statement. */
  payment(credentials: Credentials, input: { reference: string; amount: number }): ManualPayment;
}

export type ManualPayment = {
  payee: string;
  upi_id: string;
  reference: string;
  /** For the QR code. */
  uri: string;
  apps: { name: string; url: string }[];
};

export interface PaymentGateway extends GatewayInfo {
  manual?: false;
  webhook: WebhookGuide;

  mode(credentials: Credentials): GatewayMode;
  /** Makes a harmless authenticated call. Throws GatewayError when the keys are rejected. */
  verifyCredentials(credentials: Credentials): Promise<void>;
  createPayment(credentials: Credentials, input: CreatePaymentInput): Promise<CreatedPayment>;
  /** Asks the gateway for the truth about an order. This is what decides if an order is paid. */
  fetchPayment(
    credentials: Credentials,
    order: { gatewayOrderId: string; amount: number; currency: string }
  ): Promise<PaymentState>;
  refund(
    credentials: Credentials,
    input: RefundInput
  ): Promise<{ gatewayRefundId: string; status: RefundStatus }>;
  /** The current status of a refund. Asked from cron, for refunds whose webhook never came. */
  fetchRefund?(
    credentials: Credentials,
    refund: { reference: string; gatewayOrderId: string }
  ): Promise<RefundStatus>;
  /** Returns null when the signature is missing or wrong. */
  parseWebhook(
    credentials: Credentials,
    headers: Headers,
    rawBody: string
  ): Promise<WebhookEvent | null>;
  /** Checks the signed payload the browser hands back, for gateways that provide one. */
  verifyReturn?(
    credentials: Credentials,
    gatewayOrderId: string,
    payload: Record<string, unknown>
  ): Promise<boolean>;

  browser: {
    /** Leave out for gateways that only redirect. */
    scriptUrl?: string;
    /**
     * Source of a browser function `async (client) => payload | null`. It opens the
     * gateway's payment window and resolves when that window closes: with a payload
     * (possibly empty) if a payment may have been made, or null if dismissed. A gateway
     * with its own page can navigate there instead, and send the customer to `returnUrl`.
     */
    launch: string;
  };
}

export type AnyGateway = PaymentGateway | ManualGateway;

export class GatewayError extends Error {
  constructor(
    message: string,
    /** HTTP status from the gateway, or null when no answer was received. */
    public status: number | null
  ) {
    super(message);
  }

  /** True when the gateway definitely refused, so the action did not happen. */
  get rejected(): boolean {
    return this.status !== null && this.status >= 400 && this.status < 500 && this.status !== 408;
  }
}
