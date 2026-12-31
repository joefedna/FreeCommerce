import { existsSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SETUP_CODE, createStore, type Store } from './harness';

let s: Store;
afterEach(() => s.close());

const OWNER = { store_name: 'Kochi Cotton', name: 'Asha', email: 'Asha@Shop.in', password: 'a good password' };
const owner = (changes: object = {}) => s.call('POST', '/v1/setup/owner', { setup_code: SETUP_CODE, ...OWNER, ...changes });

describe('setting up a new store', () => {
  it('needs the setup code on the internet', async () => {
    s = await createStore({ fresh: true });
    expect((await s.call('GET', '/v1/setup')).data).toEqual({ ready: false, done: false, reset_by_email: false, needs_code: true, has_code: true, server: false, account_url: null });
    expect((await owner({ setup_code: undefined })).status).toBe(403);
    expect((await owner({ setup_code: 'a-long-setup-code-2' })).data.error.code).toBe('wrong_setup_code');
    expect((await s.call('POST', '/v1/setup/init', { keys: [KEY] })).status).toBe(403);
    expect((await owner({ password: 'short' })).status).toBe(400);
    expect((await s.call('GET', '/v1/setup')).data.ready).toBe(false);
  });

  it('cannot be claimed while no code, or a weak one, is set', async () => {
    s = await createStore({ fresh: true, vars: { SETUP_CODE: 'short' } });
    expect((await s.call('GET', '/v1/setup')).data.has_code).toBe(false);
    expect((await owner({ setup_code: 'short' })).data.error.code).toBe('setup_code_missing');
  });

  it('is open without the code for the first hour on a server', async () => {
    const until = (seconds: number) => ({ SETUP_CODE: '', CLIENT_IP_HEADER: 'X-Real-IP', SETUP_OPEN_UNTIL: String(Math.floor(Date.now() / 1000) + seconds) });
    s = await createStore({ fresh: true, vars: until(-1) });
    expect((await s.call('GET', '/v1/setup')).data).toMatchObject({ needs_code: true, server: true });
    expect((await owner({ setup_code: undefined })).status).toBe(403);
    await s.close();
    s = await createStore({ fresh: true, vars: until(3600) });
    expect((await s.call('GET', '/v1/setup')).data).toMatchObject({ needs_code: false });
    expect((await owner({ setup_code: undefined })).status).toBe(200);
    // Being open is only for a store without an owner.
    expect((await owner({ setup_code: undefined, email: 'late@shop.in' })).status).toBe(409);
    expect((await s.call('POST', '/v1/setup/recover', { setup_code: '', email: OWNER.email, password: 'another password' })).status).toBe(403);
  });

  it('makes the owner an admin and the storefront part of the site', async () => {
    s = await createStore({ fresh: true, pages: true });
    const { status, data } = await owner();
    expect(status).toBe(200);
    expect((await s.call('GET', '/v1/staff/me', undefined, data.token)).data).toMatchObject({
      role: 'admin',
      staff: { email: 'asha@shop.in' },
    });
    const settings = (await s.call('GET', '/v1/settings', undefined, data.token)).data;
    expect(settings).toMatchObject({ store_name: 'Kochi Cotton', storefront: { url: 'https://store.example.com' } });
  });

  it('works once, even for two people at the same moment', async () => {
    s = await createStore({ fresh: true });
    const results = await Promise.all([owner(), owner({ email: 'other@shop.in' })]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await owner({ email: 'late@shop.in' })).status).toBe(409);
    expect((await s.call('POST', '/v1/setup/init', { setup_code: SETUP_CODE, keys: [KEY] })).status).toBe(409);
    expect(await s.sql(`SELECT email FROM staff`)).toHaveLength(1);
  });

  it('is one store, whatever address it is opened at', async () => {
    s = await createStore();
    const settings = (await s.admin('GET', '/v1/settings')).data;
    expect((await s.admin('PUT', '/v1/settings', { ...settings, store_name: 'Kochi Cotton' })).status).toBe(200);
    for (const host of ['store.example.com', 'second.example.com', 'other.in']) {
      const res = await s.mf.dispatchFetch(`https://${host}/v1/store`, { headers: { Authorization: 'Bearer pk_test' } });
      expect(await res.json(), host).toMatchObject({ name: 'Kochi Cotton' });
    }
    // Nothing in the API lists, makes or switches stores.
    const { paths } = (await s.call('GET', '/openapi.json')).data;
    expect(Object.keys(paths).filter((path) => /\/stores(\/|$)/.test(path))).toEqual([]);
  });

  it('lets the owner back in with the setup code only', async () => {
    s = await createStore({ fresh: true });
    const first = (await owner()).data.token;
    const recover = (setup_code: string, email = OWNER.email) =>
      s.call('POST', '/v1/setup/recover', { setup_code, email, password: 'another password' });
    expect((await recover('wrong-code-wrong-code')).status).toBe(403);
    const { status, data } = await recover(SETUP_CODE);
    expect(status).toBe(200);
    expect((await s.call('GET', '/v1/staff/me', undefined, first)).status).toBe(401);
    expect((await s.call('GET', '/v1/staff/me', undefined, data.token)).status).toBe(200);
    const login = (password: string) => s.call('POST', '/v1/staff/login', { email: OWNER.email, password });
    expect((await login(OWNER.password)).status).toBe(401);
    expect((await login('another password')).status).toBe(200);
  });
});

describe('staff', () => {
  it('are invited by email, and get a link when they forget their password', async () => {
    s = await createStore();
    const invite = async (email: string) => (await s.admin('POST', '/v1/staff', { email, name: 'Ravi', role: 'orders' })).data;
    const forgot = (email: string) => s.call('POST', '/v1/staff/forgot', { email });
    const join = (code: string, password: string) => s.call('POST', '/v1/staff/join', { invite: code, password });
    // By hand, while the store sends no email.
    expect((await invite('old@shop.in')).emailed).toBe(false);
    expect((await forgot('old@shop.in')).status).toBe(400);
    expect((await s.call('GET', '/v1/setup')).data.reset_by_email).toBe(false);

    await s.admin('PUT', '/v1/settings/email', { api_key: 're_test', from: 'Shop <hi@shop.in>' });
    expect((await s.call('GET', '/v1/setup')).data.reset_by_email).toBe(true);
    const made = await invite('ravi@shop.in');
    expect(made.emailed).toBe(true);
    const last = () => s.gateways.emails.at(-1)!;
    const link = () => last().html.match(/admin\/join(\?reset=1)?#([\w-]+)/)!;
    expect(last().to).toEqual(['ravi@shop.in']);
    expect(link()[2]).toBe(made.invite);

    // Someone else who asks for a reset does not make the invitation useless.
    const sent = s.gateways.emails.length;
    expect((await forgot('ravi@shop.in')).data).toEqual({ ok: true });
    await vi.waitFor(() => expect(s.gateways.emails).toHaveLength(sent + 1));
    const reset = link()[2];
    const { token } = (await join(made.invite, 'first password')).data;
    expect(token).toBeTruthy();
    // Joining ends the other link.
    expect((await join(reset, 'second password')).status).toBe(400);

    await forgot('ravi@shop.in');
    await vi.waitFor(() => expect(s.gateways.emails).toHaveLength(sent + 2));
    // Not again right away, and nothing for a stranger, who gets the same answer.
    expect((await forgot('ravi@shop.in')).data).toEqual({ ok: true });
    expect((await forgot('stranger@shop.in')).data).toEqual({ ok: true });
    expect(last().subject).toContain('new password');
    expect(link()[1]).toBe('?reset=1');
    expect((await join(link()[2], 'second password')).status).toBe(200);
    expect((await s.call('GET', '/v1/staff/me', undefined, token)).status).toBe(401);
    expect((await join(link()[2], 'third password')).status).toBe(400);
    expect(s.gateways.emails).toHaveLength(sent + 2);

    await s.admin('PUT', '/v1/settings/email/team_reset', { on: false });
    expect((await s.call('GET', '/v1/setup')).data.reset_by_email).toBe(false);
  });
});

describe('a store that was just set up', () => {
  const start = async () => {
    s = await createStore({ fresh: true, pages: true });
    const { token } = (await owner()).data;
    return (method: string, path: string, body?: unknown) => s.call(method, path, body, token);
  };

  it('opens as a finished shop, and every photo and link in it works', async () => {
    const as = await start();
    const { items } = (await as('GET', '/v1/products?limit=50')).data;
    expect(items).toHaveLength(8);
    expect(items[0].title).toBe('Speckled mug');
    const home = await s.call('GET', '/');
    expect(home.status).toBe(200);
    for (const words of ['Kochi Cotton', 'Good things for every day at home', 'Light up the evening', 'Shop by collection', 'Speckled mug', 'asha@shop.in']) expect(home.data).toContain(words);

    const photos = new Set([...home.data.matchAll(/https:\/\/store\.example\.com(\/samples\/[\w-]+\.webp)/g)].map((m) => m[1]));
    expect(photos.size).toBeGreaterThan(8);
    for (const p of items.flatMap((p: any) => p.images)) photos.add(new URL(p).pathname);
    for (const photo of photos) expect(existsSync(`public${photo}`), photo).toBe(true);

    const links = new Set([...home.data.matchAll(/href="(\/(?:collections|pages|product|products)[^"#?]*)"/g)].map((m) => m[1]));
    expect(links.size).toBeGreaterThan(15);
    for (const link of links) expect((await s.call('GET', link)).status, link).toBe(200);
  });

  it('asks its owner the rest once, and says the same everywhere', async () => {
    const as = await start();
    expect((await as('GET', '/v1/staff/me')).data.setup_pending).toBe(true);
    expect((await s.call('GET', '/v1/setup')).data).toMatchObject({ ready: true, done: false });
    expect((await s.call('GET', '/setup')).status).toBe(200);
    expect((await s.call('POST', '/v1/setup/finish')).status).toBe(401);
    await as('PUT', '/v1/pages/terms', { title: 'Terms', body: 'My own terms' });

    const { status } = await as('POST', '/v1/setup/finish', {
      contact_phone: '98765 43210', whatsapp: '919876543210', address: 'MG Road, Kochi', state: 'Kerala',
      delivery_cents: 6000, free_above_cents: 99900, cod: true, returns_days: 10,
    });
    expect(status).toBe(200);
    expect((await as('GET', '/v1/staff/me')).data.setup_pending).toBe(false);
    const settings = (await as('GET', '/v1/settings')).data;
    expect(settings).toMatchObject({
      store_name: 'Kochi Cotton', cod: { enabled: true }, returns: { enabled: true, days: 10 },
      business: { address: 'MG Road, Kochi', state: 'Kerala' },
      shipping_rates: [{ id: 'standard', amount_cents: 6000, free_above_cents: 99900 }],
      storefront: { contact_phone: '98765 43210', contact_email: 'asha@shop.in', hero_title: 'Good things for every day at home' },
    });
    const page = async (slug: string) => (await as('GET', `/v1/pages/${slug}`)).data.body;
    expect(await page('shipping-and-returns')).toMatch(/60\.00.*999\.00[\s\S]*within 10 days/);
    expect(await page('contact')).toContain('MG Road, Kochi');
    expect(await page('terms')).toBe('My own terms');

    const again = await s.call('GET', '/setup');
    expect([again.status, new URL(again.headers.get('location')!).pathname]).toEqual([302, '/admin']);
  });

  it('lets its owner remove the samples, but not what they changed or sold', async () => {
    const as = await start();
    const { items } = (await as('GET', '/v1/products?limit=50')).data;
    const by = (title: string) => items.find((p: any) => p.title === title);
    await as('PATCH', `/v1/products/${by('Brass oil lamp').id}`, { title: 'My own lamp' });
    const sku = by('Terracotta vase').variants[0].sku;
    await s.sql(`UPDATE inventory SET reserved = 1 WHERE sku = ?`, [sku]);
    await as('GET', '/v1/settings/design');
    const left = async () => {
      const { products, collections, pages } = (await as('GET', '/v1/checklist')).data.samples;
      return [products.length, collections.length, pages.length];
    };

    expect((await as('GET', '/v1/checklist')).data).toMatchObject({ samples: { home: true }, checklist: { own_products: 1, payments: false, setup: false } });
    expect(await left()).toEqual([7, 2, 5]);
    // The samples are still counted when the list is put away.
    const [{ value }] = await s.sql(`SELECT value FROM config WHERE key = 'setup.checklist'`);
    await as('DELETE', '/v1/checklist');
    expect((await as('GET', '/v1/checklist')).data.checklist).toBeNull();
    expect(await left()).toEqual([7, 2, 5]);
    await s.sql(`INSERT INTO config (key, value) VALUES ('setup.checklist', ?)`, [value]);
    expect((await as('DELETE', '/v1/checklist/samples/products')).data).toEqual({ deleted: 6, archived: 1 });
    const kept = (await as('GET', '/v1/products?limit=50')).data.items;
    expect(kept.map((p: any) => [p.title, p.status]).sort()).toEqual([['My own lamp', 'active'], ['Terracotta vase', 'archived']]);
    expect((await as('GET', '/v1/categories')).data.items.map((c: any) => c.slug)).toEqual(['lamps-and-candles']);

    const home = (await s.call('GET', '/')).data;
    expect(home).toContain('/collections/lamps-and-candles');
    expect(home).not.toContain('For your table');
    const { storefront } = (await as('GET', '/v1/settings/design')).data;
    expect(storefront.home_sections.some((x: any) => x.type === 'collection')).toBe(false);
    expect((await as('GET', '/v1/checklist')).data.checklist.own_products).toBe(1);
    expect(await left()).toEqual([0, 0, 5]);
    await as('DELETE', '/v1/checklist');
    expect((await as('GET', '/v1/checklist')).data.checklist).toBeNull();
  });

  it('tells samples of every kind from what the owner made of them, and removes each kind alone', async () => {
    const as = await start();
    const samples = async () => (await as('GET', '/v1/checklist')).data.samples;
    const remove = async (kind: string) => (await as('DELETE', `/v1/checklist/samples/${kind}`)).data;
    const groups = (await as('GET', '/v1/categories')).data.items;
    const of = (slug: string) => groups.find((c: any) => c.slug === slug).id;
    // A new name, and a product of their own: both collections are the owner's now.
    expect((await as('PATCH', `/v1/categories/${of('home')}`, { name: 'For the house' })).status).toBe(200);
    expect((await samples()).collections).toHaveLength(2);
    // The answers of the setup change the pages, and they are samples still.
    await as('POST', '/v1/setup/finish', { contact_phone: '98765 43210', delivery_cents: 6000 });
    await as('PUT', '/v1/pages/terms', { title: 'Terms', body: 'My own terms' });
    // So do settings that the pages do not follow.
    const settings = (await as('GET', '/v1/settings')).data;
    await as('PUT', '/v1/settings', { ...settings, store_name: 'Another name' });
    expect((await samples()).pages.sort()).toEqual(['about-us', 'contact', 'privacy', 'shipping-and-returns']);

    expect(await remove('collections')).toEqual({ deleted: 2, archived: 0 });
    expect((await as('GET', '/v1/categories')).data.items.map((c: any) => c.name)).toEqual(['For the house']);
    expect((await samples()).products).toHaveLength(8);
    let home = (await s.call('GET', '/')).data;
    expect(home).not.toContain('/collections/tableware');
    expect(home).toContain('/pages/about-us');

    expect(await remove('pages')).toEqual({ deleted: 4, archived: 0 });
    expect((await as('GET', '/v1/pages')).data.items.map((p: any) => p.slug)).toEqual(['terms']);
    home = (await s.call('GET', '/')).data;
    expect(home).not.toContain('/pages/about-us');

    const design = (await as('GET', '/v1/settings')).data;
    const own = { type: 'questions', title: 'Ask us', items: [{ question: 'Do you gift wrap?', answer: 'Yes.' }] };
    await as('PUT', '/v1/settings', { ...design, storefront: { ...design.storefront, home_sections: [...design.storefront.home_sections, own] } });
    expect(await remove('home')).toEqual({ deleted: 1, archived: 0 });
    const { storefront } = (await as('GET', '/v1/settings')).data;
    expect(storefront).toMatchObject({ hero_title: '', hero_image_url: '', hero_slides: [], footer_text: '' });
    expect(storefront.home_sections.map((x: any) => x.title)).toEqual(['Ask us']);
    expect((await s.call('GET', '/')).data).not.toContain('/samples/hero');
    expect(await samples()).toMatchObject({ collections: [], pages: [], home: false });
    expect((await as('DELETE', '/v1/checklist/samples/orders')).status).toBe(400);
  });

  it('can start empty', async () => {
    s = await createStore({ fresh: true, pages: true });
    const { token } = (await owner({ samples: false })).data;
    expect((await s.call('GET', '/v1/products', undefined, token)).data.items).toEqual([]);
  });
});

describe('API keys', () => {
  it('are made and deleted by admins, and the storefront keeps its own', async () => {
    s = await createStore();
    const made = (await s.admin('POST', '/v1/api-keys', { role: 'admin' })).data;
    expect((await s.call('GET', '/v1/orders', undefined, made.key)).status).toBe(200);
    const { items } = (await s.admin('GET', '/v1/api-keys')).data;
    expect(JSON.stringify(items)).not.toContain('hash');
    const own = items.find((k: any) => k.storefront);
    expect((await s.admin('DELETE', `/v1/api-keys/${own.id}`)).status).toBe(400);
    expect((await s.admin('DELETE', `/v1/api-keys/${made.id}`)).status).toBe(200);
    expect((await s.call('GET', '/v1/orders', undefined, made.key)).status).toBe(401);
    expect((await s.shop('GET', '/v1/api-keys')).status).toBe(403);
  });
});

const KEY = { id: '3f0f0c39-0b2f-4c1b-9d59-7f0c2f1f0a11', key_hash: 'x', key_prefix: 'sk_', role: 'admin' };
