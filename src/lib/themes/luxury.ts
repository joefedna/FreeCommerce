import { block, make } from '../layouts';
import { type Input, QUESTIONS, colours, go, icon, pages, parts, two, words } from './parts';

const noir: Input = {
  id: 'noir',
  name: 'Noir',
  description: 'After dark. High-contrast letters and low light, for watches, leather, eyewear and whisky glasses.',
  palettes: [
    { id: 'brass', name: 'Brass', theme: 'dark', accent: '#d2a656', colors: colours('#0e0f11', '#1b1d20', '#f4f1ea', '#a8a7a2', '#33363a', '#5a2320') },
    { id: 'steel', name: 'Steel', theme: 'dark', accent: '#c9d3dc', colors: colours('#14181d', '#20262d', '#eff3f6', '#a2adb7', '#394550', '#7d2b2b') },
    { id: 'ivory', name: 'Ivory', accent: '#17171a', colors: colours('#f6f5f1', '#e8e6df', '#17171a', '#5b5a57', '#cfccc2', '#9a7434') },
  ],
  look: {
    heading_font: 'classic',
    corners: 'square',
    character: { body_font: 'manrope', heading_weight: 'normal', heading_size: 'large', heading_spacing: 'normal', buttons: 'square', photos: 'square', cards: 'overlay', width: 'wide', header: 'inline', footer: 'large', product: 'stack', details: 'folded' },
  },
  home: {
    hero: { layout: 'center', wide: true, title: 'Some things look better in low light', text: '', button_text: 'Enter' },
    sections: [
      make('collection', { layout: 'spotlight', limit: 5 }),
      make('story', { layout: 'cover', wide: true, title: 'Look closely', text: 'Pick one detail of your work, and explain why it is there.' }),
      make('collections', { layout: 'overlay', per_row: 3 }),
      make('text', { layout: 'columns', title: 'Material', text: 'Say what it is made of, where that comes from, and how it ages.' }),
      make('collection', { layout: 'row', limit: 8 }),
      make('quotes', { layout: 'big', tone: 'soft', wide: true, from: 'reviews' }),
    ],
  },
  templates: { product: [parts.product, make('story', { layout: 'cover', wide: true, title: 'The detail', text: 'Describe the part that people notice last.' }), parts.reviews, parts.related] },
  pages: pages({ about: { story: 'cover', text: 'columns', points: 'columns', tone: 'none' }, contact: 'photo', offer: { banner: 'center', tone: 'none' } }),
};

const solitaire: Input = {
  id: 'solitaire',
  name: 'Solitaire',
  description: 'One stone, well set. Pale rooms, thin lines and small groups of products, for fine jewellery and rings.',
  palettes: [
    { id: 'pearl', name: 'Pearl', accent: '#5a4660', colors: colours('#faf8fa', '#eeeaef', '#2a2230', '#665b6c', '#dad2dd', '#c9a86a') },
    { id: 'champagne', name: 'Champagne', accent: '#7a5a2b', colors: colours('#fbf7ef', '#f1e8d8', '#2f2616', '#6b5d45', '#dfd0b4', '#a9bfc4') },
    { id: 'sapphire', name: 'Sapphire', theme: 'dark', accent: '#d8dff5', colors: colours('#101a38', '#1b284c', '#f0f3fc', '#a9b4d4', '#34436e', '#c6a15b') },
  ],
  look: {
    heading_font: 'cormorant',
    corners: 'soft',
    character: { body_font: 'instrument', heading_weight: 'medium', heading_size: 'large', heading_spacing: 'normal', buttons: 'line', photos: 'square', cards: 'center', space: 'airy', width: 'narrow', header: 'center', footer: 'center', product: 'thumbs', details: 'folded' },
  },
  home: {
    hero: { layout: 'arch', title: 'For the yes, and every year after', text: 'Say what you set, and in which metals.', button_text: 'See the rings' },
    sections: [
      make('collections', { layout: 'circles', per_row: 4 }),
      make('collection', { limit: 3, per_row: 3 }),
      two(words('Made for one hand', 'Say what can be changed: the size, the stone, the metal or the words inside.', go('Talk to us', '/pages/contact-us')), [block('image')]),
      make('steps', { layout: 'row', tone: 'soft', wide: true, title: 'How to find the size', items: [{ title: 'Measure a ring', text: 'Lay one that fits on a ruler, and note the width inside.' }, { title: 'Compare', text: 'Say where your size chart is.' }, { title: 'Ask', text: 'If it is between two sizes, write to us.' }] }),
      make('collection', { limit: 6, per_row: 3 }),
      make('questions', { layout: 'lines', title: 'Before you choose', items: QUESTIONS }),
    ],
  },
  templates: { product: [parts.product, make('points', { layout: 'columns', tone: 'soft', items: [icon('award', 'Certificate', 'Say which papers come with it.'), icon('sparkles', 'Care', 'Say how to clean it.'), icon('gift', 'Box', 'Say what it arrives in.')] }), parts.reviews, parts.related] },
  pages: pages({ about: { story: 'arch', text: 'statement', points: 'columns', tone: 'none' }, contact: 'card', offer: { banner: 'arch', tone: 'soft' } }),
};

const maison: Input = {
  id: 'maison',
  name: 'Maison',
  description: 'A fashion magazine. Very large photos, sharp serifs and wide margins, for designer wear and edits.',
  palettes: [
    { id: 'page', name: 'Page', accent: '#111111', colors: colours('#ffffff', '#f3f2f0', '#111111', '#61605d', '#dddbd6', '#b3202a') },
    { id: 'rouge', name: 'Rouge', accent: '#9c1322', colors: colours('#fbf4f3', '#f2e2e0', '#2b0f12', '#6f4c4d', '#e0c6c4', '#1c1c1c') },
    { id: 'cinder', name: 'Cinder', theme: 'dark', accent: '#f3efe8', colors: colours('#232022', '#322e31', '#f3efe8', '#b9b1b3', '#4d474b', '#a83a45') },
  ],
  look: {
    heading_font: 'classic',
    corners: 'square',
    character: { body_font: 'instrument', heading_weight: 'normal', heading_size: 'huge', heading_spacing: 'tight', buttons: 'line', photos: 'tall', cards: 'plain', space: 'airy', width: 'wide', header: 'center', footer: 'large', product: 'stack', details: 'folded' },
  },
  home: {
    hero: { layout: 'tall', wide: true, title: 'The new silhouette', text: '', button_text: 'View the edit' },
    sections: [
      make('collection', { layout: 'uneven', limit: 6 }),
      make('photos', { layout: 'pair', wide: true }),
      make('text', { layout: 'columns', title: 'From the editor', text: 'Write three or four sentences about the season: what you looked at, what you cut, and what you kept.' }),
      make('collection', { layout: 'side', limit: 4 }),
      make('story', { layout: 'wide', title: 'On the body', text: 'Say how your clothes are cut, and for whom.' }),
      make('collections', { layout: 'names' }),
    ],
  },
  pages: pages({ about: { story: 'wide', text: 'columns', points: 'big', tone: 'none' }, contact: 'columns', offer: { banner: 'tall', tone: 'none' } }),
};

const oud: Input = {
  id: 'oud',
  name: 'Oud',
  description: 'Smoke and amber. Gold double lines on dark resin colours, for attar, perfume, incense and dates.',
  palettes: [
    { id: 'amber', name: 'Amber', theme: 'dark', accent: '#e0a04a', colors: colours('#21130c', '#332016', '#f8ead6', '#c4a68c', '#553a29', '#7a2a1c') },
    { id: 'musk', name: 'Musk', accent: '#6a3b22', colors: colours('#f3eae2', '#e5d5c8', '#2c1a12', '#67503f', '#cdb5a2', '#94762f') },
    { id: 'midnight-rose', name: 'Midnight rose', theme: 'dark', accent: '#eab8b4', colors: colours('#23121c', '#35202c', '#f9e9ec', '#c6a4b0', '#573645', '#9b6a2a') },
  ],
  look: {
    heading_font: 'cormorant',
    corners: 'square',
    character: { body_font: 'karla', heading_weight: 'semibold', heading_size: 'large', heading_spacing: 'wide', heading_case: 'capitals', buttons: 'line', photos: 'portrait', cards: 'line', edge: 'double', header: 'center', footer: 'center', product: 'left', details: 'folded' },
  },
  home: {
    hero: { layout: 'frame', title: 'It stays after you leave', text: 'Say what you distil, and from what.', button_text: 'Find your scent' },
    sections: [
      make('steps', { layout: 'row', title: 'How a scent opens', items: [{ title: 'First', text: 'What you notice in the first minutes.' }, { title: 'Then', text: 'What comes through after an hour.' }, { title: 'Last', text: 'What is still there in the evening.' }] }),
      make('collection', { limit: 4 }),
      make('text', { layout: 'quote', tone: 'soft', wide: true, text: 'Describe one scent the way you would describe a place.' }),
      make('collections', { layout: 'arches', title: 'By mood' }),
      make('story', { layout: 'panel', title: 'Wood, water and time', text: 'Tell shoppers how it is made, and how long it rests.' }),
      make('questions', { layout: 'side', title: 'Questions', items: QUESTIONS }),
    ],
  },
  pages: pages({ about: { story: 'panel', text: 'quote', points: 'columns', tone: 'soft' }, contact: 'photo', offer: { banner: 'frame', tone: 'none' } }),
};

const matinee: Input = {
  id: 'matinee',
  name: 'Matinee',
  description: 'The seventies. Fat soft letters and sun-faded stripes of colour, for records, posters, bags and retro clothes.',
  palettes: [
    { id: 'sunset', name: 'Sunset', accent: '#c4441c', colors: colours('#fbe9c6', '#f5d79b', '#3a1a10', '#6f452c', '#e0b566', '#1f6f6b') },
    { id: 'lounge', name: 'Lounge', accent: '#1f6157', colors: colours('#f1ecd2', '#e2dab0', '#25281a', '#57583a', '#c6bc85', '#d9762b') },
    { id: 'disco', name: 'Disco', theme: 'dark', accent: '#ff9a4d', colors: colours('#33152b', '#48213d', '#ffeed6', '#d5adb8', '#6c395c', '#e8c03a') },
  ],
  look: {
    heading_font: 'fraunces',
    corners: 'round',
    character: { body_font: 'karla', heading_weight: 'black', heading_size: 'huge', buttons: 'pill', photos: 'square', cards: 'plain', header: 'brand', footer: 'brand', product: 'thumbs' },
  },
  home: {
    hero: { layout: 'halves-left', wide: true, title: 'Turn it up, slow it down', text: 'Say what you collect, make or play.', button_text: 'Dig in' },
    sections: [
      make('collection', { limit: 8 }),
      make('ticker', { layout: 'outline', wide: true, items: [{ text: 'Side A' }, { text: 'Side B' }, { text: 'Once more' }] }),
      make('story', { layout: 'side', tone: 'second', wide: true, title: 'We never threw anything away', text: 'Tell shoppers how the collection began.' }),
      make('collections', { layout: 'mosaic', title: 'Pick a mood' }),
      make('quotes', { layout: 'row', title: 'Fan mail', from: 'reviews' }),
      make('photos', { layout: 'grid', per_row: 3 }),
    ],
  },
  pages: pages({ about: { story: 'side', text: 'statement', points: 'big', tone: 'second' }, contact: 'photo', offer: { banner: 'halves-left', tone: 'brand' } }),
};

const roastery: Input = {
  id: 'roastery',
  name: 'Roastery',
  description: 'Behind the counter. Bookish letters, kraft and dark roast, for coffee, chocolate, bakes and small-batch sauces.',
  palettes: [
    { id: 'kraft', name: 'Kraft', accent: '#5a2d18', colors: colours('#efe3d0', '#e2d0b5', '#2b180e', '#634a38', '#c4a985', '#23645c') },
    { id: 'milk', name: 'With milk', accent: '#8a4a1f', colors: colours('#fbf6ef', '#f1e6d8', '#2f1d12', '#6b5342', '#dec9b0', '#3f5f7a') },
    { id: 'black', name: 'Black', theme: 'dark', accent: '#e2a76a', colors: colours('#1b1310', '#2b201b', '#f7ebdf', '#bda594', '#4a3830', '#2f7a6f') },
  ],
  look: {
    heading_font: 'caslon',
    corners: 'soft',
    character: { body_font: 'work', heading_weight: 'bold', heading_spacing: 'tight', buttons: 'same', photos: 'portrait', cards: 'boxed', header: 'inline', footer: 'columns', product: 'left' },
  },
  home: {
    hero: { layout: 'card', wide: true, title: 'Fresh from this week’s roast', text: 'Say what is in the hopper, and when you roast.', button_text: 'Order a bag' },
    sections: [
      make('collection', { limit: 4 }),
      make('steps', { layout: 'cards', tone: 'soft', wide: true, title: 'How do you make yours?', items: [{ title: 'Filter', text: 'Say how coarse, how hot and how long.' }, { title: 'Moka pot', text: 'Say what to watch for.' }, { title: 'With milk', text: 'Say which of yours stands up to it.' }] }),
      two([block('image')], words('Who grows it', 'Name the estate, the height and the people, if you know them.', go('Our story', '/pages/our-story'))),
      make('collection', { layout: 'list', limit: 6 }),
      make('quotes', { layout: 'cards', title: 'From the regulars', from: 'reviews' }),
      make('questions', { layout: 'open', title: 'At the counter', items: QUESTIONS }),
    ],
  },
  templates: { product: [parts.product, make('text', { layout: 'ruled', title: 'In the cup', text: 'Say what it tastes of, in words that people use at home.' }), parts.reviews, parts.related] },
  pages: pages({ about: { story: 'overlap', text: 'columns', points: 'side', tone: 'soft' }, contact: 'columns', offer: { banner: 'card', tone: 'none' } }),
};

export const LUXURY = [noir, solitaire, maison, oud];
export const VINTAGE = [matinee, roastery];
