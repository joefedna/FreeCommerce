import { z } from '@hono/zod-openapi';
import { LAYOUTS } from './layouts';
import { Colour, Font, HomeSection, Link, Templates } from './sections';
import { Character, Colours } from './settings';
import { STANDARD } from './standard-colours';
import { contrast } from './text';

// The format of a theme, for everyone who makes one. See docs/themes.md. A theme is a JSON file with
// colours, letters, shapes and pages. It cannot run code: the store draws everything itself, from values
// that are checked here, and styles that could reach another website are refused.

export const THEME_FORMAT = 'freecommerce-theme';
export const THEME_VERSION = 1;
export const MOST_CSS = 200_000;
/** Of the whole file. Letters that come with a theme are inside its styles. */
export const MOST_THEME = 600_000;

const line = (max: number) => z.string().trim().max(max).default('');
const Slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use small letters, numbers and hyphens').max(60);

export const Palette = z
  .object({
    id: Slug,
    name: z.string().trim().min(1).max(40),
    theme: z.enum(['light', 'dark']).default('light').openapi({ description: 'Whether the background is light or dark. Browsers draw fields and scroll bars to match' }),
    accent: Colour.openapi({ description: 'Buttons and brand sections. The letters on it become black or white by themselves' }),
    colors: Colours.default({}),
  })
  .superRefine(({ theme, colors, name }, ctx) => {
    const c = { ...STANDARD[theme], ...colors };
    const pairs = [
      ['text', 'background', 4.5],
      ['text', 'surface', 4.5],
      ['quiet', 'background', 4.5],
      ['quiet', 'surface', 4],
    ] as const;
    for (const [ink, paper, least] of pairs) {
      const found = contrast(c[ink], c[paper]);
      if (found < least) {
        ctx.addIssue({ code: 'custom', path: ['colors', ink], message: `In "${name}", "${ink}" on "${paper}" is hard to read: the contrast is ${found.toFixed(1)}, and ${least} is the least` });
      }
    }
  });
export type Palette = z.infer<typeof Palette>;

/** Why styles cannot be used, or null when they can. */
export function cssProblem(css: string): string | null {
  // Browsers read escapes such as \75 as letters, and skip comments, so both go before looking.
  const plain = css
    .replace(/\\([0-9a-f]{1,6})[ \t\r\n\f]?/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return code && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
    })
    .replace(/\\/g, '');
  const bare = plain.replace(/\/\*[\s\S]*?(\*\/|$)/g, '').toLowerCase();
  // Something could hide in what looks like a comment in one reading and not in the other.
  for (const text of [plain.toLowerCase(), bare]) {
    if (text.includes('</') || text.includes('<!--')) return 'Styles cannot contain HTML';
    if (/@import|@namespace|@charset/.test(text)) return 'Styles cannot load other styles with @import';
    if (/image-set\s*\(|(^|[^\w-])src\s*\(|expression\s*\(|-moz-binding|behavior\s*:|javascript:/.test(text)) return 'Styles cannot use image-set(), src(), expression(), behavior or bindings';
    for (const [, inside] of text.matchAll(/url\s*\(\s*["']?\s*([^)]{0,60})/g)) {
      if (!/^(data:(image\/(png|jpeg|webp|avif|gif|svg\+xml)|font\/(woff2|woff))[;,]|#)/.test(inside)) {
        return 'Styles can only use url() with data:image and data:font, so that a store never sends its visitors to another website';
      }
    }
  }
  return null;
}

const Css = z
  .string()
  .max(MOST_CSS, `Styles can have up to ${MOST_CSS / 1000} KB`)
  .default('')
  .superRefine((css, ctx) => {
    const message = cssProblem(css);
    if (message) ctx.addIssue({ code: 'custom', message });
  });

export const ThemePage = z.object({
  slug: Slug,
  title: z.string().trim().min(1).max(120),
  text: line(120).openapi({ description: 'What it is for, for the person who picks it' }),
  show_title: z.boolean().default(true),
  sections: z.array(HomeSection).max(30).default([]),
});
export type ThemePage = z.infer<typeof ThemePage>;

export const Theme = z
  .object({
    format: z.literal(THEME_FORMAT, { errorMap: () => ({ message: `Set "format" to "${THEME_FORMAT}"` }) }),
    version: z.literal(THEME_VERSION, { errorMap: () => ({ message: `This store reads version ${THEME_VERSION} of the format` }) }),
    id: Slug,
    name: z.string().trim().min(1).max(60),
    description: line(300),
    author: line(80),
    website: Link,
    license: line(60),
    release: line(20).openapi({ description: 'Your own number, such as 1.2.0' }),
    palettes: z.array(Palette).min(1).max(8).openapi({ description: 'The first one is what the theme starts with' }),
    look: z
      .object({
        heading_font: Font.default('modern'),
        corners: z.enum(['round', 'soft', 'square']).default('soft'),
        character: Character.default({}),
      })
      .default({}),
    css: Css.openapi({ description: 'Extra styles for the pages of the store. Not used in the checkout or the dashboard' }),
    home: z
      .object({
        hero: z
          .object({ layout: z.enum(LAYOUTS.banner).default('photo'), wide: z.boolean().default(false), title: line(120), text: line(300), button_text: line(40), button_url: Link })
          .default({}),
        sections: z.array(HomeSection).max(30).default([]),
      })
      .default({}),
    templates: Templates,
    pages: z.array(ThemePage).max(20).default([]),
  })
  .strict()
  .superRefine(({ palettes, pages, home }, ctx) => {
    const twice = (list: string[]) => list.find((x, i) => list.indexOf(x) !== i);
    const same = twice(palettes.map((p) => p.id)) ?? twice(pages.map((p) => p.slug));
    if (same) ctx.addIssue({ code: 'custom', message: `"${same}" is there twice` });
    if ([...home.sections, ...pages.flatMap((p) => p.sections)].some((s) => s.type === 'part')) {
      ctx.addIssue({ code: 'custom', message: 'Sections of the type "part" only belong in "templates"' });
    }
  })
  .openapi('Theme');
/** With the hash of its styles once it is in a store. */
export type Theme = Omit<z.infer<typeof Theme>, 'css'> & { css_hash?: string };
