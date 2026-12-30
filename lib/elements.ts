// The ready-made elements of the page designer. Each one is a section with words in it that can be
// changed. The gallery draws them (app/elements), and the design page puts the chosen one on the page.
import { fill, type Stock } from '@/src/lib/apply-theme';
import { LAYOUT_NAMES, LAYOUTS, block, column, make, type SectionType } from '@/src/lib/layouts';
import type { Block, HomeSection } from '@/src/lib/sections';

export const KINDS = {
  banner: { label: 'Banners', hint: 'A photo or a few large words with a button' },
  rows: { label: 'Rows and columns', hint: 'Photos, cards, lists and prices next to each other' },
  products: { label: 'Products', hint: 'The products of a collection, or all of them' },
  collections: { label: 'Collections', hint: 'Pictures and names that open a collection' },
  story: { label: 'Photo and text', hint: 'Your story, or a closer look at something' },
  text: { label: 'Text', hint: 'A few lines on their own' },
  points: { label: 'Reasons to buy', hint: 'Short points, with or without an icon' },
  photos: { label: 'Photos', hint: 'Several photos together' },
  quotes: { label: 'Reviews and quotes', hint: 'What customers say' },
  questions: { label: 'Questions', hint: 'Answers to what shoppers ask' },
  steps: { label: 'Steps and numbers', hint: 'How something works, or figures you are proud of' },
  offer: { label: 'Offers', hint: 'Moving words, countdowns and strips' },
  video: { label: 'Video', hint: 'From YouTube, Vimeo or a file' },
  contact: { label: 'Contact and logos', hint: 'How to reach you, and who you work with' },
} as const;
export type Kind = keyof typeof KINDS;
export type Element = { id: string; kind: Kind; name: string; make: () => HomeSection };

export { LAYOUT_NAMES };
/** The arrangements of a section, or none when it has only one. */
export const layoutsOf = (type: SectionType): [string, string][] => {
  const names = type in LAYOUT_NAMES ? Object.entries(LAYOUT_NAMES[type as keyof typeof LAYOUT_NAMES]) : [];
  return names.length > 1 ? names : [];
};

const go = (text: string, url = '/products') => ({ button_text: text, button_url: url });
const words = (heading: string, text: string, ...more: Block[]) => [block('heading', { text: heading }), block('text', { text }), ...more];
const press = (text: string, kind: 'solid' | 'outline' = 'solid') => block('button', { text, url: '/products', kind });
type Free = Extract<HomeSection, { type: 'free' }>;
type Col = Free['columns'][number];
const row = (columns: (Block[] | Col)[], given: Partial<Free> = {}) => make('free', { columns: columns.map((c) => (Array.isArray(c) ? column(c) : c)), ...given });
const wide = (span: number, blocks: Block[], given: Partial<Col> = {}) => column(blocks, { span, ...given });
const point = (icon: 'hand' | 'package' | 'message' | 'leaf' | 'refresh' | 'gift', title: string, text: string) => ({ icon, title, text });

const POINTS = [
  point('hand', 'Chosen with care', 'We only sell what we would be happy to use ourselves.'),
  point('package', 'Packed properly', 'We check every order before it leaves us.'),
  point('message', 'Someone to talk to', 'Write to us, and a person answers.'),
  point('gift', 'Good as a gift', 'Tell us, and we leave out the price.'),
];
const QUESTIONS = [
  { question: 'How do I follow my order?', answer: 'Open "Track an order" at the bottom of the page and enter your order number.' },
  { question: 'How long does delivery take?', answer: 'Checkout shows the choices for your address, and how long each one takes.' },
  { question: 'How can I pay?', answer: 'You see every way to pay at checkout, before you confirm the order.' },
];
const STEPS = [
  { title: 'Choose', text: 'Find what you like, or write to us for advice.' },
  { title: 'Order', text: 'Pay at checkout in the way that suits you.' },
  { title: 'Enjoy', text: 'We pack it and send it to your door.' },
];
const NUMBERS = [
  { value: '00', label: 'Years in business' },
  { value: '00', label: 'Makers we work with' },
  { value: '00', label: 'Products in the store' },
];
const QUOTES = [1, 2, 3].map(() => ({ quote: '', name: '', image_url: '' }));
const MOVING = [{ text: 'New in the store' }, { text: 'Made to last' }, { text: 'Write to us any time' }];
const inDays = (days: number) => new Date(Math.ceil(Date.now() / 86_400_000 + days) * 86_400_000).toISOString();

const BANNERS: Record<(typeof LAYOUTS.banner)[number], [title: string, text: string, button: string, more?: object]> = {
  photo: ['New for the season', 'Say in one line what is new, and who it is for.', 'See what is new'],
  side: ['The one you will use every day', 'Say what makes it special, in one or two lines.', 'Have a look'],
  'side-left': ['Small batch, big care', 'Tell shoppers how it is made, and by whom.', 'See how it looks'],
  center: ['Made for slow evenings', 'One line that sets the mood.', 'Shop the collection'],
  middle: ['The festive edit', 'Everything for the days that matter.', 'Open the edit', { wide: true }],
  card: ['A gift they will keep', 'Say why this is a good present.', 'Find a gift'],
  overlap: ['From our workshop', 'Describe the place where it is made.', 'See the pieces'],
  halves: ['Colour is back', 'One line about the new colours.', 'Pick yours', { wide: true }],
  'halves-left': ['Built for busy days', 'Say what it can do in one line.', 'See the range', { wide: true }],
  arch: ['Dressed for every celebration', 'A line about what you make, and for which days.', 'See the collection'],
  circle: ['Good things come round', 'Something short and friendly fits here.', 'Say hello'],
  duo: ['Two of a kind', 'Say what goes well together.', 'See the pair'],
  mosaic: ['A closer look', 'Three photos say more than one.', 'Look around'],
  poster: ['Less, but better', 'A sentence about how you choose what you sell.', 'See everything'],
  strip: ['Looking for something for a gift?', 'We help you choose. Just write to us.', 'See gifts'],
  frame: ['By invitation', 'For something that is only here for a short time.', 'Take a look'],
  tall: ['Out in the open', 'A tall photo needs only a few words.', 'Start here', { wide: true }],
  plain: ['Say it in one sentence', 'And explain it in one more.', 'Go on'],
  headline: ['Big words work', 'Put the detail in the small line below them.', 'Read on'],
  boxed: ['A note from us', 'A calm place for something you want to say.', 'Read more'],
};

const TILE = { place: 'on' as const };
const tile = (title: string, button_text: string, given: object = {}) => block('tile', { title, button_text, ...TILE, ...given });
const card = (title: string, text: string, given: object = {}) => block('tile', { title, text, place: 'under', shape: 'square', ...given });
const small = (icon: 'leaf' | 'hand' | 'refresh' | 'package' | 'message' | 'gift', title: string, text: string) => block('icon', { icon, title, text });

const all: [Kind, string, string, () => HomeSection][] = [
  ...LAYOUTS.banner.map((layout): [Kind, string, string, () => HomeSection] => {
    const [title, text, button, more] = BANNERS[layout];
    return ['banner', layout, LAYOUT_NAMES.banner[layout], () => make('banner', { layout, title, text, ...go(button), ...more })];
  }),
  ['banner', 'plain-brand', 'Only words, in your colour', () => make('banner', { layout: 'plain', tone: 'brand', wide: true, title: 'One thing to remember', text: 'Your colour makes these words stand out.', ...go('Shop now') })],
  ['banner', 'strip-contrast', 'Strip, turned around', () => make('banner', { layout: 'strip', tone: 'contrast', title: 'Ready when you are', text: 'Everything in the store, in one place.', ...go('Shop all products') })],

  ['rows', 'words-photo', 'Words and a photo', () => row([words('Say it here', 'And explain it in two or three lines. Click any text to change it.', press('Have a look')), [block('image')]], { middle: true })],
  ['rows', 'photo-words-wide', 'Large photo, few words', () => row([wide(2, [block('image')]), wide(1, words('A closer look', 'Describe what people see in the photo.', press('Read more', 'outline')))], { middle: true })],
  ['rows', 'promo-two', 'Two photo tiles', () => row([[tile('For her', 'Shop now')], [tile('For him', 'Shop now')]], { gap: 'small' })],
  ['rows', 'promo-three', 'Three photo tiles', () => row([[tile('New in', 'See them')], [tile('Our favourites', 'See them')], [tile('Good as a gift', 'See them')]], { gap: 'small' })],
  ['rows', 'promo-four', 'Four photo tiles', () => row([[tile('Morning', '')], [tile('Noon', '')], [tile('Evening', '')], [tile('Night', '')]], { gap: 'small', phone: 'pairs' })],
  ['rows', 'promo-uneven', 'One large and two small tiles', () => row([wide(2, [tile('The main story', 'Read on', { shape: 'square' })]), wide(1, [tile('Side one', '', { shape: 'square' }), tile('Side two', '', { shape: 'square' })])], { gap: 'small' })],
  ['rows', 'promo-edge', 'Three tiles, edge to edge', () => row([[tile('Wear', 'Shop')], [tile('Live', 'Shop')], [tile('Give', 'Shop')]], { gap: 'none', wide: true })],
  ['rows', 'cards-three', 'Three cards', () => row([[card('First card', 'A line or two about it.')], [card('Second card', 'A line or two about it.')], [card('Third card', 'A line or two about it.')]])],
  ['rows', 'cards-four', 'Four cards', () => row([[card('One', 'A short line.')], [card('Two', 'A short line.')], [card('Three', 'A short line.')], [card('Four', 'A short line.')]], { phone: 'row' })],
  ['rows', 'journal', 'Stories', () => row([wide(2, [card('A longer story', 'What it is about, in a line or two.', { shape: 'wide', button_text: 'Read it' })]), wide(1, [card('A short one', 'What it is about.', { button_text: 'Read it' })]), wide(1, [card('Another one', 'What it is about.', { button_text: 'Read it' })])])],
  ['rows', 'icons-four', 'Four icons', () => row([[small('hand', 'By hand', 'Made one at a time.')], [small('leaf', 'Natural', 'From materials we know.')], [small('package', 'Packed well', 'Checked before it leaves.')], [small('message', 'Here to help', 'Write to us any time.')]], { phone: 'pairs' })],
  ['rows', 'icons-boxes', 'Icons in boxes', () => row([wide(1, [small('gift', 'Gifts', 'Tell us who it is for.')], { tone: 'soft' }), wide(1, [small('refresh', 'Repairs', 'Ask us before you throw it away.')], { tone: 'brand' }), wide(1, [small('message', 'Advice', 'We help you choose.')], { tone: 'contrast' })], { gap: 'small' })],
  ['rows', 'list-photo', 'List and photo', () => row([[block('heading', { text: 'What you get' }), block('list', { text: 'The first good thing\nThe second good thing\nThe third good thing\nAnd one more' }), press('Order yours')], [block('image')]], { middle: true })],
  ['rows', 'compare', 'Two boxes to compare', () => row([wide(1, [block('heading', { text: 'The small one' }), block('list', { text: 'What is in it\nWho it is for\nWhat it is good at' }), press('Choose small', 'outline')], { tone: 'soft' }), wide(1, [block('heading', { text: 'The large one' }), block('list', { text: 'Everything in the small one\nWhat comes on top\nWho it is for' }), press('Choose large')], { tone: 'brand' })], { gap: 'small' })],
  ['rows', 'three-boxes', 'Three boxes to choose from', () => row([wide(1, [block('heading', { text: 'Light' }), block('list', { text: 'One\nTwo' })], { tone: 'soft' }), wide(1, [block('heading', { text: 'Middle' }), block('list', { text: 'One\nTwo\nThree' })], { tone: 'contrast' }), wide(1, [block('heading', { text: 'Full' }), block('list', { text: 'One\nTwo\nThree\nFour' })], { tone: 'soft' })], { gap: 'small' })],
  ['rows', 'photo-quote', 'Photo and quote', () => row([wide(1, [block('image')]), wide(2, [block('quote', { text: 'Write down something you, or someone you work with, often says.', name: 'Name' })], { center: true })], { gap: 'normal' })],
  ['rows', 'box-photo', 'Coloured box and photo', () => row([wide(1, words('In your colour', 'A few lines beside a photo, with no space between them.', press('Have a look')), { tone: 'brand', center: true }), wide(1, [block('image')])], { gap: 'none' })],
  ['rows', 'photo-box-photo', 'Photo, words, photo', () => row([wide(1, [block('image')]), wide(1, words('In between', 'Words with a photo on both sides.', press('Read more', 'outline')), { center: true }), wide(1, [block('image')])])],
  ['rows', 'questions-contact', 'Questions and contact', () => row([wide(2, [block('heading', { text: 'Good to know' }), block('questions', { items: QUESTIONS })]), wide(1, [block('heading', { text: 'Still not sure?' }), block('text', { text: 'Write to us. We are happy to help.' }), block('social')], { tone: 'soft' })])],
  ['rows', 'text-columns', 'Three columns of text', () => row([words('First', 'A few lines about the first thing.'), words('Second', 'A few lines about the second thing.'), words('Third', 'A few lines about the third thing.')])],
  ['rows', 'photo-row', 'Six small photos', () => row(Array.from({ length: 6 }, () => [block('tile', { shape: 'square', button_url: '' })]), { gap: 'small', phone: 'row' })],
  ['rows', 'video-words', 'Video and words', () => row([wide(2, [block('video')]), wide(1, words('See it move', 'Say what the video shows.'), { center: true })])],
  ['rows', 'collection-trio', 'Words and two collections', () => row([wide(1, words('Where to start', 'Two places to begin looking around.'), { center: true }), wide(1, [block('collection')]), wide(1, [block('collection')])])],

  ...LAYOUTS.collection.map((layout): [Kind, string, string, () => HomeSection] => ['products', layout, LAYOUT_NAMES.collection[layout], () => make('collection', { layout, limit: layout === 'spotlight' ? 5 : layout === 'grid' ? 4 : 8 })]),
  ['products', 'grid-three', 'Three in a row', () => make('collection', { limit: 3, per_row: 3 })],
  ['products', 'grid-two', 'Two large ones', () => make('collection', { limit: 2, per_row: 2 })],
  ['products', 'grid-soft', 'Grid on a soft colour', () => make('collection', { limit: 4, tone: 'soft', wide: true })],
  ['products', 'row-brand', 'Row in your colour', () => make('collection', { layout: 'row', limit: 8, tone: 'brand', wide: true })],
  ['products', 'six', 'Six small ones', () => make('collection', { limit: 6, per_row: 6 })],
  ['products', 'all', 'All products, with filters', () => make('products')],

  ...LAYOUTS.collections.map((layout): [Kind, string, string, () => HomeSection] => ['collections', layout, LAYOUT_NAMES.collections[layout], () => make('collections', { layout })]),
  ['collections', 'tiles-soft', 'Photos on a soft colour', () => make('collections', { tone: 'soft', wide: true, per_row: 3 })],
  ['collections', 'names-contrast', 'Large names, turned around', () => make('collections', { layout: 'names', tone: 'contrast', wide: true })],

  ...LAYOUTS.story.map((layout): [Kind, string, string, () => HomeSection] => [
    'story', layout, LAYOUT_NAMES.story[layout],
    () => make('story', { layout, title: 'Our story', text: 'Tell shoppers who makes your products, where they come from and why you started.', ...go('Read more') }),
  ]),
  ['story', 'side-right', 'Side by side, turned', () => make('story', { image_side: 'right', title: 'How it is made', text: 'Describe the steps from the first idea to the finished product.' })],
  ['story', 'side-brand', 'Side by side, in your colour', () => make('story', { tone: 'brand', wide: true, title: 'What we believe', text: 'Say what matters to you, in a few honest lines.' })],

  ...LAYOUTS.text.map((layout): [Kind, string, string, () => HomeSection] => [
    'text', layout, LAYOUT_NAMES.text[layout],
    () => make('text', { layout, title: ['statement', 'quote'].includes(layout) ? '' : 'A few words', text: 'Write something here that a shopper should know about your store. Two or three sentences are enough.' }),
  ]),
  ['text', 'plain-left', 'Plain, on the left', () => make('text', { align: 'left', title: 'A few words', text: 'Write something here that a shopper should know about your store.', ...go('Read more') })],
  ['text', 'statement-brand', 'Large words in your colour', () => make('text', { layout: 'statement', tone: 'brand', wide: true, text: 'Write the one sentence that people should remember.' })],

  ...LAYOUTS.points.map((layout): [Kind, string, string, () => HomeSection] => ['points', layout, LAYOUT_NAMES.points[layout], () => make('points', { layout, title: layout === 'strip' ? '' : 'Why shop with us', items: POINTS.slice(0, layout === 'cards' || layout === 'strip' ? 4 : 3) })]),
  ['points', 'plain', 'Columns without icons', () => make('points', { title: 'Good to know', tone: 'soft', items: POINTS.slice(0, 3).map((p) => ({ ...p, icon: '' as const })) })],
  ['points', 'icons-contrast', 'Large icons, turned around', () => make('points', { layout: 'icons', tone: 'contrast', wide: true, items: POINTS.slice(0, 3) })],

  ...LAYOUTS.photos.map((layout): [Kind, string, string, () => HomeSection] => ['photos', layout, LAYOUT_NAMES.photos[layout], () => make('photos', { layout })]),
  ['photos', 'grid-titled', 'Grid with a heading', () => make('photos', { title: 'From our days', per_row: 4 })],

  ['quotes', 'reviews', 'Your newest reviews', () => make('quotes', { from: 'reviews', title: 'From our customers' })],
  ['quotes', 'reviews-row', 'Your newest reviews, in a row', () => make('quotes', { from: 'reviews', layout: 'row', title: 'From our customers', tone: 'soft', wide: true })],
  ...LAYOUTS.quotes.map((layout): [Kind, string, string, () => HomeSection] => ['quotes', layout, `${LAYOUT_NAMES.quotes[layout]}, written by you`, () => make('quotes', { layout, title: layout === 'big' ? '' : 'What people say', items: layout === 'big' ? QUOTES.slice(0, 1) : QUOTES })]),

  ...LAYOUTS.questions.map((layout): [Kind, string, string, () => HomeSection] => ['questions', layout, LAYOUT_NAMES.questions[layout], () => make('questions', { layout, title: 'Questions', items: QUESTIONS })]),

  ...LAYOUTS.steps.map((layout): [Kind, string, string, () => HomeSection] => ['steps', layout, `Steps: ${LAYOUT_NAMES.steps[layout].toLowerCase()}`, () => make('steps', { layout, title: 'How it works', items: STEPS })]),
  ['steps', 'row-brand', 'Steps in your colour', () => make('steps', { tone: 'brand', wide: true, title: 'How it works', items: STEPS })],
  ...LAYOUTS.numbers.map((layout): [Kind, string, string, () => HomeSection] => ['steps', `numbers-${layout}`, `Numbers: ${LAYOUT_NAMES.numbers[layout].toLowerCase()}`, () => make('numbers', { layout, items: NUMBERS })]),
  ['steps', 'numbers-contrast', 'Numbers, turned around', () => make('numbers', { tone: 'contrast', wide: true, items: NUMBERS })],

  ['offer', 'ticker-brand', 'Moving words in your colour', () => make('ticker', { tone: 'brand', wide: true, items: MOVING })],
  ['offer', 'ticker-line', 'Moving words, small', () => make('ticker', { tone: 'soft', wide: true, items: MOVING })],
  ['offer', 'ticker-large', 'Moving words, large', () => make('ticker', { layout: 'large', wide: true, tone: 'second', items: MOVING })],
  ['offer', 'ticker-outline', 'Moving words, outlined', () => make('ticker', { layout: 'outline', wide: true, items: MOVING })],
  ['offer', 'countdown-bar', 'Countdown: bar', () => make('countdown', { title: 'Until this ends', text: 'Say what the offer is.', ends_at: inDays(7), ...go('Shop the offer') })],
  ['offer', 'countdown-big', 'Countdown: large', () => make('countdown', { layout: 'big', tone: 'brand', wide: true, title: 'Not long now', text: 'Say what the offer is.', ends_at: inDays(7), ...go('Shop the offer') })],
  ['offer', 'countdown-photo', 'Countdown: on a photo', () => make('countdown', { layout: 'photo', title: 'Something new is coming', text: 'Say what happens at that moment.', ends_at: inDays(7) })],

  ...LAYOUTS.video.map((layout): [Kind, string, string, () => HomeSection] => ['video', layout, LAYOUT_NAMES.video[layout], () => make('video', { layout, title: 'See it for yourself', text: 'Say what the video shows.' })]),

  ...LAYOUTS.contact.map((layout): [Kind, string, string, () => HomeSection] => ['contact', layout, `Contact: ${LAYOUT_NAMES.contact[layout].toLowerCase()}`, () => make('contact', { layout, title: 'Talk to us', text: 'Ask about an order, a product or anything else.' })]),
  ['contact', 'contact-brand', 'Contact in your colour', () => make('contact', { tone: 'brand', wide: true, title: 'We are here to help', text: 'Write or call, and a person answers.' })],
  ...LAYOUTS.logos.map((layout): [Kind, string, string, () => HomeSection] => ['contact', `logos-${layout}`, `Logos: ${LAYOUT_NAMES.logos[layout].toLowerCase()}`, () => make('logos', { layout, title: 'Who we work with' })]),
];

export const ELEMENTS: Element[] = all.map(([kind, name, label, make]) => ({ id: `${kind}-${name}`, kind, name: label, make }));
export const elementsOf = (kind: Kind) => ELEMENTS.filter((e) => e.kind === kind);

/** Starts at another photo and collection, so that ten elements do not all show the same one. */
const turned = <T,>(list: T[], by: number) => (list.length ? [...list.slice(by % list.length), ...list.slice(0, by % list.length)] : list);
export function elementSection({ kind, id, make }: Element, stock: Stock): HomeSection {
  const at = elementsOf(kind).findIndex((e) => e.id === id);
  const [section] = fill([make()], { photos: turned(stock.photos, at), collections: turned(stock.collections.filter((c) => c.product_count > 0), at) });
  return section ?? make();
}

/** The same section in another arrangement, with photos for the places that it did not have before. */
export const inLayout = (section: HomeSection, layout: string, stock: Stock) => fill([{ ...section, layout } as HomeSection], stock)[0] ?? section;

/** How wide the columns of an empty row are, in the order in which they are offered. */
export const ROWS: number[][] = [[1], [1, 1], [1, 1, 1], [1, 1, 1, 1], [2, 1], [1, 2], [3, 1], [1, 3], [1, 2, 1], [2, 1, 1], [1, 1, 2], [1, 1, 1, 1, 1, 1]];
const total = (spans: number[]) => spans.reduce((a, b) => a + b, 0);
export const rowName = (spans: number[]) => (spans.length === 1 ? 'Full width' : spans.map((s) => `${s}/${total(spans)}`).join(' + '));
export const emptyRow = (spans: number[]) => make('free', { columns: spans.map((span) => column([], { span })), ...(spans.length > 4 && { gap: 'small', phone: 'pairs' }) });
