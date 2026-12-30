import { Context, Next } from 'hono';
import { rateLimits, getLimitForRequest, getLimitGroup, type RateLimitConfig } from '../config/rate-limits';
import { getDb } from '../db';
import { PREVIEW_HEADER, isPreview } from '../lib/design';
import { ApiError, type DOStub, type Env } from '../types';

// ============================================================
// RATE LIMITING MIDDLEWARE
// ============================================================
// Uses in-memory sliding window counters per isolate
// For high-traffic production, consider Cloudflare Rate Limiting
// or upgrading to use KV/Durable Objects

type WindowCounter = {
  count: number;
  windowStart: number;
};

// In-memory store - resets when isolate recycles
// Key format: `${identifier}:${windowStart}`
const counters = new Map<string, WindowCounter>();

// Cleanup old entries periodically
let lastCleanup = Date.now();
const CLEANUP_INTERVAL = 60 * 1000; // 1 minute

function cleanup() {
  const now = Date.now();
  if (now - lastCleanup < CLEANUP_INTERVAL) return;

  lastCleanup = now;
  const cutoff = now - 5 * 60 * 1000; // Remove entries older than 5 minutes

  for (const [key, value] of counters.entries()) {
    if (value.windowStart < cutoff) {
      counters.delete(key);
    }
  }
}

function getWindowStart(windowMs: number): number {
  const now = Date.now();
  return Math.floor(now / windowMs) * windowMs;
}

function checkRateLimit(
  identifier: string,
  config: RateLimitConfig
): { allowed: boolean; remaining: number; resetAt: number } {
  cleanup();

  const windowStart = getWindowStart(config.windowMs);
  const key = `${identifier}:${windowStart}`;

  let counter = counters.get(key);

  if (!counter || counter.windowStart !== windowStart) {
    counter = { count: 0, windowStart };
    counters.set(key, counter);
  }

  const remaining = Math.max(0, config.requests - counter.count);
  const resetAt = windowStart + config.windowMs;

  if (counter.count >= config.requests) {
    return { allowed: false, remaining: 0, resetAt };
  }

  counter.count++;
  return { allowed: true, remaining: remaining - 1, resetAt };
}

/**
 * Rate limiting middleware
 * Must be applied after auth middleware to get role info
 */
export function rateLimitMiddleware() {
  return async (c: Context<{ Bindings: Env; Variables: { db: DOStub } }>, next: Next) => {
    const path = c.req.path;
    // One product page loads many images, and browsers cache them
    if (c.req.method === 'GET' && path.startsWith('/v1/images/')) return next();

    // Every shopper shares the storefront's public key, so those are counted by IP
    const authHeader = c.req.header('Authorization');
    const apiKey = authHeader?.replace('Bearer ', '');
    const ip = c.req.header('CF-Connecting-IP') || c.req.header('X-Forwarded-For') || 'unknown';
    // Signing in needs no key, so a made-up one must not give a fresh allowance.
    const signingIn = path === '/v1/staff/login' || path === '/v1/staff/join' || path.startsWith('/v1/setup');
    let identifier = apiKey && !apiKey.startsWith('pk_') && !signingIn ? apiKey : ip;
    // Someone who designs the store opens it again and again, so with the token of the preview they get what the dashboard gets.
    const token = c.req.method === 'GET' && getLimitGroup(path) === 'default' ? c.req.header(PREVIEW_HEADER) : undefined;
    const designing = Boolean(token) && (await isPreview(getDb(c.get('db')), token!));
    if (designing) identifier = `preview:${token}`;

    // Check whitelist
    if (apiKey && rateLimits.whitelist.some((w) => apiKey.startsWith(w))) {
      return next();
    }

    // Determine role from API key prefix
    let role: 'admin' | 'public' | undefined;
    if (designing || apiKey?.startsWith('sk_') || apiKey?.startsWith('st_')) {
      role = 'admin';
    } else if (apiKey?.startsWith('pk_')) {
      role = 'public';
    }

    // Get rate limit config for this request
    const config = getLimitForRequest(path, role);

    // Check rate limit
    const { allowed, remaining, resetAt } = checkRateLimit(
      `${identifier}:${getLimitGroup(path)}`,
      config
    );

    // Add headers if configured
    if (rateLimits.includeHeaders) {
      c.header('X-RateLimit-Limit', String(config.requests));
      c.header('X-RateLimit-Remaining', String(remaining));
      c.header('X-RateLimit-Reset', String(Math.ceil(resetAt / 1000)));
    }

    if (!allowed) {
      const retryAfter = Math.ceil((resetAt - Date.now()) / 1000);
      c.header('Retry-After', String(retryAfter));

      throw new ApiError(
        'rate_limit_exceeded',
        429,
        `Rate limit exceeded. Try again in ${retryAfter} seconds.`
      );
    }

    return next();
  };
}

/**
 * Get current rate limit status for an identifier
 * Useful for debugging or admin endpoints
 */
export function getRateLimitStatus(identifier: string, config: RateLimitConfig) {
  const windowStart = getWindowStart(config.windowMs);
  const key = `${identifier}:${windowStart}`;
  const counter = counters.get(key);

  return {
    identifier,
    requests_made: counter?.count || 0,
    requests_limit: config.requests,
    requests_remaining: Math.max(0, config.requests - (counter?.count || 0)),
    window_ms: config.windowMs,
    window_reset_at: new Date(windowStart + config.windowMs).toISOString(),
  };
}



