import { createRoute, z } from '@hono/zod-openapi';
import type { Context } from 'hono';
import { getDb, type Database } from '../db';
import { adminOnly, authMiddleware, hashKey } from '../middleware/auth';
import { changeLook } from '../lib/design';
import { getEmailConfig } from '../lib/email';
import { Gstin, INDIAN_STATES } from '../lib/india';
import { createRouter, jsonBody, jsonOk, secured } from '../lib/router';
import { addSamples, refreshPages, removeSamples, SAMPLE_KINDS, samplesLeft } from '../lib/samples';
import { StoreSettings, Storefront, getSettings, isPending, readConfig, saveSettings, SETUP_PENDING, writeConfig } from '../lib/settings';
import { newStorefrontKey } from '../lib/storefront-key';
import { hashPassword } from '../lib/staff';
import { getActiveGateway } from '../payments/config';
import { ApiError, isLocal, now, publicOrigin, uuid, type HonoEnv } from '../types';
import { startSession } from './staff';

// A new store belongs to whoever sets it up first. On the internet that takes the setup
// code, a secret that only the owner of the Cloudflare account can choose or change. A server
// can leave a new store open for its first hour instead, so that nobody has to copy a code.

const MIN_CODE = 16;
/** There while the dashboard lists what a new store still needs. */
const CHECKLIST = 'setup.checklist';
const app = createRouter();
const tags = ['Setup'];

const codeOf = (c: Context<HonoEnv>) => {
  const code = c.env.SETUP_CODE?.trim() ?? '';
  return code.length >= MIN_CODE ? code : null;
};

async function checkCode(c: Context<HonoEnv>, given: string | undefined) {
  const code = codeOf(c);
  if (!code) {
    throw new ApiError(
      'setup_code_missing',
      403,
      `Add a secret named SETUP_CODE, with at least ${MIN_CODE} characters, to this Worker first`
    );
  }
  // Comparing hashes takes the same time however much of the code is right.
  if ((await hashKey(given?.trim() ?? '')) !== (await hashKey(code))) {
    throw new ApiError('wrong_setup_code', 403, 'That is not the setup code');
  }
}

/** Whether a new store can be set up without the code. */
const isOpen = (c: Context<HonoEnv>) => isLocal(c) || Number(c.env.SETUP_OPEN_UNTIL) * 1000 > Date.now();

const isReady = async (db: Database) => (await db.query(`SELECT 1 FROM api_keys LIMIT 1`)).length > 0;

app.openapi(
  createRoute({
    tags,
    method: 'get',
    path: '/',
    summary: 'Whether the store is set up',
    description: '`ready` once it has an owner, `done` once they have also answered the other questions of /setup.',
    responses: jsonOk('ready, done, whether a setup code is needed, and whether one is set'),
  }),
  async (c) => {
    const db = getDb(c.var.db);
    const ready = await isReady(db);
    return c.json(
      {
        ready,
        done: ready && !(await isPending(db)),
        needs_code: !isOpen(c),
        has_code: Boolean(codeOf(c)),
        // Where to change that code: in Cloudflare, or on a server of one's own.
        server: Boolean(c.env.CLIENT_IP_HEADER),
        account_url: c.env.ACCOUNT_URL ?? null,
        // Whether someone who works here can get a link for a new password by email.
        reset_by_email: ready && (await getEmailConfig(db, 'team_reset')) !== null,
      },
      200
    );
  }
);

const Email = z.string().trim().toLowerCase().email().max(200);

app.openapi(
  createRoute({
    tags,
    method: 'post',
    path: '/owner',
    summary: 'Set up the store',
    description: 'Creates the owner of a new store and signs them in. Works once. The store opens with sample products, collections and pages.',
    request: {
      body: jsonBody(
        z.object({
          setup_code: z.string().max(200).optional(),
          store_name: z.string().trim().min(1).max(80),
          name: z.string().trim().min(1).max(100),
          email: Email,
          password: z.string().max(200),
          samples: z.boolean().default(true).openapi({ description: 'False for an empty store' }),
        })
      ),
    },
    responses: jsonOk('Token to use as the bearer token'),
  }),
  async (c) => {
    const body = c.req.valid('json');
    const db = getDb(c.var.db);
    const taken = () => ApiError.conflict('This store is already set up. Sign in instead.');
    if (await isReady(db)) throw taken();
    if (!isOpen(c)) await checkCode(c, body.setup_code);

    const id = uuid();
    const { statements } = await newStorefrontKey();
    const { failed } = await db.batch([
      // Two people setting up at once: only the first one changes anything.
      {
        sql: `INSERT INTO staff (id, email, name, role, password_hash, created_at)
              SELECT ?, ?, ?, 'admin', ?, ? WHERE NOT EXISTS (SELECT 1 FROM api_keys)`,
        params: [id, body.email, body.name, await hashPassword(body.password), now()],
        mustChange: true,
      },
      ...statements,
    ]);
    if (failed !== null) throw taken();

    const settings = await getSettings(db);
    await saveSettings(db, {
      ...settings,
      store_name: body.store_name,
      storefront: { ...settings.storefront, url: c.env.ASSETS ? publicOrigin(c) : settings.storefront.url, contact_email: body.email },
    });
    await writeConfig(db, SETUP_PENDING, '1');
    await writeConfig(db, CHECKLIST, '1');
    // Without its pages, the store has no photos to show.
    if (body.samples && c.env.ASSETS) {
      await addSamples(db, publicOrigin(c)).catch((err) => console.error('The samples were not added', err));
    }
    const [person] = await db.query<any>(`SELECT * FROM staff WHERE id = ?`, [id]);
    return c.json(await startSession(db, person), 200);
  }
);

const admin = { tags, security: secured };
app.use('/finish', authMiddleware, adminOnly);
const Paise = z.number().int().min(0).max(10_000_000);

app.openapi(
  createRoute({
    ...admin,
    method: 'post',
    path: '/finish',
    summary: 'Answer the other questions of the setup',
    description: 'Saves what a new store needs to know. What is left out stays as it is.',
    request: {
      body: jsonBody(
        z.object({
          store_name: StoreSettings.shape.store_name.optional(),
          contact_email: Storefront.shape.contact_email.removeDefault().optional(),
          contact_phone: Storefront.shape.contact_phone.removeDefault().optional(),
          whatsapp: Storefront.shape.whatsapp.removeDefault().optional(),
          instagram: Storefront.shape.instagram.removeDefault().optional(),
          legal_name: z.string().trim().max(120).optional(),
          address: z.string().trim().max(300).optional(),
          state: z.enum(INDIAN_STATES).nullable().optional(),
          gstin: Gstin.optional(),
          gst_rate_percent: z.number().min(0).max(100).optional(),
          delivery_cents: Paise.optional(),
          free_above_cents: Paise.nullable().optional(),
          cod: z.boolean().optional(),
          returns_days: z.number().int().min(1).max(365).nullable().optional().openapi({ description: 'Null for no returns' }),
        })
      ),
    },
    responses: jsonOk('Set up'),
  }),
  async (c) => {
    const { store_name, contact_email, contact_phone, whatsapp, instagram, legal_name, address, state, gstin, gst_rate_percent, ...body } = c.req.valid('json');
    const db = getDb(c.var.db);
    const before = await getSettings(db, c.env.STORE_NAME);
    /** Only what was sent. */
    const given = <T extends object>(values: T) => Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined)) as Partial<T>;
    const [rate, ...rates] = before.shipping_rates;
    const { delivery_cents, free_above_cents, cod, returns_days } = body;
    const look = given({ contact_email, contact_phone, whatsapp, instagram, contact_address: address });
    await saveSettings(db, {
      ...before,
      ...given({ store_name, gst_rate_percent }),
      business: { ...before.business, ...given({ legal_name, address, state, gstin }) },
      shipping_rates: [{ ...rate, ...given({ amount_cents: delivery_cents, free_above_cents }) }, ...rates],
      ...(cod !== undefined && { cod: { ...before.cod, enabled: cod } }),
      ...(returns_days !== undefined && { returns: { enabled: returns_days !== null, days: returns_days ?? before.returns.days } }),
    });
    await changeLook(db, (now) => ({ ...now, ...look }));
    await refreshPages(db, before, await getSettings(db));
    await db.run(`DELETE FROM config WHERE key = ?`, [SETUP_PENDING]);
    return c.json({ ok: true as const }, 200);
  }
);

app.openapi(
  createRoute({
    tags,
    method: 'post',
    path: '/recover',
    summary: 'Get back in with the setup code',
    description: 'Sets a new password for an admin. An email that has no account yet gets one.',
    request: {
      body: jsonBody(z.object({ setup_code: z.string().max(200), email: Email, password: z.string().max(200) })),
    },
    responses: jsonOk('Token to use as the bearer token'),
  }),
  async (c) => {
    const { setup_code, email, password } = c.req.valid('json');
    const db = getDb(c.var.db);
    await checkCode(c, setup_code);
    if (!(await isReady(db))) throw ApiError.conflict('This store is not set up yet');
    const password_hash = await hashPassword(password);
    await db.batch([
      {
        sql: `INSERT INTO staff (id, email, name, role, password_hash, created_at) VALUES (?, ?, ?, 'admin', ?, ?)
              ON CONFLICT(email) DO UPDATE SET role = 'admin', password_hash = excluded.password_hash, invite_hash = NULL`,
        params: [uuid(), email, email.split('@')[0], password_hash, now()],
      },
      { sql: `DELETE FROM staff_sessions WHERE staff_id = (SELECT id FROM staff WHERE email = ?)`, params: [email] },
    ]);
    const [person] = await db.query<any>(`SELECT * FROM staff WHERE email = ?`, [email]);
    return c.json(await startSession(db, person), 200);
  }
);

app.openapi(
  createRoute({
    tags,
    method: 'post',
    path: '/init',
    summary: 'Set up with API keys only',
    description: 'For stores without the dashboard. Stores keys made elsewhere, and works only while there are none.',
    request: {
      body: jsonBody(
        z.object({
          setup_code: z.string().max(200).optional(),
          keys: z
            .array(
              z.object({
                id: z.string().uuid(),
                key_hash: z.string(),
                key_prefix: z.string(),
                role: z.enum(['public', 'admin']),
              })
            )
            .min(1),
        })
      ),
    },
    responses: jsonOk('Keys created'),
  }),
  async (c) => {
    const { keys, setup_code } = c.req.valid('json');
    const db = getDb(c.var.db);
    const taken = () => ApiError.conflict('API keys already exist. Use the admin key to manage keys.');
    if (await isReady(db)) throw taken();
    if (!isOpen(c)) await checkCode(c, setup_code);
    const { failed } = await db.batch(
      keys.map((key, i) => ({
        sql: `INSERT INTO api_keys (id, key_hash, key_prefix, role, created_at)
              SELECT ?, ?, ?, ?, ? ${i ? '' : 'WHERE NOT EXISTS (SELECT 1 FROM api_keys)'}`,
        params: [key.id, key.key_hash, key.key_prefix, key.role, now()],
        mustChange: true,
      }))
    );
    if (failed !== null) throw taken();
    return c.json({ ok: true as const }, 200);
  }
);

// ============================================================
// AFTER THE SETUP
// ============================================================

/** Apart from the setup, whose requests are limited like those for signing in. */
const list = createRouter();
list.use('*', authMiddleware, adminOnly);

list.openapi(
  createRoute({ ...admin, method: 'get', path: '/', summary: 'What a new store still needs', responses: jsonOk('The list, null once it was put away, and the samples that nobody has changed') }),
  async (c) => {
    const db = getDb(c.var.db);
    const samples = await samplesLeft(db);
    // Other pages ask for the samples also after the list was put away.
    if (!(await readConfig(db, CHECKLIST))) return c.json({ checklist: null, samples }, 200);
    const [settings, email, pending, [{ own }], gateway, mailer] = await Promise.all([
      getSettings(db),
      getEmailConfig(db),
      isPending(db),
      db.query<{ own: number }>(`SELECT COUNT(*) AS own FROM products WHERE archived = 0`),
      getActiveGateway(db),
      db.mailer(),
    ]);
    return c.json(
      {
        samples,
        checklist: {
          setup: !pending,
          own_products: own - samples.products.length,
          payments: settings.cod.enabled || gateway !== null,
          online_payments: gateway !== null,
          email: Boolean(email),
          basic_email: !email && Boolean(mailer.hosted?.sender),
          // Someone who hosts the store sends its email, and the owner has nothing to do.
          hosted: Boolean(mailer.hosted?.included),
        },
      },
      200
    );
  }
);

list.openapi(
  createRoute({ ...admin, method: 'delete', path: '/', summary: 'Put the list away', responses: jsonOk('Put away') }),
  async (c) => {
    await getDb(c.var.db).run(`DELETE FROM config WHERE key = ?`, [CHECKLIST]);
    return c.json({ ok: true as const }, 200);
  }
);

list.openapi(
  createRoute({
    ...admin,
    method: 'delete',
    path: '/samples/{kind}',
    summary: 'Remove samples of one kind',
    description: 'What you changed stays, and products that were ordered are archived. The sample collections go with the products.',
    request: { params: z.object({ kind: z.enum(SAMPLE_KINDS) }) },
    responses: jsonOk('How many were deleted and archived'),
  }),
  async (c) => c.json(await removeSamples(getDb(c.var.db), c.req.valid('param').kind), 200)
);

export { app as setup, list as checklist };
