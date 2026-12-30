import type { Theme } from './theme-file';
import { TEMPLATE_IDS, type SectionType } from './layouts';
import type { Block, HomeSection } from './sections';
import type { Storefront } from './settings';

// Puts a theme on a store. The design page and the previews of themes use the same rules.

/** What the store has that a theme can use for its empty places. */
export type Stock = { collections: { id: string; product_count: number }[]; photos: string[]; /** The addresses of its own pages */ pages?: string[] };

/** Gives out the photos of the store one after the other. */
function dealer(photos: string[]) {
  let at = 0;
  return () => (photos.length ? photos[at++ % photos.length] : '');
}

function fillBlock(b: Block, photo: () => string, collection: () => string): Block {
  if (b.type === 'tile') return { ...b, image_url: b.image_url || photo() };
  if (b.type === 'image') return { ...b, url: b.url || photo() };
  if (b.type === 'photos') return { ...b, images: b.images.length ? b.images : [photo(), photo(), photo(), photo()].filter(Boolean) };
  if (b.type === 'collection') return { ...b, collection_id: b.collection_id || collection() };
  return b;
}

/** How many photos the layouts of a banner with more than one of them need besides the first. */
export const MORE_PHOTOS: Record<string, number> = { duo: 1, mosaic: 2 };
export const WITHOUT_PHOTO: string[] = ['plain', 'headline', 'boxed', 'strip'];

/** Puts photos and collections of the store in the places that have none, so that nothing on a new page is empty. */
export function fill(sections: HomeSection[], { collections, photos }: Stock): HomeSection[] {
  const photo = dealer(photos);
  const full = collections.filter((c) => c.product_count > 0);
  // The ones that are on the page already come last, so that it does not show the same products twice.
  const used = new Set(sections.flatMap((s) => (s.type === 'collection' ? [s.collection_id] : [])));
  const order = [...full.filter((c) => !used.has(c.id)), ...full.filter((c) => used.has(c.id))];
  let next = 0;
  const collection = () => (order.length ? order[next++ % order.length].id : '');
  return sections.flatMap((s): HomeSection[] => {
    switch (s.type) {
      case 'collection': {
        const id = s.collection_id || collection();
        return id ? [{ ...s, collection_id: id }] : [];
      }
      case 'banner':
        if (WITHOUT_PHOTO.includes(s.layout)) return [s];
        return [{ ...s, image_url: s.image_url || photo(), more_images: s.more_images.length ? s.more_images : Array.from({ length: MORE_PHOTOS[s.layout] ?? 0 }, photo).filter(Boolean) }];
      case 'story':
      case 'contact':
        return [{ ...s, image_url: s.image_url || (s.type === 'contact' && s.layout !== 'photo' ? '' : photo()) }];
      case 'countdown':
        return [{ ...s, image_url: s.image_url || (s.layout === 'photo' ? photo() : '') }];
      case 'photos':
        return [{ ...s, images: s.images.length ? s.images : [...new Set(Array.from({ length: 6 }, photo).filter(Boolean))] }];
      case 'free':
        return [{ ...s, columns: s.columns.map((c) => ({ ...c, blocks: c.blocks.map((b) => fillBlock(b, photo, collection)) })) }];
      default:
        return [s];
    }
  });
}

/** Takes the links away that lead to a page of the theme that this store does not have. Shoppers see no button without a link. */
function linked<T>(value: T, pages?: string[]): T {
  if (!pages || typeof value !== 'object' || value === null) return value;
  if (Array.isArray(value)) return value.map((v) => linked(v, pages)) as T;
  return Object.fromEntries(
    Object.entries(value).map(([key, v]) => {
      const slug = /^(button_)?url$/.test(key) && typeof v === 'string' ? v.match(/^\/pages\/([^/?#]+)/)?.[1] : undefined;
      return [key, slug && !pages.includes(slug) ? '' : linked(v, pages)];
    })
  ) as T;
}

/** Whether someone put work into it that should not be thrown away. */
export function hasContent(s: HomeSection): boolean {
  switch (s.type) {
    case 'banner':
    case 'countdown':
      return Boolean(s.title || s.text || s.image_url);
    case 'story':
    case 'contact':
      return Boolean(s.text || s.image_url);
    case 'text':
      return Boolean(s.text);
    case 'video':
      return Boolean(s.url || s.text);
    case 'points':
    case 'steps':
      return s.items.some((i) => i.title || i.text);
    case 'questions':
      return s.items.some((i) => i.question || i.answer);
    case 'quotes':
      return s.from === 'reviews' || s.items.some((i) => i.quote);
    case 'numbers':
      return s.items.some((i) => i.value);
    case 'ticker':
      return s.items.some((i) => i.text);
    case 'photos':
    case 'logos':
      return s.images.length > 0;
    case 'free':
      return s.columns.some((c) => c.blocks.length > 0);
    default:
      return false;
  }
}

/** Only the words of a section, to see whether two of them say the same. */
function wordsOf(value: unknown, key = ''): string {
  if (typeof value === 'string') return ['title', 'text', 'question', 'answer', 'quote', 'name', 'value', 'label', 'button_text', 'type', 'from'].includes(key) ? `${value}\n` : '';
  if (typeof value !== 'object' || value === null) return '';
  return Object.keys(value).sort().map((k) => wordsOf((value as Record<string, unknown>)[k], Array.isArray(value) ? key : k)).join('');
}

/** Another section in the arrangement of the theme, with the words and photos of the owner. */
function dressed(own: HomeSection, as: HomeSection): HomeSection {
  const { tone, wide } = as;
  const layout = 'layout' in as ? { layout: as.layout } : {};
  return { ...own, tone, wide, ...layout, styles: {} } as HomeSection;
}

/** The colours, letters and shapes of a theme, and nothing else. */
export function applyLook(store: Storefront, theme: Theme, palette = theme.palettes[0]): Storefront {
  return {
    ...store,
    theme_id: theme.id,
    theme_css: theme.css_hash ?? '',
    theme: palette.theme,
    accent: palette.accent,
    colors: palette.colors,
    heading_font: theme.look.heading_font,
    corners: theme.look.corners,
    character: theme.look.character,
  };
}

/**
 * The whole theme: its look, its home page and its other pages. What the owner wrote stays, in the place
 * for it or at the end of the home page. The words of the theme are only used where the owner has none.
 */
export function applyTheme(store: Storefront, theme: Theme, stock: Stock, { palette = theme.palettes[0], before }: { palette?: Theme['palettes'][number]; /** The theme it has now, whose words are not the owner's */ before?: Theme | null } = {}): Storefront {
  const old = before?.home.hero;
  const borrowed = new Set([...(before?.home.sections ?? []), ...Object.values(before?.templates ?? {}).flat()].map((s) => wordsOf(s)));
  const own = (s: HomeSection) => hasContent(s) && !borrowed.has(wordsOf(s));
  const said = (now: string, then?: string) => (now && now !== then ? now : '');
  const written = store.home_sections.filter(own);
  const types = (type: SectionType) => written.findIndex((s) => s.type === type);
  const chosenOnes = store.home_sections.filter((s) => s.type === 'collection');
  const wanted = linked(theme.home.sections, stock.pages).map((empty) => {
    const at = types(empty.type);
    if (at >= 0) return dressed(written.splice(at, 1)[0], empty);
    const chosen = empty.type === 'collection' && !empty.collection_id ? chosenOnes.shift() : undefined;
    return chosen ? dressed(chosen, empty) : empty;
  });
  // What the home page of the theme has no place for looks like it does on the other pages of the theme.
  const elsewhere = [...Object.values(theme.templates).flat(), ...theme.pages.flatMap((p) => p.sections)];
  const extra = written.map((s) => {
    const like = elsewhere.find((e) => e.type === s.type && s.type !== 'part');
    return like ? dressed(s, like) : s;
  });
  const hero = linked(theme.home.hero, stock.pages);
  const more = Array.from({ length: MORE_PHOTOS[hero.layout] ?? 0 }, (_, i) => store.hero_more_images[i] ?? stock.photos[i]).filter(Boolean);
  return {
    ...applyLook(store, theme, palette),
    hero_layout: hero.layout,
    hero_wide: hero.wide,
    hero_title: said(store.hero_title, old?.title) || hero.title,
    hero_text: said(store.hero_text, old?.text) || hero.text,
    hero_button_text: said(store.hero_button_text, old?.button_text) || hero.button_text,
    hero_button_url: said(store.hero_button_url, old?.button_url) || hero.button_url || '/products',
    hero_image_url: store.hero_image_url || (WITHOUT_PHOTO.includes(hero.layout) ? '' : (stock.photos[0] ?? '')),
    hero_more_images: more.length ? more : store.hero_more_images,
    hero_styles: {},
    home_sections: [...fill(wanted, { ...stock, photos: [...stock.photos.slice(1), ...stock.photos.slice(0, 1)] }), ...extra].slice(0, 30),
    templates: Object.fromEntries(
      TEMPLATE_IDS.flatMap((id) => {
        const given = linked(theme.templates[id], stock.pages);
        const kept = store.templates[id]?.filter(own) ?? [];
        if (!given && !kept.length) return [];
        return [[id, given ? [...fill(given, stock), ...kept].slice(0, 30) : store.templates[id]]];
      })
    ),
  };
}

