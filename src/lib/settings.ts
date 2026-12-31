import { z } from '@hono/zod-openapi';
import type { Database } from '../db';
import { ApiError, now } from '../types';
import { Gstin, INDIAN_STATES } from './india';
import { Colour, Font, HomeSection, LAYOUTS, Link, Styles, Templates, WebAddress } from './sections';
import { isSealed, isSecretRow } from './vault';

export { HomeSection };

/** The start of a PIN code: "6" is all of South India, "682001" is one post office. */
const PinPrefixes = z
  .array(z.string().trim().regex(/^[1-9]\d{0,5}$/, 'PIN codes have up to 6 digits'))
  .max(2000)
  .default([]);
export const ShippingRate = z.object({
  id: z.string().min(1).max(40).openapi({ example: 'standard' }),
  name: z.string().trim().min(1).max(60).openapi({ example: 'Standard' }),
  description: z.string().trim().max(120).default('').openapi({ example: '5-7 business days' }),
  amount_cents: z.number().int().min(0).openapi({ example: 4900, description: 'In paise' }),
  free_above_cents: z
    .number()
    .int()
    .min(0)
    .nullable()
    .default(null)
    .openapi({ example: 99900, description: 'Free when the order is worth at least this much' }),
  weight_step_g: z
    .number()
    .int()
    .min(1)
    .nullable()
    .default(null)
    .openapi({ example: 500, description: 'The price covers this much weight. Null ignores weight' }),
  step_cents: z.number().int().min(0).default(0).openapi({ description: 'Added for each further step of weight' }),
  states: z.array(z.enum(INDIAN_STATES)).default([]).openapi({ description: 'Empty means everywhere' }),
  pins: PinPrefixes.openapi({ description: 'Only for PIN codes that start with one of these. Empty means everywhere' }),
});

/** Another photo with words at the top of the home page, after the first one. */
export const HeroSlide = z.object({
  title: z.string().trim().max(120).default(''),
  text: z.string().trim().max(300).default(''),
  image_url: WebAddress,
  button_text: z.string().trim().max(40).default(''),
  button_url: Link,
});
export type HeroSlide = z.infer<typeof HeroSlide>;

/** The colours of a store besides the one of its brand. What is left out comes from the light or dark look. */
export const Colours = z.object({
  background: Colour.optional(),
  surface: Colour.optional().openapi({ description: 'Behind photos, soft sections and the footer' }),
  text: Colour.optional(),
  quiet: Colour.optional().openapi({ description: 'Text that matters less' }),
  line: Colour.optional().openapi({ description: 'Borders' }),
  second: Colour.optional().openapi({ description: 'For sections in a second colour' }),
});
export type Colours = z.infer<typeof Colours>;

/** The character of a store. Everything starts as a plain store looks. */
export const Character = z.object({
  body_font: Font.default('body'),
  heading_weight: z.enum(['light', 'normal', 'medium', 'semibold', 'bold', 'black']).default('semibold'),
  heading_size: z.enum(['small', 'normal', 'large', 'huge']).default('normal'),
  heading_case: z.enum(['normal', 'capitals']).default('normal'),
  heading_spacing: z.enum(['tight', 'normal', 'wide']).default('tight'),
  buttons: z.enum(['same', 'pill', 'square', 'line', 'raised']).default('same').openapi({ description: '`same` has the corners of everything else' }),
  photos: z.enum(['square', 'portrait', 'tall', 'wide']).default('square').openapi({ description: 'The shape of product photos in lists' }),
  cards: z.enum(['plain', 'center', 'boxed', 'raised', 'line', 'overlay']).default('plain'),
  lines: z.enum(['thin', 'thick']).default('thin'),
  space: z.enum(['compact', 'normal', 'airy']).default('normal'),
  width: z.enum(['narrow', 'normal', 'wide']).default('normal'),
  edge: z.enum(['none', 'scallop', 'zigzag', 'stitch', 'double', 'checks']).default('none').openapi({ description: 'What is drawn along the header and the footer' }),
  header: z.enum(['search', 'inline', 'center', 'brand']).default('search'),
  footer: z.enum(['columns', 'center', 'brand', 'large']).default('columns'),
  product: z.enum(['thumbs', 'left', 'stack', 'pairs']).default('thumbs').openapi({ description: 'Where the photos of a product are on its page' }),
  details: z.enum(['open', 'folded']).default('open').openapi({ description: 'Whether the description of a product is folded away' }),
});
export type Character = z.infer<typeof Character>;

const MenuLink = z.object({ label: z.string().trim().max(60).default(''), url: Link });
export const MenuItem = MenuLink.extend({ links: z.array(MenuLink).max(20).default([]).openapi({ description: 'What opens under it' }) });
export const FooterMenu = z.object({ title: z.string().trim().max(40).default(''), links: z.array(MenuLink).max(20).default([]) });

/** How the store looks. */
export const Storefront = z.object({
  url: WebAddress.openapi({ description: 'Where the storefront runs. Used in the sitemap and product feed' }),
  logo_url: WebAddress,
  logo_size: z.number().int().min(20).max(120).default(36).openapi({ description: 'How high the logo is at the top of the store, in pixels' }),
  logo_tone: z.enum(['own', 'white', 'black']).default('own').openapi({ description: '`white` and `black` draw the whole logo in that colour, for one that is hard to see on the header' }),
  logo_size_phone: z.number().int().min(20).max(72).default(36).openapi({ description: 'The same on phones' }),
  accent: z.string().regex(/^#[0-9a-f]{6}$/i, 'Use a colour such as #f5c747').default('#f5c747'),
  theme: z.enum(['dark', 'light']).default('dark'),
  announcement: z.string().trim().max(160).default(''),
  header_menu: z.array(MenuItem).max(15).nullable().default(null).openapi({ description: 'The menu at the top. `null` shows the collections by itself' }),
  footer_menus: z.array(FooterMenu).max(4).nullable().default(null).openapi({ description: 'The lists of links at the bottom. `null` shows the collections and pages by itself' }),
  heading_font: Font.default('modern'),
  corners: z.enum(['round', 'soft', 'square']).default('soft'),
  colors: Colours.default({}),
  character: Character.default({}),
  /** The theme that was put on last, and the hash of the styles that came with it. */
  theme_id: z.string().max(60).default('').openapi({ description: 'The theme that was chosen last' }),
  theme_css: z.string().regex(/^([0-9a-f]{32})?$/).default('').openapi({ description: 'Set by themes that come with their own styles' }),
  templates: Templates,
  hero_title: z.string().trim().max(120).default(''),
  hero_text: z.string().trim().max(300).default(''),
  hero_image_url: WebAddress,
  hero_layout: z.enum(LAYOUTS.banner).default('photo').openapi({ description: 'Where the words and the photo are' }),
  hero_wide: z.boolean().default(false).openapi({ description: 'From one side of the screen to the other' }),
  hero_more_images: z.array(WebAddress).max(2).default([]).openapi({ description: 'For the layouts with two or three photos' }),
  hero_button_text: z.string().trim().max(40).default(''),
  hero_button_url: Link.openapi({ description: 'Such as /collections/sarees' }),
  hero_styles: Styles,
  hero_slides: z.array(HeroSlide).max(4).default([]).openapi({ description: 'More slides after the first one, which is the banner above' }),
  home_sections: z
    .array(HomeSection)
    .max(30)
    .default([{ type: 'products', title: '' }])
    .openapi({ description: 'What the home page shows under the banner, from top to bottom' }),
  footer_text: z.string().trim().max(300).default(''),
  copyright: z.string().trim().max(120).nullable().default(null).openapi({ description: 'The copyright notice at the very bottom. `{year}` becomes the current year. `null` shows the year and the name of the store, and an empty text shows none' }),
  instagram: z.string().trim().regex(/^[\w.]{0,30}$/, 'Enter the username only').default(''),
  whatsapp: z.string().trim().regex(/^(\d{10,15})?$/, 'Digits only, with the country code').default(''),
  contact_email: z.string().trim().email().max(200).or(z.literal('')).default('').openapi({ description: 'Shown at the bottom of every page' }),
  contact_phone: z.string().trim().regex(/^(\+?[\d -]{6,20})?$/, 'Enter a phone number').default(''),
  contact_address: z.string().trim().max(300).default(''),
});
export type Storefront = z.infer<typeof Storefront>;

export const StoreSettings = z
  .object({
    store_name: z.string().trim().min(1).max(80).openapi({ example: 'My Store' }),
    gst_rate_percent: z.number().min(0).max(100).openapi({
      example: 18,
      description: 'Prices include this rate, unless a product has its own. 0 records no GST.',
    }),
    shipping_rates: z
      .array(ShippingRate)
      .min(1)
      .max(10)
      .refine((rates) => new Set(rates.map((r) => r.id)).size === rates.length, {
        message: 'Shipping rate IDs must be unique',
      }),
    cod: z
      .object({
        enabled: z.boolean(),
        fee_cents: z.number().int().min(0).default(0),
        max_order_cents: z.number().int().min(0).nullable().default(null),
        blocked_pins: PinPrefixes,
      })
      .default({ enabled: false }),
    blocked_pins: PinPrefixes.openapi({ description: 'Where the store does not deliver' }),
    returns: z
      .object({ enabled: z.boolean(), days: z.number().int().min(1).max(365).default(7) })
      .default({ enabled: false }),
    storefront: Storefront.default({}),
    business: z
      .object({
        legal_name: z.string().trim().max(120).default(''),
        gstin: Gstin.default(''),
        address: z.string().trim().max(300).default(''),
        state: z.enum(INDIAN_STATES).nullable().default(null),
        invoice_prefix: z
          .string()
          .trim()
          .regex(/^[A-Za-z0-9-]{0,3}$/, 'Use up to 3 letters or numbers')
          .default('INV'),
      })
      .default({}),
    abandoned_cart_emails: z.boolean().default(false),
  })
  .openapi('StoreSettings');

export type Settings = z.infer<typeof StoreSettings>;

const KEY = 'store.settings';

export async function sealed(db: Database, name: string, text: string): Promise<string> {
  const result = await db.seal(name, text);
  if ('error' in result) throw ApiError.invalidRequest(result.error);
  return result.value;
}

export async function readConfig(db: Database, key: string): Promise<string | null> {
  const [row] = await db.query<{ value: string }>(`SELECT value FROM config WHERE key = ?`, [key]);
  if (!row) return null;
  return isSealed(row.value) ? db.open(key, row.value) : row.value;
}

/** Encrypts it first when it has a key or password in it. */
export async function writeConfig(db: Database, key: string, value: string): Promise<void> {
  if (isSecretRow(key)) value = await sealed(db, key, value);
  await db.run(
    `INSERT INTO config (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [key, value, now()]
  );
}

/** There from the moment a store has an owner until they have answered the questions of /setup. */
export const SETUP_PENDING = 'setup.pending';
export const isPending = async (db: Database) => (await readConfig(db, SETUP_PENDING)) !== null;

/** What a new store looks like. Parts that nobody has filled in yet are not shown to shoppers. */
const NEW_STOREFRONT: z.input<typeof Storefront> = {
  theme: 'light',
  accent: '#1c1917',
  hero_button_url: '/products',
  home_sections: [
    { type: 'collections' },
    { type: 'products' },
    { type: 'story', title: 'Our story' },
    { type: 'points', title: 'Why shop with us', tone: 'soft', items: [{}, {}, {}] },
    { type: 'questions', title: 'Questions', items: [{}] },
  ],
};

export const newLook = (): Storefront => Storefront.parse(NEW_STOREFRONT);

export async function getSettings(db: Database, defaultName = 'My Store'): Promise<Settings> {
  const saved = await readConfig(db, KEY);
  // Parsing fills in settings added since these were saved.
  return StoreSettings.parse(
    saved
      ? JSON.parse(saved)
      : {
          store_name: defaultName,
          gst_rate_percent: 0,
          shipping_rates: [
            { id: 'standard', name: 'Standard', description: '5-7 business days', amount_cents: 0 },
          ],
          storefront: NEW_STOREFRONT,
        }
  );
}

export const saveSettings = (db: Database, settings: Settings) =>
  writeConfig(db, KEY, JSON.stringify(settings));

export function formatInr(paise: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(paise / 100);
}
