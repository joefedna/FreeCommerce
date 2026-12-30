import { createRoute, z } from '@hono/zod-openapi';
import { getDb, type Database } from '../db';
import { adminOnly, authMiddleware, generateSecret, hashKey } from '../middleware/auth';
import { createRouter, jsonBody, jsonOk, pathParam, secured } from '../lib/router';
import { isPending } from '../lib/settings';
import { checkPassword, hashPassword, ROLES } from '../lib/staff';
import { ApiError, now, uuid } from '../types';

const SESSION_DAYS = 14;
const INVITE_DAYS = 7;
const MAX_FAILURES = 10;
const LOCK_MINUTES = 15;

const app = createRouter();
const tags = ['Staff'];
const meta = { tags, security: secured };
const later = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

const format = (s: any) => ({
  id: s.id as string,
  email: s.email as string,
  name: s.name as string,
  role: s.role as string,
  joined: Boolean(s.password_hash),
  last_login_at: s.last_login_at as string | null,
});

async function find(db: Database, id: string) {
  const [person] = await db.query<any>(`SELECT * FROM staff WHERE id = ?`, [id]);
  if (!person) throw ApiError.notFound('Staff member not found');
  return person;
}

export async function startSession(db: Database, person: any, posOnly = false) {
  const token = `st_${generateSecret()}`;
  const expires_at = later(SESSION_DAYS * 24 * 60);
  await db.batch([
    {
      sql: `INSERT INTO staff_sessions (token_hash, staff_id, expires_at, pos_only) VALUES (?, ?, ?, ?)`,
      params: [await hashKey(token), person.id, expires_at, posOnly ? 1 : 0],
    },
    {
      // A PIN says nothing about the password, so it does not clear its wrong tries.
      sql: posOnly
        ? `UPDATE staff SET pin_failures = 0, pin_locked_until = NULL, last_login_at = ? WHERE id = ?`
        : `UPDATE staff SET failed_logins = 0, locked_until = NULL, last_login_at = ? WHERE id = ?`,
      params: [now(), person.id],
    },
    { sql: `DELETE FROM staff_sessions WHERE expires_at < ?`, params: [now()] },
  ]);
  return { token, expires_at, staff: format({ ...person, last_login_at: now() }) };
}

// ------------------------------------------------------------
// Without signing in
// ------------------------------------------------------------

app.openapi(
  createRoute({
    tags,
    method: 'post',
    path: '/login',
    summary: 'Sign in to the dashboard',
    request: { body: jsonBody(z.object({ email: z.string().trim().toLowerCase().max(200), password: z.string().max(200) })) },
    responses: jsonOk('Token to use as the bearer token'),
  }),
  async (c) => {
    const { email, password } = c.req.valid('json');
    const db = getDb(c.var.db);
    const [person] = await db.query<any>(`SELECT * FROM staff WHERE email = ?`, [email]);
    if (person?.locked_until > now()) {
      throw new ApiError('locked', 429, `Too many wrong passwords. Try again in ${LOCK_MINUTES} minutes.`);
    }
    if (!(await checkPassword(password, person?.password_hash)) || !person?.password_hash) {
      if (person) {
        await db.run(
          `UPDATE staff SET locked_until = CASE WHEN failed_logins + 1 >= ? THEN ? ELSE NULL END,
             failed_logins = CASE WHEN failed_logins + 1 >= ? THEN 0 ELSE failed_logins + 1 END WHERE id = ?`,
          [MAX_FAILURES, later(LOCK_MINUTES), MAX_FAILURES, person.id]
        );
      }
      throw ApiError.unauthorized('Wrong email or password');
    }
    return c.json(await startSession(db, person), 200);
  }
);

app.openapi(
  createRoute({
    tags,
    method: 'post',
    path: '/join',
    summary: 'Accept an invitation and choose a password',
    request: { body: jsonBody(z.object({ invite: z.string().max(200), password: z.string().max(200) })) },
    responses: jsonOk('Token to use as the bearer token'),
  }),
  async (c) => {
    const { invite, password } = c.req.valid('json');
    const db = getDb(c.var.db);
    const [person] = await db.query<any>(
      `SELECT * FROM staff WHERE invite_hash = ? AND invite_expires_at > ?`,
      [await hashKey(invite), now()]
    );
    if (!person) throw ApiError.invalidRequest('This invitation has expired or was used. Ask for a new one.');
    const password_hash = await hashPassword(password);
    const { failed } = await db.batch([
      {
        sql: `UPDATE staff SET password_hash = ?, invite_hash = NULL WHERE id = ? AND invite_hash = ?`,
        params: [password_hash, person.id, person.invite_hash],
        mustChange: true,
      },
      // An invitation also resets a password, so older sessions end.
      { sql: `DELETE FROM staff_sessions WHERE staff_id = ?`, params: [person.id] },
    ]);
    if (failed !== null) throw ApiError.invalidRequest('This invitation has expired or was used. Ask for a new one.');
    return c.json(await startSession(db, { ...person, password_hash }), 200);
  }
);

// ------------------------------------------------------------
// Signed in
// ------------------------------------------------------------

app.use('*', authMiddleware);

app.openapi(
  createRoute({ ...meta, method: 'get', path: '/me', summary: 'Who is signed in', responses: jsonOk('Null for the API key') }),
  async (c) => {
    if (c.var.auth.role !== 'admin') throw ApiError.forbidden('Admin access required');
    const { staff, pos_only } = c.var.auth;
    const allowance = await getDb(c.var.db).allowance();
    const plan = allowance && { ...allowance, account_url: c.env.ACCOUNT_URL ?? null };
    const role = staff?.role ?? 'admin';
    const setup_pending = role === 'admin' && (await isPending(getDb(c.var.db)));
    return c.json({ staff: staff ?? null, role, plan, setup_pending, pos_only: Boolean(pos_only) }, 200);
  }
);

app.openapi(
  createRoute({ ...meta, method: 'post', path: '/logout', summary: 'Sign out', responses: jsonOk('Signed out') }),
  async (c) => {
    await getDb(c.var.db).run(`DELETE FROM staff_sessions WHERE token_hash = ?`, [
      await hashKey(c.req.header('Authorization')!.slice(7)),
    ]);
    return c.json({ ok: true }, 200);
  }
);

app.use('*', adminOnly);

app.openapi(
  createRoute({ ...meta, method: 'get', path: '/', summary: 'List staff', responses: jsonOk('Staff') }),
  async (c) =>
    c.json({ items: (await getDb(c.var.db).query(`SELECT * FROM staff ORDER BY name`)).map(format) }, 200)
);

app.openapi(
  createRoute({
    ...meta,
    method: 'get',
    path: '/activity',
    summary: 'What staff changed',
    description: 'The 200 most recent changes. They are kept for 90 days.',
    responses: jsonOk('Activity'),
  }),
  async (c) =>
    c.json(
      {
        items: await getDb(c.var.db).query(
          `SELECT actor, method, path, created_at FROM activity ORDER BY created_at DESC LIMIT 200`
        ),
      },
      200
    )
);

const Role = z.enum(ROLES).openapi({
  description:
    'admin does everything. manager runs the shop but cannot change payments, settings or staff. orders handles orders and customers without refunds. catalog handles products and stock. store_manager and store_staff only open the point of sale: store_staff sells at the prices of the store, and store_manager also changes prices, gives discounts, takes items back and sees the reports.',
});

async function invite(db: Database, id: string) {
  const code = generateSecret();
  await db.run(`UPDATE staff SET invite_hash = ?, invite_expires_at = ? WHERE id = ?`, [
    await hashKey(code),
    later(INVITE_DAYS * 24 * 60),
    id,
  ]);
  return code;
}

app.openapi(
  createRoute({
    ...meta,
    method: 'post',
    path: '/',
    summary: 'Invite someone',
    request: {
      body: jsonBody(
        z.object({
          email: z.string().trim().toLowerCase().email().max(200),
          name: z.string().trim().min(1).max(100),
          role: Role,
        })
      ),
    },
    responses: jsonOk('The person and a single-use invitation code, shown once. It works for 7 days'),
  }),
  async (c) => {
    const { email, name, role } = c.req.valid('json');
    const db = getDb(c.var.db);
    const id = uuid();
    const { changes } = await db.run(
      `INSERT OR IGNORE INTO staff (id, email, name, role, created_at) VALUES (?, ?, ?, ?, ?)`,
      [id, email, name, role, now()]
    );
    if (!changes) throw ApiError.conflict('Someone with that email already works here');
    const code = await invite(db, id);
    return c.json({ staff: format(await find(db, id)), invite: code }, 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'post',
    path: '/{id}/invite',
    summary: 'Make a new invitation',
    description: 'Also how someone who forgot their password chooses a new one.',
    request: { params: pathParam('id') },
    responses: jsonOk('Invitation code'),
  }),
  async (c) => {
    const db = getDb(c.var.db);
    const person = await find(db, c.req.valid('param').id);
    return c.json({ staff: format(person), invite: await invite(db, person.id) }, 200);
  }
);

const notSelf = (c: { var: { auth: { staff?: { id: string } } } }, id: string) => {
  if (c.var.auth.staff?.id === id) throw ApiError.invalidRequest('Ask another admin to change your own access');
};

app.openapi(
  createRoute({
    ...meta,
    method: 'patch',
    path: '/{id}',
    summary: 'Change a name or role',
    request: {
      params: pathParam('id'),
      body: jsonBody(z.object({ name: z.string().trim().min(1).max(100).optional(), role: Role.optional() })),
    },
    responses: jsonOk('Staff member'),
  }),
  async (c) => {
    const { id } = c.req.valid('param');
    const { name, role } = c.req.valid('json');
    const db = getDb(c.var.db);
    const person = await find(db, id);
    if (role && role !== person.role) notSelf(c, id);
    await db.run(`UPDATE staff SET name = ?, role = ? WHERE id = ?`, [name ?? person.name, role ?? person.role, id]);
    return c.json(format(await find(db, id)), 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'delete',
    path: '/{id}',
    summary: 'Remove someone',
    description: 'Ends their sessions at once.',
    request: { params: pathParam('id') },
    responses: jsonOk('Removed'),
  }),
  async (c) => {
    const { id } = c.req.valid('param');
    const db = getDb(c.var.db);
    await find(db, id);
    notSelf(c, id);
    await db.batch([
      { sql: `DELETE FROM staff_sessions WHERE staff_id = ?`, params: [id] },
      { sql: `DELETE FROM staff WHERE id = ?`, params: [id] },
    ]);
    return c.json({ deleted: true }, 200);
  }
);

export { app as staff };
