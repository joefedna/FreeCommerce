import type { Env } from '../src/types';

/**
 * Outside Cloudflare the store runs behind another server, which ends HTTPS and knows who the visitor is.
 * This puts back what Cloudflare would have sent: the public address, and the visitor's in CF-Connecting-IP.
 * Only on when CLIENT_IP_HEADER is set, as docker/start.sh does. It names the header that server writes.
 */
export function fromProxy(request: Request, env: Env): Request {
  if (!env.CLIENT_IP_HEADER) return request;
  const headers = new Headers(request.headers);
  // A server adds the address it saw at the end. Visitors can send anything before that.
  const ip = headers.get(env.CLIENT_IP_HEADER)?.split(',').pop()?.trim();
  // Visitors can also send these themselves, to get around the limits on requests.
  headers.delete('X-Forwarded-For');
  headers.delete('CF-Connecting-IP');
  if (ip) headers.set('CF-Connecting-IP', ip);

  const url = new URL(request.url);
  // Not the Host header, because a store on "localhost" needs no setup code.
  const address = env.PUBLIC_URL ? new URL(env.PUBLIC_URL).origin + url.pathname + url.search : request.url;
  return new Request(new Request(address, request), { headers });
}
