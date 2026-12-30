import type { Database } from '../db';
import { now, uuid } from '../types';
import { make } from './layouts';
import { changeLook } from './design';
import { deleteProduct, saveProduct } from './product-save';
import { formatInr, getSettings, readConfig, saveSettings, writeConfig, type Settings, type Storefront } from './settings';

// What a new store opens with, so that its owner changes a finished shop instead of filling an empty one.
// The photos are in public/samples/. They were made for this project, and any store may keep them.

const KEY = 'store.samples';
export type Samples = { products: string[]; collections: string[] };

const COLLECTIONS = [
  { slug: 'tableware', name: 'Tableware', description: 'Mugs, bowls and plates for every day.' },
  { slug: 'lamps-and-candles', name: 'Lamps and candles', description: 'Warm light for the evening and for festivals.' },
  { slug: 'home', name: 'Home', description: 'Vases, planters and small things for each room.' },
] as const;

type Sample = {
  title: string;
  collection: (typeof COLLECTIONS)[number]['slug'];
  photos: string[];
  text: string;
  price: number;
  before?: number;
  weight: number;
  option?: { name: string; values: { value: string; photo?: string; price?: number }[] };
};

// The newest product comes first in the store, so the last one here is the first one there.
const PRODUCTS: Sample[] = [
  {
    title: 'White planter',
    collection: 'home',
    photos: ['planter'],
    text: 'A plain white pot with room for a snake plant or a small palm. The plant is not included.',
    price: 89900,
    weight: 1400,
    option: { name: 'Size', values: [{ value: 'Small' }, { value: 'Large', price: 139900 }] },
  },
  {
    title: 'Dinner plates, set of 4',
    collection: 'tableware',
    photos: ['plate'],
    text: 'Four stoneware plates in sage green, 27 cm across. They stack neatly and go in the dishwasher.',
    price: 189900,
    weight: 2600,
  },
  {
    title: 'Scented candle',
    collection: 'lamps-and-candles',
    photos: ['candle'],
    text: 'A candle in a dark ceramic cup that you can use again when it has burned down.',
    price: 69900,
    weight: 420,
    option: { name: 'Scent', values: [{ value: 'Sandalwood' }, { value: 'Jasmine' }, { value: 'Vetiver' }] },
  },
  {
    title: 'Hammered copper bottle',
    collection: 'tableware',
    photos: ['bottle'],
    text: 'A one litre copper bottle, hammered by hand. Wash it with lemon and salt to keep its shine.',
    price: 129900,
    before: 149900,
    weight: 480,
  },
  {
    title: 'Stoneware bowls, set of 2',
    collection: 'tableware',
    photos: ['bowl'],
    text: 'Two deep bowls in ocean blue, for dal, noodles or a large salad.',
    price: 99900,
    weight: 1100,
  },
  {
    title: 'Brass oil lamp',
    collection: 'lamps-and-candles',
    photos: ['lamp'],
    text: 'A brass lamp with room for several wicks. Use it with oil or ghee, and polish it with a soft cloth.',
    price: 249900,
    weight: 1300,
  },
  {
    title: 'Terracotta vase',
    collection: 'home',
    photos: ['vase'],
    text: 'A round vase with a narrow neck that holds a few stems well. 28 cm tall.',
    price: 149900,
    weight: 1500,
  },
  {
    title: 'Speckled mug',
    collection: 'tableware',
    photos: ['mug', 'mug-blue'],
    text: 'A 350 ml stoneware mug with a wide handle, for chai or coffee. It can go in the microwave and the dishwasher.',
    price: 44900,
    weight: 380,
    option: { name: 'Colour', values: [{ value: 'Cream', photo: 'mug' }, { value: 'Blue', photo: 'mug-blue' }] },
  },
];

/** The home page, with links to the collections above. */
const homePage = (photo: (name: string) => string, ids: Record<string, string>): Partial<Storefront> => ({
  hero_title: 'Good things for every day at home',
  hero_text: 'Stoneware, brass and copper that you will use every day and keep for years.',
  hero_image_url: photo('hero-table'),
  hero_button_text: 'Shop all products',
  hero_button_url: '/products',
  hero_slides: [
    {
      title: 'Light up the evening',
      text: 'Brass lamps and scented candles, for festivals and for quiet nights in.',
      image_url: photo('hero-lamps'),
      button_text: 'See lamps and candles',
      button_url: '/collections/lamps-and-candles',
    },
  ],
  home_sections: [
    make('collections', { title: 'Shop by collection', collection_ids: [] }),
    make('products', { title: 'New in the store' }),
    make('story', {
      title: 'Made to be used',
      text: 'We look for things that are simple, strong and pleasant to hold. Nothing here is meant to stay in a cupboard for guests.',
      image_url: photo('story'),
      image_side: 'left',
      button_text: 'About us',
      button_url: '/pages/about-us',
    }),
    make('collection', { title: 'For your table', collection_id: ids.tableware, limit: 4 }),
    make('points', {
      title: 'Good to know',
      tone: 'soft',
      items: [
        { icon: '', title: 'Delivery across India', text: 'Enter your PIN code at checkout to see what delivery costs.' },
        { icon: '', title: 'Safe payment', text: 'Your payment details never reach our store. The payment company takes care of them.' },
        { icon: '', title: 'Someone to talk to', text: 'Write to us before or after you buy, and a person will answer.' },
      ],
    }),
    make('questions', {
      title: 'Questions',
      items: [
        { question: 'How do I follow my order?', answer: 'Open "Track an order" at the bottom of the page and enter your order number.' },
        { question: 'How long does delivery take?', answer: 'The page about shipping and returns has the details, and checkout shows the choices for your address.' },
        { question: 'Can I send something back?', answer: 'The page about shipping and returns says what you can send back, and until when.' },
      ],
    }),
  ],
  footer_text: 'Good things for every day at home.',
});

/** Pages that customers and payment gateways look for. They say what the settings say. */
function pagesFor(settings: Settings): { slug: string; title: string; body: string }[] {
  const { store_name: name, business, storefront: look, shipping_rates, returns, cod } = settings;
  const [rate] = shipping_rates;
  const seller = business.legal_name && business.legal_name !== name ? `${name} is run by ${business.legal_name}.` : '';
  const ways = [
    look.contact_email && `Email: ${look.contact_email}`,
    look.contact_phone && `Phone: ${look.contact_phone}`,
    look.whatsapp && `WhatsApp: +${look.whatsapp}`,
    look.contact_address && `Address: ${look.contact_address}`,
  ].filter(Boolean);
  const contact = ways.length ? ways.join('\n') : 'The ways to reach us are at the bottom of every page.';
  const cost = rate.amount_cents
    ? `Delivery costs ${formatInr(rate.amount_cents)}${rate.free_above_cents !== null ? `, and is free on orders of ${formatInr(rate.free_above_cents)} or more` : ''}.`
    : 'Delivery is free.';
  const text = (...parts: string[]) => parts.filter(Boolean).join('\n\n');
  return [
    {
      slug: 'about-us',
      title: 'About us',
      body: text(
        `${name} sells things for the home that are made to be used every day.`,
        'We choose each piece for what it is made of and for how it feels in use: stoneware, brass and copper that get better with the years.',
        'Do you have a question about something you saw here, or an idea for what we should add? Write to us.',
        seller
      ),
    },
    {
      slug: 'shipping-and-returns',
      title: 'Shipping and returns',
      body: text(
        'Shipping',
        `We deliver across India. ${cost}${rate.description ? ` It usually takes ${rate.description}.` : ''} The final price is shown at checkout, before you pay.`,
        cod.enabled ? 'You can also pay in cash when your order arrives, where checkout offers it.' : '',
        'Returns',
        returns.enabled
          ? `You can send items back within ${returns.days} days of delivery. They have to be unused and in their packaging. Ask for the return from your account or write to us.`
          : 'If something arrives damaged or is not what you ordered, write to us with a photo and your order number, and we will put it right.',
        'Refunds go back to the way you paid. How soon the money shows depends on your bank.',
        contact
      ),
    },
    {
      slug: 'privacy',
      title: 'Privacy',
      body: text(
        `This page says what ${name} knows about you, and why.`,
        'What we keep: your name, email address, phone number, delivery address and what you ordered. We need these to deliver your order, to help you with it and to keep the records that tax law asks for.',
        'Who else sees it: the company that takes your payment, the courier that delivers your order, and the services that run this website and send its messages. Each of them gets only what it needs. We do not sell your details.',
        'Your card and UPI details go straight to the payment company. We never see them.',
        'You can ask us for a copy of what we have about you, or ask us to correct or delete it. We may have to keep invoices for as long as the law says.',
        contact
      ),
    },
    {
      slug: 'terms',
      title: 'Terms',
      body: text(
        `These terms apply when you buy from ${name}. ${seller}`.trim(),
        'Prices are in rupees and include tax. Delivery is added at checkout.',
        'An order is accepted when we confirm it. If something is out of stock or the price was clearly wrong, we may cancel the order and refund what you paid.',
        'We try to show colours and sizes as they are, but small differences are possible, above all with things made by hand.',
        'Indian law applies to these terms.',
        contact
      ),
    },
    { slug: 'contact', title: 'Contact', body: text('Write or call us about an order, a product or anything else.', contact, seller) },
  ];
}

/** Fills an empty store. `origin` is where its photos are. */
export async function addSamples(db: Database, origin: string): Promise<void> {
  const photo = (name: string) => `${origin}/samples/${name}.webp`;
  const samples: Samples = { products: [], collections: [] };
  const ids: Record<string, string> = {};
  const time = now();
  const { failed } = await db.batch(
    COLLECTIONS.map(({ slug, name, description }, i) => {
      samples.collections.push((ids[slug] = uuid()));
      return {
        sql: `INSERT INTO categories (id, slug, name, description, position, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
        params: [ids[slug], slug, name, description, i + 1, time],
      };
    })
  );
  if (failed !== null) return;

  for (const [i, p] of PRODUCTS.entries()) {
    const line = { price_cents: p.price, compare_at_cents: p.before ?? null, weight_g: p.weight, stock: [{ location_id: null, change: 25 }] };
    const id = await saveProduct(
      db,
      null,
      {
        title: p.title,
        description: p.text,
        images: p.photos.map(photo),
        category_ids: [ids[p.collection]],
        kind: 'physical',
        option_names: p.option ? [p.option.name] : [],
        variants: p.option
          ? p.option.values.map((v) => ({ ...line, price_cents: v.price ?? p.price, option_values: [v.value], ...(v.photo && { image_url: photo(v.photo) }) }))
          : [line],
      },
      'setup'
    );
    samples.products.push(id);
    // Made in the same moment, they would have no order.
    await db.run(`UPDATE products SET created_at = ? WHERE id = ?`, [new Date(Date.parse(time) - (PRODUCTS.length - i) * 1000).toISOString(), id]);
  }

  const settings = await getSettings(db);
  const next = { ...settings, storefront: { ...settings.storefront, ...homePage(photo, ids) } };
  await saveSettings(db, next);
  await db.batch(
    pagesFor(next).map(({ slug, title, body }) => ({
      sql: `INSERT OR IGNORE INTO pages (slug, title, body, updated_at, in_footer) VALUES (?, ?, ?, ?, 1)`,
      params: [slug, title, body, time],
    }))
  );
  await writeConfig(db, KEY, JSON.stringify(samples));
}

/** Writes the new details into the sample pages that nobody has changed. */
export async function refreshPages(db: Database, before: Settings, after: Settings): Promise<void> {
  const old = pagesFor(before);
  await db.batch(
    pagesFor(after).map(({ slug, body }, i) => ({
      sql: `UPDATE pages SET body = ?, updated_at = ? WHERE slug = ? AND body = ?`,
      params: [body, now(), slug, old[i].body],
    }))
  );
}

/** The sample products that are still as they came. One that was renamed or got other photos is the owner's now. */
export async function sampleProducts(db: Database): Promise<string[]> {
  const saved = await readConfig(db, KEY);
  if (!saved) return [];
  const rows = await db.query<{ id: string; title: string; images: string }>(
    `SELECT id, title, images FROM products WHERE archived = 0 AND id IN (SELECT value FROM json_each(?))`,
    [JSON.stringify((JSON.parse(saved) as Samples).products)]
  );
  return rows
    .filter(({ title, images }) => {
      const sample = PRODUCTS.find((p) => p.title === title);
      const now: string[] = JSON.parse(images || '[]');
      return sample && now.length === sample.photos.length && now.every((url, i) => url.endsWith(`/samples/${sample.photos[i]}.webp`));
    })
    .map((r) => r.id);
}

/** Takes the sample products away, and their collections when nothing else is in them. */
export async function removeSamples(db: Database): Promise<{ deleted: number; archived: number }> {
  const saved = await readConfig(db, KEY);
  if (!saved) return { deleted: 0, archived: 0 };
  let deleted = 0;
  let archived = 0;
  for (const id of await sampleProducts(db)) {
    if (await deleteProduct(db, id)) deleted++;
    else {
      // Orders still need it.
      await db.run(`UPDATE products SET status = 'draft', archived = 1 WHERE id = ?`, [id]);
      archived++;
    }
  }
  const { collections } = JSON.parse(saved) as Samples;
  const empty = await db.query<{ id: string; slug: string }>(
    `SELECT id, slug FROM categories WHERE rules IS NULL AND id IN (SELECT value FROM json_each(?))
       AND NOT EXISTS (SELECT 1 FROM categories c WHERE c.parent_id = categories.id)
       AND NOT EXISTS (SELECT 1 FROM product_categories pc JOIN products p ON p.id = pc.product_id WHERE pc.category_id = categories.id AND p.archived = 0)`,
    [JSON.stringify(collections)]
  );
  if (empty.length) {
    await db.batch(
      empty.flatMap(({ id }) => [
        { sql: `DELETE FROM product_categories WHERE category_id = ?`, params: [id] },
        { sql: `DELETE FROM categories WHERE id = ?`, params: [id] },
      ])
    );
    // Nothing on the home page may lead to a collection that is gone.
    const gone = new Set(empty.flatMap(({ id, slug }) => [id, `/collections/${slug}`]));
    const link = (url: string) => (gone.has(url) ? '/products' : url);
    await changeLook(db, (look) => ({
      ...look,
      hero_button_url: link(look.hero_button_url),
      hero_slides: look.hero_slides.map((s) => ({ ...s, button_url: link(s.button_url) })),
      home_sections: look.home_sections
        .filter((s) => !(s.type === 'collection' && gone.has(s.collection_id)))
        .map((s) => ('button_url' in s ? { ...s, button_url: link(s.button_url) } : s)),
    }));
  }
  await db.run(`DELETE FROM config WHERE key = ?`, [KEY]);
  return { deleted, archived };
}
