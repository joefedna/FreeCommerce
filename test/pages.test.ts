import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ORIGIN, RAZORPAY, createStore, type Store } from './harness';

// The Worker as it is deployed. "npm test" builds it first.
let s: Store;
const page = (path: string) => s.call('GET', path);

describe('a store nobody has claimed', () => {
  it('sends its first visitor to the setup page', async () => {
    const fresh = await createStore({ fresh: true, pages: true });
    const home = await fresh.call('GET', '/');
    expect(home.status).toBe(302);
    expect(home.headers.get('location')).toMatch(/\/setup$/);
    expect((await fresh.call('GET', '/admin')).headers.get('location')).toMatch(/\/setup$/);
    expect((await fresh.call('GET', '/setup')).status).toBe(200);
    await fresh.close();
  });
});

describe('the pages', () => {
  beforeAll(async () => {
    s = await createStore({ pages: true });
    await s.connect('razorpay', RAZORPAY);
    await s.addProduct('MUG', 25000, 5, 'Blue mug');
    await s.addProduct('XSS', 10000, 5, '</script><img src=x onerror=alert(1)>');
  });
  afterAll(() => s.close());

  it('are rendered on the server, with prices search engines can read', async () => {
    expect((await page('/')).data).toContain('Blue mug');
    const { items } = (await s.shop('GET', '/v1/products')).data;
    const { status, data } = await page(`/product/${items.find((p: any) => p.title === 'Blue mug').slug}`);
    expect(status).toBe(200);
    expect(data).toMatch(/<title>[^<]*Blue mug/);
    expect(data).toContain('application/ld+json');
    expect((await page('/product/nothing')).status).toBe(404);
    expect((await page('/nothing')).status).toBe(404);
  });

  it('do not run what is typed into a title', async () => {
    const { items } = (await s.shop('GET', '/v1/products')).data;
    const { path } = await s.startCheckout('XSS');
    for (const address of ['/', `/product/${items.find((p: any) => p.title.includes('onerror')).slug}`, path]) {
      const { status, data } = await page(address);
      expect(status).toBe(200);
      expect(data).toContain('&lt;img src=x');
      // What is left of the page without its scripts, which hold the same text as data.
      expect(data.replace(/<script\b.*?<\/script/gis, '')).not.toContain('<img src=x');
    }
  });

  it('are next to the API and the dashboard', async () => {
    expect((await page('/admin')).status).toBe(200);
    expect((await page('/admin/orders')).status).toBe(200);
    expect((await page('/admin/nothing')).status).toBe(404);
    expect((await page('/v1/orders')).status).toBe(401);
    expect((await page('/robots.txt')).data).toContain(`Sitemap: ${ORIGIN}/sitemap.xml`);
  });

  it('have a point of sale that nobody can put in a frame or find in a search engine', async () => {
    for (const path of ['/pos', '/pos/display']) {
      const { status, data, headers } = await page(path);
      expect(status, path).toBe(200);
      expect(data, path).toMatch(/<meta name="robots" content="[^"]*noindex/);
      expect(headers.get('x-frame-options'), path).toBe('DENY');
    }
    expect((await page('/robots.txt')).data).toContain('Disallow: /pos');
    expect((await page('/')).data).toContain('href="https://freecommerce.in"');
  });

  it('show collections, on their own page and on the home page', async () => {
    const make = async (body: object) => (await s.admin('POST', '/v1/categories', body)).data;
    const mugs = await make({ name: 'Mugs', rules: { match: 'all', conditions: [{ field: 'title', op: 'contains', value: 'mug' }] }, seo_title: 'Mugs made by hand' });
    const hidden = await make({ name: 'Secret sale', in_menu: false, rules: mugs.rules });
    const empty = await make({ name: 'Nothing here' });

    const { status, data } = await page('/collections/mugs');
    expect(status).toBe(200);
    expect(data).toMatch(/<title>[^<]*Mugs made by hand/);
    expect(data).toMatch(/rel="canonical" href="[^"]*\/collections\/mugs"/);
    expect(data).toContain('Blue mug');
    expect(data).not.toContain('href="/collections/secret-sale"');
    expect((await page('/collections/secret-sale')).status).toBe(200);
    expect((await page('/collections/not-one')).status).toBe(404);
    const visible = async (path: string) => (await page(path)).data.replace(/<script\b.*?<\/script/gis, '');
    const all = await visible('/collections');
    expect(all).toContain('href="/collections/secret-sale"');
    expect(all).not.toContain('Nothing here');

    const settings = (await s.admin('GET', '/v1/settings')).data;
    const storefront = {
      ...settings.storefront,
      hero_button_text: 'See the mugs',
      hero_button_url: '/collections/mugs',
      home_sections: [
        { type: 'collection', title: 'Fresh from the kiln', collection_id: mugs.id, limit: 4 },
        { type: 'collection', title: 'Empty one', collection_id: empty.id, limit: 4 },
        { type: 'collection', title: 'Deleted one', collection_id: 'gone', limit: 4 },
        { type: 'collections', title: 'Look around', collection_ids: [hidden.id] },
      ],
    };
    expect((await s.admin('PUT', '/v1/settings', { ...settings, storefront })).status).toBe(200);
    const home = await visible('/');
    expect(home).toMatch(/href="\/collections\/mugs"[^>]*>(<span[^>]*>)?See the mugs/);
    expect(home.indexOf('Fresh from the kiln')).toBeGreaterThan(0);
    expect(home.indexOf('Look around')).toBeGreaterThan(home.indexOf('Fresh from the kiln'));
    for (const missing of ['Empty one', 'Deleted one', 'All products</h2>']) expect(home).not.toContain(missing);
  });

  it('draw designed pages, with the tools to change them only in a preview', async () => {
    const sections = [
      { type: 'free', columns: [{ blocks: [{ type: 'heading', text: 'Forty hours', look: { all: { size: 60 } } }, { type: 'image' }, { type: 'product', product_id: 'gone' }] }, { blocks: [] }] },
      { type: 'points', title: 'Not filled in', items: [{}] },
    ];
    await s.admin('PUT', '/v1/pages/weaving', { title: 'How we weave', design: { show_title: false, sections } });
    expect((await page('/pages/weaving')).status).toBe(404);
    const { token } = (await s.admin('GET', '/v1/pages/weaving/design')).data;
    const draft = (await page(`/pages/weaving?preview=${token}`)).data;
    for (const tool of ['data-edit="columns.0.blocks.0.text"', 'Add something here', 'Click to choose a photo', 'Not filled in']) expect(draft).toContain(tool);

    await s.admin('POST', '/v1/pages/weaving/design/publish');
    const shown = (await page('/pages/weaving')).data.replace(/<script\b.*?<\/script/gis, '');
    expect(shown).toMatch(/<h2[^>]*--s-size:60px[^>]*>Forty hours/);
    expect(shown).toMatch(/<h1[^>]*sr-only[^>]*>How we weave/);
    for (const tool of ['data-edit', 'data-el=', 'data-col', 'Add something here', 'Click to choose', 'Not filled in']) expect(shown).not.toContain(tool);
    await s.admin('DELETE', '/v1/pages/weaving');
  });

  it('show a look that is not published only to those who design it', async () => {
    const { storefront, token } = (await s.admin('GET', '/v1/settings/design')).data;
    const next = {
      ...storefront,
      hero_title: 'Woven by hand',
      corners: 'square',
      home_sections: [
        { type: 'story', title: 'Our story', text: 'Four families </script><b>weave</b>.' },
        { type: 'questions', title: 'Not answered yet', items: [{ question: 'When?', answer: '' }] },
      ],
    };
    expect((await s.shop('POST', '/v1/settings/design/publish')).status).toBe(403);
    expect((await s.shop('GET', '/v1/settings/design')).status).toBe(403);
    expect((await s.admin('PUT', '/v1/settings/design', { ...next, hero_button_url: 'javascript:alert(1)' })).status).toBe(400);
    expect((await s.admin('PUT', '/v1/settings/design', next)).data.token).toBe(token);

    const draft = (await page(`/?preview=${token}`)).data;
    expect(draft).toContain('Woven by hand');
    expect(draft).toContain('--radius:0rem');
    expect(draft).toContain('Not answered yet');
    expect(draft.replace(/<script\b.*?<\/script/gis, '')).not.toContain('<b>weave</b>');
    for (const address of ['/', '/?preview=guess', '/?preview=']) expect((await page(address)).data).not.toContain('Woven by hand');

    // What someone changes on the Settings page in the meantime stays.
    const settings = (await s.admin('GET', '/v1/settings')).data;
    await s.admin('PUT', '/v1/settings', { ...settings, store_name: 'Kochi Cotton' });
    const { data } = await s.admin('POST', '/v1/settings/design/publish');
    expect(data.live).toEqual(data.storefront);
    const live = (await page('/')).data.replace(/<script\b.*?<\/script/gis, '');
    expect(live).toContain('Woven by hand');
    expect(live).toContain('Kochi Cotton');
    expect(live).toContain('Four families');
    expect(live).not.toContain('Not answered yet');
  });

  it('keep the words of a wide banner away from the edge until it has a photo', async () => {
    const { storefront } = (await s.admin('GET', '/v1/settings/design')).data;
    const banner = async (hero_image_url: string) => {
      await s.admin('PUT', '/v1/settings/design', { ...storefront, hero_layout: 'halves', hero_wide: true, hero_slides: [], hero_image_url });
      expect((await s.admin('POST', '/v1/settings/design/publish')).status).toBe(200);
      return ((await page('/')).data as string).match(/<section[^>]*data-part="hero"[^>]*>/)![0];
    };
    expect(await banner('')).toContain('px-4');
    expect(await banner('https://example.com/silk.jpg')).not.toContain('px-4');
    await s.admin('PUT', '/v1/settings/design', storefront);
    await s.admin('POST', '/v1/settings/design/publish');
  });

  it('end with the copyright notice of the owner, the standard one, or none', async () => {
    const { storefront } = (await s.admin('GET', '/v1/settings/design')).data;
    const last = async (copyright: string | null) => {
      expect((await s.admin('PUT', '/v1/settings/design', { ...storefront, copyright })).status).toBe(200);
      expect((await s.admin('POST', '/v1/settings/design/publish')).status).toBe(200);
      return (await s.call('GET', '/')).data as string;
    };
    const year = new Date().getFullYear();
    expect(await last('Since 1998, {year} <Asha>')).toContain(`Since 1998, ${year} &lt;Asha&gt;`);
    expect(await last('')).not.toContain(`© ${year}`);
    expect(await last(null)).toContain(`© ${year}`);
    expect(storefront.copyright).toBeNull();
  });

  it('get a new menu and logo at once, without the rest of a look that is not published', async () => {
    const { storefront } = (await s.admin('GET', '/v1/settings/design')).data;
    await s.admin('PUT', '/v1/settings/design', { ...storefront, hero_title: 'Still thinking' });
    const menus = (body: object) => s.admin('PATCH', '/v1/settings/design/menus', body);
    expect((await s.shop('PATCH', '/v1/settings/design/menus')).status).toBe(403);
    expect((await menus({ header_menu: [{ label: 'Bad', url: 'javascript:alert(1)' }] })).status).toBe(400);
    expect((await menus({ header_menu: [{ label: 'New this week', url: '/products' }] })).status).toBe(200);
    const { data } = await menus({ logo_size: 60, hero_title: 'Not for this' });
    expect(data.live).toMatchObject({ logo_size: 60, hero_title: storefront.hero_title, header_menu: [{ label: 'New this week' }] });
    expect(data.storefront).toMatchObject({ logo_size: 60, hero_title: 'Still thinking', header_menu: [{ label: 'New this week' }] });
    expect((await page('/')).data).toContain('New this week');
    await s.admin('PUT', '/v1/settings/design', storefront);
    await s.admin('POST', '/v1/settings/design/publish');
  });

  it('do not let another site frame the checkout or the dashboard', async () => {
    const { path } = await s.startCheckout('MUG');
    for (const address of ['/admin', path]) {
      expect((await page(address)).headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    }
    expect((await page(path)).headers.get('cache-control')).toMatch(/no-store/);
  });

  it('keep the old addresses working', async () => {
    const moved = async (path: string) => {
      const { status, headers } = await page(path);
      expect(status).toBe(301);
      return headers.get('location')!.replace(ORIGIN, '');
    };
    expect(await moved('/product.html?slug=mug&ref=a')).toBe('/product/mug?ref=a');
    expect(await moved('/?category=home')).toBe('/collections/home');
    expect(await moved('/category/home?sort=rating')).toBe('/collections/home?sort=rating');
    expect(await moved('/collections/all')).toBe('/products');
    expect(await moved('/collections/home/products/mug')).toBe('/product/mug');
    expect(await moved('/products/mug')).toBe('/product/mug');
    expect(await moved('/admin/appearance')).toBe('/admin/build/editor');
    expect(await moved('/admin/design?page=about')).toBe('/admin/build/editor?page=about');
    expect(await moved('/admin/pages')).toBe('/admin/build');
    expect(await moved('/admin/webhooks')).toBe('/admin/developer?show=webhooks');
    expect(await moved('/admin/locations')).toBe('/admin/inventory?show=locations');
    expect(await moved('/?q=mug')).toBe('/products?q=mug');
    expect(await moved('/cart.html')).toBe('/cart');
  });
});
