import { LAYOUTS, TEMPLATES, block, column, make, templateSections, type BlockType, type Part, type SectionType, type Template } from '@/src/lib/layouts';
import type { BlockPlace } from '../preview';
import type { Block, Category, HomeSection, Storefront } from './api';

export type { BlockType, SectionType };

export const SECTIONS: Record<SectionType, string> = {
  free: 'Row',
  collection: 'Products of one collection',
  collections: 'Collections',
  products: 'All products',
  banner: 'Banner',
  story: 'Photo and text',
  text: 'Text',
  points: 'Points',
  questions: 'Questions',
  photos: 'Photos',
  quotes: 'Quotes',
  numbers: 'Numbers',
  steps: 'Steps',
  logos: 'Logos',
  ticker: 'Moving words',
  countdown: 'Countdown',
  contact: 'Contact',
  video: 'Video',
  part: 'Part of this page',
};
/** What the store itself puts on its pages. */
export const PART_NAMES: Record<Part, string> = {
  product: 'Photos, price and cart button',
  reviews: 'Reviews',
  related: 'You may also like',
  intro: 'Name and photo of the collection',
  collection_products: 'Products of the collection',
  all_products: 'List of products',
  all_collections: 'List of collections',
  cart: 'Cart',
  account: 'Sign-in and orders',
  track: 'Form to track an order',
  wishlist: 'Saved products',
  thanks: 'Thank you and order number',
};

const EMPTY_ITEMS = {
  points: { title: '', text: '', icon: '' as const },
  steps: { title: '', text: '' },
  questions: { question: '', answer: '' },
  quotes: { quote: '', name: '', image_url: '' },
  numbers: { value: '', label: '' },
  ticker: { text: '' },
};
export const emptyItem = <T extends keyof typeof EMPTY_ITEMS>(type: T): (typeof EMPTY_ITEMS)[T] => ({ ...EMPTY_ITEMS[type] });

/** An empty section, with a few places to write in. */
export function newSection(type: SectionType, collections: Category[], title = ''): HomeSection {
  if (type === 'collection') return make(type, { title, collection_id: (collections.find((c) => c.product_count > 0) ?? collections[0])?.id ?? '' });
  if (type in EMPTY_ITEMS) return make(type, { title, items: [1, 2, 3].map(() => emptyItem(type as keyof typeof EMPTY_ITEMS)) } as object);
  return make(type, { title } as object);
}

export const BLOCKS: Record<BlockType, string> = {
  heading: 'Heading',
  text: 'Text',
  button: 'Button',
  image: 'Photo',
  tile: 'Photo tile',
  icon: 'Icon and text',
  list: 'List',
  video: 'Video',
  product: 'Product',
  collection: 'Collection',
  quote: 'Quote',
  number: 'Number',
  photos: 'Small photos',
  questions: 'Questions',
  social: 'Ways to reach you',
  line: 'Line',
  space: 'Space',
};
export const newBlock = (type: BlockType): Block => block(type);

type Free = Extract<HomeSection, { type: 'free' }>;
export const MOST_SECTIONS = 30;
export const MOST_BLOCKS = 20;
export const MOST_COLUMNS = 6;

const wordsOf = (b: Block) => ('text' in b && b.text) || ('title' in b && b.title) || '';
/** What a block is called in a list. */
export const blockName = (b: Block) => wordsOf(b).split('\n')[0] || BLOCKS[b.type];

/** How a list of sections names one. */
export function sectionName(s: HomeSection) {
  if (s.type === 'part') return PART_NAMES[s.name];
  if (s.title) return s.title;
  const first = s.type === 'free' && s.columns.flatMap((c) => c.blocks).find((b) => wordsOf(b));
  return first ? blockName(first) : SECTIONS[s.type];
}

const ITEM_NAMES: Partial<Record<SectionType, [string, string]>> = {
  questions: ['Questions', 'Answers'],
  points: ['Headings of the points', 'Text of the points'],
  steps: ['Headings of the steps', 'Text of the steps'],
  numbers: ['Numbers', 'What they count'],
  quotes: ['Quotes', 'Names'],
  ticker: ['Moving words', 'Moving words'],
};
/** The names of the elements of a section that have a look of their own. */
export function elementName(section: HomeSection | null, el: string) {
  const items = (section && ITEM_NAMES[section.type]) ?? ['Headings', 'Text'];
  return { box: 'Section', title: 'Heading', text: 'Text', button: 'Button', image: 'Photo', item_title: items[0], item_text: items[1] }[el] ?? 'Text';
}

export const insertAt = <T,>(list: T[], at: number, item: T) => [...list.slice(0, at), item, ...list.slice(at)];

export const editColumn = (sections: HomeSection[], section: number, column: number, edit: (blocks: Block[]) => Block[]) =>
  sections.map((s, i) => (i === section && s.type === 'free' ? { ...s, columns: s.columns.map((c, j) => (j === column ? { ...c, blocks: edit(c.blocks) } : c)) } : s));

export const blockAt = (sections: HomeSection[], { section, column, index }: BlockPlace): Block | undefined => (sections[section] as Free | undefined)?.columns?.[column]?.blocks[index];

/** Puts a block in front of what is at `to` now. Null when there is no room, or nothing changes. */
export function moveBlock(sections: HomeSection[], from: BlockPlace, to: BlockPlace) {
  const block = blockAt(sections, from);
  const same = from.section === to.section && from.column === to.column;
  const index = same && to.index > from.index ? to.index - 1 : to.index;
  if (!block || (same && index === from.index)) return null;
  const without = editColumn(sections, from.section, from.column, (blocks) => blocks.filter((_, i) => i !== from.index));
  const target = without[to.section];
  if (target?.type !== 'free' || !target.columns[to.column] || target.columns[to.column].blocks.length >= MOST_BLOCKS) return null;
  return { sections: editColumn(without, to.section, to.column, (blocks) => insertAt(blocks, index, block)), at: { ...to, index } };
}

/** Other columns. What was in one that goes away moves to the last one that stays. */
export function withColumns(section: Free, spans: number | number[]): Free {
  const wide = typeof spans === 'number' ? Array.from({ length: spans }, () => 1) : spans;
  const rest = section.columns.slice(wide.length).flatMap((c) => c.blocks);
  const columns = wide.map((span, i) => {
    const old = section.columns[i] ?? column();
    return { ...old, span, blocks: i === wide.length - 1 ? [...old.blocks, ...rest] : old.blocks };
  });
  return { ...section, columns };
}

/** Changes the text at a path such as "items.0.title". Only where there is text already. */
export function withText<T>(thing: T, path: string, value: string): T {
  const [key, ...rest] = path.split('.');
  if (typeof thing !== 'object' || thing === null || !Object.hasOwn(thing, key)) return thing;
  const old = (thing as Record<string, unknown>)[key];
  const next = rest.length ? withText(old, rest.join('.'), value) : typeof old === 'string' ? value : old;
  if (next === old) return thing;
  if (Array.isArray(thing)) return thing.map((x, i) => (String(i) === key ? next : x)) as T;
  return { ...thing, [key]: next };
}

/** Whether the page would not work without this section. */
export const isNeeded = (s: HomeSection, template: Template | null) => s.type === 'part' && template !== null && (TEMPLATES[template].needed as readonly Part[]).includes(s.name);
/** The parts of a page that were taken off it. */
export function partsLeft(template: Template, sections: HomeSection[]): Part[] {
  return (TEMPLATES[template].parts as readonly Part[]).filter((name) => !sections.some((s) => s.type === 'part' && s.name === name));
}
export const sectionsOf = (look: Storefront, template: Template | null) => (template ? templateSections(look.templates, template) : look.home_sections);
export const hasLayouts = (type: SectionType) => type in LAYOUTS && LAYOUTS[type as keyof typeof LAYOUTS].length > 1;
