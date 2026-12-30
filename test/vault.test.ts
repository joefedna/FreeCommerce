import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { Vault } from '../src/lib/vault';
import { RAZORPAY, createStore, type Store } from './harness';

const OLD = 'old-'.repeat(10);
const NEW = 'new-'.repeat(10);
const folder = mkdtempSync(join(tmpdir(), 'vault-'));
const open: Store[] = [];
const start = async (SECRETS_KEY: string, first = false, persist = folder) => {
  const s = await createStore({ persist, fresh: !first, vars: { SECRETS_KEY } });
  open.push(s);
  return s;
};
const stop = async (s: Store) => {
  open.splice(open.indexOf(s), 1);
  await s.close();
};
const saved = async (s: Store) => {
  const config = await s.sql<{ key: string; value: string }>(`SELECT key, value FROM config WHERE key LIKE 'payments.gateway.%' OR key = 'email.resend'`);
  const hooks = await s.sql<{ secret: string }>(`SELECT secret FROM webhooks`);
  return [...config.map((r) => r.value), ...hooks.map((r) => r.secret)];
};
const cron = async (s: Store) => (await s.mf.getWorker()).scheduled({ cron: '*/15 * * * *' });
const connected = async (s: Store) => (await s.admin('GET', '/v1/payments/gateways')).data.items.find((g: { id: string }) => g.id === 'razorpay').connected;

afterAll(async () => {
  for (const s of [...open]) await stop(s);
  rmSync(folder, { recursive: true, force: true });
});

describe('a vault', () => {
  it('opens only what it closed, in the same place of the same store', async () => {
    const vault = new Vault(OLD, 'store-a');
    const sealed = await vault.seal('email', 'key ₹');
    expect(sealed).not.toContain('key');
    expect(await vault.seal('email', 'key ₹')).not.toBe(sealed);
    expect(await vault.open('email', sealed)).toBe('key ₹');
    expect(await vault.open('courier', sealed)).toBeNull();
    expect(await new Vault(OLD, 'store-b').open('email', sealed)).toBeNull();
    expect(await new Vault(NEW, 'store-a').open('email', sealed)).toBeNull();
    expect(await new Vault(undefined, 'store-a').open('email', sealed)).toBeNull();
    expect(await new Vault(`${NEW}, ${OLD}`, 'store-a').open('email', sealed)).toBe('key ₹');
    expect(await vault.open('email', 'never encrypted')).toBe('never encrypted');
    expect(await vault.open('email', `${sealed.slice(0, -4)}AAAA`)).toBeNull();
  });
});

describe('the keys of other services', () => {
  it('are encrypted once there is a SECRETS_KEY, and stay readable when it changes', async () => {
    let s = await start('', true);
    expect((await s.admin('PUT', '/v1/payments/gateways/razorpay', { credentials: RAZORPAY })).status).toBe(200);
    const hook = (await s.admin('POST', '/v1/webhooks', { url: 'https://hooks.example.com/a', events: ['*'] })).data;
    expect((await saved(s)).join()).toContain(RAZORPAY.key_secret);
    await stop(s);

    // What was saved before is still read, and the next scheduled run encrypts it.
    s = await start(OLD);
    expect(await connected(s)).toBe(true);
    await cron(s);
    const first = await saved(s);
    expect(first.length).toBeGreaterThanOrEqual(2);
    for (const value of first) expect(value).toMatch(/^sealed:v1:/);
    expect(first.join()).not.toMatch(new RegExp(`${RAZORPAY.key_secret}|${RAZORPAY.webhook_secret}|${hook.secret}`));
    expect(await connected(s)).toBe(true);
    await cron(s);
    expect(await saved(s)).toEqual(first);
    // A new one is never saved as it is.
    const next = (await s.admin('POST', `/v1/webhooks/${hook.id}/rotate-secret`)).data.secret;
    expect((await saved(s)).join()).not.toContain(next);
    await stop(s);

    s = await start(`${NEW},${OLD}`);
    expect(await connected(s)).toBe(true);
    await cron(s);
    await stop(s);

    s = await start(NEW);
    expect(await connected(s)).toBe(true);
    await stop(s);

    // Without its key the gateway counts as not connected, and can be connected again.
    s = await start('');
    expect(await connected(s)).toBe(false);
    expect((await s.admin('PUT', '/v1/payments/gateways/razorpay', { credentials: RAZORPAY })).status).toBe(200);
    expect(await connected(s)).toBe(true);
  }, 60_000);

  it('are not saved with a SECRETS_KEY that is too short', async () => {
    const other = mkdtempSync(join(tmpdir(), 'vault-'));
    const s = await start('short', true, other);
    const { status, data } = await s.admin('PUT', '/v1/payments/gateways/razorpay', { credentials: RAZORPAY });
    expect(status).toBe(400);
    expect(data.error.message).toContain('32 characters');
    expect(await connected(s)).toBe(false);
    await stop(s);
    rmSync(other, { recursive: true, force: true });
  });
});
