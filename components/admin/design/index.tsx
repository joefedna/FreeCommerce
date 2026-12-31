'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ChevronDown, ChevronRight, ExternalLink, Monitor, Plus, Redo2, Smartphone, Sparkles, Undo2 } from 'lucide-react';
import { cn } from 'cn';
import { Link } from '@/components/link';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { api, type Block, type Category, type HomeSection, type Look, type PageDesign, type StorePage, type StoreTheme, type Storefront } from '@/lib/admin/api';
import {
  BLOCKS, MOST_BLOCKS, MOST_SECTIONS, PART_NAMES, SECTIONS, blockAt, blockName, editColumn, elementName, insertAt, isNeeded, moveBlock, newBlock, partsLeft, sectionName,
  sectionsOf, withText, type BlockType,
} from '@/lib/admin/design';
import { useDraft } from '@/lib/admin/use-draft';
import { ELEMENTS, KINDS, elementSection, elementsOf, emptyRow, inLayout, type Kind } from '@/lib/elements';
import { collectionPath } from '@/lib/listing';
import { DRAG, blockEl, blockOf, sectionOf, type Action, type BlockPlace, type FromPreview, type Spot, type ToPreview } from '@/lib/preview';
import { applyLook, applyTheme, fill, type Stock } from '@/src/lib/apply-theme';
import { TEMPLATES, TEMPLATE_IDS, column, make, partSection, type Template } from '@/src/lib/layouts';
import { toSlug } from '../pages';
import { Panel } from '../panel';
import { Sortable, moved } from '../sortable';
import { StoreToast } from '../toast';
import { Check, Loading, Notice, TextField } from '../ui';
import { FoundFields, BlockFields, FooterFields, HeaderFields, HeroFields, LogoFields, LookFields, RowPicker, SETTINGS, SectionFields, settingsOf, StyleFields, type Device } from './fields';
import { StorePages } from './link-field';
import { FooterMenus, TopMenu } from './menus';
import { EDITOR, editorOf } from '../editor-address';
import { Assistant, isAsking, type Selected } from './assistant';
import { Gallery } from './gallery';
import { Swatches } from './swatches';


/** The home page, or the page in the address: ?page=about-us is one of the store's own, ?template=product one that every store has. */
export function Design() {
  const asked = useSearchParams();
  const slug = asked.get('page');
  const wanted = asked.get('template');
  const template = slug === null && TEMPLATE_IDS.includes(wanted as Template) ? (wanted as Template) : null;
  const design = useQuery({
    queryKey: ['design', slug],
    queryFn: async (): Promise<First> => {
      if (slug === null) {
        const { storefront, live, token, photos } = await api.getDesign();
        return { page: null, now: storefront, live, token, look: storefront, photos };
      }
      const [{ title, design, live, token }, { storefront, photos }] = await Promise.all([api.getPageDesign(slug), api.getDesign()]);
      return { page: { slug, title }, now: design, live, token, look: storefront, photos };
    },
    staleTime: 0,
    gcTime: 0,
  });
  const collections = useQuery({ queryKey: ['categories'], queryFn: () => api.getCategories() });
  const pages = useQuery({ queryKey: ['pages'], queryFn: () => api.getPages() });
  const themes = useQuery({ queryKey: ['themes'], queryFn: () => api.getThemes() });
  const product = useQuery({ queryKey: ['products', 'one-active'], queryFn: () => api.getProducts({ status: 'active', limit: 1 }) });
  const error = design.error ?? collections.error ?? pages.error ?? themes.error ?? product.error;
  if (error) {
    return (
      <div className="p-4">
        <Notice tone="error">{error.message}</Notice>
        <Button asChild variant="outline">
          <Link href="/admin/build">Go to all pages</Link>
        </Button>
      </div>
    );
  }
  if (!design.data || !collections.data || !pages.data || !themes.data || !product.data) return <Loading />;
  return (
    <StorePages value={pages.data.items.filter((p) => p.published)}>
      {/* The pages that every store has are in one draft, so going from one to the other keeps what can be undone. */}
      <Builder key={slug ?? ''} first={design.data} template={template} collections={collections.data.items} pages={pages.data.items} themes={themes.data.items} product={product.data.items[0]?.slug} />
    </StorePages>
  );
}

type Draft = Storefront | PageDesign;
type First = { page: { slug: string; title: string } | null; now: Draft; live: Draft | null; token: string; look: Storefront; photos: string[] };

const PANELS = { style: 'Colours and style', logo: 'Brand logo', menu: 'Nav menu', footer: 'Footer menus', found: 'Search engines' };
const PARTS: Record<string, string> = { header: 'Header', hero: 'Top banner', footer: 'Footer', title: 'Title of the page' };
/** What is open in the panel. Null is the list of everything. */
/** What the page shows while something is open. */
const spotOf = (view: View): Spot | null => (!view ? null : 'spot' in view ? view.spot : 'panel' in view && view.panel === 'footer' ? { part: 'footer' } : 'panel' in view && (view.panel === 'menu' || view.panel === 'logo') ? { part: 'header' } : null);
type View = { panel: keyof typeof PANELS } | { spot: Spot } | { addSection: number } | { addBlock: BlockPlace } | null;
/** What the drawn examples are for: a new section, or another style of one that is there. */
type Choosing = { kind: Kind; index: number } | { style: 'hero' | number } | null;

/** Where a page is that every store has. A product and a collection stand for all of them. */
function pathOf(template: Template, collections: Category[], product?: string) {
  const collection = collections.find((c) => c.product_count > 0);
  return {
    product: product && `/product/${encodeURIComponent(product)}`,
    collection: collection && collectionPath(collection),
    products: '/products',
    collections: '/collections',
    cart: '/cart',
    confirmed: '/order-confirmed',
    account: '/account',
    track: '/track',
    wishlist: '/wishlist',
  }[template];
}

function Builder({ first, template, collections, pages, themes, product }: { first: First; template: Template | null; collections: Category[]; pages: StorePage[]; themes: StoreTheme[]; product?: string }) {
  const { page } = first;
  const router = useRouter();
  const asked = useSearchParams();
  const stock: Stock = { collections, photos: first.photos, pages: pages.map((p) => p.slug) };
  const client = useQueryClient();
  const frame = useRef<HTMLIFrameElement>(null);
  const [view, setView] = useState<View>(null);
  const [size, setSize] = useState<Device>('computer');
  const [problem, setProblem] = useState('');
  const [published, setPublished] = useState('');
  const hidePublished = useCallback(() => setPublished(''), []);
  const [making, setMaking] = useState(false);
  const [choosing, setChoosing] = useState<Choosing>(null);
  /** Talking to the assistant. What is selected on the page stays selected, and is what it is about. */
  const [asking, setAsking] = useState(isAsking);
  /** Goes up each time someone points at something for the assistant, so that they can type at once. */
  const [pointed, setPointed] = useState(0);
  // A phone has room for one of the two.
  const [looking, setLooking] = useState(false);
  const say = useCallback((message: ToPreview) => frame.current?.contentWindow?.postMessage(message, window.location.origin), []);
  const typing = useRef(false);
  const savedAt = useRef(0);
  const draft = useDraft<Draft, Spot | null>({
    first,
    save: async (next) => (page ? (await api.savePageDesign(page.slug, next as PageDesign)).design : (await api.saveDesign(next as Storefront)).storefront),
    publish: async () => {
      const live = page ? (await api.publishPageDesign(page.slug)).live : (await api.publishDesign()).live;
      if (page) client.invalidateQueries({ queryKey: ['pages'] });
      setPublished(page ? 'Page published' : 'Design published');
      return live;
    },
    onSaved: (show) => {
      savedAt.current = Date.now();
      say({ type: 'refresh', typing: typing.current, show });
    },
  });
  const { design, undo, redo } = draft;
  const change: typeof draft.change = (...changes) => {
    typing.current = false;
    draft.change(...changes);
  };
  const home = page ? null : (design as Storefront);
  const sections = home ? sectionsOf(home, template) : (design as PageDesign).sections;
  const accent = (home ?? first.look).accent;
  const theme = home && themes.find((t) => t.id === home.theme_id);

  // A section or block may be gone after an undo.
  const spot = view && 'spot' in view ? view.spot : null;
  const at = sectionOf(spot?.part);
  const section: HomeSection | undefined = sections[at];
  const place = blockOf(spot?.el);
  const block = place && section ? blockAt(sections, { section: at, ...place }) : undefined;
  const open: View = at >= 0 && !section ? null : place && !block ? { spot: { part: spot!.part } } : view;

  const go = (next: View) => {
    setView(next);
    setProblem('');
    say({ type: 'show', spot: spotOf(next), scroll: true });
  };
  /** Changes the sections. With a spot, things moved, and that is what is open afterwards. */
  const setSections = (next: HomeSection[], what: string, show?: Spot | null) => {
    change(home ? (template ? { templates: { ...home.templates, [template]: next } } : { home_sections: next }) : { sections: next }, what, show);
    setProblem('');
    if (show !== undefined) setView(show && { spot: show });
  };
  const back = (step: typeof undo) => {
    typing.current = false;
    step?.(open && 'spot' in open ? open.spot : null);
  };

  // Another page of the same draft: what was open belongs to the old one.
  const [shown, setShown] = useState(template);
  if (shown !== template) {
    setShown(template);
    setView(null);
    setChoosing(null);
    setProblem('');
  }
  // A theme that was chosen on the page with all themes is put on here, where it can be undone.
  const putOn = useRef(false);
  useEffect(() => {
    const chosen = home && themes.find((t) => t.id === asked.get('theme'));
    if (!chosen || putOn.current) return;
    putOn.current = true;
    const palette = chosen.palettes.find((p) => p.id === asked.get('palette')) ?? chosen.palettes[0];
    change(asked.get('only') === 'look' ? applyLook(home, chosen, palette) : applyTheme(home, chosen, stock, { palette, before: themes.find((t) => t.id === home.theme_id) }), 'theme', null);
    router.replace(EDITOR);
  });

  const ask = (about: View) => {
    setView(about);
    setProblem('');
    setAsking(true);
    setLooking(false);
    setPointed((n) => n + 1);
  };
  /** What the assistant did, with what it changed or added in sight. */
  const answered = (changes: Partial<Draft>) => {
    const next = { ...design, ...changes } as Draft;
    const list = 'sections' in next ? next.sections : sectionsOf(next, template);
    const other = list.findIndex((s, i) => JSON.stringify(s) !== JSON.stringify(sections[i]));
    const grew = list.length - sections.length;
    const kept = open && 'spot' in open && grew === 0 ? open.spot : null;
    const show = 'theme_id' in changes || grew < 0 ? null : (kept ?? (other >= 0 ? { part: `section-${other}` } : undefined));
    change(changes, 'assistant', show);
    if (show !== undefined) setView(show && { spot: show });
  };
  const addSection = (next: HomeSection, index: number, el?: string) => {
    setChoosing(null);
    if (sections.length >= MOST_SECTIONS) return setProblem(`A page has at most ${MOST_SECTIONS} sections. Remove one first.`);
    setSections(insertAt(sections, index, next), 'add', { part: `section-${index}`, ...(el && { el }) });
  };
  const pick = (id: string) => {
    if (!choosing) return;
    setChoosing(null);
    if ('kind' in choosing) {
      const element = ELEMENTS.find((e) => e.id === id);
      return element && addSection(elementSection(element, stock), choosing.index);
    }
    if (choosing.style === 'hero') {
      if (!home) return;
      const next = inLayout(make('banner', { image_url: home.hero_image_url, more_images: home.hero_more_images }), id, stock) as Extract<HomeSection, { type: 'banner' }>;
      return change({ hero_layout: next.layout, hero_image_url: next.image_url || home.hero_image_url, hero_more_images: next.more_images }, 'hero style');
    }
    const at = choosing.style;
    if (sections[at]) setSections(sections.map((s, i) => (i === at ? inLayout(s, id, stock) : s)), 'style', { part: `section-${at}` });
  };
  const addBlock = (type: BlockType, to: BlockPlace) => {
    const target = sections[to.section];
    if (target?.type !== 'free') return;
    if (target.columns[to.column].blocks.length >= MOST_BLOCKS) return setProblem(`A column has at most ${MOST_BLOCKS} blocks. Use another column or section.`);
    setSections(editColumn(sections, to.section, to.column, (blocks) => insertAt(blocks, to.index, newBlock(type))), 'add', { part: `section-${to.section}`, el: blockEl(to.column, to.index) });
  };
  const shiftBlock = (from: BlockPlace, to: BlockPlace) => {
    const next = moveBlock(sections, from, to);
    if (next) setSections(next.sections, 'move', { part: `section-${next.at.section}`, el: blockEl(next.at.column, next.at.index) });
  };
  const shiftSection = (from: number, to: number) => {
    if (from !== to && sections[to]) setSections(moved(sections, from, to), 'move', { part: `section-${to}` });
  };
  const act = (action: Action, spot: Spot) => {
    const at = sectionOf(spot.part);
    const inside = blockOf(spot.el);
    const step = { up: -1, down: 1 }[action as string];
    if (action === 'style') return setChoosing({ style: at });
    if (action === 'ask') return ask({ spot });
    if (action === 'settings') {
      setAsking(false);
      setLooking(false);
      return go({ spot });
    }
    if (!sections[at]) return;
    if (inside) {
      const from = { section: at, ...inside };
      const own = blockAt(sections, from);
      if (!own) return;
      // Moving down goes behind the next one.
      if (step) return inside.index + step >= 0 && shiftBlock(from, { ...from, index: inside.index + (step > 0 ? 2 : -1) });
      if (action === 'remove') return setSections(editColumn(sections, at, inside.column, (blocks) => blocks.filter((_, i) => i !== inside.index)), 'remove', { part: spot.part });
      if ((sections[at] as Extract<HomeSection, { type: 'free' }>).columns[inside.column].blocks.length >= MOST_BLOCKS) return setProblem(`A column has at most ${MOST_BLOCKS} blocks.`);
      return setSections(editColumn(sections, at, inside.column, (blocks) => insertAt(blocks, inside.index + 1, own)), 'copy', { part: spot.part, el: blockEl(inside.column, inside.index + 1) });
    }
    if (step) return shiftSection(at, at + step);
    if (action === 'remove' && isNeeded(sections[at], template)) return setProblem('The page cannot work without this part. You can move it, and put other sections around it.');
    if (action === 'remove') return setSections(sections.filter((_, i) => i !== at), 'remove', null);
    if (sections[at].type === 'part') return setProblem('There can only be one of this on a page.');
    addSection(sections[at], at + 1);
  };
  const typed = (part: string, path: string, value: string) => {
    const at = sectionOf(part);
    const what = `text ${part} ${path}`;
    if (at >= 0) {
      const next = sections[at] && withText(sections[at], path, value);
      if (next && next !== sections[at]) setSections(sections.map((s, i) => (i === at ? next : s)), what);
    } else if (home && ['hero', 'header', 'footer'].includes(part)) {
      const next = withText(home, path, value);
      if (next !== home) change(next, what);
    }
    typing.current = true;
  };

  const hear = (data: FromPreview) => {
    switch (data.type) {
      case 'ready':
        // A page that was still loading when the draft was saved did not hear about it.
        if (savedAt.current > (frame.current?.contentWindow?.performance.timeOrigin ?? 0)) say({ type: 'refresh', typing: false });
        return say({ type: 'show', spot: spotOf(open), scroll: open !== null && 'panel' in open });
      case 'chose':
        setProblem('');
        return setView(data.spot && { spot: data.spot });
      case 'typed':
        return typed(data.part, data.at, data.value);
      case 'do':
        return void act(data.action, data.spot);
      case 'moveSection':
        return shiftSection(data.from, data.to > data.from ? data.to - 1 : data.to);
      case 'moveBlock':
        return shiftBlock(data.from, data.to);
      case 'pickSection':
        setAsking(false);
        setLooking(false);
        return setView({ addSection: data.index });
      case 'pickBlock':
        setAsking(false);
        setLooking(false);
        return setView({ addBlock: data.to });
      case 'dropSection':
        return Object.hasOwn(KINDS, data.name) ? setChoosing({ kind: data.name as Kind, index: data.index }) : undefined;
      case 'dropBlock': {
        if (!Object.hasOwn(BLOCKS, data.name)) return;
        const type = data.name as BlockType;
        if ('section' in data.to) return addBlock(type, data.to);
        return addSection(make('free', { columns: [column([newBlock(type)])] }), data.to.index, blockEl(0, 0));
      }
      case 'undo':
        return back(undo);
      case 'redo':
        return back(redo);
    }
  };
  const ears = useRef({ hear, back, undo, redo });
  ears.current = { hear, back, undo, redo };
  useEffect(() => {
    const listen = ({ data, origin, source }: MessageEvent<FromPreview>) => {
      if (origin === window.location.origin && source === frame.current?.contentWindow) ears.current.hear(data);
    };
    const press = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return;
      // Inside a field, the browser undoes the typing.
      if ((e.target as Element).closest('input, textarea')) return;
      e.preventDefault();
      const { back, undo, redo } = ears.current;
      back(e.shiftKey ? redo : undo);
    };
    window.addEventListener('message', listen);
    window.addEventListener('keydown', press);
    return () => {
      window.removeEventListener('message', listen);
      window.removeEventListener('keydown', press);
    };
  }, []);

  const editSection = (next: HomeSection, what = `section-${at}`) => setSections(sections.map((s, i) => (i === at ? next : s)), what);
  const editBlock = (next: Block) => place && setSections(editColumn(sections, at, place.column, (blocks) => blocks.map((b, i) => (i === place.index ? next : b))), `block-${at}-${spot!.el}`);
  const looks = { device: size, onDevice: setSize, accent };

  const panel = (): { title: string; up: View; body: ReactNode } => {
    if (!open) return { title: '', up: null, body: null };
    if ('panel' in open) {
      return {
        title: PANELS[open.panel],
        up: null,
        body: home && (
          <>
            {open.panel === 'style' && (
              <div className="space-y-5">
                <div className="rounded-lg border p-3">
                  <p className="font-medium">{theme ? theme.name : 'No theme'}</p>
                  <p className="mb-3 text-muted-foreground">{theme ? 'The theme your store wears now.' : 'Your store has its own look.'}</p>
                  {theme && <Swatches palettes={theme.palettes} chosen={theme.palettes.find((p) => p.accent === home.accent && p.theme === home.theme)?.id} onPick={(palette) => change({ theme: palette.theme, accent: palette.accent, colors: palette.colors }, 'palette')} />}
                  <Button asChild variant="outline" className="mt-3 w-full">
                    <Link href="/admin/build?show=themes">See all themes</Link>
                  </Button>
                </div>
                <StyleFields design={home} change={change} collections={collections} />
              </div>
            )}
            {open.panel === 'logo' && <LogoFields design={home} change={change} />}
            {open.panel === 'menu' && <TopMenu design={home} change={change} collections={collections} />}
            {open.panel === 'footer' && <FooterMenus design={home} change={change} collections={collections} />}
            {open.panel === 'found' && <FoundFields />}
          </>
        ),
      };
    }
    if ('addSection' in open) return { title: 'Add a section', up: null, body: (
      <SectionPicker
        onAsk={() => ask(open)}
        parts={template ? partsLeft(template, sections) : []}
        onRow={(spans) => addSection(emptyRow(spans), open.addSection)}
        onKind={(kind) => setChoosing({ kind, index: open.addSection })}
        onPart={(name) => addSection(partSection(name), open.addSection)}
      />
    ) };
    if ('addBlock' in open) {
      return { title: 'Add a block', up: { spot: { part: `section-${open.addBlock.section}` } }, body: <BlockPicker onAsk={() => ask(open)} onPick={(type) => addBlock(type, open.addBlock)} /> };
    }
    const { part, el } = open.spot;
    if (section) {
      if (block && place) {
        const columns = (section as Extract<HomeSection, { type: 'free' }>).columns;
        return {
          title: BLOCKS[block.type],
          up: { spot: { part } },
          body: (
            <div className="space-y-6">
              <BlockFields key={`${at} ${el}`} block={block} collections={collections} onChange={editBlock} />
              {settingsOf(block).length > 0 && <LookFields own={block.look} settings={settingsOf(block)} onChange={(look) => editBlock({ ...block, look })} {...looks} />}
              {columns.length > 1 && (
                <div className="flex flex-wrap gap-2">
                  {columns.map(
                    (c, i) =>
                      i !== place.column && (
                        <Button key={i} type="button" variant="outline" disabled={c.blocks.length >= MOST_BLOCKS} onClick={() => shiftBlock({ section: at, ...place }, { section: at, column: i, index: c.blocks.length })}>
                          Move to column {i + 1}
                        </Button>
                      )
                  )}
                </div>
              )}
              <CopyAndRemove onDo={(action) => act(action, open.spot)} />
            </div>
          ),
        };
      }
      const own = el && !blockOf(el) && el in SETTINGS ? (el as keyof HomeSection['styles']) : null;
      const setLook = (key: keyof HomeSection['styles']) => (look: Look) => editSection({ ...section, styles: { ...section.styles, [key]: look } }, `look ${at} ${key}`);
      if (own) {
        return {
          title: elementName(section, own),
          up: { spot: { part } },
          body: <LookFields key={`${at} ${el}`} own={section.styles[own]} settings={SETTINGS[own]} onChange={setLook(own)} {...looks} />,
        };
      }
      return {
        title: section.type === 'part' ? PART_NAMES[section.name] : SECTIONS[section.type],
        up: null,
        body: (
          <div className="space-y-6">
            {section.type === 'free' && (
              <div className="space-y-4">
                {section.columns.map((column, c) => (
                  <div key={c}>
                    <h3 className="mb-2 font-medium">{section.columns.length > 1 ? `Column ${c + 1}` : 'Blocks'}</h3>
                    {column.blocks.length > 0 && (
                      <Sortable
                        items={column.blocks}
                        id={(_, i) => String(i)}
                        name={blockName}
                        onMove={(from, to) => setSections(editColumn(sections, at, c, (blocks) => moved(blocks, from, to)), 'move', open.spot)}
                      >
                        {(b, i) => (
                          <button type="button" className="block min-h-8 w-full truncate rounded-sm text-left hover:underline" onClick={() => go({ spot: { part, el: blockEl(c, i) } })}>
                            {blockName(b)}
                          </button>
                        )}
                      </Sortable>
                    )}
                    <Button type="button" variant="outline" className="mt-2 w-full" disabled={column.blocks.length >= MOST_BLOCKS} onClick={() => setView({ addBlock: { section: at, column: c, index: column.blocks.length } })}>
                      <Plus /> Add block
                    </Button>
                  </div>
                ))}
              </div>
            )}
            <SectionFields key={at} section={section} collections={collections} accent={accent} onChange={editSection} onStyle={() => setChoosing({ style: at })} />
            <div>
              <h3 className="mb-3 font-medium">Look of the section</h3>
              <LookFields key={at} own={section.styles.box} settings={size === 'phone' ? SETTINGS.box : SETTINGS.box.filter((s) => s !== 'background')} onChange={setLook('box')} {...looks} />
            </div>
            {section.type !== 'part' ? (
              <CopyAndRemove onDo={(action) => act(action, open.spot)} />
            ) : (
              !isNeeded(section, template) && (
                <Button type="button" variant="outline" onClick={() => act('remove', open.spot)}>
                  Remove
                </Button>
              )
            )}
          </div>
        ),
      };
    }
    if (part === 'title' && page) {
      return {
        title: PARTS.title,
        up: null,
        body: (
          <div className="space-y-4">
            <Check label="Show the title on the page" checked={(design as PageDesign).show_title} onChange={(show_title) => change({ show_title })} />
            <p className="text-muted-foreground">
              Change the words on the{' '}
              <Link href="/admin/build" className="underline underline-offset-4">
                Build
              </Link>{' '}
              page.
            </p>
          </div>
        ),
      };
    }
    if (!home) {
      return {
        title: PARTS[part] ?? '',
        up: null,
        body: (
          <div className="space-y-4">
            <p className="text-muted-foreground">This is on every page of your store. You change it with the home page.</p>
            <Button asChild variant="outline">
              <Link href={EDITOR}>Open the home page</Link>
            </Button>
          </div>
        ),
      };
    }
    const heroEl = part === 'hero' && el && el in SETTINGS ? (el as keyof Storefront['hero_styles']) : null;
    if (heroEl) {
      return {
        title: elementName(null, heroEl),
        up: { spot: { part } },
        body: (
          <LookFields
            key={el}
            own={home.hero_styles[heroEl]}
            settings={SETTINGS[heroEl]}
            onChange={(look) => change({ hero_styles: { ...home.hero_styles, [heroEl]: look } }, `look hero ${heroEl}`)}
            {...looks}
          />
        ),
      };
    }
    const props = { design: home, change, collections };
    return {
      title: PARTS[part] ?? '',
      up: null,
      body: part === 'header' ? <HeaderFields {...props} /> : part === 'hero' ? <HeroFields {...props} onStyle={() => setChoosing({ style: 'hero' })} /> : <FooterFields {...props} spot={spot} />,
    };
  };
  const { title, up, body } = panel();
  const inside = blockOf(spot?.el);
  /** What the assistant is asked about. The first text is for the model, the second for the person. */
  const selected = ((): Selected | null => {
    if (!open || 'panel' in open) return null;
    if ('addSection' in open) {
      const before = sections[open.addSection - 1];
      return { kind: 'new', id: `the place for a new section, ${open.addSection ? `after s${open.addSection}` : 'at the start'}`, name: before ? `New section under ${sectionName(before)}` : 'New section at the top' };
    }
    if ('addBlock' in open) {
      const { section, column, index } = open.addBlock;
      return { kind: 'new', id: `the place for a new block, in section s${section + 1}, column ${column + 1}, ${index ? `after block ${index}` : 'at the start'}`, name: 'New block' };
    }
    const { part, el, at: text } = open.spot;
    if (!section && !(home && ['header', 'footer', 'hero'].includes(part))) return null;
    const whole = section ? `section s${at + 1}` : part === 'hero' ? 'the banner' : `the ${part} of the store`;
    const detail = inside ? `, block ${inside.index + 1} of column ${inside.column + 1}` : `${el ? `, its ${el}` : ''}${text && text !== el ? `, the text ${text}` : ''}`;
    return {
      kind: el || (text && section) ? 'text' : section || part === 'hero' ? 'section' : 'part',
      id: whole + detail,
      name: `${section ? sectionName(section) : PARTS[part]}${title && el ? `, ${title.toLowerCase()}` : ''}`,
    };
  })();
  const path = page ? `/pages/${encodeURIComponent(page.slug)}` : template ? pathOf(template, collections, product) : '/';
  // What shoppers can open: not a page that is still a draft, and no confirmation without an order.
  const inStore = (page ? pages.find((p) => p.slug === page.slug)?.published : template !== 'confirmed') && path ? path : '/';
  const name = page ? page.title : template ? TEMPLATES[template].name : 'Home page';
  const galleryOf: Record<string, string> = page ? { page: page.slug } : template ? { template } : {};
  const status = draft.saving
    ? 'Saving draft'
    : draft.changed
      ? 'Draft saved. Shoppers do not see it yet.'
      : 'Shoppers see this design';

  return (
    <div className="flex h-dvh flex-col">
      <h1 className="sr-only">Design</h1>
      <header className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 border-b px-3 py-2">
        <Button asChild variant="ghost" size="sm">
          <Link href="/admin/build" aria-label="Back to all pages">
            <ArrowLeft /> <span className="max-md:sr-only">Build</span>
          </Link>
        </Button>
        <PageSwitch name={name} pages={pages} onNew={() => setMaking(true)} />
        <p role="status" className="mr-auto hidden min-w-0 truncate text-sm text-muted-foreground md:block">
          {status}
        </p>
        <div className="flex sm:max-md:ml-auto">
          <Button type="button" variant="ghost" size="icon" aria-label="Undo" disabled={!undo} onClick={() => back(undo)}>
            <Undo2 />
          </Button>
          <Button type="button" variant="ghost" size="icon" aria-label="Redo" disabled={!redo} onClick={() => back(redo)}>
            <Redo2 />
          </Button>
        </div>
        <Button
          type="button"
          variant={asking ? 'secondary' : 'outline'}
          aria-pressed={asking}
          onClick={() => {
            setAsking(!asking);
            setLooking(false);
          }}
        >
          <Sparkles /> <span className="max-sm:sr-only">Assistant</span>
        </Button>
        <ToggleGroup type="single" variant="outline" aria-label="Size of the preview" className="max-lg:hidden" value={size} onValueChange={(next) => next && setSize(next as Device)}>
          <ToggleGroupItem value="computer" aria-label="Computer">
            <Monitor />
          </ToggleGroupItem>
          <ToggleGroupItem value="phone" aria-label="Phone">
            <Smartphone />
          </ToggleGroupItem>
        </ToggleGroup>
        <Button type="button" variant="outline" className="max-sm:ml-auto lg:hidden" onClick={() => setLooking(!looking)}>
          {looking ? 'Settings' : 'Page'}
        </Button>
        <Button asChild variant="outline" className="max-sm:order-1 max-sm:size-9 max-sm:p-0">
          <a href={inStore} target="_blank" rel="noopener" aria-label="Open store in a new tab">
            <ExternalLink /> <span className="max-xl:sr-only">Open store</span>
          </a>
        </Button>
        <Button type="button" className="max-sm:order-1" disabled={draft.publishing || (!draft.changed && !draft.saving)} onClick={draft.publish}>
          {draft.publishing ? 'Publishing...' : 'Publish'}
        </Button>
      </header>
      {(draft.error || problem) && (
        <div className="border-b px-4">
          <Notice tone="error">{draft.error || problem}</Notice>
        </div>
      )}
      <div className="flex min-h-0 flex-1">
        <div className={cn('relative w-full overflow-y-auto overscroll-contain p-4 text-sm lg:w-88 lg:shrink-0 lg:border-r', looking && 'max-lg:hidden')}>
          <div className={cn('min-h-full', asking ? 'flex flex-col' : 'hidden')}>
            <h2 className="mb-4 text-lg font-semibold">Assistant</h2>
            <Assistant
              design={design}
              where={{ ...(page && { page: page.slug }), ...(template && { template }) }}
              selected={selected}
              pointed={pointed}
              onApply={answered}
              onUndo={undo && (() => back(undo))}
            />
          </div>
          {asking ? null : open ? (
            <>
              <Button type="button" variant="ghost" size="sm" className="mb-3 -ml-2" onClick={() => go(up)}>
                <ArrowLeft /> {up ? 'Section' : 'All parts'}
              </Button>
              <div className="mb-4 flex min-h-8 items-center justify-between gap-2">
                <h2 className="min-w-0 truncate text-lg font-semibold">{title}</h2>
                {selected && 'spot' in open && (
                  <Button type="button" variant="outline" size="sm" className="pointer-coarse:h-11" onClick={() => ask(open)}>
                    <Sparkles /> Ask
                  </Button>
                )}
              </div>
              {body}
            </>
          ) : (
            <div className="space-y-6">
              <p className="text-muted-foreground">Click a text on the page to change it there. Drag sections where you want them.</p>
              {home && (
                <div className="divide-y rounded-lg border">
                  <Row onClick={() => go({ panel: 'style' })}>{PANELS.style}</Row>
                  {(['logo', 'menu', 'footer'] as const).map((panel) => (
                    <Row key={panel} onClick={() => go({ panel })}>
                      {PANELS[panel]}
                    </Row>
                  ))}
                </div>
              )}
              <div>
                <h2 className="mb-2 font-medium">{name}</h2>
                <div className="space-y-2">
                  <div className="divide-y rounded-lg border">
                    {(page ? ['title'] : template ? ['header'] : ['header', 'hero']).map((part) => (
                      <Row key={part} onClick={() => go({ spot: { part } })}>
                        {PARTS[part]}
                      </Row>
                    ))}
                  </div>
                  {sections.length > 0 && (
                    <Sortable items={sections} id={(_, i) => String(i)} name={sectionName} onMove={(from, to) => setSections(moved(sections, from, to), 'move', null)}>
                      {(s, i) => (
                        <button type="button" className="block min-h-8 w-full rounded-sm text-left hover:underline" onClick={() => go({ spot: { part: `section-${i}` } })}>
                          <span className="block truncate">{sectionName(s)}</span>
                          {sectionName(s) !== SECTIONS[s.type] && <span className="block truncate text-xs text-muted-foreground">{SECTIONS[s.type]}</span>}
                        </button>
                      )}
                    </Sortable>
                  )}
                  {sections.length < MOST_SECTIONS && (
                    <Button type="button" variant="outline" className="w-full" onClick={() => setView({ addSection: sections.length })}>
                      <Plus /> Add section
                    </Button>
                  )}
                  {home && (
                    <div className="rounded-lg border">
                      <Row onClick={() => go({ spot: { part: 'footer' } })}>{PARTS.footer}</Row>
                    </div>
                  )}
                </div>
              </div>
              {home && (
                <div className="rounded-lg border">
                  <Row onClick={() => go({ panel: 'found' })}>{PANELS.found}</Row>
                </div>
              )}
            </div>
          )}
        </div>
        <div className={cn('min-w-0 flex-1 justify-center bg-muted lg:flex lg:p-4', looking ? 'flex' : 'hidden')}>
          {path ? (
            <iframe
              ref={frame}
              title="Preview of your store"
              src={`${path}?preview=${encodeURIComponent(first.token)}`}
              className={cn('h-full w-full bg-background lg:rounded-lg lg:border', size === 'phone' && 'lg:w-[390px]')}
            />
          ) : (
            <p className="m-auto max-w-sm p-6 text-center text-sm text-muted-foreground">
              {template === 'product' ? 'Add a product and make it active to see this page.' : 'Put a product in a collection to see this page.'}
            </p>
          )}
        </div>
      </div>
      <StoreToast text={published} href={page ? path! : inStore} onClose={hidePublished} />
      <Panel open={making} onClose={() => setMaking(false)} title="New page">
        <NewPage pages={pages} theme={themes.find((t) => t.id === (home ?? first.look).theme_id) ?? themes.find((t) => t.id === 'plain')!} stock={stock} onDone={() => setMaking(false)} />
      </Panel>
      {choosing && (
        <Gallery
          key={'kind' in choosing ? 'add' : 'style'}
          token={first.token}
          // The examples come from the saved draft.
          ready={!draft.saving}
          kind={'kind' in choosing ? choosing.kind : undefined}
          onKind={(kind) => 'kind' in choosing && setChoosing({ ...choosing, kind })}
          of={'style' in choosing ? { ...galleryOf, at: String(choosing.style) } : undefined}
          onPick={pick}
          onClose={() => setChoosing(null)}
        />
      )}
    </div>
  );
}

const Row = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => (
  <button type="button" onClick={onClick} className="flex min-h-11 w-full items-center justify-between gap-3 px-3 text-left first:rounded-t-lg last:rounded-b-lg hover:bg-muted">
    {children}
    <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
  </button>
);

const CopyAndRemove = ({ onDo }: { onDo: (action: Action) => void }) => (
  <div className="flex gap-2">
    <Button type="button" variant="outline" onClick={() => onDo('copy')}>
      Copy
    </Button>
    <Button type="button" variant="outline" onClick={() => onDo('remove')}>
      Remove
    </Button>
  </div>
);

function PageSwitch({ name, pages, onNew }: { name: string; pages: StorePage[]; onNew: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="max-sm:order-1 max-sm:h-9 max-sm:min-w-1/2 max-sm:flex-1 max-sm:justify-between sm:max-w-56">
          <span className="truncate">{name}</span> <ChevronDown />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-[70vh] w-72 max-w-[calc(100vw-2rem)]">
        <DropdownMenuItem asChild>
          <Link href={EDITOR}>Home page</Link>
        </DropdownMenuItem>
        {TEMPLATE_IDS.map((id) => (
          <DropdownMenuItem key={id} asChild>
            <Link href={editorOf({ template: id })}>{TEMPLATES[id].name}</Link>
          </DropdownMenuItem>
        ))}
        {pages.length > 0 && <DropdownMenuSeparator />}
        {pages.map((p) => (
          <DropdownMenuItem key={p.slug} asChild>
            <Link href={editorOf({ page: p.slug })} className="justify-between">
              <span className="truncate">{p.title}</span>
              {!p.published && <span className="shrink-0 text-muted-foreground">Draft</span>}
            </Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onNew}>
          <Plus /> New page
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** No page of a theme can have this name, because of the space. */
const TEXT = 'only text';

/** Makes a page that shoppers do not see yet: an empty one, or one that comes with the theme. */
export function NewPage({ pages, theme, stock, onText, onDone }: { pages: StorePage[]; theme: StoreTheme; stock: Stock; /** Writes a page that is only text, with this title */ onText?: (title: string) => void; onDone: () => void }) {
  const blank = { slug: '', title: 'Blank', text: 'Start with nothing', show_title: true, sections: [] as HomeSection[] };
  const starts = [...(onText ? [{ ...blank, slug: TEXT, title: 'Text page', text: 'For policies and other long texts. Write it, or let the assistant write it' }] : []), blank, ...theme.pages];
  const router = useRouter();
  const client = useQueryClient();
  const [title, setTitle] = useState('');
  const [start, setStart] = useState('');
  const [inFooter, setInFooter] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const make = async (e: FormEvent) => {
    e.preventDefault();
    const slug = toSlug(title);
    if (!slug) return setError('Use letters or numbers in the title');
    if (pages.some((p) => p.slug === slug)) return setError('A page with this title already exists');
    if (start === TEXT && onText) return onText(title.trim());
    setBusy(true);
    const from = starts.find((p) => p.slug === start) ?? starts[0];
    try {
      await api.savePage(slug, { title: title.trim(), body: '', in_footer: inFooter, design: { show_title: from.show_title, sections: fill(from.sections, stock) } });
      await client.invalidateQueries({ queryKey: ['pages'] });
      onDone();
      router.push(editorOf({ page: slug }));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  return (
    <form className="space-y-5" onSubmit={make}>
      <TextField label="Title" required maxLength={120} placeholder="About us" hint={title && `/pages/${toSlug(title)}`} value={title} onChange={(e) => setTitle(e.target.value)} />
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Start with</legend>
        <div className="space-y-2">
          {starts.map((p) => (
            <label key={p.slug} className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm has-checked:border-foreground">
              <input type="radio" name="start" value={p.slug} checked={start === p.slug} onChange={() => setStart(p.slug)} className="mt-0.5 accent-foreground" />
              <span>
                <span className="block font-medium">{p.title}</span>
                <span className="block text-muted-foreground">{p.text}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {start !== TEXT && <Check label="Link to it at the bottom of the store" hint="If you made your own footer menus, add the link there." checked={inFooter} onChange={setInFooter} />}
      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{start === TEXT ? 'Shoppers see it when you save it.' : 'Shoppers see it after you publish it.'}</p>
        <Button type="submit" disabled={busy}>
          {busy ? 'Making it...' : start === TEXT ? 'Write the text' : 'Make page'}
        </Button>
      </div>
    </form>
  );
}

/** Something to press, or to drag onto the page. */
const Choice = ({ kind, name, label, hint, count, onPick }: { kind: keyof typeof DRAG; name: string; label: string; hint?: string; count?: number; onPick: () => void }) => (
  <button
    type="button"
    draggable
    onDragStart={(e) => {
      e.dataTransfer.effectAllowed = 'copy';
      e.dataTransfer.setData(DRAG[kind], name);
    }}
    onClick={onPick}
    className="w-full rounded-lg border p-3 text-left hover:bg-muted disabled:opacity-50"
  >
    <span className="flex justify-between gap-3 font-medium">
      {label}
      {count && <span className="font-normal text-muted-foreground">{count}</span>}
    </span>
    {hint && <span className="block text-muted-foreground">{hint}</span>}
  </button>
);

const AskButton = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => (
  <Button type="button" variant="outline" className="w-full" onClick={onClick}>
    <Sparkles /> {children}
  </Button>
);

function SectionPicker({ parts, onAsk, onRow, onKind, onPart }: { onAsk: () => void; parts: ReturnType<typeof partsLeft>; onRow: (spans: number[]) => void; onKind: (kind: Kind) => void; onPart: (name: ReturnType<typeof partsLeft>[number]) => void }) {
  return (
    <div className="space-y-6">
      <AskButton onClick={onAsk}>Describe it to the assistant</AskButton>
      {parts.length > 0 && (
        <div className="space-y-2">
          <h3 className="font-medium">Belongs to this page</h3>
          {parts.map((name) => (
            <Button key={name} type="button" variant="outline" className="w-full justify-start" onClick={() => onPart(name)}>
              <Plus /> {PART_NAMES[name]}
            </Button>
          ))}
        </div>
      )}
      <div>
        <h3 className="mb-2 font-medium">Empty row</h3>
        <RowPicker onPick={onRow} />
      </div>
      <div className="space-y-2">
        <h3 className="font-medium">Ready-made</h3>
        {(Object.keys(KINDS) as Kind[]).map((kind) => (
          <Choice key={kind} kind="section" name={kind} label={KINDS[kind].label} hint={KINDS[kind].hint} count={elementsOf(kind).length} onPick={() => onKind(kind)} />
        ))}
      </div>
    </div>
  );
}

const BlockPicker = ({ onAsk, onPick }: { onAsk: () => void; onPick: (type: BlockType) => void }) => (
  <div>
    <AskButton onClick={onAsk}>Describe it to the assistant</AskButton>
    <p className="mt-6 mb-3 text-muted-foreground max-lg:hidden">Press one, or drag it onto the page.</p>
    <div className="grid grid-cols-2 gap-2 max-lg:mt-4">
      {(Object.keys(BLOCKS) as BlockType[]).map((type) => (
        <Choice key={type} kind="block" name={type} label={BLOCKS[type]} onPick={() => onPick(type)} />
      ))}
    </div>
  </div>
);
