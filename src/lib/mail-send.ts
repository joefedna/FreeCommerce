import type { Address } from './email';
import { mailerInfo, type Credentials, type MailerId } from './mailers';

// One request for each email, without the companies' own libraries.

export type Mail = { from: Address; to: string; replyTo?: string; subject: string; html: string; text: string; idempotencyKey?: string };
type Call = { url: string; headers?: Record<string, string>; json?: unknown; form?: Record<string, string>; /** For answers that say "200" although it failed. */ check?: (res: Response) => Promise<void> };

const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
const utf8 = (text: string) => new TextEncoder().encode(text);
const base64 = (text: string) => btoa(String.fromCharCode(...utf8(text)));

const person = (from: Address) => (typeof from === 'string' ? { email: from } : from);
/** As a mail header has it: "My Store" <hi@mystore.in> */
const line = (from: Address) => (typeof from === 'string' ? from : `"${from.name.replace(/["\\]/g, '')}" <${from.email}>`);

/** Amazon's signature, version 4 (https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_sigv-create-signed-request.html). */
export async function signAws(url: string, body: string, c: Credentials, time = new Date()): Promise<Record<string, string>> {
  const { host, pathname } = new URL(url);
  const at = time.toISOString().replace(/[-:]|\.\d+/g, '');
  const scope = `${at.slice(0, 8)}/${c.region}/ses/aws4_request`;
  const sha = async (text: string) => hex(await crypto.subtle.digest('SHA-256', utf8(text)));
  const mac = async (secret: BufferSource, text: string) =>
    crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), utf8(text));
  const signed = 'content-type;host;x-amz-date';
  const request = ['POST', pathname, '', 'content-type:application/json', `host:${host}`, `x-amz-date:${at}`, '', signed, await sha(body)].join('\n');
  let secret: BufferSource = utf8(`AWS4${c.secret_access_key}`);
  for (const part of scope.split('/')) secret = await mac(secret, part);
  const signature = hex(await mac(secret, ['AWS4-HMAC-SHA256', at, scope, await sha(request)].join('\n')));
  return { 'X-Amz-Date': at, Authorization: `AWS4-HMAC-SHA256 Credential=${c.access_key_id}/${scope}, SignedHeaders=${signed}, Signature=${signature}` };
}

/** Google answers "200" with a page for people when the script may not be called. */
async function checkGmail(res: Response) {
  const answer = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
  if (answer?.ok) return;
  const error = answer?.error;
  if (!error) {
    throw new Error(
      res.status === 404
        ? 'Gmail: Google does not know this address. Copy it again from Deploy > Manage deployments in your script.'
        : 'Gmail: Google did not let your store in. In your script, open Deploy > Manage deployments, and set "Who has access" to "Anyone".'
    );
  }
  if (/too many times/i.test(error)) throw new Error('Gmail: your account has sent as many emails as Google allows in a day. It works again within 24 hours.');
  if (/permission|authori[sz]ation/i.test(error)) throw new Error('Gmail: the script may not send email yet. Open it, press Run, and allow it to send email as you.');
  throw new Error(`Gmail: ${error}`);
}

const CALLS: Record<MailerId, (mail: Mail, c: Credentials) => Call | Promise<Call>> = {
  // The script in mailers.ts. Its answer comes after a redirect (https://developers.google.com/apps-script/guides/content).
  gmail: (m, c) => ({
    url: c.url,
    json: { to: m.to, name: typeof m.from === 'string' ? m.from : m.from.name, replyTo: m.replyTo, subject: m.subject, html: m.html, text: m.text },
    check: checkGmail,
  }),
  // https://resend.com/docs/api-reference/emails/send-email
  resend: (m, c) => ({
    url: 'https://api.resend.com/emails',
    headers: { Authorization: `Bearer ${c.api_key}`, ...(m.idempotencyKey && { 'Idempotency-Key': m.idempotencyKey }) },
    json: { from: line(m.from), to: [m.to], subject: m.subject, html: m.html, text: m.text, reply_to: m.replyTo },
  }),
  // https://developers.brevo.com/reference/sendtransacemail
  brevo: (m, c) => ({
    url: 'https://api.brevo.com/v3/smtp/email',
    headers: { 'api-key': c.api_key },
    json: { sender: person(m.from), to: [{ email: m.to }], replyTo: m.replyTo && { email: m.replyTo }, subject: m.subject, htmlContent: m.html, textContent: m.text },
  }),
  // https://www.zoho.com/zeptomail/help/api/email-sending.html
  zeptomail: (m, c) => {
    const { email: address, ...name } = person(m.from);
    return {
      url: `https://api.zeptomail.${c.region}/v1.1/email`,
      // Zoho's page copies the token together with this word.
      headers: { Authorization: `Zoho-enczapikey ${c.api_key.replace(/^Zoho-enczapikey\s+/i, '')}` },
      json: {
        from: { address, ...name },
        to: [{ email_address: { address: m.to } }],
        reply_to: m.replyTo && [{ address: m.replyTo }],
        subject: m.subject,
        htmlbody: m.html,
        textbody: m.text,
      },
    };
  },
  // https://docs.aws.amazon.com/ses/latest/APIReference-V2/API_SendEmail.html
  ses: async (m, c) => {
    const url = `https://email.${c.region}.amazonaws.com/v2/email/outbound-emails`;
    // Amazon takes names in other scripts only when they are encoded.
    const from = typeof m.from !== 'string' && /[^\x20-\x7e]/.test(m.from.name) ? `=?UTF-8?B?${base64(m.from.name)}?= <${m.from.email}>` : line(m.from);
    const text = (Data: string) => ({ Data, Charset: 'UTF-8' });
    const json = {
      FromEmailAddress: from,
      Destination: { ToAddresses: [m.to] },
      ReplyToAddresses: m.replyTo ? [m.replyTo] : undefined,
      Content: { Simple: { Subject: text(m.subject), Body: { Html: text(m.html), Text: text(m.text) } } },
    };
    return { url, headers: await signAws(url, JSON.stringify(json), c), json };
  },
  // https://www.twilio.com/docs/sendgrid/api-reference/mail-send/mail-send
  sendgrid: (m, c) => ({
    url: `https://api.${c.region === 'eu' ? 'eu.' : ''}sendgrid.com/v3/mail/send`,
    headers: { Authorization: `Bearer ${c.api_key}` },
    json: {
      personalizations: [{ to: [{ email: m.to }] }],
      from: person(m.from),
      reply_to: m.replyTo && { email: m.replyTo },
      subject: m.subject,
      content: [
        { type: 'text/plain', value: m.text },
        { type: 'text/html', value: m.html },
      ],
    },
  }),
  // https://documentation.mailgun.com/docs/mailgun/api-reference/send/mailgun/messages/post-v3--domain-name--messages
  mailgun: (m, c) => ({
    url: `https://api.${c.region === 'eu' ? 'eu.' : ''}mailgun.net/v3/${c.domain || person(m.from).email.split('@')[1]}/messages`,
    headers: { Authorization: `Basic ${base64(`api:${c.api_key}`)}` },
    form: { from: line(m.from), to: m.to, subject: m.subject, html: m.html, text: m.text, ...(m.replyTo && { 'h:Reply-To': m.replyTo }) },
  }),
  // https://postmarkapp.com/developer/api/email-api
  postmark: (m, c) => ({
    url: 'https://api.postmarkapp.com/email',
    headers: { 'X-Postmark-Server-Token': c.api_key },
    json: { From: line(m.from), To: m.to, ReplyTo: m.replyTo, Subject: m.subject, HtmlBody: m.html, TextBody: m.text, MessageStream: 'outbound' },
  }),
  // https://developers.mailersend.com/api/v1/email.html
  mailersend: (m, c) => ({
    url: 'https://api.mailersend.com/v1/email',
    headers: { Authorization: `Bearer ${c.api_key}` },
    json: { from: person(m.from), to: [{ email: m.to }], reply_to: m.replyTo && { email: m.replyTo }, subject: m.subject, html: m.html, text: m.text },
  }),
};

/** What went wrong, wherever the company puts it. */
function reason(body: any): string | undefined {
  const { error, errors, data } = body ?? {};
  const found = [error?.details?.[0]?.message, error?.message, Array.isArray(errors) && errors[0]?.message, data?.message, body?.message, body?.Message];
  return found.find((text) => typeof text === 'string' && text);
}

export async function sendWith(id: MailerId, credentials: Credentials, mail: Mail): Promise<void> {
  const { name } = mailerInfo(id);
  const { url, headers, json, form, check } = await CALLS[id](mail, credentials);
  const res = await fetch(url, {
    method: 'POST',
    headers: { Accept: 'application/json', ...headers, ...(json ? { 'Content-Type': 'application/json' } : {}) },
    body: form ? new URLSearchParams(form) : JSON.stringify(json),
    signal: AbortSignal.timeout(id === 'gmail' ? 25_000 : 10_000),
  }).catch(() => {
    if (id === 'gmail') throw new Error('Google did not answer. Look in the Sent folder of your Gmail before you try again.');
    throw new Error(`${name} did not answer. Try again in a minute.`);
  });
  if (check) return check(res);
  if (res.ok) return void (await res.body?.cancel());
  const body = await res.json().catch(() => null);
  throw new Error(`${name}: ${reason(body) ?? ([401, 403].includes(res.status) ? 'The key was not accepted' : `HTTP ${res.status}`)}`);
}
