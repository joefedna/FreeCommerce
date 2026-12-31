import { Hono } from 'hono';
import { html } from 'hono/html';
import { getDb, type Database } from '../db';
import { ApiError, isLocal, publicOrigin, uuid, now, type HonoEnv } from '../types';
import { generateSecret, hashKey } from '../middleware/auth';
import { emailLayout, getEmailConfig, sendEmail } from '../lib/email';
import { getSettings } from '../lib/settings';
import { renderPage } from '../lib/message-page';
import { escapeHtml } from '../lib/text';

// ============================================================
// OAUTH 2.0 ROUTES
// ============================================================
//
// OAuth 2.0 Authorization Code flow with PKCE for UCP compliance.
// Enables platforms (AI agents, apps) to act on behalf of customers.
//
// CURRENT LIMITATIONS:
// - Needs email set up in the admin dashboard, except on localhost
// - Platforms auto-register on first use
//
// ============================================================

export const oauth = new Hono<HonoEnv>();

const VALID_SCOPES = [
  'openid',
  'profile',
  'ucp:scopes:checkout_session',
  'ucp:scopes:order',
  'ucp:scopes:identity',
  'checkout',
  'orders.read',
  'orders.write',
  'addresses.read',
  'addresses.write',
] as const;

type Scope = typeof VALID_SCOPES[number];

// ============================================================
// HELPERS
// ============================================================

async function generateCodeChallenge(verifier: string): Promise<string> {
  const data = new TextEncoder().encode(verifier);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return btoa(String.fromCharCode(...new Uint8Array(hash)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function getOrCreateCustomer(
  db: Database,
  email: string
): Promise<{ id: string; email: string }> {
  const normalizedEmail = email.toLowerCase().trim();
  
  let [customer] = await db.query<{ id: string; email: string }>(
    `SELECT id, email FROM customers WHERE email = ?`,
    [normalizedEmail]
  );
  
  if (!customer) {
    const customerId = uuid();
    await db.run(
      `INSERT INTO customers (id, email, created_at, updated_at)
       VALUES (?, ?, ?, ?)`,
      [customerId, normalizedEmail, now(), now()]
    );
    customer = { id: customerId, email: normalizedEmail };
  }
  
  return customer;
}

// ============================================================
// DISCOVERY ENDPOINT
// ============================================================

oauth.get('/.well-known/oauth-authorization-server', async (c) => {
  const baseUrl = publicOrigin(c);
  
  return c.json({
    issuer: baseUrl,
    authorization_endpoint: `${baseUrl}/oauth/authorize`,
    token_endpoint: `${baseUrl}/oauth/token`,
    revocation_endpoint: `${baseUrl}/oauth/revoke`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post', 'none'],
    scopes_supported: VALID_SCOPES,
    service_documentation: 'https://ucp.dev/specification/overview',
  });
});

// ============================================================
// AUTHORIZATION ENDPOINT
// ============================================================

oauth.get('/authorize', async (c) => {
  const clientId = c.req.query('client_id');
  const redirectUri = c.req.query('redirect_uri');
  const responseType = c.req.query('response_type');
  const scope = c.req.query('scope') || 'openid profile';
  const state = c.req.query('state');
  const codeChallenge = c.req.query('code_challenge');
  const codeChallengeMethod = c.req.query('code_challenge_method');
  
  if (!clientId) throw ApiError.invalidRequest('client_id is required');
  if (!redirectUri) throw ApiError.invalidRequest('redirect_uri is required');
  if (responseType !== 'code') throw ApiError.invalidRequest('response_type must be "code"');
  if (!codeChallenge) throw ApiError.invalidRequest('code_challenge is required (PKCE)');
  if (codeChallengeMethod !== 'S256') throw ApiError.invalidRequest('code_challenge_method must be S256');
  
  const requestedScopes = scope.split(' ').filter(Boolean);
  const invalidScopes = requestedScopes.filter(s => !VALID_SCOPES.includes(s as Scope));
  if (invalidScopes.length > 0) {
    throw ApiError.invalidRequest(`Invalid scopes: ${invalidScopes.join(', ')}`);
  }
  
  const db = getDb(c.var.db);
  const storeName = c.env.STORE_NAME || 'Store';
  
  let [client] = await db.query<any>(
    `SELECT * FROM oauth_clients WHERE client_id = ?`,
    [clientId]
  );
  
  if (!client) {
    const domain = new URL(redirectUri).hostname;
    
    await db.run(
      `INSERT INTO oauth_clients (id, client_id, name, redirect_uris, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [uuid(), clientId, domain, JSON.stringify([redirectUri]), now()]
    );
    
    client = { client_id: clientId, redirect_uris: JSON.stringify([redirectUri]) };
  }
  
  const allowedUris = JSON.parse(client.redirect_uris || '[]');
  if (!allowedUris.includes(redirectUri)) {
    allowedUris.push(redirectUri);
    await db.run(
      `UPDATE oauth_clients SET redirect_uris = ? WHERE client_id = ?`,
      [JSON.stringify(allowedUris), clientId]
    );
  }
  
  const authId = uuid();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  
  await db.run(
    `INSERT INTO oauth_authorizations (id, client_id, redirect_uri, scope, state, code_challenge, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [authId, clientId, redirectUri, scope, state || '', codeChallenge, expiresAt, now()]
  );
  
  const page = signInPage(authId, clientId, scope, storeName);
  return c.html(page);
});

oauth.post('/authorize', async (c) => {
  const body = await c.req.parseBody();
  const authId = body['auth_id'] as string;
  const email = (body['email'] as string)?.toLowerCase().trim();
  
  if (!authId || !email) {
    throw ApiError.invalidRequest('Missing auth_id or email');
  }
  
  const db = getDb(c.var.db);
  
  const [auth] = await db.query<any>(
    `SELECT * FROM oauth_authorizations WHERE id = ? AND status = 'pending' AND expires_at > ?`,
    [authId, now()]
  );
  
  if (!auth) {
    throw ApiError.invalidRequest('Authorization expired or invalid');
  }
  
  const magicToken = generateSecret();
  const magicTokenHash = await hashKey(magicToken);
  const magicExpiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  
  await db.run(
    `UPDATE oauth_authorizations SET customer_email = ?, magic_token_hash = ?, magic_expires_at = ? WHERE id = ?`,
    [email, magicTokenHash, magicExpiresAt, authId]
  );
  
  const baseUrl = publicOrigin(c);
  const magicLink = `${baseUrl}/oauth/verify?token=${magicToken}&auth=${authId}`;
  
  // Whoever sees the link can sign in as this customer, so only their inbox may show it.
  if (!(await getEmailConfig(db, 'customer_code'))) {
    if (!isLocal(c)) {
      throw ApiError.invalidRequest('Signing in is not available: this store does not email sign-in links.');
    }
    return c.html(linkSentPage(email, magicLink));
  }
  const { store_name } = await getSettings(db);
  const sent = await sendEmail(db, {
    id: 'customer_code',
    to: email,
    subject: `Sign in to ${store_name}`,
    html: emailLayout(
      store_name,
      'Confirm it is you',
      `<p><b>${escapeHtml(auth.client_id)}</b> wants to access your account. If that was you:</p>
<p><a href="${escapeHtml(magicLink)}">Sign in and allow access</a></p>
<p style="color:#57534e">The link works for 15 minutes. If you did not ask for it, ignore this email.</p>`
    ),
  });
  if (!sent) throw new ApiError('email_failed', 502, 'The email could not be sent. Please try again.');
  return c.html(linkSentPage(email, null));
});

oauth.get('/verify', async (c) => {
  const token = c.req.query('token');
  const authId = c.req.query('auth');
  
  if (!token || !authId) {
    throw ApiError.invalidRequest('Invalid verification link');
  }
  
  const db = getDb(c.var.db);
  const tokenHash = await hashKey(token);
  
  const [auth] = await db.query<any>(
    `SELECT * FROM oauth_authorizations 
     WHERE id = ? AND magic_token_hash = ? AND status = 'pending' AND magic_expires_at > ?`,
    [authId, tokenHash, now()]
  );
  
  if (!auth) {
    throw ApiError.invalidRequest('Link expired or already used');
  }
  
  const code = generateSecret();
  const codeHash = await hashKey(code);
  const codeExpiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
  
  await db.run(
    `UPDATE oauth_authorizations SET status = 'authorized', code_hash = ?, code_expires_at = ? WHERE id = ?`,
    [codeHash, codeExpiresAt, authId]
  );
  
  const redirectUrl = new URL(auth.redirect_uri);
  redirectUrl.searchParams.set('code', code);
  if (auth.state) {
    redirectUrl.searchParams.set('state', auth.state);
  }
  
  return c.redirect(redirectUrl.toString());
});

// ============================================================
// TOKEN ENDPOINT
// ============================================================

oauth.post('/token', async (c) => {
  const contentType = c.req.header('Content-Type');
  let body: Record<string, string>;
  
  if (contentType?.includes('application/json')) {
    body = await c.req.json();
  } else {
    body = await c.req.parseBody() as Record<string, string>;
  }
  
  const grantType = body['grant_type'];
  
  if (grantType === 'authorization_code') {
    return handleAuthorizationCodeGrant(c, body);
  } else if (grantType === 'refresh_token') {
    return handleRefreshTokenGrant(c, body);
  } else {
    throw ApiError.invalidRequest('Unsupported grant_type');
  }
});

async function handleAuthorizationCodeGrant(c: any, body: Record<string, string>) {
  const code = body['code'];
  const redirectUri = body['redirect_uri'];
  const clientId = body['client_id'];
  const codeVerifier = body['code_verifier'];
  
  if (!code || !redirectUri || !clientId || !codeVerifier) {
    throw ApiError.invalidRequest('Missing required parameters');
  }
  
  const db = getDb(c.var.db);
  const codeHash = await hashKey(code);
  
  const [auth] = await db.query<any>(
    `SELECT * FROM oauth_authorizations 
     WHERE code_hash = ? AND client_id = ? AND redirect_uri = ? AND status = 'authorized' AND code_expires_at > ?`,
    [codeHash, clientId, redirectUri, now()]
  );
  
  if (!auth) {
    throw ApiError.invalidRequest('Invalid or expired authorization code');
  }
  
  const expectedChallenge = await generateCodeChallenge(codeVerifier);
  if (expectedChallenge !== auth.code_challenge) {
    throw ApiError.invalidRequest('Invalid code_verifier');
  }
  
  await db.run(`UPDATE oauth_authorizations SET status = 'used' WHERE id = ?`, [auth.id]);
  
  const customer = await getOrCreateCustomer(db, auth.customer_email);
  
  const accessToken = generateSecret();
  const refreshToken = generateSecret();
  const accessTokenHash = await hashKey(accessToken);
  const refreshTokenHash = await hashKey(refreshToken);
  
  const accessExpiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const refreshExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  
  const tokenId = uuid();
  await db.run(
    `INSERT INTO oauth_tokens (id, client_id, customer_id, access_token_hash, refresh_token_hash, scope, access_expires_at, refresh_expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [tokenId, clientId, customer.id, accessTokenHash, refreshTokenHash, auth.scope, accessExpiresAt, refreshExpiresAt, now()]
  );
  
  return c.json({
    access_token: accessToken,
    token_type: 'Bearer',
    expires_in: 3600,
    refresh_token: refreshToken,
    scope: auth.scope,
  });
}

async function handleRefreshTokenGrant(c: any, body: Record<string, string>) {
  const refreshToken = body['refresh_token'];
  const clientId = body['client_id'];
  
  if (!refreshToken || !clientId) {
    throw ApiError.invalidRequest('Missing refresh_token or client_id');
  }
  
  const db = getDb(c.var.db);
  const tokenHash = await hashKey(refreshToken);
  
  const [token] = await db.query<any>(
    `SELECT * FROM oauth_tokens WHERE refresh_token_hash = ? AND client_id = ? AND refresh_expires_at > ?`,
    [tokenHash, clientId, now()]
  );
  
  if (!token) {
    throw ApiError.unauthorized('Invalid or expired refresh token');
  }
  
  const newAccessToken = generateSecret();
  const newAccessTokenHash = await hashKey(newAccessToken);
  const accessExpiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  
  await db.run(
    `UPDATE oauth_tokens SET access_token_hash = ?, access_expires_at = ? WHERE id = ?`,
    [newAccessTokenHash, accessExpiresAt, token.id]
  );
  
  return c.json({
    access_token: newAccessToken,
    token_type: 'Bearer',
    expires_in: 3600,
    scope: token.scope,
  });
}

// ============================================================
// REVOCATION ENDPOINT
// ============================================================

oauth.post('/revoke', async (c) => {
  const body = await c.req.parseBody();
  const token = body['token'] as string;
  
  if (!token) {
    return c.json({ revoked: true });
  }
  
  const db = getDb(c.var.db);
  const tokenHash = await hashKey(token);
  
  await db.run(
    `DELETE FROM oauth_tokens WHERE access_token_hash = ? OR refresh_token_hash = ?`,
    [tokenHash, tokenHash]
  );
  
  return c.json({ revoked: true });
});

// ============================================================
// HTML TEMPLATES
// ============================================================

const SCOPES: Record<string, string> = {
  openid: 'Know who you are',
  profile: 'See your name and email address',
  'ucp:scopes:checkout_session': 'Start and manage checkouts',
  'ucp:scopes:order': 'See your orders and their updates',
  'ucp:scopes:identity': 'Link your account',
  checkout: 'Place orders for you',
  'orders.read': 'See your past orders',
  'orders.write': 'Manage your orders',
  'addresses.read': 'See your saved addresses',
  'addresses.write': 'Change your saved addresses',
};

function signInPage(authId: string, clientId: string, scope: string, storeName: string) {
  const allowed = scope.split(' ').flatMap((s) => SCOPES[s] ?? []);
  return renderPage(
    `Sign in to ${storeName}`,
    html`<h1>Sign in to ${storeName}</h1>
      <p>${clientId} wants to use your account${allowed.length ? '. It will be able to:' : '.'}</p>
      ${allowed.length
        ? html`<ul>
            ${allowed.map((text) => html`<li>${text}</li>`)}
          </ul>`
        : ''}
      <form method="POST" action="/oauth/authorize">
        <input type="hidden" name="auth_id" value="${authId}" />
        <label for="email">Email</label>
        <input type="email" id="email" name="email" autocomplete="email" required autofocus />
        <button type="submit">Continue</button>
      </form>
      <p>We email you a link to confirm that it is you.</p>`
  );
}

const linkSentPage = (email: string, magicLink: string | null) =>
  renderPage(
    'Check your email',
    html`<h1>Check your email</h1>
      <p>Open the link we sent to ${email} to continue.</p>
      ${magicLink ? html`<p>This store has no email set up, so here is the link: <a href="${magicLink}">Continue</a></p>` : ''}`
  );
