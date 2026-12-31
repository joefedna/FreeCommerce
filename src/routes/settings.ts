import { createRoute, z } from '@hono/zod-openapi';
import { getDb } from '../db';
import { authMiddleware, adminOnly, generateSecret } from '../middleware/auth';
import { noteAddress, storeAddress } from '../lib/address';
import { changeLook, getDesign, publishDraft, saveDraft } from '../lib/design';
import { stockOf } from '../lib/theme-store';
import { StoreSettings, Storefront, getSettings, saveSettings } from '../lib/settings';
import { ErrorResponse } from '../schemas';
import { EMAIL_KEY, deliver, emailLayout, emailStates, getEmailConfig, savedEmail, switchEmail } from '../lib/email';
import { EMAIL_IDS, type EmailId } from '../lib/emails';
import type { Included } from '../lib/host';
import { MAILER_IDS, mailerInfo, type Credentials, type MailerId } from '../lib/mailers';
import { createRouter, jsonBody, jsonOk, secured } from '../lib/router';
import { formatInr, writeConfig } from '../lib/settings';
import { TEMPLATES, WHATSAPP_KEY, getWhatsApp, hostedWhatsApp, sendFrom, switchHostedWhatsApp, whatsappSender } from '../lib/whatsapp';
import { COURIER_KEY, getCourier, login, pickupLocations } from '../couriers/shiprocket';
import { ApiError, isLocal, publicOrigin } from '../types';

const app = createRouter();
app.use('*', authMiddleware, adminOnly);

const response = {
  content: { 'application/json': { schema: StoreSettings } },
  description: 'Store settings',
};

const read = createRoute({
  method: 'get',
  path: '/',
  tags: ['Settings'],
  summary: 'Get store name, GST rate and shipping rates',
  security: [{ bearerAuth: [] }],
  responses: { 200: response },
});

app.openapi(read, async (c) => {
  const db = getDb(c.var.db);
  await noteAddress(c, db);
  const settings = await getSettings(db, c.env.STORE_NAME);
  return c.json({ ...settings, storefront: { ...settings.storefront, url: storeAddress(c, settings.storefront.url) } }, 200);
});

const update = createRoute({
  method: 'put',
  path: '/',
  tags: ['Settings'],
  summary: 'Replace store settings',
  security: [{ bearerAuth: [] }],
  request: { body: { content: { 'application/json': { schema: StoreSettings } }, required: true } },
  responses: {
    200: response,
    400: { content: { 'application/json': { schema: ErrorResponse } }, description: 'Invalid' },
  },
});

app.openapi(update, async (c) => {
  const settings = c.req.valid('json');
  await saveSettings(getDb(c.var.db), settings);
  return c.json(settings, 200);
});

// ============================================================
// DESIGN
// ============================================================

const design = { tags: ['Settings'], security: secured };
const Menus = Storefront.pick({ logo_url: true, logo_size: true, logo_size_phone: true, logo_tone: true, header_menu: true, footer_menus: true }).partial();

app.openapi(
  createRoute({
    ...design,
    method: 'get',
    path: '/design',
    summary: 'Get the look that is being worked on',
    description: 'Open `/?preview={token}` to see it. `live` is what shoppers see. `photos` are some that the store has, for the empty places of a theme.',
    responses: jsonOk('Draft'),
  }),
  async (c) => {
    const db = getDb(c.var.db);
    const draft = await getDesign(db, c.env.STORE_NAME);
    return c.json({ ...draft, photos: (await stockOf(db, draft.storefront)).photos }, 200);
  }
);

app.openapi(
  createRoute({
    ...design,
    method: 'put',
    path: '/design',
    summary: 'Save a look without publishing it',
    request: { body: jsonBody(Storefront) },
    responses: jsonOk('Draft'),
  }),
  async (c) => c.json(await saveDraft(getDb(c.var.db), c.req.valid('json')), 200)
);

app.openapi(
  createRoute({ ...design, method: 'post', path: '/design/publish', summary: 'Show the saved look to shoppers', responses: jsonOk('Draft') }),
  async (c) => c.json(await publishDraft(getDb(c.var.db), c.env.STORE_NAME), 200)
);

app.openapi(
  createRoute({
    ...design,
    method: 'patch',
    path: '/design/menus',
    summary: 'Change the logo and menus for shoppers at once',
    description: 'Send only what changes. The rest of a look that is not published yet stays unpublished.',
    request: { body: jsonBody(Menus) },
    responses: jsonOk('Draft'),
  }),
  async (c) => {
    const db = getDb(c.var.db);
    const menus = c.req.valid('json');
    await changeLook(db, (look) => ({ ...look, ...menus }));
    return c.json(await getDesign(db, c.env.STORE_NAME), 200);
  }
);

// ============================================================
// EMAIL
// ============================================================

const email = { tags: ['Settings'], security: secured };
const Inbox = z.string().trim().email().nullable();
const EmailBody = z.object({
  provider: z.enum(['cloudflare', ...MAILER_IDS]).optional().openapi({ description: 'The saved one, or else cloudflare. Without it, an api_key is for Resend' }),
  credentials: z.record(z.string().max(50), z.string().trim().max(500)).default({}).openapi({
    description: `What the provider needs. What you leave out stays as it was saved. ${MAILER_IDS.map((id) => `${id}: ${mailerInfo(id).fields.map((f) => f.key).join(', ')}`).join('. ')}`,
  }),
  api_key: z.string().trim().max(500).optional().openapi({ description: 'Short for credentials.api_key' }),
  from: z
    .string()
    .trim()
    .regex(/^([^<>"]+<[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+>|[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+)$/, 'Use you@yourstore.in or My Store <you@yourstore.in>')
    .optional()
    .openapi({ description: 'Required, unless the provider is gmail, or someone hosts the store and sets the sender' }),
  owner_email: Inbox.default(null).openapi({ description: 'Hears about new orders' }),
  reply_to: Inbox.default(null).openapi({ description: "Where customers' replies go. Null sends them to the sender" }),
});

const planNeeded = ({ name, plan }: Included, what: string, instead: string) =>
  new ApiError('plan_required', 402, `${what} from ${name} is part of ${plan}. ${instead}, or upgrade.`);

const emailStatus = async (db: ReturnType<typeof getDb>) => {
  const [{ config: sender, basicOnly, can, on }, saved, mailer] = await Promise.all([emailStates(db), savedEmail(db), db.mailer()]);
  const config = basicOnly ? null : sender;
  const entered = Object.entries(saved?.credentials ?? {}) as [MailerId, Credentials][];
  // The keys themselves are never shown again.
  const shown = ([id, values]: (typeof entered)[number]) => {
    const secret = new Set(mailerInfo(id).fields.filter((f) => f.secret).map((f) => f.key));
    return [id, Object.fromEntries(Object.entries(values).map(([key, value]) => [key, secret.has(key) ? `...${value.slice(-4)}` : value]))];
  };
  const { sender: _, ...hosted } = mailer.hosted ?? { sender: null };
  return {
    configured: Boolean(config),
    provider: config?.provider ?? null,
    from: config?.from || null,
    owner_email: saved?.owner_email ?? null,
    reply_to: saved?.reply_to ?? null,
    credentials: Object.fromEntries(entered.map(shown)) as Partial<Record<MailerId, Credentials>>,
    cloudflare: mailer.cloudflare,
    /** Set when whoever hosts the store can send its email. Their provider is "cloudflare". */
    hosted: mailer.hosted ? (hosted as Included) : null,
    /** Whoever hosts the store sends the emails that people need to sign in, and no others. */
    basic_only: basicOnly,
    /** Each email: on, off, or null when the store cannot send it. */
    emails: Object.fromEntries(EMAIL_IDS.map((id) => [id, can.has(id) ? on.has(id) : null])) as Record<EmailId, boolean | null>,
  };
};

app.openapi(
  createRoute({
    ...email,
    method: 'put',
    path: '/email/{id}',
    summary: 'Turn one email on or off',
    request: { params: z.object({ id: z.enum(EMAIL_IDS) }), body: jsonBody(z.object({ on: z.boolean() })) },
    responses: jsonOk('Email setup'),
  }),
  async (c) => {
    const db = getDb(c.var.db);
    const { id } = c.req.valid('param');
    const { on } = c.req.valid('json');
    if (on && !(await emailStates(db)).can.has(id)) {
      const { hosted } = await db.mailer();
      if (hosted && !hosted.included) throw planNeeded(hosted, 'This email', 'Connect your own email service');
      throw ApiError.invalidRequest('Set up email first');
    }
    await switchEmail(db, id, on);
    return c.json(await emailStatus(db), 200);
  }
);

app.openapi(
  createRoute({ ...email, method: 'get', path: '/email', summary: 'Get email setup', responses: jsonOk('Email setup') }),
  async (c) => c.json(await emailStatus(getDb(c.var.db)), 200)
);

app.openapi(
  createRoute({
    ...email,
    method: 'put',
    path: '/email',
    summary: 'Choose who sends email',
    description: 'Cloudflare needs no key, but the domain of the sender must be set up under Email Service in your Cloudflare account. The others need credentials: leave out the ones you saved before.',
    request: { body: jsonBody(EmailBody) },
    responses: jsonOk('Email setup'),
  }),
  async (c) => {
    const db = getDb(c.var.db);
    const { api_key, provider: chosen, credentials: typed, from, owner_email, reply_to } = c.req.valid('json');
    const [saved, mailer] = await Promise.all([savedEmail(db), db.mailer()]);
    const provider = chosen ?? (api_key ? 'resend' : (saved?.provider ?? 'cloudflare'));
    const { hosted } = mailer;
    if (hosted && provider === 'cloudflare') {
      if (chosen && !hosted.included) throw planNeeded(hosted, 'Email', 'Choose another provider');
      await writeConfig(db, EMAIL_KEY, JSON.stringify({ ...saved, provider, owner_email, reply_to }));
      return c.json(await emailStatus(db), 200);
    }
    if (!from && (provider === 'cloudflare' || !mailerInfo(provider).ownAddress)) {
      throw ApiError.invalidRequest('Enter the address to send from', { field: 'from' });
    }
    const credentials = { ...saved?.credentials };
    if (provider !== 'cloudflare') {
      const { name, fields } = mailerInfo(provider);
      const given: Credentials = { ...(api_key && { api_key }), ...typed };
      credentials[provider] = Object.fromEntries(
        fields.flatMap(({ key, label, optional, options, pattern }) => {
          // Only what can be left out can also be emptied.
          const value = (optional && given[key] !== undefined ? given[key] : given[key] || credentials[provider]?.[key]) || options?.[0].value || '';
          if (!value) {
            if (optional) return [];
            throw ApiError.invalidRequest(`${name}: enter the ${label}`, { field: key });
          }
          // These become part of the address that is called.
          if ((options && !options.some((o) => o.value === value)) || (pattern && !new RegExp(`^(${pattern})$`).test(value))) {
            throw ApiError.invalidRequest(`${name}: check "${label.replace(' (optional)', '')}"`, { field: key });
          }
          return [[key, value]];
        })
      );
    }
    if (provider === 'cloudflare' && !mailer.cloudflare) {
      throw ApiError.invalidRequest('This store was deployed without Cloudflare email. Add "send_email" to wrangler.jsonc and deploy again, or choose another provider.');
    }
    await writeConfig(db, EMAIL_KEY, JSON.stringify({ provider, from: from ?? saved?.from ?? '', owner_email, reply_to, credentials }));
    return c.json(await emailStatus(db), 200);
  }
);

app.openapi(
  createRoute({ ...email, method: 'delete', path: '/email', summary: 'Stop sending email', responses: jsonOk('Email setup') }),
  async (c) => {
    const db = getDb(c.var.db);
    const [saved, { hosted }] = await Promise.all([savedEmail(db), db.mailer()]);
    if (hosted) {
      if (hosted.included && saved?.provider === 'cloudflare') throw ApiError.invalidRequest('Email is part of your hosting and cannot be turned off');
      await writeConfig(db, EMAIL_KEY, JSON.stringify({ provider: 'cloudflare', owner_email: saved?.owner_email ?? null, reply_to: saved?.reply_to ?? null }));
    } else await db.run(`DELETE FROM config WHERE key = ?`, [EMAIL_KEY]);
    return c.json(await emailStatus(db), 200);
  }
);

app.openapi(
  createRoute({
    ...email,
    method: 'post',
    path: '/email/test',
    summary: 'Send a test email',
    description: 'On localhost, Cloudflare email is only written to the terminal. The answer then has "simulated": true.',
    request: { body: jsonBody(z.object({ to: z.string().trim().email() })) },
    responses: jsonOk('Sent'),
  }),
  async (c) => {
    const db = getDb(c.var.db);
    const config = await getEmailConfig(db);
    if (!config) throw ApiError.invalidRequest('Save your email setup first');
    const { store_name } = await getSettings(db, c.env.STORE_NAME);
    try {
      await deliver(db, config, {
        to: c.req.valid('json').to,
        subject: `Test email from ${store_name}`,
        html: emailLayout(store_name, 'It works', '<p>Your store can send email.</p>'),
      });
    } catch (err) {
      throw new ApiError('email_failed', 502, (err as Error).message);
    }
    return c.json({ sent: true, simulated: config.provider === 'cloudflare' && isLocal(c) }, 200);
  }
);

// ============================================================
// WHATSAPP
// ============================================================

const whatsappStatus = async (db: ReturnType<typeof getDb>) => {
  const [config, hosted] = await Promise.all([getWhatsApp(db), hostedWhatsApp(db)]);
  return {
    configured: Boolean(config),
    enabled: config?.enabled ?? false,
    phone_number_id: config?.phone_number_id ?? null,
    language: config?.language ?? 'en',
    api_version: config?.api_version ?? 'v27.0',
    access_token_hint: config ? `...${config.access_token.slice(-4)}` : null,
    templates: TEMPLATES,
    /** Set when whoever hosts the store has a number for it. It is used while the store's own is not. */
    hosted,
  };
};

app.openapi(
  createRoute({ ...email, method: 'get', path: '/whatsapp', summary: 'Get WhatsApp setup', responses: jsonOk('Setup, and the templates Meta must approve') }),
  async (c) => c.json(await whatsappStatus(getDb(c.var.db)), 200)
);

app.openapi(
  createRoute({
    ...email,
    method: 'put',
    path: '/whatsapp',
    summary: 'Set up order updates on WhatsApp',
    description: 'Uses the WhatsApp Cloud API of Meta. Leave out access_token to keep the saved one.',
    request: {
      body: jsonBody(
        z.object({
          phone_number_id: z.string().trim().regex(/^\d{5,30}$/, 'The phone number ID has digits only. It is not the phone number'),
          access_token: z.string().trim().min(20).max(1000).optional(),
          language: z.string().trim().regex(/^[a-z]{2,3}(_[A-Z]{2})?$/, 'Use a code such as en or en_US').default('en'),
          api_version: z.string().trim().regex(/^v\d{2}\.0$/, 'Use a version such as v27.0').default('v27.0'),
          enabled: z.boolean().default(true),
        })
      ),
    },
    responses: jsonOk('Setup'),
  }),
  async (c) => {
    const db = getDb(c.var.db);
    const body = c.req.valid('json');
    const access_token = body.access_token ?? (await getWhatsApp(db))?.access_token;
    if (!access_token) throw ApiError.invalidRequest('Enter the access token', { field: 'access_token' });
    await writeConfig(db, WHATSAPP_KEY, JSON.stringify({ ...body, access_token }));
    return c.json(await whatsappStatus(db), 200);
  }
);

app.openapi(
  createRoute({
    ...email,
    method: 'put',
    path: '/whatsapp/hosted',
    summary: 'Turn messages from the number of your host on or off',
    description: 'Only for stores that someone hosts. A WhatsApp number of your own is used first.',
    request: { body: jsonBody(z.object({ enabled: z.boolean() })) },
    responses: jsonOk('Setup'),
  }),
  async (c) => {
    const db = getDb(c.var.db);
    const { enabled } = c.req.valid('json');
    const hosted = await hostedWhatsApp(db);
    if (!hosted) throw ApiError.invalidRequest('This store has no host that sends WhatsApp messages. Connect your own number');
    if (enabled && !hosted.included) throw planNeeded(hosted, 'WhatsApp', 'Connect your own number');
    await switchHostedWhatsApp(db, enabled);
    return c.json(await whatsappStatus(db), 200);
  }
);

app.openapi(
  createRoute({ ...email, method: 'delete', path: '/whatsapp', summary: 'Stop using WhatsApp', responses: jsonOk('Setup') }),
  async (c) => {
    const db = getDb(c.var.db);
    await db.run(`DELETE FROM config WHERE key = ?`, [WHATSAPP_KEY]);
    return c.json(await whatsappStatus(db), 200);
  }
);

app.openapi(
  createRoute({
    ...email,
    method: 'post',
    path: '/whatsapp/test',
    summary: 'Send a sample order confirmation',
    request: { body: jsonBody(z.object({ to: z.string().trim().regex(/^(\+?91)?[\s-]*[6-9][\d\s-]{9,14}$/, 'Enter an Indian mobile number') })) },
    responses: jsonOk('Sent'),
  }),
  async (c) => {
    const db = getDb(c.var.db);
    // The store's own number can be tried before it is turned on.
    const own = await getWhatsApp(db);
    const sender = own ? { own } : await whatsappSender(db);
    if (!sender) throw ApiError.invalidRequest('Save your WhatsApp setup first');
    const { store_name } = await getSettings(db, c.env.STORE_NAME);
    try {
      await sendFrom(db, sender, c.req.valid('json').to, 'confirmed', ['Asha', 'ORD-TEST', store_name, formatInr(100_00)]);
    } catch (err) {
      throw new ApiError('whatsapp_failed', 502, `WhatsApp: ${(err as Error).message}`);
    }
    return c.json({ sent: true }, 200);
  }
);

// ============================================================
// COURIER
// ============================================================

const courierStatus = async (db: ReturnType<typeof getDb>, origin: string) => {
  const config = await getCourier(db);
  if (!config) return { configured: false };
  const { password, token, token_at, ...shown } = config;
  return { configured: true, ...shown, webhook_url: `${origin}/v1/webhooks/shipping` };
};

app.openapi(
  createRoute({ ...email, method: 'get', path: '/courier', summary: 'Get courier setup', responses: jsonOk('Shiprocket setup') }),
  async (c) => c.json(await courierStatus(getDb(c.var.db), publicOrigin(c)), 200)
);

const Size = (value: number) => z.number().min(0.5).max(300).default(value);
app.openapi(
  createRoute({
    ...email,
    method: 'put',
    path: '/courier',
    summary: 'Connect Shiprocket',
    description:
      'Signs in to check the details. Without pickup_location the answer lists the pickup addresses of the account, and the first one is used. Leave out password to keep the saved one.',
    request: {
      body: jsonBody(
        z.object({
          email: z.string().trim().email(),
          password: z.string().min(1).max(200).optional(),
          pickup_location: z.string().trim().max(100).optional(),
          length_cm: Size(20),
          breadth_cm: Size(15),
          height_cm: Size(10),
        })
      ),
    },
    responses: jsonOk('Shiprocket setup'),
  }),
  async (c) => {
    const db = getDb(c.var.db);
    const { password: typed, pickup_location, ...body } = c.req.valid('json');
    const saved = await getCourier(db);
    const password = typed ?? (saved?.email === body.email ? saved.password : undefined);
    if (!password) throw ApiError.invalidRequest('Enter the password of the API user', { field: 'password' });
    const token = await login(body.email, password);
    const places = await pickupLocations(token);
    if (!places.length) {
      throw ApiError.invalidRequest('Add a pickup address in Shiprocket first, under Settings > Pickup Addresses');
    }
    const place = places.find((p) => p.name === (pickup_location ?? saved?.pickup_location));
    if (pickup_location && !place) throw ApiError.invalidRequest('Shiprocket has no pickup address with that name');
    const pickup = place ?? places[0];
    await writeConfig(
      db,
      COURIER_KEY,
      JSON.stringify({
        ...body,
        password,
        pickup_location: pickup.name,
        pickup_pin: pickup.pin,
        webhook_key: saved?.webhook_key ?? generateSecret(),
        token,
        token_at: Date.now(),
      })
    );
    return c.json({ ...(await courierStatus(db, publicOrigin(c))), pickup_locations: places }, 200);
  }
);

app.openapi(
  createRoute({ ...email, method: 'delete', path: '/courier', summary: 'Disconnect Shiprocket', responses: jsonOk('Shiprocket setup') }),
  async (c) => {
    const db = getDb(c.var.db);
    await db.run(`DELETE FROM config WHERE key = ?`, [COURIER_KEY]);
    return c.json(await courierStatus(db, publicOrigin(c)), 200);
  }
);

export { app as settings };
