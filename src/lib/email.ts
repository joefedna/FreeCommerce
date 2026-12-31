import { asksForNumber } from '../couriers/list';
import { getDb, type Database } from '../db';
import { EMAIL_IDS, isBasic, type EmailId } from './emails';
import type { Included } from './host';
import { sendWith } from './mail-send';
import { mailerInfo, type Credentials, type MailerId } from './mailers';
import type { FullOrder } from './orders';
import { formatInr, getSettings, readConfig, saveSettings, writeConfig } from './settings';
import { escapeHtml as e } from './text';

// Emails go through Cloudflare Email Service, which the Worker reaches without a key
// (https://developers.cloudflare.com/email-service/api/send-emails/workers-api/), or through one of the companies in
// mailers.ts, with the owner's own key.
// Nothing is sent until a sender is saved, and a failed email never fails an order.

export type EmailConfig = {
  provider: 'cloudflare' | MailerId;
  /** Can be empty for Gmail. */
  from: string;
  /** Hears about new orders. */
  owner_email: string | null;
  /** Where a customer's reply goes. Without it, to the sender. */
  reply_to: string | null;
  /** What was entered for each company, so that changing to another one and back does not need it again. */
  credentials?: Partial<Record<MailerId, Credentials>>;
};
// Named when Resend was the only choice. Stores that were set up then have saved it here.
export const EMAIL_KEY = 'email.resend';

export type Address = string | { email: string; name: string };
export type CloudflareMessage = { from: Address; to: string; replyTo?: string; subject: string; html: string; text: string };
/** The "send_email" binding in wrangler.jsonc. */
export type EmailBinding = { send(message: CloudflareMessage): Promise<unknown> };
export type MailError = { code: string; message: string };
export type Mailer = {
  /** Whether this Worker can send through Cloudflare. */
  cloudflare: boolean;
  /**
   * Set when someone hosts the store and can send its email. For such a store the provider "cloudflare" means
   * them: that email leaves from their address, and the owner cannot change it. With a sender but a plan that does
   * not include email, they still send the emails that people need to get into their account.
   */
  hosted: (Included & { sender: string | null }) | null;
};

/** What was saved, whether or not the store can use it. */
export async function savedEmail(db: Database): Promise<Partial<EmailConfig> | null> {
  const value = await readConfig(db, EMAIL_KEY);
  if (!value) return null;
  // Older stores have a Resend key by itself.
  const { api_key, ...saved } = JSON.parse(value);
  return { provider: 'resend', reply_to: null, ...(api_key && { credentials: { resend: { api_key } } }), ...saved };
}

/** Who sends the store's email, and whether that is only for the emails that people need to sign in. */
async function readSetup(db: Database): Promise<{ config: EmailConfig | null; basicOnly: boolean }> {
  const [saved, { hosted }] = await Promise.all([savedEmail(db), db.mailer()]);
  if (!hosted || (saved && saved.provider !== 'cloudflare')) return { config: saved as EmailConfig | null, basicOnly: false };
  if (!hosted.sender) return { config: null, basicOnly: false };
  const { store_name } = await getSettings(db);
  return {
    config: {
      provider: 'cloudflare',
      from: `${store_name.replace(/[<>"\r\n]/g, '')} <${hosted.sender}>`,
      owner_email: saved?.owner_email ?? null,
      reply_to: saved?.reply_to ?? null,
    },
    basicOnly: !hosted.included,
  };
}

// One row for each email that is off, so that two changes at once do not undo each other.
const OFF = 'email.off.';

/** Which emails can be sent, and which of those the owner left on. */
export async function emailStates(db: Database): Promise<{ config: EmailConfig | null; basicOnly: boolean; can: Set<EmailId>; on: Set<EmailId> }> {
  const [setup, rows, settings] = await Promise.all([
    readSetup(db),
    db.query<{ key: string }>(`SELECT key FROM config WHERE key LIKE ?`, [`${OFF}%`]),
    getSettings(db),
  ]);
  const off = new Set(rows.map((r) => r.key.slice(OFF.length)));
  // From before the others could be turned off, and off until someone wants it.
  if (!settings.abandoned_cart_emails) off.add('cart_reminder');
  const can = new Set(setup.config ? EMAIL_IDS.filter((id) => !setup.basicOnly || isBasic(id)) : []);
  return { ...setup, can, on: new Set([...can].filter((id) => !off.has(id))) };
}

export async function switchEmail(db: Database, id: EmailId, on: boolean): Promise<void> {
  if (id === 'cart_reminder') return saveSettings(db, { ...(await getSettings(db)), abandoned_cart_emails: on });
  if (on) await db.run(`DELETE FROM config WHERE key = ?`, [OFF + id]);
  else await writeConfig(db, OFF + id, '1');
}

/** How to send this email. Null when the store cannot, or its owner turned it off. Without `id`: null unless it can send all of them. */
export async function getEmailConfig(db: Database, id?: EmailId): Promise<EmailConfig | null> {
  if (!id) {
    const { config, basicOnly } = await readSetup(db);
    return basicOnly ? null : config;
  }
  const { config, on } = await emailStates(db);
  return on.has(id) ? config : null;
}

type Message = { /** Which one it is. Not for a test. */ id?: EmailId; to: string; subject: string; html: string; idempotencyKey?: string };

/** "My Store <hi@mystore.in>" or only the address. */
export function parseSender(from: string): Address {
  const [, name, email] = from.match(/^\s*"?([^"<]*?)"?\s*<([^<>]+)>\s*$/) ?? [];
  return email ? (name ? { name, email } : email) : from.trim();
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" };
/** The same email without markup, for mail apps that ask for it. Messages without it look more like spam. */
export const plainText = (html: string): string =>
  html
    .replace(/<a [^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/gs, '$2: $1')
    .replace(/\s+/g, ' ')
    .replace(/<br>|<\/(p|h1|h2|li|tr|table|ul|div)>/g, '\n')
    .replace(/<\/td>/g, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|#39);/g, (_, name) => ENTITIES[name])
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/** What the owner can do about it, for the errors that they can solve. */
function explain({ code, message }: MailError, from: string): string {
  switch (code) {
    case 'E_SENDER_DOMAIN_NOT_AVAILABLE':
    case 'E_SENDER_DOMAIN_NOT_CONFIGURED':
      return `${from.replace(/^.*@|>.*$/g, '')} is not set up to send email. In Cloudflare, open Email Service > Email Sending, choose Onboard Domain and select it.`;
    case 'E_EMAIL_SENDING_NOT_READY':
      return 'Cloudflare is still setting up your domain. Try again in a few minutes.';
    case 'E_RECIPIENT_PLAN_RESTRICTED':
    case 'E_RECIPIENT_NOT_ALLOWED':
      return 'Your Cloudflare plan only sends to addresses that you verified in your account. To email customers, change to the Workers Paid plan.';
    case 'E_RECIPIENT_SUPPRESSED':
      return 'Cloudflare does not send to this address, because earlier email to it came back or was reported as spam.';
    case 'E_DAILY_LIMIT_EXCEEDED':
      return 'Your Cloudflare account has sent as many emails as it can today. You can ask Cloudflare for a higher limit.';
    default:
      return message;
  }
}

export async function deliver(db: Database, config: EmailConfig, message: Message): Promise<void> {
  const { id, to, subject, html, idempotencyKey } = message;
  const text = plainText(html);
  if (config.provider === 'cloudflare') {
    const error = await db.sendMail(
      { from: parseSender(config.from), to, subject, html, text, ...(config.reply_to && { replyTo: config.reply_to }) },
      id !== undefined && isBasic(id)
    );
    if (error) throw new Error(explain(error, config.from));
    return;
  }
  const { from, provider, reply_to } = config;
  // Gmail sends from its own address, and only needs a name.
  const sender = mailerInfo(provider).ownAddress ? (await getSettings(db)).store_name : parseSender(from);
  await sendWith(provider, config.credentials?.[provider] ?? {}, { from: sender, to, replyTo: reply_to ?? undefined, subject, html, text, idempotencyKey });
}

/** False when it was not sent, also because its owner turned it off. */
export async function sendEmail(db: Database, message: Message & { id: EmailId }): Promise<boolean> {
  const config = await getEmailConfig(db, message.id);
  if (!config || !message.to) return false;
  try {
    await deliver(db, config, message);
    return true;
  } catch (err) {
    console.error(`Email "${message.subject}" was not sent: ${(err as Error).message}`);
    return false;
  }
}

export const emailLayout = (storeName: string, title: string, body: string) => `<!doctype html>
<html><body style="margin:0;background:#f6f5f2;font:16px/1.5 system-ui,sans-serif;color:#1c1917">
<div style="max-width:560px;margin:0 auto;padding:32px 20px">
<p style="font-weight:600;margin:0 0 16px">${e(storeName)}</p>
<div style="background:#fff;border:1px solid #e7e5e4;border-radius:12px;padding:24px">
<h1 style="font-size:20px;margin:0 0 12px">${e(title)}</h1>${body}</div></div></body></html>`;

type Item = { title: string; qty: number; unit_price_cents: number };
const itemRows = (items: Item[]) =>
  items
    .map(
      (i) => `<tr><td style="padding:6px 0">${e(i.title)} x ${i.qty}</td>
<td style="padding:6px 0;text-align:right">${formatInr(i.unit_price_cents * i.qty)}</td></tr>`
    )
    .join('');

export type OrderMessage =
  | 'confirmed'
  | 'shipped'
  | 'delivered'
  | 'canceled'
  | 'refunded'
  | 'return_approved'
  | 'return_rejected';
const ID_OF: Record<Exclude<OrderMessage, 'confirmed'>, EmailId> = {
  shipped: 'order_shipped',
  delivered: 'order_delivered',
  canceled: 'order_canceled',
  refunded: 'order_refunded',
  return_approved: 'return_answered',
  return_rejected: 'return_answered',
};
export type MessageExtra = { refundCents?: number; reply?: string };

/** Links in messages need the store's address, which a request saved earlier. */
export async function sendOrderEmail(
  db: Database,
  kind: OrderMessage,
  order: FullOrder,
  extra: MessageExtra = {}
): Promise<void> {
  const { config, on } = await emailStates(db);
  if (!config || !on.size) return;
  const origin = (await readConfig(db, 'public_origin')) ?? '';
  const { store_name } = await getSettings(db);
  const cod = order.payment?.gateway === 'cod';
  const waiting = !order.payment?.paid && !cod && order.amounts.payable_cents > 0;
  const reply = extra.reply ? ` ${extra.reply}` : '';

  const [title, intro] = {
    confirmed: [
      `Order ${order.number} confirmed`,
      cod
        ? `Thank you. Please keep ${formatInr(order.amounts.payable_cents)} ready to pay on delivery.`
        : waiting
          ? 'Thank you. We have your order.'
          : 'Thank you. We have received your payment.',
    ],
    shipped: [`Order ${order.number} is on its way`, 'Your order has been shipped.'],
    delivered: [`Order ${order.number} was delivered`, 'We hope you like it.'],
    canceled: [`Order ${order.number} was canceled`, 'Your order has been canceled.'],
    refunded: [
      `Refund for order ${order.number}`,
      `We have refunded ${formatInr(extra.refundCents ?? 0)}. Money sent back to a bank or card usually arrives in 5 to 7 working days.`,
    ],
    return_approved: [`Your return for order ${order.number} is approved`, `You can send the items back.${reply}`],
    return_rejected: [`About your return for order ${order.number}`, `We could not accept this return.${reply}`],
  }[kind];

  const { amounts, tracking, shipping } = order;
  const row = (label: string, value: string) =>
    `<tr><td style="padding:3px 0;color:#57534e">${label}</td><td style="text-align:right">${value}</td></tr>`;
  let body = `<p>${e(intro)}</p>`;
  let ownerBody = '';
  if (kind === 'shipped' && !tracking.number && tracking.courier) body += `<p>Courier: <b>${e(tracking.courier)}</b></p>`;
  if (kind === 'shipped' && tracking.number) {
    const link = /^https?:\/\//i.test(tracking.url ?? '') ? tracking.url : null;
    body += `<p>${tracking.courier ? `Courier: <b>${e(tracking.courier)}</b><br>` : ''}Tracking number: <b>${e(tracking.number)}</b>${link ? `<br><a href="${e(link)}">Track your parcel</a>${asksForNumber(tracking.courier, link) ? '. The page asks for this number.' : ''}` : ''}</p>`;
  }
  if (kind === 'confirmed' || kind === 'shipped') {
    body += `<table style="width:100%;border-collapse:collapse;margin-top:12px">${itemRows(order.items)}
<tr><td colspan="2" style="border-top:1px solid #e7e5e4;padding-top:6px"></td></tr>
${amounts.discount_cents ? row('Discount', `-${formatInr(amounts.discount_cents)}`) : ''}
${row('Shipping', amounts.shipping_cents ? formatInr(amounts.shipping_cents) : 'Free')}
${amounts.cod_fee_cents ? row('Cash on delivery fee', formatInr(amounts.cod_fee_cents)) : ''}
${row('<b>Total</b>', `<b>${formatInr(amounts.total_cents)}</b>`)}
${amounts.gift_card_cents ? row('Paid with gift card', `-${formatInr(amounts.gift_card_cents)}`) : ''}</table>`;
    const secrets = kind === 'confirmed' ? secretsOf(order, origin) : '';
    ownerBody = body;
    body += secrets;
    const a = shipping.address;
    if (a) {
      const lines = [shipping.name, a.line1, a.line2, `${a.city}, ${a.state} ${a.postal_code}`];
      const to = `<p style="color:#57534e;margin-bottom:0">Delivering to<br>${lines.filter(Boolean).map(e).join('<br>')}</p>`;
      body += to;
      ownerBody += to;
    }
  }

  const key = `${order.id}-${kind}${kind === 'refunded' || kind.startsWith('return') ? `-${Date.now()}` : ''}`;
  await sendEmail(db, {
    id: kind !== 'confirmed' ? ID_OF[kind] : waiting ? 'order_pending' : 'order_confirmed',
    to: order.customer_email,
    subject: title,
    html: emailLayout(store_name, title, body),
    idempotencyKey: key,
  });
  if (kind === 'confirmed' && config.owner_email) {
    const subject = `New ${cod ? 'cash on delivery ' : ''}order ${order.number}: ${formatInr(amounts.total_cents)}`;
    await sendEmail(db, {
      id: 'owner_order',
      to: config.owner_email,
      subject,
      html: emailLayout(store_name, subject, ownerBody),
      idempotencyKey: `${key}-owner`,
    });
  }
}

/** A bill from the point of sale, sent because the customer asked for it. */
export async function sendReceipt(db: Database, order: FullOrder, to: string, origin: string): Promise<boolean> {
  const { store_name } = await getSettings(db);
  const { amounts } = order;
  const row = (label: string, value: string) =>
    `<tr><td style="padding:3px 0;color:#57534e">${label}</td><td style="text-align:right">${value}</td></tr>`;
  const title = `Your bill from ${store_name}`;
  return sendEmail(db, {
    id: 'receipt',
    to,
    subject: `${title}: ${formatInr(amounts.total_cents)}`,
    html: emailLayout(
      store_name,
      title,
      `<table style="width:100%;border-collapse:collapse">${itemRows(order.items)}
<tr><td colspan="2" style="border-top:1px solid #e7e5e4;padding-top:6px"></td></tr>
${amounts.discount_cents ? row('Discount', `-${formatInr(amounts.discount_cents)}`) : ''}
${amounts.shipping_cents ? row('Shipping', formatInr(amounts.shipping_cents)) : ''}
${row('<b>Total</b>', `<b>${formatInr(amounts.total_cents)}</b>`)}</table>
<p><a href="${e(`${origin}/invoices/${order.id}${order.invoice ? '' : '/receipt'}`)}">Open the bill</a></p>${secretsOf(order, origin)}`
    ),
    idempotencyKey: `${order.id}-receipt-${Date.now()}`,
  });
}

/** Download links and gift card codes. Only the customer gets these. */
function secretsOf(order: FullOrder, origin: string): string {
  const downloads = order.downloads
    .map((f) => `<li><a href="${e(origin + f.path)}">${e(f.name)}</a></li>`)
    .join('');
  const cards = order.gift_cards
    .map((g) => `<li><b style="font-family:monospace;font-size:18px">${e(g.code)}</b> worth ${formatInr(g.amount_cents)}</li>`)
    .join('');
  return (
    (downloads && `<h2 style="font-size:16px">Your downloads</h2><ul>${downloads}</ul>`) +
    (cards &&
      `<h2 style="font-size:16px">Your gift cards</h2><ul>${cards}</ul><p>Enter the code at checkout. Anyone who has it can spend it.</p>`)
  );
}

export async function sendCartReminder(
  db: Database,
  input: { sessionId: string; email: string; url: string; items: Item[] }
): Promise<void> {
  const { store_name } = await getSettings(db);
  await sendEmail(db, {
    id: 'cart_reminder',
    to: input.email,
    subject: `You left something at ${store_name}`,
    html: emailLayout(
      store_name,
      'Still thinking it over?',
      `<p>These are still in your cart:</p><table style="width:100%">${itemRows(input.items)}</table>
<p><a href="${e(input.url)}" style="display:inline-block;background:#1c1917;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none">Return to your cart</a></p>`
    ),
    idempotencyKey: `${input.sessionId}-reminder`,
  });
}

/** Emails about a payment that staff have to look for themselves. */
export async function sendPaymentClaim(
  db: Database,
  kind: 'received' | 'rejected',
  claim: { id: string; email: string; name: string; amount_cents: number; utr: string; reference: string; note?: string }
): Promise<void> {
  const { config, on } = await emailStates(db);
  if (!config || !on.size) return;
  const { store_name } = await getSettings(db);
  const amount = formatInr(claim.amount_cents);
  const send = (id: EmailId, to: string, title: string, body: string) =>
    sendEmail(db, {
      id,
      to,
      subject: title,
      html: emailLayout(store_name, title, body),
      idempotencyKey: `${claim.id}-${kind}-${claim.utr}-${to === claim.email ? 'customer' : 'owner'}`,
    });
  const about = `<p style="color:#57534e">Amount: ${amount}<br>UPI reference number: ${e(claim.utr)}</p>`;

  if (kind === 'rejected') {
    const title = 'We could not find your payment';
    await send(
      'payment_rejected',
      claim.email,
      title,
      `<p>We looked for your UPI payment and could not find it, so your order was not placed.</p>${claim.note ? `<p>${e(claim.note)}</p>` : ''}${about}
<p>If the money has left your account, reply to the store with a statement from your bank.</p>`
    );
    return;
  }
  await send(
    'order_pending',
    claim.email,
    'We are checking your payment',
    `<p>Thank you. You will get another email as soon as we have found your payment and placed your order. Please do not pay again.</p>${about}`
  );
  if (config.owner_email) {
    const origin = (await readConfig(db, 'public_origin')) ?? '';
    await send(
      'owner_payment',
      config.owner_email,
      `UPI payment to check: ${amount}`,
      `<p>${e(claim.name)} says that they paid ${amount} to your UPI ID. Look for it in your bank or UPI app, and then approve or reject it. The items stay reserved until you do.</p>
<p style="color:#57534e">UPI reference number: ${e(claim.utr)}<br>Note on the payment: Order ${e(claim.reference)}</p>
<p><a href="${e(origin)}/admin/orders" style="display:inline-block;background:#1c1917;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none">Check the payment</a></p>`
    );
  }
}
