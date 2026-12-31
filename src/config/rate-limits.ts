// ============================================================
// RATE LIMIT CONFIGURATION
// ============================================================
// Easy to update - just modify these values
// Limits are per window: by API key for admin and OAuth, by IP address for everyone else

export type RateLimitConfig = {
  requests: number; // Max requests allowed
  windowMs: number; // Time window in milliseconds
};

export const rateLimits = {
  // Default for all endpoints
  default: {
    requests: 100,
    windowMs: 60 * 1000, // 1 minute
  },

  // Per role overrides
  roles: {
    admin: {
      requests: 500,
      windowMs: 60 * 1000,
    },
    public: {
      requests: 120,
      windowMs: 60 * 1000,
    },
  },

  // Per endpoint overrides (path prefix -> config)
  // More specific paths take precedence
  endpoints: {
    // Checkout is rate limited more strictly to prevent abuse
    '/v1/carts': {
      requests: 30,
      windowMs: 60 * 1000,
    },
    // Slows down guessing sign-in codes and order numbers
    '/v1/account/login': { requests: 5, windowMs: 60 * 1000 },
    '/v1/account/verify': { requests: 10, windowMs: 60 * 1000 },
    '/v1/account/link': { requests: 10, windowMs: 60 * 1000 },
    '/v1/account/track': { requests: 20, windowMs: 60 * 1000 },
    // Slows down guessing staff passwords
    '/v1/staff/login': { requests: 10, windowMs: 60 * 1000 },
    '/v1/staff/forgot': { requests: 5, windowMs: 60 * 1000 },
    '/v1/staff/join': { requests: 10, windowMs: 60 * 1000 },
    '/v1/setup': { requests: 20, windowMs: 60 * 1000 },
    // Couriers report many parcels at once
    '/v1/webhooks/shipping': { requests: 1000, windowMs: 60 * 1000 },
    // Payment gateways send webhooks in bursts
    '/v1/webhooks/payments': {
      requests: 1000,
      windowMs: 60 * 1000,
    },
    // The hosted checkout page polls here while a payment is pending
    '/checkout': {
      requests: 60,
      windowMs: 60 * 1000,
    },
    // Images upload is expensive
    '/v1/images': {
      requests: 20,
      windowMs: 60 * 1000,
    },
  },

  // IPs/keys to never rate limit (e.g., internal services)
  // Add API key prefixes or full keys here
  whitelist: [] as string[],

  // Whether to include rate limit headers in responses
  includeHeaders: true,
} as const;

// Endpoints with their own limit are counted separately, so browsing the catalog
// does not use up the allowance for checking out
export function getLimitGroup(path: string): string {
  return Object.keys(rateLimits.endpoints).find((prefix) => path.startsWith(prefix)) ?? 'default';
}

// Helper to get limit for a specific request
export function getLimitForRequest(path: string, role?: 'admin' | 'public'): RateLimitConfig {
  // Check endpoint-specific overrides first
  for (const [prefix, config] of Object.entries(rateLimits.endpoints)) {
    if (path.startsWith(prefix)) {
      return config;
    }
  }

  // Check role-based limits
  if (role && rateLimits.roles[role]) {
    return rateLimits.roles[role];
  }

  // Fall back to default
  return rateLimits.default;
}



