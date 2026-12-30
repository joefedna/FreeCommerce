import { block, column, make } from '../layouts';
import { type Input, POINTS, QUESTIONS, colours, go, icon, pages, parts, ticker, tiles, two, words } from './parts';

const kanjivaram: Input = {
  id: 'kanjivaram',
  name: 'Kanjivaram',
  description: 'Temple silk. Deep contrast colours with a zigzag border and gold, for silk sarees, blouses and wedding wear.',
  palettes: [
    { id: 'arakku', name: 'Arakku', accent: '#7a1022', colors: colours('#fbf3e4', '#f1e1c4', '#3a0e14', '#6f4540', '#dcc199', '#c08a1e') },
    { id: 'mayil', name: 'Mayil', theme: 'dark', accent: '#e3b64f', colors: colours('#07313b', '#0f4450', '#f6eedb', '#a9c5c3', '#25606c', '#a4163f') },
    { id: 'manjal', name: 'Manjal', accent: '#1f5b3a', colors: colours('#fff4d0', '#fbe39c', '#2f2408', '#665325', '#e6c867', '#a3172f') },
  ],
  look: {
    heading_font: 'eczar',
    corners: 'square',
    character: { body_font: 'mukta', heading_weight: 'semibold', heading_size: 'large', heading_spacing: 'normal', buttons: 'square', photos: 'tall', cards: 'center', edge: 'zigzag', header: 'brand', footer: 'brand', product: 'left' },
  },
  home: {
    hero: { layout: 'halves', wide: true, title: 'Silk for the days you remember', text: 'Say where your silk is woven, and by whom.', button_text: 'See the sarees' },
    sections: [
      make('collection', { limit: 8 }),
      make('text', { layout: 'statement', tone: 'brand', wide: true, text: 'Body, border and pallu. Three parts, one saree.' }),
      make('collections', { layout: 'overlay', per_row: 3, title: 'Shop by weave' }),
      make('steps', { layout: 'row', title: 'How to know good silk', items: [{ title: 'Touch', text: 'Say how it should feel in the hand.' }, { title: 'Border', text: 'Say how the border is joined to the body.' }, { title: 'Zari', text: 'Say what your zari is made of.' }] }),
      make('story', { layout: 'overlap', title: 'From our looms', text: 'Tell shoppers how long one saree takes, and who sits at the loom.', image_side: 'right' }),
      make('banner', { layout: 'plain', tone: 'second', wide: true, title: 'Choosing for a wedding?', text: 'Tell us the date and the colours, and we show you what suits.', button_text: 'Write to us', button_url: '/pages/contact-us' }),
    ],
  },
  templates: { product: [parts.product, make('text', { layout: 'ruled', title: 'Caring for silk', text: 'Say how to fold, air and clean it.' }), parts.reviews, parts.related] },
  pages: pages({ about: { story: 'overlap', text: 'ruled', points: 'columns', tone: 'none' }, contact: 'photo', offer: { banner: 'halves', tone: 'brand' } }),
};

const phulkari: Input = {
  id: 'phulkari',
  name: 'Phulkari',
  description: 'Flower work. Bright threads on strong cloth with stitched edges, for suits, dupattas, juttis and folk crafts.',
  palettes: [
    { id: 'vari', name: 'Vari', accent: '#c2185b', colors: colours('#fff8ee', '#ffe9cc', '#3b1226', '#77475a', '#f2cda0', '#f08a00') },
    { id: 'khet', name: 'Khet', accent: '#1d6b34', colors: colours('#fcfbe8', '#f1f0c4', '#1e2d12', '#53613f', '#dbd98f', '#e2471d') },
    { id: 'raat', name: 'Raat', theme: 'dark', accent: '#ffb11f', colors: colours('#2a1033', '#3c1b48', '#ffeef6', '#cdaed3', '#5c3569', '#e8327c') },
  ],
  look: {
    heading_font: 'mukta',
    corners: 'soft',
    character: { body_font: 'mukta', heading_weight: 'bold', heading_size: 'large', buttons: 'same', photos: 'portrait', cards: 'line', edge: 'stitch', header: 'center', footer: 'columns', product: 'pairs' },
  },
  home: {
    hero: { layout: 'mosaic', title: 'Every stitch a flower', text: 'Say what you make, and where the work is done.', button_text: 'Shop the colours' },
    sections: [
      make('collections', { layout: 'circles', title: 'Pick a favourite' }),
      make('collection', { limit: 8 }),
      ticker(['Suits', 'Dupattas', 'Juttis', 'Bags', 'Gifts'], { layout: 'large', tone: 'second' }),
      make('story', { layout: 'panel', title: 'Counted by hand, from the back', text: 'Tell shoppers how the embroidery is done, and who does it.' }),
      make('photos', { layout: 'masonry' }),
      make('points', { layout: 'cards', title: 'Why people come back', items: POINTS }),
    ],
  },
  pages: pages({ about: { story: 'panel', text: 'card', points: 'cards', tone: 'second' }, contact: 'card', offer: { banner: 'mosaic', tone: 'none' } }),
};

const backwater: Input = {
  id: 'backwater',
  name: 'Backwater',
  description: 'Kerala. Cream cotton with a gold line, coconut green and still water, for kasavu, spices, oils and brass.',
  palettes: [
    { id: 'kasavu', name: 'Kasavu', accent: '#1c5a3c', colors: colours('#fdfaf0', '#f4edd6', '#1d2a1f', '#56634f', '#dccb95', '#b98a1d') },
    { id: 'kayal', name: 'Kayal', accent: '#12506b', colors: colours('#eff6f4', '#dbeae6', '#0f2a33', '#47626a', '#b2ccc6', '#c99a2e') },
    { id: 'onam', name: 'Onam', accent: '#b8420c', colors: colours('#fff9e8', '#feedbd', '#33200b', '#6d5530', '#eed286', '#2c6e3f') },
  ],
  look: {
    heading_font: 'rozha',
    corners: 'square',
    character: { body_font: 'work', heading_weight: 'normal', heading_spacing: 'normal', buttons: 'square', photos: 'portrait', cards: 'plain', edge: 'double', header: 'inline', footer: 'center', product: 'left', details: 'folded' },
  },
  home: {
    hero: { layout: 'side', title: 'From a green and quiet place', text: 'Say what you bring from there.', button_text: 'Shop all products' },
    sections: [
      make('text', { layout: 'ruled', title: 'Good things take a season', text: 'Tell shoppers when your products are grown, pressed or woven.' }),
      make('collections', { layout: 'mosaic', title: 'From the coast to the hills' }),
      make('collection', { limit: 8 }),
      two([block('image')], words('Grown under the shade of taller trees', 'Say where your ingredients or materials come from, down to the village if you can.', go('Our story', '/pages/our-story')), { tone: 'soft', wide: true }),
      make('collection', { layout: 'side', limit: 4 }),
      make('quotes', { layout: 'side', title: 'What people write to us', from: 'reviews' }),
    ],
  },
  pages: pages({ about: { story: 'stack', text: 'ruled', points: 'icons', tone: 'soft' }, contact: 'columns', offer: { banner: 'side', tone: 'soft' } }),
};

const bandhani: Input = {
  id: 'bandhani',
  name: 'Bandhani',
  description: 'Tied and dyed. Round shapes, hot reds and yellows, for dupattas, ghagras, bangles and festive clothes.',
  palettes: [
    { id: 'gulal', name: 'Gulal', accent: '#c4122f', colors: colours('#fff6e3', '#ffe4b0', '#430a16', '#7c4038', '#f4c878', '#f5a300') },
    { id: 'rann', name: 'Rann', accent: '#0e6a78', colors: colours('#f7fbfb', '#dceff0', '#0f2b32', '#496469', '#b6d9db', '#e63a56') },
    { id: 'jamun', name: 'Jamun', theme: 'dark', accent: '#ffc233', colors: colours('#3a0b2e', '#521642', '#ffeeda', '#dcaec4', '#732b60', '#e8432e') },
  ],
  look: {
    heading_font: 'eczar',
    corners: 'round',
    character: { body_font: 'mukta', heading_weight: 'bold', heading_size: 'large', buttons: 'pill', photos: 'square', cards: 'center', edge: 'scallop', header: 'center', footer: 'brand', product: 'thumbs' },
  },
  home: {
    hero: { layout: 'circle', title: 'A thousand small knots', text: 'Say what you tie, dye and sell.', button_text: 'See what is new' },
    sections: [
      make('collections', { layout: 'pills' }),
      make('collection', { limit: 8 }),
      make('story', { layout: 'arch', tone: 'second', wide: true, title: 'Tied first, coloured after', text: 'Tell shoppers how the dots are made, and why no two pieces match.' }),
      make('steps', { layout: 'cards', title: 'Three ways to wear it', items: [{ title: 'Over a plain kurta', text: 'Let the dots do the work.' }, { title: 'With silver', text: 'Name a piece from your store that goes with it.' }, { title: 'For a wedding', text: 'Say which of yours is made for that day.' }] }),
      make('photos', { layout: 'arches' }),
      make('questions', { layout: 'lines', title: 'Questions', items: QUESTIONS }),
    ],
  },
  pages: pages({ about: { story: 'arch', text: 'statement', points: 'icons', tone: 'second' }, contact: 'photo', offer: { banner: 'circle', tone: 'second' } }),
};

const chowk: Input = {
  id: 'chowk',
  name: 'Chowk',
  description: 'Market day. Painted-sign letters and loud flat colours, for namkeen, pickles, masalas and street style.',
  palettes: [
    { id: 'haldi', name: 'Haldi', accent: '#c21d1d', colors: colours('#ffd84a', '#ffe588', '#2b1206', '#5f3c10', '#2b1206', '#1846a3') },
    { id: 'neel', name: 'Neel', accent: '#e8360f', colors: colours('#e4f1fb', '#c8e2f6', '#0b2545', '#3b5677', '#0b2545', '#ffc71f') },
    { id: 'mirchi', name: 'Mirchi', accent: '#0f6b3c', colors: colours('#fff3e6', '#ffdcbc', '#33140a', '#704331', '#33140a', '#e42f1b') },
  ],
  look: {
    heading_font: 'rozha',
    corners: 'soft',
    character: { body_font: 'mukta', heading_weight: 'normal', heading_size: 'huge', heading_spacing: 'normal', buttons: 'raised', photos: 'square', cards: 'boxed', lines: 'thick', space: 'compact', edge: 'checks', header: 'brand', footer: 'brand', product: 'thumbs' },
  },
  home: {
    hero: { layout: 'strip', wide: true, title: 'Come in, look, taste', text: 'Say what your shop is known for.', button_text: 'See everything' },
    sections: [
      make('collection', { limit: 8 }),
      ticker(['Sweet', 'Salty', 'Sour', 'Hot', 'All of it'], { layout: 'large', tone: 'second' }),
      make('collections', { layout: 'overlay', per_row: 4, title: 'Every stall' }),
      make('free', {
        gap: 'small',
        columns: [
          column([block('tile', { title: 'Best with tea', button_text: 'Show me', shape: 'wide' })], { span: 2 }),
          column(words('Ask the shopkeeper', 'Mild, medium or very hot? We tell you honestly.', go('Ask', '/pages/contact-us')), { tone: 'brand', center: true }),
        ],
      }),
      make('quotes', { layout: 'wall', title: 'Heard at the counter', from: 'reviews' }),
    ],
  },
  templates: { cart: [parts.cart, make('collection', { layout: 'row', title: 'One more for the road', limit: 8 })] },
  pages: pages({ about: { story: 'panel', text: 'card', points: 'big', tone: 'second' }, contact: 'card', offer: { banner: 'strip', tone: 'brand' } }),
};

const utsav: Input = {
  id: 'utsav',
  name: 'Utsav',
  description: 'Festival night. Marigold and lamplight on a dark sky, for diyas, gift boxes, decor and dry fruits.',
  palettes: [
    { id: 'diya', name: 'Diya', theme: 'dark', accent: '#ffb02e', colors: colours('#1c1330', '#2b1f45', '#fff3dc', '#c0b0cf', '#48386a', '#d23a5f') },
    { id: 'genda', name: 'Genda', accent: '#b3380a', colors: colours('#fff7e0', '#ffe7ab', '#3a1c05', '#755024', '#f3cd72', '#7b1f58') },
    { id: 'rangoli', name: 'Rangoli', accent: '#a0126a', colors: colours('#fdf3f8', '#f9dcec', '#36102a', '#744a66', '#efbcd9', '#f59c12') },
  ],
  look: {
    heading_font: 'rozha',
    corners: 'round',
    character: { body_font: 'figtree', heading_weight: 'normal', heading_size: 'large', heading_spacing: 'normal', buttons: 'pill', photos: 'square', cards: 'raised', edge: 'scallop', header: 'center', footer: 'center', product: 'thumbs' },
  },
  home: {
    hero: { layout: 'middle', wide: true, title: 'Light up someone’s home', text: 'Say which festival is next, and what you have for it.', button_text: 'Find a gift' },
    sections: [
      make('collections', { layout: 'arches', title: 'Who is it for?' }),
      make('collection', { limit: 8 }),
      make('points', { layout: 'icons', tone: 'soft', wide: true, items: [icon('gift', 'Ready to give', 'Say how you wrap a gift.'), icon('mail', 'With your words', 'Say whether you add a note.'), icon('clock', 'Order in time', 'Say how early to order before a festival.')] }),
      tiles([['For the family', 'Look inside'], ['For the office', 'Look inside'], ['For the neighbours', 'Look inside']]),
      make('banner', { layout: 'boxed', tone: 'second', title: 'Many gifts, many addresses?', text: 'Send us your list, and we help you with the rest.', button_text: 'Write to us', button_url: '/pages/contact-us' }),
      make('questions', { layout: 'cards', title: 'Before the big day', items: QUESTIONS }),
    ],
  },
  templates: { cart: [parts.cart, make('collection', { layout: 'row', title: 'Add a little something', limit: 8 })] },
  pages: pages({ about: { story: 'cover', text: 'plain', points: 'icons', tone: 'soft' }, contact: 'card', offer: { banner: 'middle', tone: 'none' } }),
};

const botanica: Input = {
  id: 'botanica',
  name: 'Botanica',
  description: 'Leafy and warm. Rounded serif letters among greens, for plants, planters, seeds and garden tools.',
  palettes: [
    { id: 'fern', name: 'Fern', accent: '#2c5e34', colors: colours('#f3f8ee', '#e0edd6', '#18291a', '#4c6249', '#c1d6b4', '#e5a5b8') },
    { id: 'greenhouse', name: 'Greenhouse', theme: 'dark', accent: '#c5e08a', colors: colours('#12241a', '#1e3627', '#eef6e6', '#a8bfa8', '#35523f', '#e08b5c') },
    { id: 'bloom', name: 'Bloom', accent: '#a23a5e', colors: colours('#fdf5f4', '#f6e1e0', '#35181f', '#704e55', '#e6c4c5', '#5d8a56') },
  ],
  look: {
    heading_font: 'fraunces',
    corners: 'round',
    character: { body_font: 'figtree', heading_weight: 'medium', heading_size: 'large', buttons: 'pill', photos: 'portrait', cards: 'overlay', header: 'inline', footer: 'large', product: 'pairs' },
  },
  home: {
    hero: { layout: 'overlap', title: 'Bring something living home', text: 'Say what you grow, and for which corners of a home.', button_text: 'Meet the plants' },
    sections: [
      make('free', {
        phone: 'pairs',
        columns: [
          column([block('icon', { icon: 'sun', title: 'A bright window', text: 'Name plants that love it.' })], { center: true }),
          column([block('icon', { icon: 'droplet', title: 'A humid bathroom', text: 'Name plants that do not mind.' })], { center: true }),
          column([block('icon', { icon: 'clock', title: 'A busy owner', text: 'Name plants that forgive a lot.' })], { center: true }),
          column([block('icon', { icon: 'leaf', title: 'A first plant', text: 'Name the one you would give a friend.' })], { center: true }),
        ],
      }),
      make('collection', { limit: 8 }),
      make('story', { layout: 'offset', title: 'Raised here, not rushed', text: 'Tell shoppers how a plant spends its time before it comes to them.' }),
      make('collections', { layout: 'arches', title: 'Around the garden' }),
      make('steps', { layout: 'list', tone: 'soft', wide: true, title: 'The first week', items: [{ title: 'Unpack it the same day', text: 'Say what to do with the packaging.' }, { title: 'Let it rest', text: 'Say where to put it, and for how long.' }, { title: 'Water it', text: 'Say how much, and how to tell.' }] }),
    ],
  },
  templates: { product: [parts.product, make('points', { layout: 'icons', tone: 'soft', items: [icon('sun', 'Light', 'Say how much it needs.'), icon('droplet', 'Water', 'Say how often.'), icon('heart', 'Pets', 'Say whether it is safe for them.')] }), parts.reviews, parts.related] },
  pages: pages({ about: { story: 'offset', text: 'plain', points: 'icons', tone: 'soft' }, contact: 'photo', offer: { banner: 'overlap', tone: 'none' } }),
};

const harvest: Input = {
  id: 'harvest',
  name: 'Harvest',
  description: 'Straight from the farm. Earthy blocks and friendly bold letters, for millets, honey, ghee and fresh produce.',
  palettes: [
    { id: 'field', name: 'Field', accent: '#b4500b', colors: colours('#f8f6e6', '#eae6c4', '#2a2610', '#5f5936', '#d2cb96', '#4f7a28') },
    { id: 'soil', name: 'Soil', accent: '#3f6b1f', colors: colours('#f6efe6', '#e9dac7', '#2e1c0f', '#6a4f3a', '#d2b99c', '#e0a21b') },
    { id: 'honey', name: 'Honey', accent: '#6b3a06', colors: colours('#fff2c9', '#ffe08c', '#33200a', '#6a4e1f', '#ebc255', '#2f6b4c') },
  ],
  look: {
    heading_font: 'bold',
    corners: 'soft',
    character: { body_font: 'karla', heading_weight: 'bold', heading_size: 'large', buttons: 'same', photos: 'square', cards: 'raised', header: 'search', footer: 'brand', product: 'left' },
  },
  home: {
    hero: { layout: 'side', wide: true, title: 'Know who grew your food', text: 'Say where your farm is, or which farms you buy from.', button_text: 'Fill your kitchen' },
    sections: [
      make('collections', { layout: 'tiles', per_row: 4, title: 'What is ready now' }),
      make('collection', { limit: 8 }),
      make('free', {
        gap: 'none',
        wide: true,
        columns: [
          column(words('Sown', 'Say when, and which seeds.'), { tone: 'second', center: true }),
          column(words('Picked', 'Say when it is ready, and who picks it.'), { tone: 'brand', center: true }),
          column(words('Packed', 'Say how soon it leaves you.'), { tone: 'contrast', center: true }),
        ],
      }),
      make('story', { layout: 'stack', title: 'A family and a few fields', text: 'Introduce the people behind the food. A name and a photo do a lot.' }),
      make('questions', { layout: 'side', title: 'Asked at the gate', items: QUESTIONS }),
    ],
  },
  templates: { product: [parts.product, make('text', { layout: 'columns', tone: 'soft', title: 'In the kitchen', text: 'Say how to store it, how long it keeps, and the first thing to cook with it.' }), parts.reviews, parts.related] },
  pages: pages({ about: { story: 'stack', text: 'columns', points: 'side', tone: 'soft' }, contact: 'columns', offer: { banner: 'side', tone: 'second' } }),
};

const vaidya: Input = {
  id: 'vaidya',
  name: 'Vaidya',
  description: 'Old knowledge, clean labels. Herb green and turmeric under an arch, for ayurveda, hair oil, teas and soaps.',
  palettes: [
    { id: 'tulsi', name: 'Tulsi', accent: '#35553a', colors: colours('#f6f5ea', '#e6e7d2', '#1f2a1e', '#566250', '#cbcfae', '#d59a1c') },
    { id: 'chandan', name: 'Chandan', accent: '#7c4a1e', colors: colours('#faf1e4', '#f0dfc6', '#35220f', '#6d5439', '#dcc29c', '#5e7a4a') },
    { id: 'ashoka', name: 'Ashoka', theme: 'dark', accent: '#e9c46a', colors: colours('#1c2a22', '#2a3b31', '#f3f0de', '#b2bfae', '#44584b', '#a84a32') },
  ],
  look: {
    heading_font: 'eczar',
    corners: 'soft',
    character: { body_font: 'karla', heading_weight: 'medium', heading_size: 'normal', heading_spacing: 'normal', buttons: 'line', photos: 'portrait', cards: 'center', space: 'airy', header: 'center', footer: 'columns', product: 'left', details: 'open' },
  },
  home: {
    hero: { layout: 'arch', title: 'Herbs, oil, patience', text: 'Say what you prepare, and by which recipe.', button_text: 'See the shelf' },
    sections: [
      make('text', { layout: 'quote', text: 'Put a line here that your family has always said about health.' }),
      make('collection', { limit: 6, per_row: 3 }),
      make('points', { layout: 'side', title: 'On every label', items: [icon('leaf', 'What is inside', 'All ingredients, with the names people use at home.'), icon('hand', 'How to use it', 'How much, when and for how long.'), icon('shield', 'When to ask a doctor', 'Our products do not replace medical advice.')] }),
      make('story', { layout: 'side', tone: 'soft', wide: true, title: 'The recipe book', text: 'Tell shoppers where your recipes come from, and what you changed.' }),
      make('collections', { layout: 'names', title: 'For the whole body' }),
      make('questions', { layout: 'lines', title: 'Questions', items: QUESTIONS }),
    ],
  },
  pages: pages({ about: { story: 'arch', text: 'quote', points: 'side', tone: 'soft' }, contact: 'columns', offer: { banner: 'arch', tone: 'none' } }),
};

const tide: Input = {
  id: 'tide',
  name: 'Tide',
  description: 'Salt and air. Sea colours, round photos and light type, for swimwear, skincare, soap and holiday things.',
  palettes: [
    { id: 'shore', name: 'Shore', accent: '#0a5d73', colors: colours('#f2fafa', '#d9f0f0', '#0c2a33', '#456268', '#aed8d9', '#ff9b7a') },
    { id: 'coral', name: 'Coral', accent: '#b93a2f', colors: colours('#fff6f2', '#ffe2d8', '#3a1713', '#775049', '#f5c2b2', '#2d9ca0') },
    { id: 'deep', name: 'Deep', theme: 'dark', accent: '#7fe0d4', colors: colours('#062630', '#0e3843', '#e6f7f6', '#9bbfc3', '#215460', '#ff8f6b') },
  ],
  look: {
    heading_font: 'figtree',
    corners: 'round',
    character: { body_font: 'figtree', heading_weight: 'medium', heading_size: 'large', buttons: 'pill', photos: 'portrait', cards: 'plain', space: 'airy', header: 'inline', footer: 'large', product: 'pairs' },
  },
  home: {
    hero: { layout: 'circle', title: 'Take the slow road to the sea', text: 'Say what you make for long days outside.', button_text: 'Pack your bag' },
    sections: [
      make('collection', { layout: 'row', limit: 8 }),
      make('collections', { layout: 'circles', per_row: 4 }),
      make('banner', { layout: 'middle', wide: true, title: 'Rinse, dry, repeat', text: 'Say what makes your products last near salt and sun.', button_text: 'See how' }),
      make('text', { layout: 'plain', title: 'Kind to the water', text: 'If you do something for the sea, say exactly what it is.' }),
      make('collection', { limit: 4 }),
      make('photos', { layout: 'row' }),
    ],
  },
  pages: pages({ about: { story: 'wide', text: 'plain', points: 'columns', tone: 'soft' }, contact: 'photo', offer: { banner: 'circle', tone: 'soft' } }),
};

export const INDIAN = [kanjivaram, phulkari, backwater, bandhani, chowk, utsav];
export const NATURAL = [botanica, harvest, vaidya, tide];
