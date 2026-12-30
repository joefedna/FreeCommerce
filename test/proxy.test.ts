import { describe, expect, it } from 'vitest';
import { fromProxy } from '../worker/proxy';
import type { Env } from '../src/types';

const env = (vars: Partial<Env>) => vars as Env;
const RAILWAY = env({ PUBLIC_URL: 'https://shop.example.in', CLIENT_IP_HEADER: 'X-Real-IP' });

describe('running behind another server', () => {
  it('leaves requests on Cloudflare alone', () => {
    const request = new Request('https://shop.example.in/', { headers: { 'CF-Connecting-IP': '1.1.1.1' } });
    expect(fromProxy(request, env({ PUBLIC_URL: 'https://other.example.in' }))).toBe(request);
  });

  it('uses the public address, whatever the Host header says', () => {
    const { url } = fromProxy(new Request('http://localhost/admin?tab=1'), RAILWAY);
    expect(url).toBe('https://shop.example.in/admin?tab=1');
  });

  it('takes the visitor only from the header of that server', () => {
    const headers = { 'CF-Connecting-IP': '6.6.6.6', 'X-Forwarded-For': '6.6.6.6', 'X-Real-IP': '2.2.2.2' };
    const { headers: seen } = fromProxy(new Request('http://a/', { headers }), RAILWAY);
    expect(seen.get('CF-Connecting-IP')).toBe('2.2.2.2');
    expect(seen.get('X-Forwarded-For')).toBeNull();

    const made_up = { 'CF-Connecting-IP': '6.6.6.6', 'X-Forwarded-For': '6.6.6.6' };
    expect(fromProxy(new Request('http://a/', { headers: made_up }), RAILWAY).headers.get('CF-Connecting-IP')).toBeNull();
  });

  it('takes the last address of a list, which the nearest server added', () => {
    const request = new Request('http://a/', { headers: { 'X-Forwarded-For': '6.6.6.6, 3.3.3.3' } });
    const seen = fromProxy(request, env({ ...RAILWAY, CLIENT_IP_HEADER: 'X-Forwarded-For' }));
    expect(seen.headers.get('CF-Connecting-IP')).toBe('3.3.3.3');
  });

  it('keeps the method and the body', async () => {
    const seen = fromProxy(new Request('http://a/v1/carts', { method: 'POST', body: '{"a":1}' }), RAILWAY);
    expect([seen.method, await seen.text()]).toEqual(['POST', '{"a":1}']);
  });
});
