import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GUIDE } from '../src/lib/assistant-steps';
import { createStore, type Store } from './harness';

const PHOTO = 'https://img.example.com/chair.jpg';
const FURNITURE = {
  do: 'make_theme',
  name: 'Clay and oak',
  description: 'Earthy tones for a modern furniture store.',
  palettes: [{ id: 'clay', name: 'Clay', theme: 'light', accent: '#7a4a2f', colors: { background: '#efe6d8', surface: '#e2d5c1', text: '#2b211a', quiet: '#5d5044', line: '#cdbda5', second: '#8a9078' } }],
  look: { heading_font: 'fraunces', corners: 'soft', character: { body_font: 'work', space: 'airy', photos: 'wide' } },
  home: {
    hero: { layout: 'side', title: 'Furniture for quiet rooms', button_text: 'See the range', button_url: '/products' },
    sections: [{ type: 'collection', layout: 'spotlight' }, { type: 'story', title: 'Made from solid wood', text: 'Say who makes it.', layout: 'offset' }, { type: 'collections', layout: 'wide' }],
  },
  templates: { product: [{ type: 'part', name: 'product' }, { type: 'part', name: 'related' }] },
};

describe('the design assistant', () => {
  let s: Store;
  let model: Store['gateways']['model'];
  const design = async () => (await s.admin('GET', '/v1/settings/design')).data.storefront;
  const ask = async (text: string, more: object = {}) =>
    s.admin('POST', '/v1/assistant/design', { messages: [{ role: 'user', text }], design: await design(), ...more });
  const answers = (...given: (string | object)[]) => {
    model.calls.length = 0;
    model.answers = given;
  };

  beforeAll(async () => {
    s = await createStore();
    model = s.gateways.model;
    const { data } = await s.admin('POST', '/v1/categories', { name: 'Chairs' });
    await s.addProduct('OAK', 900000, 5, 'Oak chair');
    const [{ id }] = await s.sql(`SELECT id FROM products`);
    await s.admin('PATCH', `/v1/products/${id}`, { images: [PHOTO], category_ids: [data.id] });
  });
  afterAll(() => s.close());

  it('needs a key that works, and never shows it', async () => {
    expect((await s.shop('GET', '/v1/assistant')).status).toBe(403);
    expect((await ask('Hello')).status).toBe(402);
    expect((await s.admin('PUT', '/v1/assistant', { service: 'openai', api_key: 'sk-wrong-wrong' })).data.error.message).toContain('does not accept the key');
    const { data } = await s.admin('PUT', '/v1/assistant', { service: 'openrouter', api_key: 'sk-test-model-key' });
    expect(data).toMatchObject({ ready: true, hosted: null, keys: { openrouter: { model: '', key_hint: '...-key' } } });
    expect(JSON.stringify(data)).not.toContain('sk-test');
    // A key belongs to one service.
    expect((await s.admin('PUT', '/v1/assistant', { service: 'openai' })).status).toBe(400);
  });

  it('makes a theme from a description, and saves nothing that shoppers see', async () => {
    answers({ reply: 'Your store has earthy colours now.', steps: [FURNITURE] });
    const before = await design();
    const { status, data } = await ask('A modern furniture store with earthy tones and beige backgrounds');
    expect(status).toBe(200);
    expect(data).toMatchObject({ reply: 'Your store has earthy colours now.', left_out: 0, theme: { id: 'clay-and-oak' }, changes: { accent: '#7a4a2f', heading_font: 'fraunces', theme_id: 'clay-and-oak', hero_title: 'Furniture for quiet rooms', hero_image_url: PHOTO } });
    expect(data.changes.home_sections.map((x: any) => x.type)).toEqual(expect.arrayContaining(['collection', 'story', 'collections']));
    expect(await design()).toEqual(before);
    expect((await s.admin('GET', '/v1/themes')).data.items[0]).toMatchObject({ id: 'clay-and-oak', source: 'upload' });
    expect((await s.admin('PUT', '/v1/settings/design', { ...before, ...data.changes })).status).toBe(200);
    // The same name again does not replace the first one.
    answers({ reply: 'Done.', steps: [FURNITURE] });
    expect((await ask('Another one')).data.theme.id).toBe('clay-and-oak-2');
  });

  it('sends the design, and nothing about customers', async () => {
    answers({ reply: 'Hello.', steps: [] });
    expect((await ask('Hello', { selected: 'section s1' })).data).toMatchObject({ reply: 'Hello.', changes: {} });
    const [{ host, body }] = model.calls;
    expect(host).toBe('openrouter.ai');
    expect(body.messages[0]).toEqual({ role: 'system', content: GUIDE });
    const { content } = body.messages.at(-1);
    expect(content).toContain('Oak chair');
    expect(content).toContain('"photo":"photo:1"');
    expect(content).toContain('section s1');
    expect(content).not.toContain(PHOTO);
  });

  it('can use any colour behind a section, until a tone takes its place', async () => {
    const own = { do: 'change', id: 's1', changes: { styles: { box: { all: { background: '#f3e3d3', above: 40 } } } } };
    answers({ reply: 'Done.', steps: [own] });
    expect((await ask('A peach colour behind it')).data.changes.home_sections[0].styles.box.all).toEqual({ background: '#f3e3d3', above: 40 });
    answers({ reply: 'Done.', steps: [own, { do: 'change', id: 's1', changes: { tone: 'brand' } }] });
    const [section] = (await ask('No, my brand colour')).data.changes.home_sections;
    expect(section).toMatchObject({ tone: 'brand', styles: { box: { all: { above: 40 } } } });
    expect(section.styles.box.all).not.toHaveProperty('background');
  });

  it('changes, adds, moves and removes sections by their id', async () => {
    const now = await design();
    answers({
      reply: 'Done.',
      steps: [
        { do: 'add', after: 'start', section: { type: 'story', title: 'New', text: 'Words', image_url: 'photo:1' } },
        { do: 'change', id: 's1', changes: { tone: 'soft', styles: { title: { all: { size: 48, font: 'cormorant' } } } } },
        { do: 'remove', id: 's2' },
        { do: 'move', id: 's3', after: 'start' },
        { do: 'look', heading_font: 'cormorant', character: { heading_size: 'large' } },
        { do: 'banner', title: 'Sit well', styles: { title: { phone: { size: 30 } } } },
        { do: 'words', announcement: 'New chairs are here', header_menu: [{ label: 'Chairs', url: '/collections/chairs' }] },
      ],
    });
    const { changes, left_out } = (await ask('Many things')).data;
    expect(left_out).toBe(0);
    expect(changes.home_sections).toHaveLength(now.home_sections.length);
    expect(changes.home_sections[0]).toEqual(now.home_sections[2]);
    expect(changes.home_sections[1]).toMatchObject({ title: 'New', image_url: PHOTO });
    expect(changes.home_sections[2]).toMatchObject({ type: now.home_sections[0].type, tone: 'soft', styles: { title: { all: { size: 48, font: 'cormorant' }, phone: {} } } });
    expect(changes).toMatchObject({ heading_font: 'cormorant', character: { heading_size: 'large', space: 'airy' }, hero_title: 'Sit well', announcement: 'New chairs are here', header_menu: [{ label: 'Chairs' }] });
    expect(changes).not.toHaveProperty('accent');
    expect(changes).not.toHaveProperty('hero_text');
  });

  it('lets the model correct what the checks refuse', async () => {
    const wrong = [
      { do: 'look', theme: 'light', colors: { background: '#ffffff', text: '#eeeeee' } },
      { do: 'add', after: 'end', section: { type: 'story', heading: 'x' } },
      { do: 'add', after: 'end', section: { type: 'story', image_url: 'https://elsewhere.example/a.jpg' } },
      { do: 'add', after: 'end', section: { type: 'text', text: 'x', button_text: 'Go', button_url: '/pages/none' } },
      { do: 'add', after: 'end', section: { type: 'text', text: 'x', button_text: 'Go', button_url: 'https://elsewhere.example' } },
      { do: 'change', id: 's99', changes: { title: 'x' } },
      { do: 'publish' },
    ];
    answers({ reply: 'First', steps: wrong }, '```json\n{"reply":"Second","steps":[{"do":"look","corners":"square"}]}\n```');
    const { data } = await ask('Change it');
    expect(data).toMatchObject({ reply: 'Second', left_out: 0, changes: { corners: 'square' } });
    const complaint = model.calls[1].body.messages.at(-1).content;
    for (const words of ['hard to read', 'There is no section.heading', 'not a photo of this store', 'no page /pages/none', 'did not give the address', 'no section s99', 'Step 7 (publish)']) {
      expect(complaint, words).toContain(words.replace('section.heading', 'heading'));
    }
    // What stays wrong is left out, and the rest is done.
    const half = { reply: 'Half', steps: [wrong[5], { do: 'look', corners: 'round' }] };
    answers(half, half, half);
    expect((await ask('Change it')).data).toMatchObject({ left_out: 1, changes: { corners: 'round' } });
    expect(model.calls).toHaveLength(3);
  });

  it('sets the logo, slides and contact details, but never makes up a contact', async () => {
    const steps = [
      { do: 'look', logo_size: 64 },
      { do: 'slides', slides: [{ title: 'Monsoon sale', image_url: 'photo:1', button_text: 'Shop', button_url: '/products' }] },
      { do: 'words', whatsapp: '919876543210', instagram: 'chair.shop' },
    ];
    answers({ reply: 'Done.', steps });
    expect((await ask('Bigger logo, a sale slide, WhatsApp 98765 43210 and Instagram @chair.shop')).data).toMatchObject({
      left_out: 0,
      changes: { logo_size: 64, hero_slides: [{ title: 'Monsoon sale', image_url: PHOTO }], whatsapp: '919876543210', instagram: 'chair.shop' },
    });
    answers(...Array(3).fill({ reply: 'Done.', steps }));
    const { data } = await ask('Add my WhatsApp');
    expect(data.left_out).toBe(1);
    expect(data.changes).not.toHaveProperty('whatsapp');
  });

  it('changes what is pointed at, keeps its other styles, and takes one away', async () => {
    const now = await design();
    const [one] = now.home_sections;
    const styled = { ...now, home_sections: [{ ...one, styles: { ...one.styles, title: { all: { size: 40, font: 'syne' }, phone: { size: 24 } } } }, ...now.home_sections.slice(1)] };
    const about = (steps: unknown[]) => {
      answers({ reply: 'Done.', steps });
      return s.admin('POST', '/v1/assistant/design', { messages: [{ role: 'user', text: 'Editorial font here' }], design: styled, selected: 'section s1, its title' });
    };
    const first = await about([{ do: 'change', id: 's1', changes: { styles: { title: { all: { font: 'cormorant' } } } } }]);
    expect(first.data.changes.home_sections[0].styles.title).toEqual({ all: { size: 40, font: 'cormorant' }, phone: { size: 24 } });
    expect(model.calls.at(-1).body.messages.at(-1).content).toContain('section s1, its title');
    // The rest of the store matches it, and the special font is no longer needed.
    const all = await about([{ do: 'look', heading_font: 'cormorant' }, { do: 'change', id: 's1', changes: { styles: { title: { all: { font: null } } } } }]);
    expect(all.data).toMatchObject({ left_out: 0, changes: { heading_font: 'cormorant' } });
    expect(all.data.changes.home_sections[0].styles.title).toEqual({ all: { size: 40 }, phone: { size: 24 } });
  });

  it('allows an address that the owner gave', async () => {
    answers({ reply: 'Done.', steps: [{ do: 'add', after: 'end', section: { type: 'text', text: 'x', button_text: 'Blog', button_url: 'https://blog.example' } }] });
    expect((await ask('Link to https://blog.example')).data).toMatchObject({ left_out: 0 });
  });

  it('keeps what a page cannot do without, and makes pages that nobody sees yet', async () => {
    const steps = [{ do: 'remove', id: 's1' }, { do: 'add', after: 'end', section: { type: 'questions', title: 'Questions', items: [{ question: 'Is it solid wood?', answer: 'Say here.' }] } }];
    answers(...Array(3).fill({ reply: 'Done.', steps }));
    const { data } = await ask('Add questions', { template: 'product' });
    expect(data.left_out).toBe(1);
    expect(data.changes.templates.product.map((x: any) => x.name ?? x.type)).toEqual(['product', 'related', 'questions']);

    answers({ reply: 'Done.', steps: [{ do: 'make_page', title: 'About us', sections: [{ type: 'story', title: 'Our story', text: 'x' }] }, { do: 'words', footer_menus: [{ title: 'Help', links: [{ label: 'About us', url: '/pages/about-us' }] }] }] });
    expect((await ask('Write an about page')).data).toMatchObject({ left_out: 0, pages: [{ slug: 'about-us', title: 'About us' }] });
    expect((await s.shop('GET', '/v1/pages/about-us')).status).toBe(404);

    const page = (await s.admin('GET', '/v1/pages/about-us/design')).data.design;
    answers({ reply: 'Done.', steps: [{ do: 'change', id: 's1', changes: { layout: 'arch' } }] });
    const next = await s.admin('POST', '/v1/assistant/design', { messages: [{ role: 'user', text: 'Rounder photo' }], design: page, page: 'about-us' });
    expect(next.data.changes).toEqual({ sections: [expect.objectContaining({ layout: 'arch', title: 'Our story' })] });
  });

  it('writes the text of a page from what the store knows, and saves nothing', async () => {
    await s.admin('PUT', '/v1/assistant', { service: 'openrouter', api_key: 'sk-test-model-key' });
    const pages = (await s.admin('GET', '/v1/pages')).data;
    answers('Here you are', { text: '## Returns\n\nWrite to [your email].' });
    const { status, data } = await s.admin('POST', '/v1/assistant/text', { title: 'Returns', request: 'Seven days', model: 'haiku' });
    expect(status, JSON.stringify(data)).toBe(200);
    expect(data.text).toBe('## Returns\n\nWrite to [your email].');
    expect(JSON.stringify(model.calls.at(-1)!.body)).toContain('Seven days');
    expect((await s.admin('GET', '/v1/pages')).data).toEqual(pages);
    expect((await s.shop('POST', '/v1/assistant/text', { title: 'Returns' })).status).toBe(403);
    answers('no', 'no');
    expect((await s.admin('POST', '/v1/assistant/text', { title: 'Returns', model: 'haiku' })).status).toBe(502);
  });

  it('lets a decision model choose within one family, or the owner choose a model', async () => {
    const [sol, terra, luna] = ['openai/gpt-6.2-sol', 'openai/gpt-6.1-terra', 'openai/gpt-6-luna'];
    const [opus, sonnet, haiku] = ['anthropic/claude-opus-5.6', 'anthropic/claude-sonnet-5.6', 'anthropic/claude-haiku-5.5'];
    const [design_, part, exact] = [{ exact: 0, part: 0.1, design: 0.9 }, { exact: 0.3, part: 0.6, design: 0.1 }, { exact: 0.95, part: 0.05, design: 0 }];
    const done = { reply: 'Done.', steps: [] };
    const wrong = { reply: 'x', steps: [{ do: 'publish' }] };
    const by = async (work: Record<string, number> | null, choice?: string, ...given: object[]) => {
      model.work = work;
      model.decisions.length = 0;
      answers(...(given.length ? given : [done]));
      expect((await ask('Make the accent green', { model: choice, selected: 'section s1' })).status).toBe(200);
      return model.calls.map((x) => x.body.model);
    };
    const offered = async () => (await s.admin('GET', '/v1/assistant')).data.models.map((m: any) => m.id);
    expect(await offered()).toEqual(['auto_openai', 'auto_claude', 'sol', 'terra', 'luna', 'opus', 'sonnet', 'haiku']);
    expect(await by(design_)).toEqual([sol]);
    expect(await by(part)).toEqual([terra]);
    expect(await by(exact)).toEqual([luna]);
    expect(model.decisions).toEqual([expect.objectContaining({ model: 'typesafe/jev-1.14', state: { request: 'Make the accent green', earlier_requests: [], pointing_at: 'section s1', page: 'home' } })]);
    expect(await by(design_, 'auto_claude')).toEqual([opus]);
    expect(await by(part, 'auto_claude')).toEqual([sonnet]);
    expect(await by(exact, 'auto_claude')).toEqual([haiku]);
    expect(model.calls[0].body.messages[0].content[0]).toEqual({ type: 'text', text: GUIDE, cache_control: { type: 'ephemeral' } });
    // Unsure or down: the best one. It also corrects the others, without asking again.
    expect(await by({ exact: 0.4, part: 0.2, design: 0.4 })).toEqual([sol]);
    expect(await by(null, 'auto_claude')).toEqual([opus]);
    expect(await by(exact, 'auto_claude', wrong, done)).toEqual([haiku, opus]);
    expect(model.decisions).toHaveLength(1);
    // The owner's choice asks nobody, and stays for corrections.
    expect(await by(design_, 'haiku', wrong, done)).toEqual([haiku, haiku]);
    expect(await by(exact, 'sol')).toEqual([sol]);
    expect(model.decisions).toHaveLength(0);
    answers(done);
    expect((await ask('Hi', { model: 'terra' })).data.model).toBe('GPT-6.1 Terra');
    // A model of their own answers, unless they choose another.
    await s.admin('PUT', '/v1/assistant', { service: 'openrouter', model: 'some/model' });
    expect((await offered()).slice(0, 2)).toEqual(['own_openrouter', 'auto_openai']);
    expect(await by(exact)).toEqual(['some/model']);
    expect(await by(exact, 'auto_openai')).toEqual([luna]);
    expect((await s.admin('DELETE', '/v1/assistant/openrouter')).data).toMatchObject({ ready: false, keys: {}, models: [] });

    // Separate keys: OpenAI and Anthropic give their own models.
    const connect = async (service: string) => expect((await s.admin('PUT', '/v1/assistant', { service, api_key: 'sk-test-model-key' })).status).toBe(200);
    await connect('openai');
    expect(await offered()).toEqual(['sol', 'terra', 'luna']);
    expect(await by(exact, 'auto_openai')).toEqual(['gpt-6.2-sol']);
    expect(await by(exact, 'haiku')).toEqual(['gpt-6.2-sol']);
    expect(await by(exact, 'luna')).toEqual(['gpt-6-luna']);
    expect(model.decisions).toHaveLength(0);
    expect((await s.admin('PUT', '/v1/assistant', { service: 'anthropic', api_key: 'sk-wrong-wrong' })).data.error.message).toContain('Anthropic does not accept the key');
    await connect('anthropic');
    expect(await offered()).toEqual(['sol', 'terra', 'luna', 'opus', 'sonnet', 'haiku']);
    expect(await by(exact, 'sonnet')).toEqual(['claude-sonnet-5-6']);
    const [{ host, body }] = model.calls;
    expect(host).toBe('api.anthropic.com');
    expect(body).toMatchObject({ system: [{ text: GUIDE, cache_control: { type: 'ephemeral' } }], output_config: { effort: 'low' }, max_tokens: 24_000 });
    expect(body.messages.map((m: any) => m.role)).toEqual(['user']);
    answers();
    expect((await ask('Hello', { model: 'opus' })).data.error.message).toContain('declined');
    // A key of TypeSafe picks between them.
    await connect('typesafe');
    expect((await offered()).slice(0, 2)).toEqual(['auto_openai', 'auto_claude']);
    expect(await by(exact)).toEqual(['gpt-6-luna']);
    expect(await by(part, 'auto_claude')).toEqual(['claude-sonnet-5-6']);
    expect(model.decisions).toEqual([expect.objectContaining({ host: 'api.typesafe.ai', model: 'jev-1.14.0' })]);
    // With OpenRouter too, the company's own key comes first, and OpenRouter does the rest.
    await connect('openrouter');
    expect((await s.admin('DELETE', '/v1/assistant/anthropic')).data.keys).toEqual({ openai: expect.anything(), typesafe: expect.anything(), openrouter: expect.anything() });
    expect(await by(exact, 'sol')).toEqual(['gpt-6.2-sol']);
    expect(await by(exact, 'opus')).toEqual([opus]);
    // On its own, TypeSafe answers nothing.
    await s.admin('DELETE', '/v1/assistant/openai');
    expect((await s.admin('DELETE', '/v1/assistant/openrouter')).data).toMatchObject({ ready: false, models: [] });
    await s.admin('DELETE', '/v1/assistant/typesafe');
    await connect('openrouter');
  });

  it('says why it cannot answer', async () => {
    answers();
    expect(await ask('Hello')).toMatchObject({ status: 502, data: { error: { message: expect.stringContaining('no credit left') } } });
    answers('no', 'no', 'no');
    expect((await ask('Hello')).data.error.message).toContain('cannot be used');
    expect((await s.admin('DELETE', '/v1/assistant/openrouter')).data).toMatchObject({ ready: false, keys: {}, models: [] });
  });
});

describe('the address of a store', () => {
  it('is the domain it is opened on, and the dashboard remembers a domain of its own', async () => {
    const s = await createStore({ pages: true });
    const at = (origin: string, path: string, key = 'sk_test') =>
      s.mf.dispatchFetch(origin + path, { headers: { Authorization: `Bearer ${key}` } }).then((r) => r.text());
    try {
      const flare = 'https://shop.someone.workers.dev';
      expect(await at(flare, '/sitemap.xml')).toContain(`<loc>${flare}/</loc>`);
      expect(JSON.parse(await at(flare, '/v1/settings')).storefront.url).toBe(flare);
      expect(JSON.parse(await at(flare, '/v1/store', 'pk_test')).appearance.url).toBe(flare);
      // Someone added a domain and opened the dashboard there.
      await at('https://chairs.example.in', '/v1/settings');
      expect(await at(flare, '/sitemap.xml')).toContain('<loc>https://chairs.example.in/</loc>');
      expect(JSON.parse(await at(flare, '/v1/settings/design')).storefront.url).toBe('https://chairs.example.in');
      // And another one later.
      await at('https://oak.example.in', '/v1/settings');
      expect(await at(flare, '/feeds/google.xml')).toContain('<link>https://oak.example.in</link>');
    } finally {
      await s.close();
    }
  });

  it('is what the hosting says', async () => {
    const s = await createStore({ pages: true, vars: { PUBLIC_URL: 'https://x.up.railway.app' } });
    try {
      expect((await s.call('GET', '/sitemap.xml')).data).toContain('<loc>https://x.up.railway.app/</loc>');
    } finally {
      await s.close();
    }
  });
});
