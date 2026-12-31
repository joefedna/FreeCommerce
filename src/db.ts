import type { Assistant, ModelId, Said, Thought, Wish, Work } from './lib/assistant';
import type { Allowance } from './lib/allowance';
import type { CloudflareMessage, MailError, Mailer } from './lib/email';
import type { Messenger, TemplateKind } from './lib/whatsapp';
import { type DOStub } from './types';

export type Statement = { sql: string; params: unknown[]; mustChange?: boolean };

export type Database = {
  query: <T = unknown>(sql: string, params?: unknown[]) => Promise<T[]>;
  run: (sql: string, params?: unknown[]) => Promise<{ changes: number }>;
  /** All or nothing. See MerchantDO.batch. */
  batch: (statements: Statement[]) => Promise<{ failed: number | null }>;
  /** For keys and passwords of other services. See MerchantDO.seal. */
  seal: (name: string, text: string) => Promise<{ value: string } | { error: string }>;
  open: (name: string, text: string) => Promise<string | null>;
  /** Email leaves from the store's own object. See MerchantDO.sendMail. */
  mailer: () => Promise<Mailer>;
  /** `basic`: people need this email to get into their account. */
  sendMail: (message: CloudflareMessage, basic: boolean) => Promise<MailError | null>;
  /** The WhatsApp number of whoever hosts the store. See MerchantDO.messenger. */
  messenger: () => Promise<Messenger | null>;
  sendWhatsApp: (phone: string, kind: TemplateKind, values: string[]) => Promise<string | null>;
  /** The design assistant of whoever hosts the store. See MerchantDO.assistant. */
  assistant: () => Promise<Assistant | null>;
  decide: (wish: Wish) => Promise<Work>;
  think: (messages: Said[], model: ModelId) => Promise<Thought>;
  /** Null means no limit. See lib/allowance.ts. */
  allowance: () => Promise<Allowance | null>;
  /** Call it after a change of when a product is published. See MerchantDO.publishDue. */
  publishDue: () => Promise<void>;
};

export function getDb(stub: DOStub): Database {
  return {
    async query<T = unknown>(sql: string, params: unknown[] = []): Promise<T[]> {
      return stub.query<T>(sql, params);
    },

    async run(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
      return stub.run(sql, params);
    },

    async batch(statements: Statement[]): Promise<{ failed: number | null }> {
      return stub.batch(statements);
    },

    seal: async (name, text) => stub.seal(name, text),
    open: async (name, text) => stub.open(name, text),
    mailer: async () => stub.mailer(),
    sendMail: async (message, basic) => stub.sendMail(message, basic),
    messenger: async () => stub.messenger(),
    sendWhatsApp: async (phone, kind, values) => stub.sendWhatsApp(phone, kind, values),
    assistant: async () => stub.assistant(),
    decide: async (wish) => stub.decide(wish),
    think: async (messages, model) => stub.think(messages, model),
    allowance: async () => stub.allowance(),
    publishDue: async () => stub.publishDue(),
  };
}
