import { block, column, make } from '../layouts';
import { type Input, POINTS, QUESTIONS, colours, go, icon, pages, parts, ticker, tiles, words } from './parts';

const slab: Input = {
  id: 'slab',
  name: 'Slab',
  description: 'Raw and boxed in. Heavy black lines around everything, for zines, streetwear, skate and art prints.',
  palettes: [
    { id: 'cement', name: 'Cement', accent: '#ff4b14', colors: colours('#dcdcd6', '#cbcbc3', '#0c0c0c', '#454541', '#0c0c0c', '#c8f135') },
    { id: 'acid', name: 'Acid', accent: '#0c0c0c', colors: colours('#d7f55a', '#e6fa94', '#0c0c0c', '#434b16', '#0c0c0c', '#ff7ac6') },
    { id: 'tarmac', name: 'Tarmac', theme: 'dark', accent: '#c8f135', colors: colours('#151515', '#262626', '#f5f5f0', '#b1b1aa', '#f5f5f0', '#ff4b14') },
  ],
  look: {
    heading_font: 'archivo',
    corners: 'square',
    character: { body_font: 'archivo', heading_weight: 'black', heading_size: 'huge', buttons: 'raised', photos: 'square', cards: 'boxed', lines: 'thick', space: 'compact', width: 'wide', header: 'inline', footer: 'large', product: 'pairs' },
  },
  home: {
    hero: { layout: 'boxed', wide: true, title: 'No polish. Just product.', text: 'Say it in ten words or fewer.', button_text: 'Get in' },
    sections: [
      make('collection', { limit: 6, per_row: 3 }),
      ticker(['Limited hands', 'Unlimited opinions'], { layout: 'large', tone: 'brand' }),
      make('collections', { layout: 'pills' }),
      make('points', { layout: 'big', items: [{ title: 'We make it.', text: 'Say where.', icon: '' }, { title: 'You wreck it.', text: 'Say what it can take.', icon: '' }, { title: 'We fix it.', text: 'Say whether you repair, and how.', icon: '' }] }),
      make('photos', { layout: 'mosaic' }),
      make('banner', { layout: 'headline', tone: 'second', wide: true, title: 'Make something with us', button_text: 'Pitch it', button_url: '/pages/contact-us' }),
    ],
  },
  pages: pages({ about: { story: 'panel', text: 'statement', points: 'big', tone: 'second' }, contact: 'card', offer: { banner: 'boxed', tone: 'second' } }),
};

const neon: Input = {
  id: 'neon',
  name: 'Neon',
  description: 'Lights off, screens on. Wide letters and electric colour on black, for gaming, audio, lights and gadgets.',
  palettes: [
    { id: 'violet', name: 'Violet', theme: 'dark', accent: '#a86bff', colors: colours('#0b0a14', '#191728', '#f3f0ff', '#aaa4c6', '#322e4c', '#18e0c8') },
    { id: 'plasma', name: 'Plasma', theme: 'dark', accent: '#ff4d8d', colors: colours('#100a12', '#211624', '#fff0f6', '#bda5b4', '#402c43', '#3fa9ff') },
    { id: 'terminal', name: 'Terminal', theme: 'dark', accent: '#4dff9a', colors: colours('#07110c', '#122019', '#e9fff2', '#96b5a4', '#263d31', '#ffd23f') },
  ],
  look: {
    heading_font: 'syne',
    corners: 'soft',
    character: { body_font: 'manrope', heading_weight: 'black', heading_size: 'large', buttons: 'same', photos: 'square', cards: 'raised', width: 'wide', header: 'search', footer: 'columns', product: 'thumbs' },
  },
  home: {
    hero: { layout: 'tall', wide: true, title: 'Set up. Switch on.', text: 'Say what your gear is for.', button_text: 'Build your setup' },
    sections: [
      make('collections', { layout: 'overlay', per_row: 4 }),
      make('collection', { limit: 8 }),
      make('free', {
        gap: 'small',
        columns: [
          column([block('tile', { title: 'For the desk', button_text: 'Explore', shape: 'square' })]),
          column([block('tile', { title: 'For the ears', button_text: 'Explore', shape: 'square' })]),
          column(words('Not sure it works with yours?', 'Tell us what you have, and we check.', go('Ask us', '/pages/contact-us')), { tone: 'brand' }),
        ],
      }),
      make('collection', { layout: 'spotlight', limit: 5 }),
      ticker(['Play', 'Stream', 'Record', 'Repeat'], { layout: 'outline' }),
      make('questions', { layout: 'cards', title: 'Quick answers', items: QUESTIONS }),
    ],
  },
  templates: { product: [parts.product, make('points', { layout: 'strip', tone: 'soft', items: [icon('check', 'What is in the box', ''), icon('shield', 'What the warranty covers', ''), icon('message', 'Help with setting up', '')] }), parts.reviews, parts.related] },
  pages: pages({ about: { story: 'cover', text: 'statement', points: 'cards', tone: 'brand' }, contact: 'columns', offer: { banner: 'tall', tone: 'none' } }),
};

const pulse: Input = {
  id: 'pulse',
  name: 'Pulse',
  description: 'Fast. Tall capitals and one sharp colour, for sportswear, gym gear, supplements and cycling.',
  palettes: [
    { id: 'volt', name: 'Volt', theme: 'dark', accent: '#d9ff2f', colors: colours('#101418', '#1e252b', '#f4f8fa', '#a4b1ba', '#36424b', '#ff5a36') },
    { id: 'track', name: 'Track', accent: '#e0321c', colors: colours('#ffffff', '#f1f3f5', '#11161b', '#566069', '#d5dbe0', '#12283f') },
    { id: 'pool', name: 'Pool', accent: '#0057d1', colors: colours('#f1f9ff', '#d8eeff', '#06213b', '#41607d', '#afd6f4', '#ffdd1f') },
  ],
  look: {
    heading_font: 'anton',
    corners: 'soft',
    character: { body_font: 'figtree', heading_weight: 'normal', heading_size: 'huge', heading_case: 'capitals', heading_spacing: 'normal', buttons: 'pill', photos: 'portrait', cards: 'plain', space: 'normal', width: 'wide', header: 'inline', footer: 'large', product: 'left' },
  },
  home: {
    hero: { layout: 'photo', wide: true, title: 'One more round', text: 'Say which sport you are for.', button_text: 'Gear up' },
    sections: [
      make('collections', { layout: 'row' }),
      make('collection', { limit: 8 }),
      make('story', { layout: 'cover', wide: true, title: 'Tested on Monday mornings', text: 'Say who tries your products, and how.' }),
      tiles([['Train', 'Shop'], ['Recover', 'Shop']], {}, { shape: 'wide' }),
      make('collection', { layout: 'row', limit: 10 }),
      make('points', { layout: 'icons', tone: 'soft', wide: true, items: [icon('flame', 'Made to move', 'Say what makes it comfortable.'), icon('droplet', 'Made to sweat in', 'Say how it dries.'), icon('refresh', 'Made to wash', 'Say how often it can be washed.')] }),
    ],
  },
  pages: pages({ about: { story: 'cover', text: 'statement', points: 'big', tone: 'brand' }, contact: 'photo', offer: { banner: 'photo', tone: 'none' } }),
};

const pop: Input = {
  id: 'pop',
  name: 'Pop',
  description: 'Fizzy. Big rounded blocks of clear colour, for drinks, snacks, socks, stickers and phone cases.',
  palettes: [
    { id: 'cherry', name: 'Cherry', accent: '#e01e4f', colors: colours('#fff0ea', '#ffd9cc', '#3b0d1b', '#7b4550', '#ffb8a3', '#3fc1f0') },
    { id: 'lime', name: 'Lime', accent: '#16683c', colors: colours('#ecfbc9', '#d9f59a', '#142b14', '#41603a', '#b8e066', '#ff8fb8') },
    { id: 'grape', name: 'Grape', accent: '#5a2be0', colors: colours('#f0ebff', '#ded4ff', '#1d0f45', '#574a80', '#c1b0fa', '#ffd43a') },
  ],
  look: {
    heading_font: 'bold',
    corners: 'round',
    character: { body_font: 'figtree', heading_weight: 'black', heading_size: 'huge', buttons: 'raised', photos: 'portrait', cards: 'overlay', width: 'wide', header: 'brand', footer: 'brand', product: 'pairs' },
  },
  home: {
    hero: { layout: 'card', wide: true, title: 'Open. Fizz. Smile.', text: 'Say what is inside, and what is not.', button_text: 'Pick a flavour' },
    sections: [
      make('collection', { limit: 4 }),
      make('points', { layout: 'big', tone: 'second', wide: true, items: [{ title: 'Try one', text: 'Say which one to start with.', icon: '' }, { title: 'Mix six', text: 'Say how a mixed box works.', icon: '' }, { title: 'Share it', text: 'Or do not. We will not tell.', icon: '' }] }),
      make('collections', { layout: 'wide', per_row: 2 }),
      make('free', {
        gap: 'small',
        phone: 'pairs',
        columns: [
          column([block('image')]),
          column(words('Loud outside', 'Say who draws your packs.'), { tone: 'brand', center: true }),
          column([block('image')]),
          column(words('Simple inside', 'Say what you make it from.'), { tone: 'second', center: true }),
        ],
      }),
      make('quotes', { layout: 'wall', title: 'You said it', from: 'reviews' }),
      make('questions', { layout: 'cards', title: 'Quick ones', items: QUESTIONS }),
    ],
  },
  pages: pages({ about: { story: 'offset', text: 'card', points: 'cards', tone: 'brand' }, contact: 'card', offer: { banner: 'card', tone: 'second' } }),
};

const crayon: Input = {
  id: 'crayon',
  name: 'Crayon',
  description: 'Drawn outside the lines. Primary colours and chunky shapes, for toys, school things, art kits and games.',
  palettes: [
    { id: 'primary', name: 'Primary', accent: '#1c55d8', colors: colours('#fffdf3', '#fff2bd', '#182040', '#535b7c', '#f2dc7c', '#ff5a3c') },
    { id: 'chalk', name: 'Chalkboard', theme: 'dark', accent: '#ffd84d', colors: colours('#1d3a32', '#294c42', '#fbfff4', '#b4cdc1', '#446c5f', '#ff8d7a') },
    { id: 'playground', name: 'Playground', accent: '#d5331f', colors: colours('#effaff', '#cfeefe', '#0f2b40', '#466074', '#a2daf4', '#23a35c') },
  ],
  look: {
    heading_font: 'baloo',
    corners: 'round',
    character: { body_font: 'nunito', heading_weight: 'black', heading_size: 'huge', buttons: 'raised', photos: 'square', cards: 'boxed', lines: 'thick', edge: 'zigzag', header: 'brand', footer: 'brand', product: 'thumbs' },
  },
  home: {
    hero: { layout: 'mosaic', title: 'What shall we make today?', text: 'Say which ages your things are for.', button_text: 'Let’s play' },
    sections: [
      make('collections', { layout: 'circles', title: 'How old are you?' }),
      make('collection', { limit: 8 }),
      ticker(['Cut', 'Glue', 'Paint', 'Oops', 'Again'], { layout: 'large', tone: 'second' }),
      make('steps', { layout: 'cards', title: 'A rainy afternoon, sorted', items: [{ title: 'Clear the table', text: 'Say how much room it takes.' }, { title: 'Open the box', text: 'Say what is in it, and what is not.' }, { title: 'Make a mess', text: 'Say how it washes off.' }] }),
      make('points', { layout: 'icons', tone: 'soft', wide: true, title: 'For the grown-ups', items: [icon('shield', 'What it is made of', 'Say it plainly.'), icon('heart', 'From which age', 'Say it on every product.'), icon('message', 'Ask us', 'We have children too, or were some once.')] }),
    ],
  },
  pages: pages({ about: { story: 'panel', text: 'card', points: 'icons', tone: 'second' }, contact: 'card', offer: { banner: 'mosaic', tone: 'none' } }),
};

const nimbus: Input = {
  id: 'nimbus',
  name: 'Nimbus',
  description: 'As soft as a blanket. Powder colours and round corners, for babies, new parents and sleep.',
  palettes: [
    { id: 'cloud', name: 'Cloud', accent: '#4a6a9c', colors: colours('#f7faff', '#e5eefb', '#22304a', '#56657f', '#cbdaf0', '#ffd6c9') },
    { id: 'peach', name: 'Peach', accent: '#a8543c', colors: colours('#fff8f4', '#ffe9df', '#402820', '#7a594d', '#f6d0c0', '#bcd9cf') },
    { id: 'sage', name: 'Sage', accent: '#46694f', colors: colours('#f7faf5', '#e5eee0', '#26332a', '#586a5c', '#cbdac5', '#f6d5a5') },
  ],
  look: {
    heading_font: 'nunito',
    corners: 'round',
    character: { body_font: 'nunito', heading_weight: 'semibold', heading_size: 'normal', buttons: 'pill', photos: 'square', cards: 'raised', space: 'airy', header: 'center', footer: 'center', product: 'thumbs', details: 'open' },
  },
  home: {
    hero: { layout: 'circle', title: 'For very small people', text: 'Say what you make for the first months.', button_text: 'See everything' },
    sections: [
      make('collections', { layout: 'tiles', per_row: 3, title: 'Sleep, eat, repeat' }),
      make('collection', { limit: 8 }),
      make('story', { layout: 'arch', tone: 'soft', wide: true, title: 'We started when ours was born', text: 'Tell shoppers why you began. Change this title if it is not your story.' }),
      make('points', { layout: 'cards', title: 'What you may want to know', items: [icon('leaf', 'What touches the skin', 'Say which fabrics and dyes you use.'), icon('droplet', 'How it washes', 'Say how hot, and how often.'), icon('gift', 'As a gift', 'Say how you wrap it.')] }),
      make('questions', { layout: 'lines', title: 'Asked at 3 in the morning', items: QUESTIONS }),
    ],
  },
  templates: { product: [parts.product, make('text', { layout: 'card', tone: 'soft', title: 'Safe to use', text: 'Say from which age, and what to watch for.' }), parts.reviews, parts.related] },
  pages: pages({ about: { story: 'arch', text: 'plain', points: 'icons', tone: 'soft' }, contact: 'card', offer: { banner: 'circle', tone: 'soft' } }),
};

const fetch: Input = {
  id: 'fetch',
  name: 'Fetch',
  description: 'Wags its tail. Warm colours, big friendly letters and round buttons, for pet food, leashes, beds and toys.',
  palettes: [
    { id: 'biscuit', name: 'Biscuit', accent: '#0f6e6a', colors: colours('#fdf5e8', '#f8e4c4', '#32230f', '#6c5638', '#e9cb9a', '#f2803a') },
    { id: 'ball', name: 'Tennis ball', accent: '#24508f', colors: colours('#f8fbe3', '#e9f2ae', '#1c2a1c', '#51603f', '#cfdc7e', '#ef6a4c') },
    { id: 'whiskers', name: 'Whiskers', accent: '#7c3f8c', colors: colours('#fbf5fc', '#f0e0f4', '#2e1836', '#684e70', '#dcc2e3', '#f6b32c') },
  ],
  look: {
    heading_font: 'baloo',
    corners: 'round',
    character: { body_font: 'figtree', heading_weight: 'bold', heading_size: 'large', buttons: 'pill', photos: 'square', cards: 'plain', header: 'search', footer: 'brand', product: 'left' },
  },
  home: {
    hero: { layout: 'side', wide: true, title: 'Good things for good animals', text: 'Say which animals you look after.', button_text: 'Sniff around' },
    sections: [
      make('collections', { layout: 'overlay', per_row: 3, title: 'Who are you shopping for?' }),
      make('collection', { limit: 8 }),
      make('points', { layout: 'side', title: 'Approved at home', items: POINTS }),
      make('banner', { layout: 'boxed', tone: 'second', title: 'New to the family?', text: 'Tell us the breed and the age, and we help you with the first list.', button_text: 'Ask us', button_url: '/pages/contact-us' }),
      make('photos', { layout: 'row' }),
      make('quotes', { layout: 'cards', title: 'From their people', from: 'reviews' }),
    ],
  },
  templates: { cart: [parts.cart, make('collection', { layout: 'row', title: 'A treat for the wait', limit: 8 })] },
  pages: pages({ about: { story: 'side', text: 'card', points: 'side', tone: 'soft' }, contact: 'photo', offer: { banner: 'side', tone: 'second' } }),
};

const confetti: Input = {
  id: 'confetti',
  name: 'Confetti',
  description: 'Made for giving. Party colours and scalloped edges, for gifts, cards, balloons, cakes and hampers.',
  palettes: [
    { id: 'party', name: 'Party', accent: '#b01f8c', colors: colours('#fff9fd', '#ffe3f5', '#371030', '#74496b', '#f9c3e6', '#ffc93c') },
    { id: 'lagoon', name: 'Lagoon', accent: '#0c6c82', colors: colours('#f0fcfb', '#cdf3ef', '#0c2d33', '#44636a', '#9fdfd9', '#ff7a5c') },
    { id: 'sherbet', name: 'Sherbet', accent: '#c1400f', colors: colours('#fff8ea', '#ffe8bd', '#3c200a', '#775432', '#f9d18b', '#8a6bf0') },
  ],
  look: {
    heading_font: 'bold',
    corners: 'round',
    character: { body_font: 'nunito', heading_weight: 'bold', heading_size: 'large', buttons: 'pill', photos: 'square', cards: 'center', edge: 'scallop', header: 'center', footer: 'columns', product: 'thumbs' },
  },
  home: {
    hero: { layout: 'duo', title: 'Someone is about to be very happy', text: 'Say which occasions you are for.', button_text: 'Find a gift' },
    sections: [
      make('collections', { layout: 'pills', title: 'What are we celebrating?' }),
      make('collection', { limit: 8 }),
      make('steps', { layout: 'row', tone: 'soft', wide: true, title: 'Easy to send', items: [{ title: 'Choose it', text: 'Pick what they would never buy for themselves.' }, { title: 'Give us the address', text: 'It can go straight to them.' }, { title: 'Take the credit', text: 'We say nothing.' }] }),
      tiles([['For her', 'Look'], ['For him', 'Look'], ['For them', 'Look'], ['For yourself', 'Look']], { phone: 'pairs' }, { shape: 'square' }),
      make('banner', { layout: 'boxed', tone: 'second', title: 'Out of ideas?', text: 'Tell us about the person, and we suggest three things.', button_text: 'Help me choose', button_url: '/pages/contact-us' }),
      make('questions', { layout: 'side', title: 'Good to know', items: QUESTIONS }),
    ],
  },
  pages: pages({ about: { story: 'offset', text: 'card', points: 'cards', tone: 'soft' }, contact: 'card', offer: { banner: 'duo', tone: 'none' } }),
};

export const BOLD = [slab, neon, pulse, pop];
export const PLAYFUL = [crayon, nimbus, fetch, confetti];
