import { GatewayError } from './types';

const encoder = new TextEncoder();

async function hmacSha256(secret: string, message: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(message)));
}

export async function hmacHex(secret: string, message: string): Promise<string> {
  return Array.from(await hmacSha256(secret, message))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function hmacBase64(secret: string, message: string): Promise<string> {
  return btoa(String.fromCharCode(...(await hmacSha256(secret, message))));
}

/** Constant-time comparison, so response timing does not leak the signature. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function gatewayRequest<T>(
  gateway: string,
  url: string,
  init: RequestInit,
  errorMessage: (body: any) => string | undefined
): Promise<T> {
  let response: Response;
  let text: string;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
    text = await response.text();
  } catch {
    throw new GatewayError(`Could not reach ${gateway}`, null);
  }

  let body: any = null;
  try {
    body = JSON.parse(text);
  } catch {
    if (response.ok) throw new GatewayError(`${gateway} sent an unreadable response`, null);
  }

  if (!response.ok) {
    throw new GatewayError(
      errorMessage(body) || `${gateway} returned HTTP ${response.status}`,
      response.status
    );
  }
  return body as T;
}

export async function sha256Hex(text: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', encoder.encode(text));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}
