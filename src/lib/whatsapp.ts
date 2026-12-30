import type { Database } from '../db';
import type { MessageExtra, OrderMessage } from './email';
import type { FullOrder } from './orders';
import type { Included } from './host';
import { formatInr, getSettings, readConfig, writeConfig } from './settings';

// WhatsApp messages go through Meta's Cloud API. Meta must approve each template first, and
// only customers who agreed at checkout get them. A failed message never fails an order.
// They leave from the store's own number. Whoever hosts the store can offer theirs for stores without one.

export type WhatsAppConfig = {
  phone_number_id: string;
  access_token: string;
  language: string;
  api_version: string;
  /** Turned off while the store waits for its templates to be approved. */
  enabled: boolean;
};
export const WHATSAPP_KEY = 'whatsapp.cloud';

/** What to paste into WhatsApp Manager, word for word. The numbers are filled in for each order. */
export const TEMPLATES = {
  confirmed: {
    name: 'order_confirmed',
    body: 'Hi {{1}}, thank you for your order {{2}} from {{3}}. The total is {{4}}. We will message you when it ships.',
  },
  shipped: {
    name: 'order_shipped',
    body: 'Hi {{1}}, your order {{2}} from {{3}} is on its way. Tracking details: {{4}}. Thank you for shopping with us.',
  },
  delivered: {
    name: 'order_delivered',
    body: 'Hi {{1}}, your order {{2}} from {{3}} was delivered. We hope you like it.',
  },
  canceled: {
    name: 'order_canceled',
    body: 'Hi {{1}}, your order {{2}} from {{3}} was canceled. Please contact us if you did not expect this.',
  },
  refunded: {
    name: 'order_refunded',
    body: 'Hi {{1}}, we have refunded your order {{2}} from {{3}}. The amount is {{4}}. Bank refunds usually arrive in 5 to 7 working days.',
  },
} as const;
export type TemplateKind = keyof typeof TEMPLATES;

/** The number of whoever hosts the store, and how many messages the store has sent from it this month. */
export type Messenger = Included & { used: number; max: number };
/** "off" when the owner does not want messages from that number. */
const HOSTED_KEY = 'whatsapp.hosted';

export async function hostedWhatsApp(db: Database): Promise<(Messenger & { enabled: boolean }) | null> {
  const messenger = await db.messenger();
  return messenger && { ...messenger, enabled: messenger.included && (await readConfig(db, HOSTED_KEY)) !== 'off' };
}
export const switchHostedWhatsApp = (db: Database, on: boolean) => writeConfig(db, HOSTED_KEY, on ? 'on' : 'off');

/** Who messages the customers. The store's own number comes first. Null when nobody does. */
export async function whatsappSender(db: Database): Promise<{ own: WhatsAppConfig } | { host: string } | null> {
  const own = await getWhatsApp(db);
  if (own?.enabled) return { own };
  const hosted = await hostedWhatsApp(db);
  return hosted?.enabled ? { host: hosted.name } : null;
}

export async function getWhatsApp(db: Database): Promise<WhatsAppConfig | null> {
  const value = await readConfig(db, WHATSAPP_KEY);
  return value ? JSON.parse(value) : null;
}

export async function sendTemplate(
  config: WhatsAppConfig,
  phone: string,
  kind: TemplateKind,
  values: string[]
): Promise<void> {
  const res = await fetch(
    `https://graph.facebook.com/${config.api_version}/${config.phone_number_id}/messages`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: `+91${phone.replace(/\D/g, '').slice(-10)}`,
        type: 'template',
        template: {
          name: TEMPLATES[kind].name,
          language: { code: config.language },
          components: [
            {
              type: 'body',
              // WhatsApp refuses empty values and line breaks.
              parameters: values.map((v) => ({ type: 'text', text: v.replace(/\s+/g, ' ').trim() || '-' })),
            },
          ],
        },
      }),
      signal: AbortSignal.timeout(10_000),
    }
  );
  if (res.ok) return;
  const body = (await res.json().catch(() => null)) as {
    error?: { message?: string; code?: number; error_data?: { details?: string } };
  } | null;
  const { error } = body ?? {};
  if (error?.code === 190) throw new Error('The access token is wrong or has expired');
  if (error?.code === 132001) {
    throw new Error(`The template "${TEMPLATES[kind].name}" is not approved in the language "${config.language}"`);
  }
  throw new Error(error?.error_data?.details || error?.message || `WhatsApp returned HTTP ${res.status}`);
}

export async function sendFrom(
  db: Database,
  sender: NonNullable<Awaited<ReturnType<typeof whatsappSender>>>,
  phone: string,
  kind: TemplateKind,
  values: string[]
): Promise<void> {
  if ('own' in sender) return sendTemplate(sender.own, phone, kind, values);
  const error = await db.sendWhatsApp(phone, kind, values);
  if (error) throw new Error(error);
}

export async function sendOrderWhatsApp(
  db: Database,
  kind: OrderMessage,
  order: FullOrder,
  extra: MessageExtra
): Promise<void> {
  if (!order.whatsapp_opt_in || !order.shipping.phone || !(kind in TEMPLATES)) return;
  const sender = await whatsappSender(db);
  if (!sender) return;
  const { store_name } = await getSettings(db);
  const values = [order.shipping.name?.split(' ')[0] || 'there', order.number, store_name];
  if (kind === 'confirmed') values.push(formatInr(order.amounts.total_cents));
  if (kind === 'refunded') values.push(formatInr(extra.refundCents ?? 0));
  if (kind === 'shipped') {
    const { courier, number, url } = order.tracking;
    values.push([courier, number, url].filter(Boolean).join(' ') || 'we will share them soon');
  }
  try {
    await sendFrom(db, sender, order.shipping.phone, kind as TemplateKind, values);
  } catch (err) {
    console.error(`WhatsApp message for order ${order.number} was not sent: ${(err as Error).message}`);
  }
}
