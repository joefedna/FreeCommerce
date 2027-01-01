import type { Context } from 'hono';
import { type MerchantDO } from './do';
import type { Statement } from './db';
import type { StaffRole } from './lib/staff';
import type { Allowance } from './lib/allowance';
import type { Assistant, ModelId, Said, Thought, Wish, Work } from './lib/assistant';
import type { CloudflareMessage, EmailBinding, MailError, Mailer } from './lib/email';
import type { Messenger, TemplateKind } from './lib/whatsapp';

export type Env = {
  MERCHANT: DurableObjectNamespace<MerchantDO>;
  IMAGES?: R2Bucket;
  IMAGES_URL?: string;
  /** Sends email through Cloudflare. */
  EMAIL?: EmailBinding;
  /** The built storefront and dashboard. Missing when only the API is deployed. */
  ASSETS?: { fetch(request: Request | URL | string): Promise<Response> };
  /** Secret that proves someone owns this deployment. See routes/setup.ts. */
  SETUP_CODE?: string;
  /** Encrypts the keys of payment gateways and other services in the database. See lib/vault.ts. */
  SECRETS_KEY?: string;
  /** Until when a new store can be set up without that code, in seconds since 1970. See docker/start.sh. */
  SETUP_OPEN_UNTIL?: string;
  /** Where the owner signs in, when someone hosts the store for them. */
  ACCOUNT_URL?: string;
  /** Which store to use, for running several from one Worker. */
  STORE_ID?: string;
  STORE_NAME?: string;
  /** Set when the public address differs from the request's, for example behind a proxy. */
  PUBLIC_URL?: string;
  /** The header with the visitor's address, for running outside Cloudflare. See worker/proxy.ts. */
  CLIENT_IP_HEADER?: string;
  /** Another theme store than the one at freecommerce.in. See lib/theme-catalogue.ts. */
  THEME_STORE_URL?: string;
  /** Another list of updates than the one at freecommerce.in. See lib/updates.ts. */
  UPDATES_URL?: string;
};

export type DOStub = {
  query: <T = unknown>(sql: string, params: unknown[]) => Promise<T[]>;
  run: (sql: string, params: unknown[]) => Promise<{ changes: number }>;
  batch: (statements: Statement[]) => Promise<{ failed: number | null }>;
  seal: (name: string, text: string) => Promise<{ value: string } | { error: string }>;
  open: (name: string, text: string) => Promise<string | null>;
  sealSecrets: () => Promise<number>;
  broadcast: (event: { type: string; data: unknown; timestamp: string }) => void;
  mailer: () => Promise<Mailer>;
  /** `basic`: people need this email to get into their account. */
  sendMail: (message: CloudflareMessage, basic: boolean) => Promise<MailError | null>;
  messenger: () => Promise<Messenger | null>;
  sendWhatsApp: (phone: string, kind: TemplateKind, values: string[]) => Promise<string | null>;
  assistant: () => Promise<Assistant | null>;
  decide: (wish: Wish) => Promise<Work>;
  think: (messages: Said[], model: ModelId) => Promise<Thought>;
  allowance: () => Promise<Allowance | null>;
  publishDue: () => Promise<void>;
};

export type Variables = {
  db: DOStub;
  auth: AuthContext;
};

export type HonoEnv = {
  Bindings: Env;
  Variables: Variables;
};

export type AuthRole = 'public' | 'admin' | 'oauth';

export type AuthContext = {
  role: AuthRole;
  oauthScopes?: string[];
  /** Signed in with a PIN, at the point of sale. */
  pos_only?: boolean;
  customerEmail?: string;
  /** Missing for the store's own API key, which can do everything. */
  staff?: { id: string; name: string; email: string; role: StaffRole };
};

export class ApiError extends Error {
  constructor(
    public code: string,
    public statusCode: number,
    message: string,
    public details?: Record<string, unknown>
  ) {
    super(message);
  }

  static unauthorized(message = 'Unauthorized') {
    return new ApiError('unauthorized', 401, message);
  }

  static forbidden(message = 'Forbidden') {
    return new ApiError('forbidden', 403, message);
  }

  static notFound(message = 'Not found') {
    return new ApiError('not_found', 404, message);
  }

  static invalidRequest(message: string, details?: Record<string, unknown>) {
    return new ApiError('invalid_request', 400, message, details);
  }

  static conflict(message: string) {
    return new ApiError('conflict', 409, message);
  }

  static insufficientInventory(sku: string) {
    return new ApiError('insufficient_inventory', 409, `Insufficient inventory for SKU: ${sku}`, {
      sku,
    });
  }

  static gatewayError(message: string) {
    return new ApiError('payment_gateway_error', 502, message);
  }
}

export function uuid(): string {
  return crypto.randomUUID();
}

export function now(): string {
  return new Date().toISOString();
}

export function generateOrderNumber(): string {
  const now = new Date();
  const datePart = now.toISOString().slice(2, 10).replace(/-/g, '');
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `ORD-${datePart}-${suffix}`;
}

export function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/** True only when the store runs on the developer's own computer. */
export function isLocal(c: Context<HonoEnv>): boolean {
  return [c.req.url, c.env.PUBLIC_URL || c.req.url].every((url) =>
    ['localhost', '127.0.0.1'].includes(new URL(url).hostname)
  );
}

/** The address customers and gateways use to reach this API. */
export function publicOrigin(c: Context<HonoEnv>): string {
  return new URL(c.env.PUBLIC_URL || c.req.url).origin;
}
