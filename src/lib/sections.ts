import { z } from '@hono/zod-openapi';
import { FONT_IDS, ICONS, LAYOUTS, PARTS, TEMPLATE_IDS, TONES, type Template } from './layouts';

export { LAYOUTS };

// What the home page and designed pages are made of. Everything here is checked, because the
// store draws it: colours, sizes and addresses can only be what these allow.

export const WebAddress = z
  .string()
  .trim()
  .max(500)
  .regex(/^(https?:\/\/\S+)?$/i, 'Enter an address that starts with https://')
  .default('');

/** A page of this store, or another website. */
export const Link = z
  .string()
  .trim()
  .max(500)
  .regex(/^(\/(?![/\\])\S*|https?:\/\/\S+)?$/i, 'Enter an address that starts with / or https://')
  .default('');

export const Font = z.enum(FONT_IDS);
export type Font = z.infer<typeof Font>;

const Icon = z.enum(ICONS).or(z.literal('')).default('');

const Space = z.number().int().min(0).max(400);
export const Colour = z.string().regex(/^#[0-9a-f]{6}$/i, 'Use a colour such as #f5c747');

/** How one element looks. What is left out follows the rest of the store. */
export const Style = z.object({
  size: z.number().int().min(8).max(200).optional().openapi({ description: 'Of the letters, in pixels' }),
  weight: z.enum(['normal', 'medium', 'bold']).optional(),
  font: Font.optional(),
  color: Colour.optional(),
  background: Colour.optional(),
  align: z.enum(['left', 'center', 'right']).optional(),
  above: Space.optional().openapi({ description: 'Space above, in pixels' }),
  below: Space.optional(),
  width: z.number().int().min(5).max(100).optional().openapi({ description: 'Percent of the room there is' }),
});
export type Style = z.infer<typeof Style>;

/** `phone` changes only what is different on a phone. */
const Look = z.object({ all: Style.default({}), phone: Style.default({}) });
export type Look = z.infer<typeof Look>;

export const ELEMENTS = ['box', 'title', 'text', 'button', 'image', 'item_title', 'item_text'] as const;
export const Styles = z
  .record(z.enum(ELEMENTS), Look)
  .default({})
  .openapi({ description: 'The look of the parts of a section. `box` is the section itself, and its `background` is used instead of `tone`' });
export type Styles = z.infer<typeof Styles>;

const Title = z.string().trim().max(80).default('');
const LongText = z.string().trim().max(2000).default('');
const ButtonText = z.string().trim().max(40).default('');
const Tone = z.enum(TONES).default('none').openapi({ description: 'The colour behind it' });
const button = { button_text: ButtonText, button_url: Link };
const base = { title: Title, tone: Tone, styles: Styles, wide: z.boolean().default(false).openapi({ description: 'From one side of the screen to the other' }) };

const layout = <T extends keyof typeof LAYOUTS>(type: T) => {
  const all = LAYOUTS[type] as unknown as [(typeof LAYOUTS)[T][number], ...(typeof LAYOUTS)[T][number][]];
  return { layout: z.enum(all).default(all[0] as never) as unknown as z.ZodDefault<z.ZodType<(typeof LAYOUTS)[T][number]>> };
};
/** Next to each other on a computer. */
const PerRow = z.number().int().min(2).max(6);

const look = { look: Look.default({}) };
const Photos = z.array(WebAddress).max(12).default([]);
const Question = z.object({ question: z.string().trim().max(200).default(''), answer: LongText });
export const Block = z.discriminatedUnion('type', [
  z.object({ type: z.literal('heading'), text: z.string().trim().max(200).default(''), ...look }),
  z.object({ type: z.literal('text'), text: z.string().trim().max(5000).default(''), ...look }),
  z.object({ type: z.literal('image'), url: WebAddress, alt: z.string().trim().max(200).default(''), link: Link, ...look }),
  z.object({ type: z.literal('button'), text: ButtonText, url: Link, kind: z.enum(['solid', 'outline']).default('solid'), ...look }),
  z.object({ type: z.literal('video'), url: WebAddress.openapi({ description: 'On YouTube or Vimeo, or an .mp4 file' }), ...look }),
  z.object({ type: z.literal('product'), product_id: z.string().max(100).default(''), ...look }),
  z.object({ type: z.literal('collection'), collection_id: z.string().max(100).default(''), ...look }),
  z.object({
    type: z.literal('tile'),
    title: Title,
    text: z.string().trim().max(300).default(''),
    image_url: WebAddress,
    ...button,
    place: z.enum(['on', 'under']).default('on').openapi({ description: 'The words on the photo, or under it' }),
    shape: z.enum(['square', 'tall', 'wide']).default('tall'),
    ...look,
  }),
  z.object({ type: z.literal('icon'), icon: Icon, title: Title, text: z.string().trim().max(300).default(''), ...look }),
  z.object({ type: z.literal('list'), text: z.string().trim().max(2000).default('').openapi({ description: 'One thing on each line' }), icon: Icon, ...look }),
  z.object({ type: z.literal('quote'), text: z.string().trim().max(600).default(''), name: Title, ...look }),
  z.object({ type: z.literal('number'), value: z.string().trim().max(20).default(''), text: z.string().trim().max(120).default(''), ...look }),
  z.object({ type: z.literal('photos'), images: Photos, ...look }),
  z.object({ type: z.literal('questions'), items: z.array(Question).max(12).default([]), ...look }),
  z.object({ type: z.literal('social'), ...look }).openapi({ description: 'Links to the Instagram, WhatsApp, email and phone of the store' }),
  z.object({ type: z.literal('line'), ...look }),
  z.object({ type: z.literal('space'), height: z.number().int().min(4).max(300).default(40), ...look }),
]);
export type Block = z.infer<typeof Block>;


export const HomeSection = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('collection'),
    ...base,
    title: Title.openapi({ description: 'Empty shows the name of the collection' }),
    collection_id: z.string().default(''),
    limit: z.number().int().min(1).max(24).default(8),
    per_row: PerRow.default(4),
    ...layout('collection'),
  }),
  z.object({
    type: z.literal('collections'),
    ...base,
    collection_ids: z.array(z.string()).max(24).default([]).openapi({ description: 'Empty shows the ones in the menu' }),
    per_row: PerRow.default(4),
    ...layout('collections'),
  }),
  z.object({ type: z.literal('products'), ...base, per_row: PerRow.default(4), ...layout('products') }),
  z.object({
    type: z.literal('banner'),
    ...base,
    text: z.string().trim().max(300).default(''),
    image_url: WebAddress,
    more_images: z.array(WebAddress).max(2).default([]).openapi({ description: 'For the layouts with two or three photos' }),
    ...button,
    ...layout('banner'),
  }),
  z.object({ type: z.literal('story'), ...base, text: LongText, image_url: WebAddress, image_side: z.enum(['left', 'right']).default('left'), ...button, ...layout('story') }),
  z.object({ type: z.literal('text'), ...base, text: LongText, align: z.enum(['left', 'center']).default('center'), ...button, ...layout('text') }),
  z.object({
    type: z.literal('points'),
    ...base,
    items: z.array(z.object({ title: Title, text: z.string().trim().max(300).default(''), icon: Icon })).max(8).default([]),
    ...layout('points'),
  }),
  z.object({
    type: z.literal('questions'),
    ...base,
    items: z.array(Question).max(20).default([]),
    ...layout('questions'),
  }),
  z.object({ type: z.literal('photos'), ...base, images: Photos, per_row: PerRow.default(3), ...layout('photos') }),
  z.object({
    type: z.literal('quotes'),
    ...base,
    from: z.enum(['own', 'reviews']).default('own').openapi({ description: '`reviews` shows the newest approved reviews with four or five stars' }),
    items: z.array(z.object({ quote: z.string().trim().max(600).default(''), name: Title, image_url: WebAddress })).max(12).default([]),
    ...layout('quotes'),
  }),
  z.object({ type: z.literal('numbers'), ...base, items: z.array(z.object({ value: z.string().trim().max(20).default(''), label: z.string().trim().max(120).default('') })).max(6).default([]), ...layout('numbers') }),
  z.object({ type: z.literal('steps'), ...base, items: z.array(z.object({ title: Title, text: z.string().trim().max(300).default('') })).max(6).default([]), ...layout('steps') }),
  z.object({ type: z.literal('logos'), ...base, images: Photos, ...layout('logos') }),
  z.object({ type: z.literal('ticker'), ...base, items: z.array(z.object({ text: z.string().trim().max(120).default('') })).max(8).default([]), ...layout('ticker') }),
  z.object({
    type: z.literal('countdown'),
    ...base,
    text: z.string().trim().max(300).default(''),
    ends_at: z.string().datetime({ offset: true }).or(z.literal('')).default('').openapi({ description: 'The section is gone after this moment' }),
    image_url: WebAddress,
    ...button,
    ...layout('countdown'),
  }),
  z.object({ type: z.literal('contact'), ...base, text: LongText, image_url: WebAddress, ...layout('contact') }),
  z.object({ type: z.literal('video'), ...base, text: LongText, url: WebAddress, ...button, ...layout('video') }),
  z.object({ type: z.literal('part'), ...base, name: z.enum(PARTS) }),
  z.object({
    type: z.literal('free'),
    ...base,
    columns: z
      .array(
        z.object({
          span: z.number().int().min(1).max(12).default(1),
          blocks: z.array(Block).max(20).default([]),
          tone: Tone,
          background: Colour.optional().openapi({ description: 'A colour of its own behind the column, instead of `tone`' }),
          center: z.boolean().default(false).openapi({ description: 'Puts everything in the column in its middle' }),
        })
      )
      .min(1)
      .max(6)
      .default([{}])
      .openapi({ description: 'Next to each other on a computer, under each other on a phone. `span` is the width compared with the others' }),
    middle: z.boolean().default(false).openapi({ description: 'Puts short columns halfway down the tall ones' }),
    gap: z.enum(['none', 'small', 'normal']).default('normal').openapi({ description: 'The space between the columns' }),
    phone: z.enum(['stack', 'pairs', 'row']).default('stack').openapi({ description: 'On a phone: under each other, two in a row, or a row that is pushed sideways' }),
  }),
]);
export type HomeSection = z.infer<typeof HomeSection>;

/** A page other than the home page, such as "About us". */
export const PageDesign = z.object({
  show_title: z.boolean().default(true),
  sections: z.array(HomeSection).max(30).default([]),
});
export type PageDesign = z.infer<typeof PageDesign>;

// ============================================================
// THE PAGES THAT EVERY STORE HAS
// ============================================================

const Sections = z.array(HomeSection).max(30);
export const Templates = z
  .object(Object.fromEntries(TEMPLATE_IDS.map((id) => [id, Sections.optional()])) as Record<Template, z.ZodOptional<typeof Sections>>)
  .default({})
  .openapi({ description: 'The sections of the pages that every store has. What is left out looks like it always did' });
export type Templates = z.infer<typeof Templates>;
