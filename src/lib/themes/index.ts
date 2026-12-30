import { block, column, make } from '../layouts';
import { Theme } from '../theme-file';
import { BOLD, PLAYFUL } from './bold';
import { INDIAN, NATURAL } from './indian';
import { LUXURY, VINTAGE } from './luxury';
import { PRACTICAL, QUIET } from './quiet';
import { type Input, type Kind, POINTS, QUESTIONS, go, icon, pages, parts, tiles, two, words } from './parts';

const plain: Input = {
  id: 'plain',
  name: 'Plain',
  description: 'White and quiet. Your products do the talking, and everything is where shoppers expect it.',
  palettes: [
    { id: 'white', name: 'White', accent: '#1c1917' },
    { id: 'ink', name: 'Ink', accent: '#1e3a8a', colors: { surface: '#eef1f8', second: '#f2b33d' } },
    { id: 'night', name: 'Night', theme: 'dark', accent: '#f5c747' },
  ],
  home: {
    hero: { layout: 'photo', title: 'What you sell, in a few words', text: 'One more line about who it is for.', button_text: 'Shop all products' },
    sections: [
      make('collections'),
      make('products'),
      make('story', { title: 'Our story', text: 'Tell shoppers who makes your products, and why.' }),
      make('points', { title: 'Good to know', tone: 'soft', items: POINTS.map((p) => ({ ...p, icon: '' as const })) }),
      make('questions', { title: 'Questions', items: QUESTIONS }),
    ],
  },
  pages: pages({ about: { story: 'side', text: 'plain', points: 'columns', tone: 'none' }, contact: 'columns', offer: { banner: 'side', tone: 'none' } }),
};

const gallery: Input = {
  id: 'gallery',
  name: 'Gallery',
  description: 'Minimal. Large photos, light letters and a lot of air, like the walls of a small gallery.',
  palettes: [
    { id: 'wall', name: 'Wall', accent: '#161616', colors: { background: '#ffffff', surface: '#f2f2f0', text: '#161616', quiet: '#666663', line: '#e3e3e0', second: '#d9dcd6' } },
    { id: 'concrete', name: 'Concrete', accent: '#22282b', colors: { background: '#e4e6e6', surface: '#d6d9d9', text: '#1b2022', quiet: '#4f5759', line: '#c1c6c6', second: '#f7f8f8' } },
    { id: 'dim', name: 'Dim', theme: 'dark', accent: '#f0f0ee', colors: { background: '#1b1c1d', surface: '#292b2c', text: '#f0f0ee', quiet: '#aeb0ae', line: '#3b3e3f', second: '#3d4648' } },
  ],
  look: {
    heading_font: 'instrument',
    corners: 'square',
    character: { body_font: 'instrument', heading_weight: 'normal', heading_size: 'large', buttons: 'line', photos: 'portrait', space: 'airy', width: 'wide', header: 'inline', footer: 'large', product: 'stack', details: 'folded' },
  },
  home: {
    hero: { layout: 'poster', title: 'Fewer things, made well', text: '', button_text: 'See everything' },
    sections: [
      make('collection', { layout: 'spotlight', limit: 5 }),
      make('text', { layout: 'statement', text: 'Write one sentence here that says why your store is there. Leave out the rest.' }),
      make('photos', { layout: 'pair' }),
      make('collections', { layout: 'names' }),
      make('story', { layout: 'offset', title: 'In the studio', text: 'Tell shoppers who makes your products, and how.' }),
      make('collection', { layout: 'row', limit: 8 }),
    ],
  },
  templates: { product: [parts.product, make('photos', { layout: 'pair' }), parts.reviews, parts.related] },
  pages: pages({ about: { story: 'offset', text: 'statement', points: 'columns', tone: 'none' }, contact: 'photo', offer: { banner: 'halves', tone: 'soft' } }),
};

const haveli: Input = {
  id: 'haveli',
  name: 'Haveli',
  description: 'Indian classic. Arched windows, scalloped edges and the pink plaster of old Jaipur, for sarees, jewellery, sweets and gifts.',
  palettes: [
    { id: 'jaipur', name: 'Jaipur', accent: '#8f1d3f', colors: { background: '#fdeee8', surface: '#f8dbd0', text: '#4a1322', quiet: '#7d4450', line: '#e9bfb1', second: '#e5a323' } },
    { id: 'peacock', name: 'Peacock', accent: '#0d5c63', colors: { background: '#ebf5f2', surface: '#d2e8e2', text: '#0c3338', quiet: '#3f6467', line: '#b0d2ca', second: '#e08a1e' } },
    { id: 'baraat', name: 'Baraat', theme: 'dark', accent: '#e6b04a', colors: { background: '#2b0b18', surface: '#421425', text: '#fcead6', quiet: '#d3aaa2', line: '#63283b', second: '#a3224b' } },
  ],
  look: {
    heading_font: 'rozha',
    corners: 'soft',
    character: { body_font: 'mukta', heading_weight: 'normal', heading_size: 'large', heading_spacing: 'normal', buttons: 'pill', photos: 'portrait', cards: 'center', edge: 'scallop', header: 'center', footer: 'brand', product: 'left' },
  },
  home: {
    hero: { layout: 'arch', title: 'Dressed for every celebration', text: 'A line about what you make, and for which days.', button_text: 'See the collection' },
    sections: [
      make('collections', { layout: 'arches', title: 'Shop by occasion' }),
      make('ticker', { tone: 'second', wide: true, items: [{ text: 'For weddings' }, { text: 'For festivals' }, { text: 'For someone you love' }, { text: 'For every day' }] }),
      make('collection', { limit: 8 }),
      make('story', { layout: 'arch', title: 'Made by hand, one at a time', text: 'Tell shoppers about the people who make your products, and the place they work in.', image_side: 'right' }),
      make('points', { layout: 'icons', tone: 'soft', wide: true, items: [icon('hand', 'Chosen by us', 'We pick every piece ourselves.'), icon('gift', 'Ready to give', 'Packed so that it can be a gift.'), icon('message', 'Ask us anything', 'We help you find the right one.')] }),
      make('quotes', { layout: 'cards', title: 'From our customers', from: 'reviews' }),
      make('questions', { layout: 'side', title: 'Questions', items: QUESTIONS }),
    ],
  },
  templates: {
    collection: [parts.intro, parts.list, make('ticker', { tone: 'brand', wide: true, items: [{ text: 'Not sure which one? Write to us' }, { text: 'We help you choose' }] })],
  },
  pages: pages({ about: { story: 'arch', text: 'plain', points: 'icons', tone: 'soft' }, contact: 'card', offer: { banner: 'frame', tone: 'none' } }),
};

const khadi: Input = {
  id: 'khadi',
  name: 'Khadi',
  description: 'Handloom. Indigo on undyed cotton with running stitches, for textiles, crafts and slow fashion.',
  palettes: [
    { id: 'indigo', name: 'Indigo', accent: '#2a3d80', colors: { background: '#f0f1ec', surface: '#e1e4e2', text: '#1b2544', quiet: '#4f5871', line: '#c4c9cc', second: '#b8492c' } },
    { id: 'madder', name: 'Madder', accent: '#9e3220', colors: { background: '#f3efe9', surface: '#e8dfd6', text: '#33201b', quiet: '#6b534b', line: '#d1c2b5', second: '#2a3d80' } },
    { id: 'neem', name: 'Neem', accent: '#2f5a3a', colors: { background: '#eff2e8', surface: '#dfe6d4', text: '#1c2b1e', quiet: '#4d5f4d', line: '#c2cdb6', second: '#c98a1b' } },
  ],
  look: {
    heading_font: 'eczar',
    corners: 'square',
    character: { body_font: 'work', heading_weight: 'medium', heading_spacing: 'normal', cards: 'line', photos: 'square', edge: 'stitch', header: 'inline', product: 'pairs' },
  },
  home: {
    hero: { layout: 'overlap', title: 'Woven slowly, worn for years', text: 'Say what your cloth is made of and where it comes from.', button_text: 'Shop the weaves' },
    sections: [
      make('steps', { layout: 'row', title: 'How a piece is made', items: [{ title: 'Spun', text: 'What the yarn is, and who spins it.' }, { title: 'Dyed', text: 'Which colours you use, and where they come from.' }, { title: 'Woven', text: 'How long one piece takes on the loom.' }] }),
      make('collection', { limit: 8 }),
      make('story', { layout: 'panel', tone: 'none', title: 'The hands behind it', text: 'Name the people who make your products. Shoppers remember names.' }),
      make('collections', { layout: 'mosaic', title: 'Look around' }),
      make('text', { layout: 'ruled', title: 'Small differences are part of it', text: 'No two handmade pieces are the same. Colours and patterns vary a little from one to the next.' }),
      make('photos', { layout: 'mosaic' }),
    ],
  },
  templates: {
    product: [parts.product, make('text', { layout: 'ruled', title: 'Made by hand', text: 'Colours and patterns vary a little from one piece to the next.' }), parts.reviews, parts.related],
  },
  pages: pages({ about: { story: 'panel', text: 'ruled', points: 'side', tone: 'none' }, contact: 'columns', offer: { banner: 'overlap', tone: 'none' } }),
};

const almanac: Input = {
  id: 'almanac',
  name: 'Almanac',
  description: 'Vintage. Double rules, bookish letters and faded print colours, for tea, stationery, antiques and apothecaries.',
  palettes: [
    { id: 'olive', name: 'Olive', accent: '#44552f', colors: { background: '#e6e3cf', surface: '#d8d5ba', text: '#29291a', quiet: '#55543c', line: '#aaa684', second: '#b27f22' } },
    { id: 'oxblood', name: 'Oxblood', accent: '#722b26', colors: { background: '#ebe0d4', surface: '#ddcebd', text: '#2f1d18', quiet: '#614a40', line: '#b69f8a', second: '#3c5461' } },
    { id: 'harbour', name: 'Harbour', accent: '#29485a', colors: { background: '#dde4e2', surface: '#cbd5d3', text: '#18262d', quiet: '#445860', line: '#9aabab', second: '#b5562f' } },
  ],
  look: {
    heading_font: 'caslon',
    corners: 'square',
    character: { body_font: 'karla', heading_weight: 'normal', heading_spacing: 'normal', cards: 'boxed', edge: 'double', header: 'center', footer: 'center', details: 'folded', width: 'narrow' },
  },
  home: {
    hero: { layout: 'frame', title: 'Goods for a slower day', text: 'A line about what you keep in stock, and since when.', button_text: 'Browse the shop' },
    sections: [
      make('text', { layout: 'columns', title: 'A note from the shopkeeper', text: 'Greet your visitors here as you would at the door. Tell them what is new, and what you would pick for yourself.' }),
      make('collection', { limit: 6, per_row: 3 }),
      make('collections', { layout: 'names', title: 'The departments' }),
      make('story', { layout: 'stack', title: 'From the back room', text: 'Every shop has a story. This is the place for yours.' }),
      make('quotes', { layout: 'big', from: 'reviews' }),
      make('questions', { layout: 'open', title: 'Asked at the counter', items: QUESTIONS }),
    ],
  },
  pages: pages({ about: { story: 'stack', text: 'columns', points: 'strip', tone: 'none' }, contact: 'card', offer: { banner: 'frame', tone: 'none' } }),
};

const varsity: Input = {
  id: 'varsity',
  name: 'Varsity',
  description: 'Western streetwear. Huge capitals, thick lines and flat colour, for clothes, sneakers and drops.',
  palettes: [
    { id: 'cobalt', name: 'Cobalt', accent: '#1539ee', colors: { background: '#ffffff', surface: '#eceef6', text: '#0d1020', quiet: '#565b70', line: '#0d1020', second: '#ffd21f' } },
    { id: 'court', name: 'Court', accent: '#0a5f3c', colors: { background: '#f7f5ea', surface: '#e9e6d3', text: '#0f2118', quiet: '#4b5d50', line: '#0f2118', second: '#ff8b2b' } },
    { id: 'blackout', name: 'Blackout', theme: 'dark', accent: '#ff5fa2', colors: { background: '#121214', surface: '#232327', text: '#ffffff', quiet: '#b0b0ba', line: '#ffffff', second: '#5d5bff' } },
  ],
  look: {
    heading_font: 'anton',
    corners: 'square',
    character: { body_font: 'archivo', heading_weight: 'normal', heading_size: 'huge', heading_case: 'capitals', heading_spacing: 'normal', buttons: 'square', photos: 'portrait', cards: 'line', lines: 'thick', space: 'compact', width: 'wide', edge: 'checks', header: 'brand', footer: 'large', product: 'pairs' },
  },
  home: {
    hero: { layout: 'tall', wide: true, title: 'New drop. Out now.', text: '', button_text: 'Shop the drop' },
    sections: [
      make('ticker', { layout: 'large', tone: 'second', wide: true, items: [{ text: 'New season' }, { text: 'Out now' }, { text: 'Get yours' }] }),
      make('collection', { limit: 8 }),
      make('collections', { layout: 'overlay', per_row: 3 }),
      make('banner', { layout: 'halves', tone: 'brand', wide: true, title: 'Worn by you', text: 'Tag us in your photo, and we may show it here.', button_text: 'See everything' }),
      make('collection', { layout: 'row', limit: 10 }),
      make('photos', { layout: 'strip', wide: true }),
    ],
  },
  templates: { cart: [parts.cart, make('collection', { layout: 'row', title: 'Goes well with it', limit: 8 })] },
  pages: pages({ about: { story: 'cover', text: 'statement', points: 'big', tone: 'second' }, contact: 'columns', offer: { banner: 'halves', tone: 'brand' } }),
};

const mithai: Input = {
  id: 'mithai',
  name: 'Mithai',
  description: 'Playful. Round letters and sweet-shop colours, for sweets, snacks, toys and children.',
  palettes: [
    { id: 'rose', name: 'Rose', accent: '#c81f6b', colors: { background: '#fff1f5', surface: '#ffdce7', text: '#4b1534', quiet: '#80455f', line: '#fbbfd2', second: '#2fb39a' } },
    { id: 'pista', name: 'Pista', accent: '#1c7549', colors: { background: '#effaea', surface: '#d6f0cd', text: '#143a26', quiet: '#43674f', line: '#b2dca5', second: '#f58f2c' } },
    { id: 'kesar', name: 'Kesar', accent: '#c04a08', colors: { background: '#fff5d9', surface: '#ffe6a6', text: '#432008', quiet: '#765230', line: '#f5cf74', second: '#2b72bd' } },
  ],
  look: {
    heading_font: 'baloo',
    corners: 'round',
    character: { body_font: 'nunito', heading_weight: 'bold', heading_size: 'large', heading_spacing: 'tight', buttons: 'raised', cards: 'raised', edge: 'scallop', footer: 'brand' },
  },
  home: {
    hero: { layout: 'circle', title: 'Something sweet for everyone', text: 'A line about what is fresh today.', button_text: 'Fill a box' },
    sections: [
      make('collections', { layout: 'circles', title: 'What are you in the mood for?' }),
      make('collection', { limit: 8 }),
      make('points', { layout: 'cards', items: [icon('sun', 'Made fresh', 'Say when and where it is made.'), icon('gift', 'Easy to give', 'Tell shoppers how you pack a gift.'), icon('heart', 'Loved by children', 'And by the ones who buy it for them.')] }),
      make('banner', { layout: 'boxed', tone: 'second', title: 'Planning a party?', text: 'Tell us how many people are coming, and we help you choose.', button_text: 'Write to us', button_url: '/pages/contact-us' }),
      make('quotes', { layout: 'wall', title: 'What people say', from: 'reviews' }),
      make('questions', { layout: 'cards', title: 'Good to know', items: QUESTIONS }),
    ],
  },
  pages: pages({ about: { story: 'side', text: 'card', points: 'cards', tone: 'soft' }, contact: 'card', offer: { banner: 'circle', tone: 'none' } }),
};

const atelier: Input = {
  id: 'atelier',
  name: 'Atelier',
  description: 'Luxury. Fine letters on deep green, tall photos and a slow pace, for jewellery, perfume and couture.',
  palettes: [
    { id: 'bottle', name: 'Bottle green', theme: 'dark', accent: '#dcc693', colors: { background: '#10241e', surface: '#1b342c', text: '#f1ecdf', quiet: '#adbcb1', line: '#345046', second: '#6b2433' } },
    { id: 'porcelain', name: 'Porcelain', accent: '#23333c', colors: { background: '#f5f7f7', surface: '#e6ebeb', text: '#1c282e', quiet: '#54636a', line: '#ccd5d6', second: '#8c6f47' } },
    { id: 'plum', name: 'Plum', theme: 'dark', accent: '#e8c5b8', colors: { background: '#2a1730', surface: '#3a2342', text: '#f6ebee', quiet: '#c6acc6', line: '#573a60', second: '#8a5a2c' } },
  ],
  look: {
    heading_font: 'cormorant',
    corners: 'square',
    character: { body_font: 'figtree', heading_weight: 'normal', heading_size: 'huge', heading_spacing: 'normal', buttons: 'line', photos: 'tall', cards: 'center', space: 'airy', header: 'center', footer: 'center', product: 'stack', details: 'folded' },
  },
  home: {
    hero: { layout: 'middle', wide: true, title: 'Made for one evening, kept for a lifetime', text: '', button_text: 'Discover the collection' },
    sections: [
      make('text', { layout: 'statement', text: 'One sentence about your craft. Let it stand alone.' }),
      make('collection', { limit: 3, per_row: 3 }),
      make('story', { layout: 'wide', title: 'The workshop', text: 'Describe how a piece is made, from the first drawing to the last polish.' }),
      make('collections', { layout: 'overlay', per_row: 3 }),
      make('quotes', { layout: 'big', from: 'reviews' }),
      make('banner', { layout: 'plain', tone: 'soft', wide: true, title: 'By appointment', text: 'Write to us, and we show you the pieces in person or on a video call.', button_text: 'Arrange a visit', button_url: '/pages/contact-us' }),
    ],
  },
  templates: { product: [parts.product, make('story', { layout: 'wide', title: 'How it is made', text: 'Describe the material and the work in it.' }), parts.reviews, parts.related] },
  pages: pages({ about: { story: 'wide', text: 'statement', points: 'columns', tone: 'none' }, contact: 'photo', offer: { banner: 'middle', tone: 'none' } }),
};

const circuit: Input = {
  id: 'circuit',
  name: 'Circuit',
  description: 'Made for a large catalogue. Compact, exact and easy to compare, for electronics, tools and spare parts.',
  palettes: [
    { id: 'daylight', name: 'Daylight', accent: '#0b57d9', colors: { background: '#ffffff', surface: '#eff3f8', text: '#0f1b2d', quiet: '#52607a', line: '#d5dde8', second: '#0a8f6c' } },
    { id: 'midnight', name: 'Midnight', theme: 'dark', accent: '#56a8ff', colors: { background: '#0d1626', surface: '#18253b', text: '#eaf1fb', quiet: '#9db0cb', line: '#2b3c58', second: '#22c08f' } },
    { id: 'signal', name: 'Signal', accent: '#d8420b', colors: { background: '#ffffff', surface: '#f1f2f4', text: '#1a1d23', quiet: '#5a606c', line: '#d9dce2', second: '#22303f' } },
  ],
  look: {
    heading_font: 'archivo',
    corners: 'soft',
    character: { body_font: 'manrope', heading_weight: 'bold', heading_size: 'small', cards: 'boxed', space: 'compact', width: 'wide', product: 'left' },
  },
  home: {
    hero: { layout: 'card', title: 'The right part, first time', text: 'Say what you stock and who it is for.', button_text: 'Shop all products' },
    sections: [
      make('points', { layout: 'strip', items: [icon('package', 'Checked before it ships', ''), icon('message', 'Help with choosing', ''), icon('shield', 'Bills with GST', '')] }),
      make('collections', { layout: 'tiles', per_row: 6 }),
      make('collection', { limit: 10, per_row: 5 }),
      tiles([['Just in', 'See what is new'], ['Everything we stock', 'Browse all products']], {}, { shape: 'wide' }),
      make('collection', { layout: 'list', limit: 6 }),
      make('numbers', { layout: 'row', tone: 'soft', items: [{ value: '', label: '' }, { value: '', label: '' }, { value: '', label: '' }] }),
      make('questions', { layout: 'side', title: 'Before you order', items: QUESTIONS }),
    ],
  },
  templates: { product: [parts.product, make('points', { layout: 'strip', tone: 'soft', items: [icon('package', 'Checked before it ships', ''), icon('message', 'Help with choosing', '')] }), parts.reviews, parts.related] },
  pages: pages({ about: { story: 'side', text: 'columns', points: 'cards', tone: 'soft' }, contact: 'columns', offer: { banner: 'card', tone: 'none' } }),
};

const commune: Input = {
  id: 'commune',
  name: 'Commune',
  description: 'Loud and modern. Blocks of unexpected colour and wide letters, for beauty, drinks and brands with an opinion.',
  palettes: [
    { id: 'lilac', name: 'Lilac', accent: '#e2452c', colors: { background: '#ece3ff', surface: '#dccdfb', text: '#1f1236', quiet: '#54437a', line: '#c3aef0', second: '#ffb5d2' } },
    { id: 'meadow', name: 'Meadow', accent: '#1f3fd0', colors: { background: '#d8efd0', surface: '#c3e4b8', text: '#0f2c1a', quiet: '#38573f', line: '#a2ce95', second: '#ff9dc3' } },
    { id: 'butter', name: 'Butter', accent: '#6d2bcb', colors: { background: '#ffefad', surface: '#ffe27a', text: '#2a1c0c', quiet: '#624c22', line: '#ecc94f', second: '#ff7d4d' } },
  ],
  look: {
    heading_font: 'syne',
    corners: 'round',
    character: { body_font: 'figtree', heading_weight: 'bold', heading_size: 'large', buttons: 'pill', photos: 'portrait', cards: 'overlay', width: 'wide', header: 'inline', footer: 'large', product: 'pairs', details: 'folded' },
  },
  home: {
    hero: { layout: 'halves', wide: true, title: 'Good for you. Loud about it.', text: 'Say what you stand for, in your own voice.', button_text: 'Try it' },
    sections: [
      make('ticker', { layout: 'large', tone: 'second', wide: true, items: [{ text: 'No nonsense' }, { text: 'Read the label' }, { text: 'Tell a friend' }] }),
      make('collection', { limit: 4 }),
      make('free', {
        gap: 'small',
        columns: [
          column(words('What goes in', 'List what your product is made of, and be proud of it.'), { tone: 'brand', center: true }),
          column([block('tile', { title: 'See it up close', button_text: 'Look' })]),
          column(words('What stays out', 'And what you would never add.'), { tone: 'second', center: true }),
        ],
      }),
      make('quotes', { layout: 'row', title: 'Said out loud', from: 'reviews' }),
      two(words('Made by people you can call', 'Put a face to the name. Shoppers trust people more than logos.', go('Meet us', '/pages/our-story')), [block('image')], { tone: 'soft' }),
      make('collections', { layout: 'pills', title: 'Jump to' }),
    ],
  },
  pages: pages({ about: { story: 'overlap', text: 'statement', points: 'big', tone: 'second' }, contact: 'photo', offer: { banner: 'halves', tone: 'second' } }),
};

const FIRST: Record<Kind, Input[]> = { quiet: [plain, gallery], indian: [haveli, khadi], vintage: [almanac], bold: [varsity, commune], playful: [mithai], luxury: [atelier], practical: [circuit], natural: [] };
const MORE: Record<Kind, Input[]> = { quiet: QUIET, indian: INDIAN, vintage: VINTAGE, bold: BOLD, playful: PLAYFUL, luxury: LUXURY, practical: PRACTICAL, natural: NATURAL };
const KINDS = Object.keys(FIRST) as Kind[];
const kindOf = new Map(KINDS.flatMap((kind) => [...FIRST[kind], ...MORE[kind]].map((t) => [t.id, kind] as const)));

/** One of each kind after the other, so that the first ones on the page already show how different they are. */
const mixed = Array.from({ length: Math.max(...KINDS.map((k) => MORE[k].length)) }, (_, i) => KINDS.flatMap((k) => MORE[k][i] ?? [])).flat();

/** In the order in which they are offered. */
export const THEMES: (Theme & { kind: Kind })[] = [plain, gallery, haveli, khadi, almanac, varsity, mithai, atelier, circuit, commune, ...mixed].map((theme) => {
  const { css, ...rest } = Theme.parse({ format: 'freecommerce-theme', version: 1, author: 'FreeCommerce', license: 'MIT', release: '1.0.0', ...theme });
  return { ...rest, kind: kindOf.get(theme.id)! };
});
