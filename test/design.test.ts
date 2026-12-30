import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { blockAt, moveBlock, newSection, withColumns, withText } from '../lib/admin/design';
import { isPainted, look, paint } from '../lib/look';
import { playable } from '../lib/video';
import { HomeSection } from '../src/lib/sections';
import { createStore, type Store } from './harness';

let s: Store;
beforeAll(async () => {
  s = await createStore();
});
afterAll(() => s.close());

const free = (...columns: unknown[][]) => ({ type: 'free', columns: columns.map((blocks) => ({ blocks })) });
const words = (text: string) => ({ type: 'heading', text });

describe('pages with a design', () => {
  it('stay hidden until they are published', async () => {
    const design = { sections: [free([words('Diwali sale')])] };
    expect((await s.admin('PUT', '/v1/pages/diwali', { title: 'Diwali', design })).status).toBe(200);
    expect((await s.admin('PUT', '/v1/pages/diwali', { title: 'Again', design })).status).toBe(409);
    const { token } = (await s.admin('GET', '/v1/pages/diwali/design')).data;

    expect((await s.shop('GET', '/v1/pages/diwali')).status).toBe(404);
    expect((await s.shop('GET', '/v1/pages/diwali?preview=guess')).status).toBe(404);
    expect((await s.shop('GET', '/v1/pages')).data.items).toEqual([]);
    expect((await s.shop('GET', '/v1/store')).data.pages).toEqual([]);
    expect((await s.shop('GET', '/v1/pages/diwali/design')).status).toBe(403);
    expect((await s.shop('GET', `/v1/pages/diwali?preview=${token}`)).data.design.sections[0].columns[0].blocks[0].text).toBe('Diwali sale');

    expect((await s.admin('POST', '/v1/pages/diwali/design/publish')).data.live.sections).toHaveLength(1);
    await s.admin('PUT', '/v1/pages/diwali/design', { sections: [] });
    const shown = (await s.shop('GET', '/v1/pages/diwali')).data;
    expect(shown.design.sections).toHaveLength(1);
    expect(shown).not.toHaveProperty('draft');
    expect((await s.shop('GET', '/v1/store')).data.pages).toEqual([{ slug: 'diwali', title: 'Diwali' }]);
  });

  it('start from the text that was there', async () => {
    await s.admin('PUT', '/v1/pages/about', { title: 'About', body: 'Four families' });
    const { design, live } = (await s.admin('GET', '/v1/pages/about/design')).data;
    expect(live).toBeNull();
    expect(design.sections[0].columns[0].blocks[0]).toMatchObject({ type: 'text', text: 'Four families' });
    expect((await s.shop('GET', '/v1/pages/about')).data).toMatchObject({ body: 'Four families', design: null });
    await s.admin('POST', '/v1/pages/about/design/publish');
    expect((await s.shop('GET', '/v1/pages/about')).data.design.sections).toHaveLength(1);
  });

  it('can be left out of the footer', async () => {
    await s.admin('PUT', '/v1/pages/about', { title: 'About', body: 'Four families', in_footer: false });
    await s.admin('PUT', '/v1/pages/about', { title: 'About us', body: 'Four families' });
    expect((await s.shop('GET', '/v1/store')).data.pages.map((p: { slug: string }) => p.slug)).toEqual(['diwali']);
    expect((await s.shop('GET', '/v1/pages/about')).status).toBe(200);
  });

  it('only take addresses, colours and sizes that are safe', async () => {
    const save = async (block: object) => (await s.admin('PUT', '/v1/pages/about/design', { sections: [free([block])] })).status;
    expect(await save({ type: 'button', text: 'Go', url: 'javascript:alert(1)' })).toBe(400);
    expect(await save({ type: 'image', url: 'data:text/html,x' })).toBe(400);
    expect(await save({ ...words('x'), look: { all: { color: 'red;background:url(//x)' } } })).toBe(400);
    expect(await save({ ...words('x'), look: { all: { size: 5000 } } })).toBe(400);
    expect(await save({ ...words('x'), look: { all: { size: 48, color: '#102030' }, phone: { size: 28 } } })).toBe(200);
    const column = async (background: string) => (await s.admin('PUT', '/v1/pages/about/design', { sections: [{ ...free([words('x')]), columns: [{ blocks: [words('x')], background }] }] })).status;
    expect([await column('#f3e3d3'), await column('red'), await column('#fff;x:y')]).toEqual([200, 400, 400]);
    expect((await s.admin('PUT', '/v1/pages/about', { title: 'About' })).status).toBe(400);
  });
});

describe('editing', () => {
  const section = (...columns: unknown[][]) => HomeSection.parse(free(...columns));
  const texts = (sections: HomeSection[]) => sections.map((x) => (x.type === 'free' ? x.columns.map((c) => c.blocks.map((b) => ('text' in b ? b.text : b.type)).join('')) : x.type));

  it('moves blocks within a column, to another and to another section', () => {
    const all = [section([words('a'), words('b'), words('c')], []), section([words('d')])];
    const at = (section: number, column: number, index: number) => ({ section, column, index });
    expect(texts(moveBlock(all, at(0, 0, 0), at(0, 0, 3))!.sections)[0]).toEqual(['bca', '']);
    expect(texts(moveBlock(all, at(0, 0, 2), at(0, 0, 0))!.sections)[0]).toEqual(['cab', '']);
    const across = moveBlock(all, at(0, 0, 1), at(1, 0, 1))!;
    expect(texts(across.sections)).toEqual([['ac', ''], ['db']]);
    expect(blockAt(across.sections, across.at)).toMatchObject({ text: 'b' });
    expect(moveBlock(all, at(0, 0, 1), at(0, 0, 2))).toBeNull();
    expect(moveBlock(all, at(0, 0, 9), at(0, 1, 0))).toBeNull();
  });

  it('keeps the blocks of a column that goes away', () => {
    const three = section([words('a')], [words('b')], [words('c')]) as Extract<HomeSection, { type: 'free' }>;
    expect(texts([withColumns(three, 1)])[0]).toEqual(['abc']);
    expect(texts([withColumns(three, 4)])[0]).toEqual(['a', 'b', 'c', '']);
  });

  it('writes only where there is text', () => {
    const points = newSection('points', []);
    expect(withText(points, 'items.1.title', 'Handwoven')).toMatchObject({ items: [{ title: '' }, { title: 'Handwoven' }, { title: '' }] });
    for (const path of ['items', 'items.9.title', 'wide', 'styles.box', '__proto__.x', 'nothing']) expect(withText(points, path, 'x')).toBe(points);
  });

  it('gives an element its look, with readable text on a colour', () => {
    expect(look()).toEqual({});
    expect(look({ all: { background: '#101010', align: 'center' }, phone: { size: 20 } })).toEqual({
      'data-s': 'color background align to-center',
      'data-p': 'size',
      style: { '--s-color': '#ffffff', '--s-background': '#101010', '--s-align': 'center', '--p-size': '20px' },
    });
  });

  it('puts any colour behind a section or a column, with letters that can be read', () => {
    expect(paint()).toBeNull();
    expect(paint({ all: { size: 20 }, phone: {} })).toBeNull();
    expect(paint({ all: { background: '#101010' }, phone: {} })?.style).toEqual({ '--own': '#101010', '--own-ink': '#ffffff', '--own-phone': '#101010', '--own-phone-ink': '#ffffff' });
    expect(paint({ all: { background: '#101010', color: '#ffeeaa' }, phone: { background: '#fff0dd' } })?.style).toMatchObject({ '--own-ink': '#ffeeaa', '--own-phone': '#fff0dd', '--own-phone-ink': '#1c1917' });
    // Only on a phone: nothing changes on a computer.
    expect(paint({ all: {}, phone: { background: '#101010' } })?.style).toMatchObject({ '--own': 'var(--paper)', '--own-phone': '#101010' });
    expect([isPainted({ tone: 'none' }), isPainted({ tone: 'soft' }), isPainted({ tone: 'none', background: '#101010' }), isPainted({ tone: 'none', styles: { box: { all: { background: '#101010' }, phone: {} } } })]).toEqual([false, true, true, true]);
  });

  it('plays videos from YouTube and Vimeo, and files', () => {
    for (const url of ['https://www.youtube.com/watch?t=3&v=dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ?si=x', 'https://m.youtube.com/shorts/dQw4w9WgXcQ']) {
      expect(playable(url)?.src).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
    }
    expect(playable('https://vimeo.com/76979871')?.src).toBe('https://player.vimeo.com/video/76979871');
    expect(playable('https://example.com/a.mp4')?.kind).toBe('file');
    for (const url of ['', 'https://example.com', 'https://evil.com/?v=dQw4w9WgXcQ', 'https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ']) expect(playable(url)).toBeNull();
  });
});
