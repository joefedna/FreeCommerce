import { block, column, make } from '../layouts';
import { type Input, POINTS, QUESTIONS, colours, go, icon, pages, parts, tiles, two, words } from './parts';

const linen: Input = {
  id: 'linen',
  name: 'Linen',
  description: 'Soft and unhurried. Washed colours and light letters, for bedding, towels, loungewear and candles.',
  palettes: [
    { id: 'flax', name: 'Flax', accent: '#4d5a4b', colors: colours('#f4f3ee', '#e7e6dd', '#2c302a', '#5f665c', '#d3d3c6', '#c9b79a') },
    { id: 'dusk', name: 'Dusk', accent: '#4c5270', colors: colours('#f1f1f6', '#e2e3ed', '#262a3d', '#5a5f78', '#cdcfde', '#d9b7ae') },
    { id: 'clay', name: 'Clay', accent: '#8a4b3c', colors: colours('#f7f0ed', '#ecdfd9', '#3a2620', '#70574f', '#dbc8c0', '#a9b7a4') },
  ],
  look: {
    heading_font: 'figtree',
    corners: 'soft',
    character: { body_font: 'figtree', heading_weight: 'light', heading_size: 'large', buttons: 'pill', photos: 'portrait', space: 'airy', header: 'center', footer: 'center', product: 'left', details: 'folded' },
  },
  home: {
    hero: { layout: 'side-left', title: 'Slow mornings start here', text: 'Say what your things are made of, and how they feel.', button_text: 'Look around' },
    sections: [
      make('collection', { limit: 4 }),
      two(words('Made to be washed, and washed again', 'Tell shoppers how to look after what they buy, and how it changes with time.'), [block('image')], { tone: 'soft', wide: true }),
      make('collections', { layout: 'wide', per_row: 2, title: 'Room by room' }),
      make('text', { layout: 'statement', text: 'One quiet sentence about the feeling you want to give.' }),
      make('collection', { layout: 'row', limit: 8 }),
      make('questions', { layout: 'side', title: 'Good to know', items: QUESTIONS }),
    ],
  },
  templates: { product: [parts.product, make('text', { layout: 'card', tone: 'soft', title: 'How to look after it', text: 'Say how to wash, dry and store it.' }), parts.reviews, parts.related] },
  pages: pages({ about: { story: 'offset', text: 'plain', points: 'icons', tone: 'soft' }, contact: 'photo', offer: { banner: 'side-left', tone: 'soft' } }),
};

const north: Input = {
  id: 'north',
  name: 'North',
  description: 'Clear and bright. Cool light, honest shapes and tidy rows, for furniture, lighting and kitchen things.',
  palettes: [
    { id: 'frost', name: 'Frost', accent: '#1f4e5f', colors: colours('#f6f9fa', '#e5edf0', '#15262d', '#4f646c', '#cbd9de', '#e8b04a') },
    { id: 'birch', name: 'Birch', accent: '#23483a', colors: colours('#fbfaf6', '#efede3', '#1f2622', '#5a645e', '#dcd9ca', '#d98c5f') },
    { id: 'polar', name: 'Polar night', theme: 'dark', accent: '#a9d3dd', colors: colours('#132028', '#1f303a', '#eaf3f5', '#a5b9c0', '#354a55', '#d99a4e') },
  ],
  look: {
    heading_font: 'work',
    corners: 'soft',
    character: { body_font: 'work', heading_weight: 'medium', buttons: 'same', photos: 'square', cards: 'plain', width: 'wide', header: 'inline', product: 'pairs' },
  },
  home: {
    hero: { layout: 'duo', title: 'Useful things for real homes', text: 'Say what you make, and what it is good for.', button_text: 'Shop all products' },
    sections: [
      make('collections', { layout: 'tiles', per_row: 4, title: 'Where will it go?' }),
      make('collection', { limit: 8 }),
      make('story', { layout: 'side', tone: 'soft', wide: true, title: 'Drawn, built, tested, used', text: 'Tell shoppers how a product goes from an idea to their home.', image_side: 'right' }),
      tiles([['For the table', 'See more'], ['For the wall', 'See more'], ['For the floor', 'See more']], {}, { shape: 'square', place: 'under' }),
      make('points', { layout: 'columns', items: POINTS }),
    ],
  },
  templates: { product: [parts.product, make('steps', { layout: 'row', tone: 'soft', title: 'From us to you', items: [{ title: 'You order', text: 'Checkout shows what delivery costs before you pay.' }, { title: 'We pack', text: 'Say how you protect it on the way.' }, { title: 'You unpack', text: 'Say whether anything has to be put together.' }] }), parts.reviews, parts.related] },
  pages: pages({ about: { story: 'side', text: 'columns', points: 'columns', tone: 'none' }, contact: 'columns', offer: { banner: 'duo', tone: 'none' } }),
};

const mono: Input = {
  id: 'mono',
  name: 'Mono',
  description: 'Black, white and one colour. Words come first on a strict grid, for design objects, prints and basics.',
  palettes: [
    { id: 'red', name: 'Red dot', accent: '#d4200f', colors: colours('#ffffff', '#f0f0f0', '#0a0a0a', '#5c5c5c', '#0a0a0a', '#0a0a0a') },
    { id: 'blue', name: 'Blue dot', accent: '#0033d6', colors: colours('#fafafa', '#ececec', '#0b0b0f', '#585860', '#0b0b0f', '#d5d9e6') },
    { id: 'reverse', name: 'Reversed', theme: 'dark', accent: '#ffffff', colors: colours('#0a0a0a', '#1d1d1d', '#ffffff', '#ababab', '#5c5c5c', '#e33a27') },
  ],
  look: {
    heading_font: 'instrument',
    corners: 'square',
    character: { body_font: 'instrument', heading_weight: 'semibold', heading_size: 'huge', buttons: 'square', photos: 'square', cards: 'line', width: 'wide', header: 'inline', footer: 'large', product: 'stack' },
  },
  home: {
    hero: { layout: 'headline', title: 'Everything here has a reason to exist.', text: '', button_text: 'Index' },
    sections: [
      make('collection', { layout: 'uneven', limit: 6 }),
      make('collections', { layout: 'names', title: 'Index' }),
      make('text', { layout: 'columns', title: 'Notes', text: 'Write down what you leave out, and why. A short list of rules says more than a long description.' }),
      make('photos', { layout: 'strip', wide: true }),
      make('collection', { limit: 8 }),
      make('questions', { layout: 'open', title: 'Answers', items: QUESTIONS }),
    ],
  },
  pages: pages({ about: { story: 'wide', text: 'columns', points: 'side', tone: 'none' }, contact: 'columns', offer: { banner: 'headline', tone: 'brand' } }),
};

const toolbox: Input = {
  id: 'toolbox',
  name: 'Toolbox',
  description: 'Sturdy and direct. Heavy letters and workshop yellow, for hardware, tools, cycles and auto parts.',
  palettes: [
    { id: 'workshop', name: 'Workshop', accent: '#f2b705', colors: colours('#f7f7f5', '#e8e8e3', '#1a1c1e', '#55585c', '#c9c9c1', '#23272b') },
    { id: 'garage', name: 'Garage', theme: 'dark', accent: '#ff8a1f', colors: colours('#191b1e', '#282b30', '#f3f4f5', '#adb2b9', '#444951', '#f2c230') },
    { id: 'marine', name: 'Marine', accent: '#0d4a7c', colors: colours('#f3f6f8', '#e0e7ec', '#11202b', '#4c5d69', '#bccad4', '#f0a51e') },
  ],
  look: {
    heading_font: 'archivo',
    corners: 'square',
    character: { body_font: 'work', heading_weight: 'black', heading_case: 'capitals', heading_spacing: 'normal', buttons: 'square', cards: 'boxed', lines: 'thick', space: 'compact', width: 'wide', header: 'search', footer: 'columns', product: 'left' },
  },
  home: {
    hero: { layout: 'side-left', title: 'Built for people who fix things', text: 'Say which jobs your products are for.', button_text: 'Find your part' },
    sections: [
      make('collections', { layout: 'pills', title: 'What are you working on?' }),
      make('collection', { limit: 8 }),
      make('banner', { layout: 'strip', tone: 'brand', wide: true, title: 'Not sure what fits?', text: 'Send us a photo of the old one.', button_text: 'Ask us', button_url: '/pages/contact-us' }),
      make('steps', { layout: 'cards', title: 'Three things to check first', items: [{ title: 'Size', text: 'Say what to measure, and where.' }, { title: 'Model', text: 'Say where shoppers find the model number.' }, { title: 'Material', text: 'Say which material is right for which job.' }] }),
      make('collection', { layout: 'list', limit: 6 }),
      make('questions', { layout: 'lines', title: 'Before you order', items: QUESTIONS }),
    ],
  },
  templates: { collection: [parts.intro, parts.list, make('banner', { layout: 'strip', tone: 'soft', title: 'Cannot find it?', text: 'Tell us what you need, and we look for it.', button_text: 'Ask us', button_url: '/pages/contact-us' })] },
  pages: pages({ about: { story: 'panel', text: 'columns', points: 'cards', tone: 'none' }, contact: 'columns', offer: { banner: 'side-left', tone: 'brand' } }),
};

const pantry: Input = {
  id: 'pantry',
  name: 'Pantry',
  description: 'Quick to shop. Small photos, clear prices and fresh green, for groceries, staples and everyday refills.',
  palettes: [
    { id: 'basil', name: 'Basil', accent: '#1b7a3d', colors: colours('#ffffff', '#eff6ee', '#14261a', '#52655a', '#d6e4d6', '#ffcf3f') },
    { id: 'tomato', name: 'Tomato', accent: '#cf2f24', colors: colours('#ffffff', '#fbf0ec', '#2b1714', '#6b534e', '#ecd8d1', '#2d7d46') },
    { id: 'brinjal', name: 'Brinjal', accent: '#5b2a86', colors: colours('#ffffff', '#f4effa', '#21132f', '#5f5270', '#ded3ea', '#f6b93b') },
  ],
  look: {
    heading_font: 'manrope',
    corners: 'soft',
    character: { body_font: 'manrope', heading_weight: 'bold', heading_size: 'small', cards: 'boxed', space: 'compact', width: 'wide', header: 'search', product: 'left' },
  },
  home: {
    hero: { layout: 'card', title: 'The weekly shop, done in minutes', text: 'Say what you deliver, and where.', button_text: 'Start shopping' },
    sections: [
      make('collections', { layout: 'circles', per_row: 6, title: 'Shop by shelf' }),
      make('collection', { limit: 10, per_row: 5 }),
      make('free', {
        gap: 'small',
        columns: [
          column(words('Running low?', 'Order what you bought last time from your account.', go('Open your account', '/account')), { tone: 'brand' }),
          column(words('Cooking for many?', 'Write to us for larger packs.', go('Write to us', '/pages/contact-us')), { tone: 'second' }),
        ],
      }),
      make('collection', { limit: 10, per_row: 5 }),
      make('points', { layout: 'strip', tone: 'soft', wide: true, items: [icon('leaf', 'Picked with care', ''), icon('package', 'Packed the same way we would want it', ''), icon('message', 'A person answers', '')] }),
    ],
  },
  templates: { cart: [parts.cart, make('collection', { layout: 'row', title: 'Did you forget anything?', limit: 10 })] },
  pages: pages({ about: { story: 'side', text: 'card', points: 'cards', tone: 'soft' }, contact: 'card', offer: { banner: 'card', tone: 'none' } }),
};

const clinic: Input = {
  id: 'clinic',
  name: 'Clinic',
  description: 'Calm and easy to trust. Plain words, open space and soft blue, for health, hygiene, eyewear and care at home.',
  palettes: [
    { id: 'sky', name: 'Sky', accent: '#0a6e8a', colors: colours('#ffffff', '#ebf5f8', '#10282f', '#4c646c', '#cfe1e7', '#ffb59e') },
    { id: 'mint', name: 'Mint', accent: '#0b6b56', colors: colours('#fbfefd', '#e3f3ee', '#112b25', '#4b655e', '#c5dfd7', '#f4c95d') },
    { id: 'iris', name: 'Iris', accent: '#4a4fb5', colors: colours('#ffffff', '#eff0fb', '#1a1c3a', '#575a7a', '#d5d7ef', '#8fd3c4') },
  ],
  look: {
    heading_font: 'manrope',
    corners: 'round',
    character: { body_font: 'manrope', heading_weight: 'semibold', buttons: 'pill', cards: 'raised', header: 'search', product: 'thumbs' },
  },
  home: {
    hero: { layout: 'side', title: 'Care that is easy to understand', text: 'Say who your products help, in one plain sentence.', button_text: 'See all products' },
    sections: [
      make('points', { layout: 'icons', items: [icon('shield', 'What is in it', 'List every ingredient or material on the product page.'), icon('message', 'Ask before you buy', 'Say who answers, and when.'), icon('package', 'Packed without fuss', 'Say how your parcels look from the outside.')] }),
      make('collections', { layout: 'tiles', title: 'What do you need help with?' }),
      make('collection', { limit: 8 }),
      make('steps', { layout: 'list', tone: 'soft', wide: true, title: 'How to choose', items: [{ title: 'Start with what you need', text: 'Name the most common reason people come to you.' }, { title: 'Read the label', text: 'Say what to look for, and what to avoid.' }, { title: 'Ask if you are not sure', text: 'Our products do not replace the advice of a doctor.' }] }),
      make('questions', { layout: 'cards', title: 'Common questions', items: QUESTIONS }),
    ],
  },
  templates: { product: [parts.product, make('text', { layout: 'card', tone: 'soft', title: 'Please read this first', text: 'Say how to use it, and who should ask a doctor before they do.' }), parts.reviews, parts.related] },
  pages: pages({ about: { story: 'side', text: 'plain', points: 'icons', tone: 'soft' }, contact: 'card', offer: { banner: 'side', tone: 'soft' } }),
};

export const QUIET = [linen, north, mono];
export const PRACTICAL = [toolbox, pantry, clinic];
