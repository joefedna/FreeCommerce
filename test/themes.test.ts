import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ELEMENTS, KINDS, ROWS, elementSection, elementsOf, emptyRow, layoutsOf } from '../lib/elements';
import { applyLook, applyTheme } from '../src/lib/apply-theme';
import { standardFooter, standardMenu, workingMenus } from '../src/lib/menus';
import { Block, HomeSection } from '../src/lib/sections';
import { Storefront } from '../src/lib/settings';
import { svgProblem } from '../src/lib/svg';
import { Theme, cssProblem } from '../src/lib/theme-file';
import { THEMES } from '../src/lib/themes';
import { themePrompt } from '../lib/admin/theme-prompt';
import { createStore, type Store } from './harness';
import { themeFields } from './theme-fields';

const example = () => JSON.parse(readFileSync(new URL('../docs/examples/monsoon.theme.json', import.meta.url), 'utf8'));
const problems = (theme: object) => Theme.safeParse(theme).error?.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('\n') ?? '';
const stock = { collections: [{ id: 'a', product_count: 3 }, { id: 'b', product_count: 2 }, { id: 'empty', product_count: 0 }], photos: ['https://x.example/1.jpg', 'https://x.example/2.jpg', 'https://x.example/3.jpg'] };

describe('the themes that come with a store', () => {
  it('are three, each with colours, a home page and other pages', () => {
    expect(THEMES.map((t) => t.id)).toEqual(['plain', 'gallery', 'haveli']);
    for (const t of THEMES) {
      expect(t.palettes.length, t.id).toBeGreaterThanOrEqual(3);
      expect(t.home.sections.length, t.id).toBeGreaterThanOrEqual(5);
      expect(t.kind, t.id).toBeTruthy();
      expect(t.pages.map((p) => p.slug), t.id).toEqual(['our-story', 'contact-us', 'offer']);
    }
  });

  it('fill their empty places with what the store has', () => {
    for (const t of THEMES) {
      const now = Storefront.parse(applyTheme(Storefront.parse({}), t, stock));
      const chosen = now.home_sections.flatMap((s) => (s.type === 'collection' ? [s.collection_id] : []));
      expect(chosen, t.id).not.toContain('empty');
      expect(chosen, t.id).not.toContain('');
      if (chosen.length === 2) expect(new Set(chosen).size, t.id).toBe(2);
    }
  });
});

describe('putting on a theme', () => {
  const [plain, gallery, haveli] = THEMES;
  const own = Storefront.parse({
    hero_title: 'Kochi Tees',
    logo_url: 'https://x.example/l.svg',
    contact_phone: '9876543210',
    home_sections: [{ type: 'story', title: 'Our mill', text: 'Since 1974', layout: 'side' }, { type: 'video', url: 'https://youtu.be/dQw4w9WgXcQ' }],
  });

  it('keeps what the owner wrote', () => {
    const now = applyTheme(own, haveli, stock);
    expect(now).toMatchObject({ hero_title: 'Kochi Tees', logo_url: own.logo_url, contact_phone: '9876543210', heading_font: 'rozha', theme_id: 'haveli', hero_layout: 'arch' });
    expect(now.home_sections.find((s) => s.type === 'story')).toMatchObject({ title: 'Our mill', text: 'Since 1974', layout: 'arch' });
    expect(now.home_sections.filter((s) => s.type === 'video')).toHaveLength(1);
  });

  it('has no buttons to pages that the store does not have', () => {
    for (const t of THEMES) {
      const links = (pages: string[]) => JSON.stringify(applyTheme(own, t, { ...stock, pages })).match(/"\/pages\/[^"]+"/g) ?? [];
      expect(links([]), t.id).toEqual([]);
      const all = links(['contact-us', 'our-story']);
      if (JSON.stringify([t.home, t.templates]).includes('/pages/')) expect(all.length, t.id).toBeGreaterThan(0);
    }
    // Its words still count as those of the theme, so the next one does not keep them.
    const none = { ...stock, pages: [] };
    for (const t of THEMES) if (t !== plain) expect(applyTheme(applyTheme(Storefront.parse({}), t, none), plain, none, { before: t }), t.id).toEqual(expect.objectContaining({ home_sections: applyTheme(Storefront.parse({}), plain, none).home_sections }));
  });

  it('leaves nothing of the theme before it', () => {
    const now = applyTheme(applyTheme(own, haveli, stock), gallery, stock, { before: haveli });
    expect(JSON.stringify(now)).not.toMatch(/For weddings|Shop by occasion/);
    expect(now.home_sections.filter((s) => s.type === 'story')).toEqual([expect.objectContaining({ title: 'Our mill' })]);
    expect(now.home_sections.find((s) => s.type === 'story')).not.toMatchObject({ layout: 'arch' });
    // Words of a theme are not the owner's, so another theme brings its own.
    expect(applyTheme(applyTheme(Storefront.parse({}), haveli, stock), gallery, stock, { before: haveli }).hero_title).toBe(gallery.home.hero.title);
  });

  it('can change only the look', () => {
    const now = applyLook(own, haveli, haveli.palettes[2]);
    expect(now.home_sections).toEqual(own.home_sections);
    expect(now).toMatchObject({ theme: 'dark', hero_layout: own.hero_layout });
    expect(applyLook(now, plain)).toMatchObject({ colors: plain.palettes[0].colors, character: plain.look.character });
  });
});

describe('the format of a theme', () => {
  it('accepts the example of the documentation', () => expect(problems(example())).toBe(''));

  it('says what is wrong', () => {
    expect(problems({ ...example(), format: 'shopify' })).toContain('Set "format"');
    expect(problems({ ...example(), version: 2 })).toContain('version 1');
    expect(problems({ ...example(), script: 'alert(1)' })).toContain('script');
    expect(problems({ ...example(), pages: [...example().pages, ...example().pages] })).toContain('"our-story" is there twice');
    const pale = example();
    pale.palettes[0].colors.quiet = '#c0c8ca';
    expect(problems(pale)).toContain('hard to read');
    const misplaced = example();
    misplaced.home.sections.push({ type: 'part', name: 'cart' });
    expect(problems(misplaced)).toContain('only belong in "templates"');
  });

  it('refuses styles that could reach another website', () => {
    for (const css of [
      '@import "https://x.com/a.css";',
      '@\\69mport "//x.com";',
      'a { background: url(https://x.com/a.png) }',
      'a { background: u\\72l(//x.com/a.png) }',
      'a { background: url(/**/"https://x.com") }',
      'a { background: image-set("https://x.com/a.png" 1x) }',
      'a { background: url(data:text/html,x) }',
      '</style><script>',
    ]) {
      expect(cssProblem(css), css).not.toBeNull();
    }
    for (const css of ['.store-header { box-shadow: none }', 'a { background: url("data:image/png;base64,AAAA") }', '@media (min-width: 40rem) { h1 { color: red } }', '@font-face { font-family: X; src: url(data:font/woff2;base64,AAAA) }']) {
      expect(cssProblem(css), css).toBeNull();
    }
  });
});

describe('ready-made elements', () => {
  it('are all sections that a store can save', () => {
    expect(new Set(ELEMENTS.map((e) => e.id)).size).toBe(ELEMENTS.length);
    for (const e of ELEMENTS) expect(HomeSection.safeParse(elementSection(e, stock)).error?.issues ?? [], e.id).toEqual([]);
    for (const kind of Object.keys(KINDS)) expect(elementsOf(kind as keyof typeof KINDS).length, kind).toBeGreaterThan(2);
    expect(elementsOf('banner').length).toBeGreaterThanOrEqual(20);
    expect(layoutsOf('banner').length).toBeGreaterThanOrEqual(10);
  });
  it('have rows of up to six columns', () => {
    for (const spans of ROWS) expect(HomeSection.parse(emptyRow(spans))).toMatchObject({ columns: spans.map((span) => ({ span })) });
  });
});

describe('drawings', () => {
  it('may not have scripts, or load anything', () => {
    const svg = (inside: string, on = '') => `<svg xmlns="http://www.w3.org/2000/svg"${on}>${inside}</svg>`;
    expect(svgProblem(svg('<path d="M0 0h9"/>'))).toBeNull();
    expect(svgProblem(`<?xml version="1.0"?>\n<!-- Illustrator -->\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n${svg('<g/>')}`)).toBeNull();
    expect(svgProblem(svg('<defs><linearGradient id="a"/></defs><path fill="url(#a)"/><use xlink:href="#a"/>'))).toBeNull();
    for (const bad of [svg('<script>1</script>'), svg('', ' onload="x()"'), svg('<a href="javascript:x()"/>'), svg('<foreignObject/>'), svg('<image href="https://x.com/a.png"/>'), svg('<style>@import "x"</style>'), '<html/>', 'x']) {
      expect(svgProblem(bad), bad).not.toBeNull();
    }
  });
});

describe('menus', () => {
  const collections = [
    { slug: 'sarees', name: 'Sarees', in_menu: true, parent_id: null, product_count: 2 },
    { slug: 'hidden', name: 'Hidden', in_menu: false, parent_id: null, product_count: 2 },
    { slug: 'empty', name: 'Empty', in_menu: true, parent_id: null, product_count: 0 },
  ];
  it('show the collections and pages by themselves', () => {
    expect(standardMenu(collections).map((l) => l.url)).toEqual(['/products', '/collections/sarees']);
    expect(standardFooter(collections, [{ slug: 'terms', title: 'Terms' }]).map((m) => m.links.map((l) => l.label))).toEqual([['All products', 'Sarees'], ['Track an order', 'Terms']]);
  });
  it('leave out links that open nothing', () => {
    const link = (label: string, url: string) => ({ label, url });
    const look = {
      header_menu: [{ ...link('Sarees', '/collections/sarees?sort=newest'), links: [link('Gone', '/collections/gone'), link('Terms', '/pages/terms')] }, { ...link('Gone', '/pages/gone'), links: [] }, { ...link('', '/products'), links: [] }, { ...link('More', ''), links: [link('Blog', 'https://x.example')] }],
      footer_menus: [{ title: 'Help', links: [link('Terms', '/pages/terms')] }, { title: 'None', links: [link('Gone', '/pages/gone')] }],
    };
    const { header_menu, footer_menus } = workingMenus(look, collections, ['terms']);
    expect(header_menu!.map((l) => [l.label, ...l.links.map((s) => s.label)])).toEqual([['Sarees', 'Terms'], ['More', 'Blog']]);
    expect(footer_menus!.map((m) => m.title)).toEqual(['Help']);
    expect(workingMenus({ header_menu: null, footer_menus: null }, collections, [])).toEqual({ header_menu: null, footer_menus: null });
  });
});

describe('the prompt for a coding agent', () => {
  it('has a list of fields that agrees with what the store checks', async () => {
    await expect(themeFields()).toMatchFileSnapshot('../docs/theme-fields.md');
  });

  it('has the wish, the guide, every section and block, and an example that the store takes', () => {
    const prompt = themePrompt('  Brass lamps from Moradabad ');
    expect(prompt).toContain('\n\nBrass lamps from Moradabad\n\n');
    expect(prompt).toContain('# Themes');
    for (const o of [...HomeSection.options, ...Block.options]) expect(prompt).toContain(`### \`${o.shape.type.value}\``);
    expect(problems(JSON.parse(prompt.match(/# Example: .+\n\n```json\n([\s\S]+)\n```\n$/)![1]))).toBe('');
    for (const t of THEMES) expect(prompt, 'the ids that are taken').toContain(`\`${t.id}\``);
    expect(themePrompt(' ')).toContain('ask the owner what they sell');
  });
});

describe('themes in a store', () => {
  let s: Store;
  beforeAll(async () => {
    s = await createStore();
  });
  afterAll(() => s.close());

  it('can be uploaded, worn and deleted', async () => {
    expect((await s.shop('GET', '/v1/themes')).status).toBe(403);
    const { status, data } = await s.admin('POST', '/v1/themes', example());
    expect(status).toBe(200);
    expect(data.css_hash).toMatch(/^[0-9a-f]{32}$/);
    const list = (await s.admin('GET', '/v1/themes')).data.items;
    expect(list.map((t: any) => [t.id, t.source])).toEqual([['monsoon', 'upload'], ['plain', 'included'], ['gallery', 'included'], ['haveli', 'included']]);
    expect((await s.admin('POST', '/v1/themes', { ...example(), id: 'haveli' })).status).toBe(400);
    expect((await s.admin('POST', '/v1/themes', { ...example(), css: '@import "x"' })).status).toBe(400);

    // A store that wears a theme keeps its styles after the theme is gone.
    const { storefront } = (await s.admin('GET', '/v1/settings/design')).data;
    const worn = applyTheme(storefront, data, { collections: [], photos: [] });
    expect((await s.admin('PUT', '/v1/settings/design', worn)).status).toBe(200);
    expect((await s.admin('POST', '/v1/settings/design/publish')).status).toBe(200);
    expect((await s.shop('GET', '/v1/store')).data.appearance).toMatchObject({ theme_id: 'monsoon', heading_font: 'fraunces' });
    expect((await s.admin('DELETE', '/v1/themes/monsoon')).status).toBe(200);
    expect((await s.admin('DELETE', '/v1/themes/plain')).status).toBe(404);
    const styles = await s.call('GET', `/theme-styles/${data.css_hash}.css`);
    expect(styles.status).toBe(200);
    expect((await s.call('GET', '/theme-styles/00000000000000000000000000000000.css')).status).toBe(404);
  });
});

describe('the theme store', () => {
  let s: Store;
  const listed = (id: string, more: object = {}) => ({ theme: { ...example(), id, name: id }, kind: 'natural', tier: 'free', price_cents: 0, buy_url: null, ...more });
  beforeEach(async () => {
    s = await createStore();
    s.gateways.themeStore = [
      listed('linen'),
      listed('tide', { tier: 'pro', price_cents: 99900, buy_url: 'https://freecommerce.in/themes/tide' }),
      // From a later version, or tampered with. Neither is shown.
      listed('newer', { theme: { ...example(), id: 'newer', holograms: true } }),
      listed('bad', { theme: { ...example(), id: 'bad', css: '@import "x"' } }),
      listed('odd', { buy_url: 'javascript:alert(1)' }),
    ];
  });
  afterEach(() => s.close());
  const ids = async () => (await s.admin('GET', '/v1/themes')).data.items.map((t: any) => `${t.id} ${t.source}`);

  it('is asked only when someone opens it, and shows what this version understands', async () => {
    s.gateways.themeStore = null;
    expect(await ids()).toEqual(['plain included', 'gallery included', 'haveli included']);
    const down = await s.admin('GET', '/v1/themes/store');
    expect([down.status, down.data.error.code]).toEqual([502, 'theme_store_unreachable']);
    s.gateways.themeStore = [listed('linen'), listed('newer', { theme: { ...example(), holograms: true } })];
    expect((await s.shop('GET', '/v1/themes/store')).status).toBe(403);
    const { data } = await s.admin('GET', '/v1/themes/store');
    expect(data.items).toEqual([expect.objectContaining({ id: 'linen', kind: 'natural', tier: 'free', added: false })]);
    expect(data.items[0]).not.toHaveProperty('home');
    // What it said before is still shown when it cannot be reached later.
    s.gateways.themeStore = null;
    expect((await s.admin('GET', '/v1/themes/store')).data.items).toHaveLength(1);
  });

  it('gives a store its own copy, which can be deleted', async () => {
    expect((await s.admin('GET', '/v1/themes/store')).data.items.map((t: any) => t.id)).toEqual(['linen', 'tide']);
    const { status, data } = await s.admin('POST', '/v1/themes/store/linen', {});
    expect(status).toBe(200);
    expect(data).toMatchObject({ id: 'linen', source: 'store', kind: 'natural', css_hash: expect.any(String) });
    expect((await ids())[0]).toBe('linen store');
    expect((await s.admin('GET', '/v1/themes/store')).data.items[0].added).toBe(true);
    expect((await s.admin('POST', '/v1/themes/store/linen', {})).status).toBe(200);
    expect(await ids()).toHaveLength(4);
    expect((await s.admin('DELETE', '/v1/themes/linen')).status).toBe(200);
    expect(await ids()).toHaveLength(3);
    expect((await s.admin('POST', '/v1/themes/store/nothing', {})).status).toBe(404);
    expect((await s.shop('POST', '/v1/themes/store/linen', {})).status).toBe(403);
  });

  it('never replaces a theme that the store uploaded', async () => {
    await s.admin('POST', '/v1/themes', { ...example(), id: 'linen', name: 'Mine' });
    expect((await s.admin('POST', '/v1/themes/store/linen', {})).status).toBe(409);
    expect((await s.admin('GET', '/v1/themes')).data.items[0]).toMatchObject({ name: 'Mine', source: 'upload' });
  });

  it('asks for the key of a theme that is sold', async () => {
    const add = (key?: string) => s.admin('POST', '/v1/themes/store/tide', { key });
    expect((await add()).data.error).toMatchObject({ code: 'theme_not_bought' });
    expect((await add('fct_wrong')).status).toBe(402);
    expect((await ids())).toHaveLength(3);
    expect((await add(' fct_right ')).status).toBe(200);
    // The copy stays, and takes a newer release, without asking again.
    expect((await add()).status).toBe(200);
  });

  it('can be looked at with the products of the store before anything is added', async () => {
    const { token } = (await s.admin('GET', '/v1/settings/design')).data;
    const look = async (theme: string) => (await s.shop('GET', `/v1/store?preview=${token}&theme=${theme}`)).data.appearance;
    expect(await look('linen')).toMatchObject({ theme_id: 'linen', heading_font: 'fraunces' });
    expect((await look('nothing')).theme_id).not.toBe('nothing');
    expect(await ids()).toHaveLength(3);
  });

  it('gives a store that wears a theme from before its copy, once', async () => {
    const { storefront } = (await s.admin('GET', '/v1/settings/design')).data;
    await s.admin('PUT', '/v1/settings/design', { ...storefront, theme_id: 'linen' });
    const listed = s.gateways.themeStore;
    s.gateways.themeStore = null;
    expect(await ids()).toHaveLength(3);
    s.gateways.themeStore = listed;
    expect((await ids())[0]).toBe('linen store');
    await s.admin('DELETE', '/v1/themes/linen');
    expect(await ids()).toHaveLength(3);
  });
});
