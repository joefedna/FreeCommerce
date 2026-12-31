import { make } from '../layouts';
import { Theme } from '../theme-file';
import { type Input, type Kind, POINTS, QUESTIONS, icon, pages, parts, ticker, words } from './parts';

// The themes that every store has from the start. The others are in the theme store: see lib/theme-catalogue.ts.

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

const made = (theme: Input, kind: Kind) => {
  const { css, ...rest } = Theme.parse({ format: 'freecommerce-theme', version: 1, author: 'FreeCommerce', license: 'MIT', release: '1.0.0', ...theme });
  return { ...rest, kind };
};

/** In the order in which they are offered. */
export const THEMES: (Theme & { kind: Kind })[] = [made(plain, 'quiet'), made(gallery, 'quiet'), made(haveli, 'indian')];
