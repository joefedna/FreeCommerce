import { createMiddleware } from 'hono/factory';
import { getDb } from '../db';
import { mayUse, onlySells, POS_PATHS } from '../lib/staff';
import { ApiError, now, uuid, type HonoEnv } from '../types';

// ============================================================
// AUTH MIDDLEWARE
// ============================================================

export const authMiddleware = createMiddleware<HonoEnv>(async (c, next) => {
  const authHeader = c.req.header('Authorization');

  if (!authHeader?.startsWith('Bearer ')) {
    throw ApiError.unauthorized('Missing or invalid Authorization header');
  }

  const token = authHeader.slice(7);
  const db = getDb(c.var.db);

  if (token.startsWith('st_')) {
    const [staff] = await db.query<any>(
      `SELECT s.id, s.name, s.email, s.role, t.pos_only FROM staff_sessions t JOIN staff s ON s.id = t.staff_id
       WHERE t.token_hash = ? AND t.expires_at > ?`,
      [await hashKey(token), now()]
    );
    if (!staff) throw ApiError.unauthorized('Your session has ended. Sign in again.');
    const { pos_only, ...person } = staff;
    if (pos_only && !POS_PATHS.test(c.req.path)) {
      throw ApiError.forbidden('You signed in with a PIN, which only opens the point of sale. Sign in with your password.');
    }
    // Also for what everyone may read, because signed-in staff see drafts there.
    if (onlySells(person.role) && !POS_PATHS.test(c.req.path)) {
      throw ApiError.forbidden('Your account only opens the point of sale. Ask an admin of the store.');
    }
    c.set('auth', { role: 'admin', staff: person, pos_only: Boolean(pos_only) });
    await next();
    return;
  }

  const isOAuthToken = token.length === 64 && /^[a-f0-9]+$/.test(token);
  if (isOAuthToken) {
    const tokenHash = await hashKey(token);
    const oauthResult = await db.query<any>(
      `SELECT t.*, c.email as customer_email
       FROM oauth_tokens t
       JOIN customers c ON t.customer_id = c.id
       WHERE t.access_token_hash = ? AND t.access_expires_at > ?
       LIMIT 1`,
      [tokenHash, now()]
    );

    if (oauthResult.length > 0) {
      const row = oauthResult[0];
      c.set('auth', {
        role: 'oauth',
        oauthScopes: row.scope?.split(' ') || [],
        customerEmail: row.customer_email,
      });

      await next();
      return;
    }
  }

  const keyHash = await hashKey(token);
  const result = await db.query<any>(
    `SELECT role FROM api_keys WHERE key_hash = ? LIMIT 1`,
    [keyHash]
  );

  if (result.length === 0) {
    throw ApiError.unauthorized('Invalid API key');
  }

  c.set('auth', {
    role: result[0].role,
  });

  await next();
});

export const adminOnly = createMiddleware<HonoEnv>(async (c, next) => {
  const auth = c.get('auth');

  if (auth.role !== 'admin') {
    throw ApiError.forbidden('Admin access required');
  }
  if (auth.staff && !mayUse(auth.staff.role, c.req.method, c.req.path)) {
    throw ApiError.forbidden('Your account cannot do this. Ask an admin of the store.');
  }

  await next();

  // Working out a price changes nothing.
  if (c.req.method !== 'GET' && c.req.path !== '/v1/pos/quote' && !c.error && c.res.ok) {
    c.executionCtx.waitUntil(
      getDb(c.var.db).run(`INSERT INTO activity (id, actor, method, path, created_at) VALUES (?, ?, ?, ?, ?)`, [
        uuid(),
        auth.staff?.name ?? 'API key',
        c.req.method,
        c.req.path,
        now(),
      ])
    );
  }
});

export function requireScope(...requiredScopes: string[]) {
  return createMiddleware<HonoEnv>(async (c, next) => {
    const auth = c.get('auth');

    if (auth.role === 'oauth') {
      const hasAllScopes = requiredScopes.every(
        (scope) => auth.oauthScopes?.includes(scope)
      );
      if (!hasAllScopes) {
        throw ApiError.forbidden(`Required scopes: ${requiredScopes.join(', ')}`);
      }
    }

    await next();
  });
}

export async function hashKey(key: string): Promise<string> {
  const data = new TextEncoder().encode(key);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function generateSecret(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function generateApiKey(prefix: 'pk' | 'sk'): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const key = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${prefix}_${key}`;
}
