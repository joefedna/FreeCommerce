// The companies that can send a store's email, and what each one needs from the owner.
// The dashboard shows its forms from this list, and lib/mail-send.ts talks to them.

export type MailerField = {
  key: string;
  label: string;
  hint?: string;
  placeholder?: string;
  /** Never shown again once it is saved. */
  secret?: boolean;
  optional?: boolean;
  /** The first one is the usual one. */
  options?: { value: string; label: string }[];
  pattern?: string;
};
type MailerInfo = { name: string; domains: string; keys: string; keysAt: string; note?: string; /** Sends from the owner's own address, so there is no sender to enter. */ ownAddress?: boolean; fields: MailerField[] };

/** Runs in the owner's Google account. It can send email as them, and not read any. */
export const GMAIL_SCRIPT = `// Sends the email of your online store from your Gmail.
function doPost(e) {
  try {
    var mail = JSON.parse(e.postData.contents);
    var message = { to: mail.to, subject: mail.subject, body: mail.text, htmlBody: mail.html, name: mail.name };
    if (mail.replyTo) message.replyTo = mail.replyTo;
    MailApp.sendEmail(message);
    return answer({ ok: true });
  } catch (error) {
    return answer({ ok: false, error: String(error.message || error) });
  }
}

function doGet() {
  return ContentService.createTextOutput('It works. Paste the address of this page into your store.');
}

function answer(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}
`;

const key = (label: string, more?: Partial<MailerField>): MailerField => ({ key: 'api_key', label, secret: true, ...more });

export const MAILERS = {
  gmail: {
    name: 'Gmail (free, no domain needed)',
    domains: 'https://script.google.com/home',
    keys: 'https://script.google.com/home/projects/create',
    keysAt: 'Google Apps Script',
    ownAddress: true,
    fields: [
      {
        key: 'url',
        label: 'Web app address',
        placeholder: 'https://script.google.com/macros/s/.../exec',
        hint: 'It ends in /exec. Keep it to yourself: whoever has it can send email from your Gmail.',
        // Whoever has it can send, so it is kept like a key.
        secret: true,
        pattern: 'https://script[.]google[.]com/(a/)?macros/([a-zA-Z0-9.\\-]+/)?s/[a-zA-Z0-9_\\-]+/exec',
      },
    ],
  },
  resend: {
    name: 'Resend',
    domains: 'https://resend.com/domains',
    keys: 'https://resend.com/api-keys',
    keysAt: 'API Keys',
    fields: [key('API key', { placeholder: 're_...', pattern: 're_.+' })],
  },
  brevo: {
    name: 'Brevo',
    domains: 'https://app.brevo.com/senders/domain/list',
    keys: 'https://app.brevo.com/settings/keys/api',
    keysAt: 'SMTP & API > API keys',
    note: 'Brevo can block addresses it does not know. If the test fails, turn that off for API keys under Security > Authorised IPs.',
    fields: [key('API key', { placeholder: 'xkeysib-...', hint: 'An API key, not an SMTP key.' })],
  },
  zeptomail: {
    name: 'ZeptoMail by Zoho',
    domains: 'https://www.zoho.com/zeptomail/',
    keys: 'https://www.zoho.com/zeptomail/help/api-home.html',
    keysAt: 'Mail Agents > SMTP/API',
    fields: [
      key('Send Mail token'),
      {
        key: 'region',
        label: 'Your Zoho account is in',
        options: [
          { value: 'in', label: 'India (zoho.in)' },
          { value: 'com', label: 'United States (zoho.com)' },
          { value: 'eu', label: 'Europe (zoho.eu)' },
        ],
      },
    ],
  },
  ses: {
    name: 'Amazon SES',
    domains: 'https://console.aws.amazon.com/ses/home#/identities',
    keys: 'https://console.aws.amazon.com/iam/home#/users',
    keysAt: 'IAM > Users',
    note: 'The user needs the permission ses:SendEmail. A new account only sends to addresses you verified, until Amazon gives you production access.',
    fields: [
      { key: 'access_key_id', label: 'Access key ID', placeholder: 'AKIA...', pattern: '[A-Z0-9]{16,128}' },
      { key: 'secret_access_key', label: 'Secret access key', secret: true },
      { key: 'region', label: 'Region', placeholder: 'ap-south-1', hint: 'Where you verified your domain. Mumbai is ap-south-1.', pattern: '[a-z]{2}(-[a-z]+)+-[0-9]' },
    ],
  },
  sendgrid: {
    name: 'SendGrid',
    domains: 'https://app.sendgrid.com/settings/sender_auth',
    keys: 'https://app.sendgrid.com/settings/api_keys',
    keysAt: 'Settings > API Keys',
    fields: [
      key('API key', { placeholder: 'SG....', hint: 'It needs the permission Mail Send.' }),
      {
        key: 'region',
        label: 'Region',
        options: [
          { value: 'global', label: 'Global' },
          { value: 'eu', label: 'Europe' },
        ],
      },
    ],
  },
  mailgun: {
    name: 'Mailgun',
    domains: 'https://app.mailgun.com/mg/sending/domains',
    keys: 'https://app.mailgun.com/settings/api_security',
    keysAt: 'API Security',
    fields: [
      key('API key'),
      {
        key: 'region',
        label: 'Region of your domain',
        options: [
          { value: 'us', label: 'United States' },
          { value: 'eu', label: 'Europe' },
        ],
      },
      {
        key: 'domain',
        label: 'Domain at Mailgun (optional)',
        placeholder: 'mg.mystore.in',
        hint: 'Only if it differs from the domain you send from.',
        optional: true,
        pattern: '[a-zA-Z0-9\\-]+([.][a-zA-Z0-9\\-]+)+',
      },
    ],
  },
  postmark: {
    name: 'Postmark',
    domains: 'https://account.postmarkapp.com/signature_domains',
    keys: 'https://account.postmarkapp.com/servers',
    keysAt: 'your server > API Tokens',
    fields: [key('Server API token')],
  },
  mailersend: {
    name: 'MailerSend',
    domains: 'https://app.mailersend.com/domains',
    keys: 'https://app.mailersend.com/api-tokens',
    keysAt: 'API tokens',
    fields: [key('API token', { placeholder: 'mlsn....' })],
  },
} satisfies Record<string, MailerInfo>;

export type MailerId = keyof typeof MAILERS;
export const MAILER_IDS = Object.keys(MAILERS) as [MailerId, ...MailerId[]];
export const mailerInfo = (id: MailerId): MailerInfo => MAILERS[id];
export type Credentials = Record<string, string>;
