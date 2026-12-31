import type { z } from '@hono/zod-openapi';
import type { Theme } from '../theme-file';
import { block, column, make, partSection, type Section } from '../layouts';
import type { Block, HomeSection } from '../sections';

// Words and pages that the themes of this folder share. They promise nothing that a store may not do.

export type Input = Omit<z.input<typeof Theme>, 'format' | 'version' | 'author' | 'license' | 'release'>;
/** What the list of themes can be narrowed down to. */
export const KINDS = ['indian', 'quiet', 'natural', 'luxury', 'bold', 'playful', 'vintage', 'practical'] as const;
export type Kind = (typeof KINDS)[number];

export const colours = (background: string, surface: string, text: string, quiet: string, line: string, second: string) => ({ background, surface, text, quiet, line, second });
export const ticker = (texts: string[], given: Partial<Section<'ticker'>> = {}) => make('ticker', { wide: true, items: texts.map((text) => ({ text })), ...given });
export const icon = (name: Section<'points'>['items'][number]['icon'], title: string, text: string) => ({ icon: name, title, text });

export const POINTS = [
  icon('hand', 'Chosen with care', 'We only sell what we would be happy to use ourselves.'),
  icon('package', 'Packed properly', 'We check every order before it leaves us.'),
  icon('message', 'Someone to talk to', 'Write to us before or after you buy, and a person answers.'),
];

export const QUESTIONS = [
  { question: 'How do I follow my order?', answer: 'Open "Track an order" at the bottom of the page and enter your order number.' },
  { question: 'How long does delivery take?', answer: 'Checkout shows the choices for your address, and how long each one takes.' },
  { question: 'How can I pay?', answer: 'You see every way to pay at checkout, before you confirm the order.' },
];

export const words = (heading: string, text: string, ...more: Block[]) => [block('heading', { text: heading }), block('text', { text }), ...more];
export const go = (text: string, url = '/products') => block('button', { text, url });
export const two = (left: Block[], right: Block[], given: Partial<Section<'free'>> = {}) => make('free', { columns: [column(left), column(right)], middle: true, ...given });
export const tiles = (names: [string, string][], given: Partial<Section<'free'>> = {}, tile: Partial<Extract<Block, { type: 'tile' }>> = {}) =>
  make('free', { columns: names.map(([title, button_text]) => column([block('tile', { title, button_text, ...tile })])), gap: 'small', ...given });

type Arrange = {
  about: { story: Section<'story'>['layout']; text: Section<'text'>['layout']; points: Section<'points'>['layout']; tone: HomeSection['tone'] };
  contact: Section<'contact'>['layout'];
  offer: { banner: Section<'banner'>['layout']; tone: HomeSection['tone'] };
};
/** The pages that every theme brings, in its own arrangement. */
export const pages = ({ about, contact, offer }: Arrange) => [
  {
    slug: 'our-story',
    title: 'Our story',
    text: 'Who you are and what you stand for',
    show_title: false,
    sections: [
      make('banner', { layout: about.story === 'arch' ? 'arch' : 'poster', title: 'The people behind the store', text: 'A few words about who you are, and what you make or choose.' }),
      make('text', { layout: about.text, tone: about.tone, title: 'How it started', text: 'Tell the story of the first thing you sold, and why you kept going. Short and true is better than long.' }),
      make('story', { layout: about.story, title: 'How we work', text: 'Say where your products come from, who makes them and what you look for.' }),
      make('points', { layout: about.points, title: 'What we care about', items: POINTS }),
    ],
  },
  {
    slug: 'contact-us',
    title: 'Contact us',
    text: 'How to reach you, and answers to common questions',
    show_title: false,
    sections: [
      make('contact', { layout: contact, title: 'Talk to us', text: 'Ask about an order, a product or anything else.' }),
      make('questions', { layout: 'side', title: 'Before you write', items: QUESTIONS }),
    ],
  },
  {
    slug: 'offer',
    title: 'Offer',
    text: 'For one offer, such as the target of an ad',
    show_title: false,
    sections: [
      make('banner', { layout: offer.banner, tone: offer.tone, title: 'Say what the offer is', text: 'And until when it runs.', button_text: 'Shop the offer' }),
      make('collection', { limit: 4 }),
      make('points', { layout: about.points, items: POINTS }),
      make('questions', { title: 'Questions', items: QUESTIONS }),
    ],
  },
];

export const parts = { product: partSection('product'), reviews: partSection('reviews'), related: partSection('related'), intro: partSection('intro'), list: partSection('collection_products'), cart: partSection('cart') };
