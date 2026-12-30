import type { Block, HomeSection, Templates } from './sections';

// What there is to choose from when a page is designed, without the checks of sections.ts,
// so that the design page does not have to load those.

/** The letters there are. What each one looks like is in lib/theme.ts. */
export const FONT_IDS = [
  'body', 'modern', 'classic', 'bold', 'instrument', 'figtree', 'work', 'archivo', 'manrope', 'karla', 'nunito', 'mukta',
  'syne', 'anton', 'baloo', 'eczar', 'rozha', 'cormorant', 'caslon', 'fraunces',
] as const;
export type Font = (typeof FONT_IDS)[number];

export const ICONS = [
  'truck', 'shield', 'leaf', 'heart', 'star', 'gift', 'clock', 'refresh', 'wallet', 'phone', 'message', 'mail', 'pin', 'store',
  'package', 'sparkles', 'hand', 'award', 'sun', 'flame', 'droplet', 'scissors', 'recycle', 'check',
] as const;
export type IconName = (typeof ICONS)[number];

export const TONES = ['none', 'soft', 'brand', 'second', 'contrast'] as const;
export type Tone = (typeof TONES)[number];

/** The ways each kind of section can be laid out. The first one is what a section without a choice gets. */
export const LAYOUTS = {
  banner: [
    'photo', 'side', 'side-left', 'center', 'middle', 'card', 'overlap', 'halves', 'halves-left', 'arch', 'circle', 'duo', 'mosaic',
    'poster', 'strip', 'frame', 'tall', 'plain', 'headline', 'boxed',
  ],
  collection: ['grid', 'row', 'spotlight', 'list', 'side', 'uneven'],
  products: ['grid'],
  collections: ['tiles', 'overlay', 'circles', 'names', 'mosaic', 'row', 'wide', 'pills', 'arches'],
  story: ['side', 'overlap', 'panel', 'cover', 'stack', 'arch', 'wide', 'offset'],
  text: ['plain', 'statement', 'columns', 'card', 'ruled', 'quote'],
  points: ['columns', 'cards', 'icons', 'strip', 'side', 'big'],
  questions: ['lines', 'cards', 'side', 'open'],
  photos: ['grid', 'mosaic', 'row', 'masonry', 'strip', 'pair', 'arches'],
  quotes: ['cards', 'big', 'row', 'wall', 'side'],
  numbers: ['row', 'cards', 'big'],
  steps: ['row', 'list', 'cards'],
  logos: ['row', 'grid', 'boxes'],
  ticker: ['line', 'large', 'outline'],
  countdown: ['bar', 'big', 'photo'],
  contact: ['columns', 'card', 'photo'],
  video: ['wide', 'side', 'frame'],
} as const;
/** What each arrangement of a section is called. */
export const LAYOUT_NAMES: { [T in keyof typeof LAYOUTS]: Record<(typeof LAYOUTS)[T][number], string> } = {
  banner: {
    photo: 'Words on a photo', side: 'Photo on the right', 'side-left': 'Photo on the left', center: 'Centred on a photo', middle: 'Large photo, centred', card: 'Card on a photo',
    overlap: 'Card over the edge', halves: 'Two halves', 'halves-left': 'Two halves, turned', arch: 'Arched photo', circle: 'Round photo', duo: 'Two photos', mosaic: 'Three photos',
    poster: 'Poster', strip: 'Strip', frame: 'Framed photo', tall: 'Very tall photo', plain: 'Only words', headline: 'Large headline', boxed: 'Words in a frame',
  },
  collection: { grid: 'Grid', row: 'Row to push sideways', spotlight: 'One large, others small', list: 'List', side: 'Heading on the left', uneven: 'Uneven' },
  products: { grid: 'Grid' },
  collections: { tiles: 'Photo with name below', overlay: 'Name on the photo', circles: 'Circles', names: 'Large names', mosaic: 'Mosaic', row: 'Row to push sideways', wide: 'Wide photos', pills: 'Buttons', arches: 'Arches' },
  story: { side: 'Side by side', overlap: 'Card over the photo', panel: 'In a coloured box', cover: 'Words on the photo', stack: 'Photo above', arch: 'Arched photo', wide: 'Large photo', offset: 'Shifted' },
  text: { plain: 'Plain', statement: 'Large words', columns: 'Heading and columns', card: 'In a box', ruled: 'Between two lines', quote: 'As a quote' },
  points: { columns: 'Columns', cards: 'Cards', icons: 'Large icons', strip: 'Strip', side: 'Heading on the left', big: 'Large words' },
  questions: { lines: 'Lines', cards: 'Cards', side: 'Heading on the left', open: 'All answers open' },
  photos: { grid: 'Grid', mosaic: 'Mosaic', row: 'Row to push sideways', masonry: 'Own heights', strip: 'Edge to edge', pair: 'Two large', arches: 'Arches' },
  quotes: { cards: 'Cards', big: 'One large', row: 'Row to push sideways', wall: 'Wall', side: 'Heading on the left' },
  numbers: { row: 'Row', cards: 'Cards', big: 'Large' },
  steps: { row: 'Row', list: 'List', cards: 'Cards' },
  logos: { row: 'Row', grid: 'Grid', boxes: 'Boxes' },
  ticker: { line: 'Small', large: 'Large', outline: 'Outlined' },
  countdown: { bar: 'Bar', big: 'Large', photo: 'On a photo' },
  contact: { columns: 'Columns', card: 'Card', photo: 'With a photo' },
  video: { wide: 'Wide', side: 'Beside the words', frame: 'In a frame' },
};

// ============================================================
// EMPTY SECTIONS AND BLOCKS
// ============================================================

export type SectionType = HomeSection['type'];
export type Section<T extends SectionType> = Extract<HomeSection, { type: T }>;
export type BlockType = Block['type'];
export type Column = Section<'free'>['columns'][number];

const button = { button_text: '', button_url: '' };
const NEW: { [T in SectionType]: () => Omit<Section<T>, 'type' | 'title' | 'tone' | 'styles' | 'wide'> } = {
  collection: () => ({ collection_id: '', limit: 8, per_row: 4, layout: 'grid' }),
  collections: () => ({ collection_ids: [], per_row: 4, layout: 'tiles' }),
  products: () => ({ per_row: 4, layout: 'grid' }),
  banner: () => ({ text: '', image_url: '', more_images: [], ...button, layout: 'photo' }),
  story: () => ({ text: '', image_url: '', image_side: 'left', ...button, layout: 'side' }),
  text: () => ({ text: '', align: 'center', ...button, layout: 'plain' }),
  points: () => ({ items: [], layout: 'columns' }),
  questions: () => ({ items: [], layout: 'lines' }),
  photos: () => ({ images: [], per_row: 3, layout: 'grid' }),
  quotes: () => ({ from: 'own', items: [], layout: 'cards' }),
  numbers: () => ({ items: [], layout: 'row' }),
  steps: () => ({ items: [], layout: 'row' }),
  logos: () => ({ images: [], layout: 'row' }),
  ticker: () => ({ items: [], layout: 'line' }),
  countdown: () => ({ text: '', ends_at: '', image_url: '', ...button, layout: 'bar' }),
  contact: () => ({ text: '', image_url: '', layout: 'columns' }),
  video: () => ({ text: '', url: '', ...button, layout: 'wide' }),
  part: () => ({ name: 'product' }),
  free: () => ({ columns: [column()], middle: false, gap: 'normal', phone: 'stack' }),
};
/** A section with nothing in it, or with what is given. */
export const make = <T extends SectionType>(type: T, given: Partial<Section<T>> = {}) =>
  ({ type, title: '', tone: 'none', styles: {}, wide: false, ...NEW[type](), ...given }) as Section<T>;

export const column = (blocks: Block[] = [], given: Partial<Column> = {}): Column => ({ span: 1, blocks, tone: 'none', center: false, ...given });

const BLOCK: { [T in BlockType]: () => Omit<Extract<Block, { type: T }>, 'type' | 'look'> } = {
  heading: () => ({ text: '' }),
  text: () => ({ text: '' }),
  image: () => ({ url: '', alt: '', link: '' }),
  button: () => ({ text: '', url: '/products', kind: 'solid' }),
  video: () => ({ url: '' }),
  product: () => ({ product_id: '' }),
  collection: () => ({ collection_id: '' }),
  tile: () => ({ title: '', text: '', image_url: '', button_text: '', button_url: '/products', place: 'on', shape: 'tall' }),
  icon: () => ({ icon: 'sparkles', title: '', text: '' }),
  list: () => ({ text: '', icon: 'check' }),
  quote: () => ({ text: '', name: '' }),
  number: () => ({ value: '', text: '' }),
  photos: () => ({ images: [] }),
  questions: () => ({ items: [{ question: '', answer: '' }] }),
  social: () => ({}),
  line: () => ({}),
  space: () => ({ height: 40 }),
};
export const block = <T extends BlockType>(type: T, given: Partial<Extract<Block, { type: T }>> = {}) =>
  ({ type, look: { all: {}, phone: {} }, ...BLOCK[type](), ...given }) as Extract<Block, { type: T }>;

// ============================================================
// THE PAGES THAT EVERY STORE HAS
// ============================================================

/** What the store itself puts on a page, such as the cart. It can be moved, and other sections go around it. */
export const PARTS = [
  'product', 'reviews', 'related', 'intro', 'collection_products', 'all_products', 'all_collections', 'cart', 'account', 'track', 'wishlist', 'thanks',
] as const;
export type Part = (typeof PARTS)[number];
/** What is on each of them until someone changes it. Without the ones that are `needed`, the page would not work. */
export const TEMPLATES = {
  product: { name: 'Product page', needed: ['product'], parts: ['product', 'reviews', 'related'] },
  collection: { name: 'Collection page', needed: ['collection_products'], parts: ['intro', 'collection_products'] },
  products: { name: 'All products', needed: ['all_products'], parts: ['all_products'] },
  collections: { name: 'All collections', needed: ['all_collections'], parts: ['all_collections'] },
  cart: { name: 'Cart', needed: ['cart'], parts: ['cart'] },
  confirmed: { name: 'Order confirmed', needed: ['thanks'], parts: ['thanks'] },
  account: { name: 'Account', needed: ['account'], parts: ['account'] },
  track: { name: 'Track an order', needed: ['track'], parts: ['track'] },
  wishlist: { name: 'Wishlist', needed: ['wishlist'], parts: ['wishlist'] },
} as const satisfies Record<string, { name: string; needed: Part[]; parts: Part[] }>;
export type Template = keyof typeof TEMPLATES;
export const TEMPLATE_IDS = Object.keys(TEMPLATES) as Template[];

export const partSection = (name: Part) => make('part', { name });

/** The sections of one of these pages. What the page cannot do without is always in it, once, and what belongs to another page is not. */
export function templateSections(templates: Templates, id: Template): HomeSection[] {
  const { needed, parts } = TEMPLATES[id] as { needed: Part[]; parts: Part[] };
  const saved = templates[id];
  if (!saved) return parts.map(partSection);
  const seen = new Set<Part>();
  const kept = saved.filter((s) => s.type !== 'part' || (parts.includes(s.name) && !seen.has(s.name) && seen.add(s.name)));
  return [...needed.filter((name) => !seen.has(name)).map(partSection), ...kept];
}
