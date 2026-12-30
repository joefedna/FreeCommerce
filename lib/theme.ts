import type { CSSProperties } from 'react';
import type { Font } from '@/src/lib/layouts';
import { inkOn } from '@/src/lib/text';
import type { Store } from './shop-types';

const sans = (name: string) => `'${name}', 'Noto Sans', system-ui, sans-serif`;
const serif = (name: string) => `'${name}', 'Noto Serif', Georgia, serif`;
export const FONTS: Record<Font, string> = {
  modern: "'Geist Variable', 'Inter Variable', 'Noto Sans', system-ui, sans-serif",
  body: sans('Inter Variable'),
  classic: serif('Playfair Display Variable'),
  bold: sans('Bricolage Grotesque Variable'),
  instrument: sans('Instrument Sans Variable'),
  figtree: sans('Figtree Variable'),
  work: sans('Work Sans Variable'),
  archivo: sans('Archivo Variable'),
  manrope: sans('Manrope Variable'),
  karla: sans('Karla Variable'),
  nunito: sans('Nunito Variable'),
  mukta: sans('Mukta'),
  syne: sans('Syne Variable'),
  anton: sans('Anton'),
  baloo: sans('Baloo 2 Variable'),
  eczar: serif('Eczar Variable'),
  rozha: serif('Rozha One'),
  cormorant: serif('Cormorant Garamond Variable'),
  caslon: serif('Libre Caslon Text Variable'),
  fraunces: serif('Fraunces Variable'),
};
const CORNERS = { round: '1.25rem', soft: undefined, square: '0rem' };
const WEIGHTS = { light: 300, normal: 400, medium: 500, semibold: 600, bold: 700, black: 850 };
const SIZES = { small: 0.86, normal: 1, large: 1.2, huge: 1.5 };
const SPACING = { tight: undefined, normal: '-0.005em', wide: '0.04em' };
const SPACE = { compact: 0.7, normal: undefined, airy: 1.4 };
const WIDTH = { narrow: '68rem', normal: undefined, wide: '94rem' };
const SHAPES = { square: undefined, portrait: '4 / 5', tall: '2 / 3', wide: '4 / 3' };

type Look = Store['appearance'];
/** The till shows only the first four. */
type Chosen = Pick<Look, 'theme' | 'accent' | 'heading_font' | 'corners'> & Partial<Pick<Look, 'colors' | 'character'>>;

/** The colours, letters and shapes chosen in the dashboard, under Build. */
export function storeTheme({ theme, accent, heading_font, corners, colors: c = {}, character: k }: Chosen) {
  // A button in a nearly black colour would be lost on a darkened photo, so there it is white.
  const dark = [1, 3, 5].every((i) => parseInt(accent.slice(i, i + 2), 16) < 64);
  const second = c.second ?? accent;
  const size = SIZES[k?.heading_size ?? 'normal'];
  return {
    className: theme === 'light' ? '' : 'dark',
    style: {
      '--primary': accent,
      '--primary-foreground': inkOn(accent),
      '--brand': accent,
      '--brand-ink': inkOn(accent),
      '--second': second,
      '--second-ink': inkOn(second),
      '--photo-button': dark ? '#ffffff' : accent,
      '--photo-button-text': inkOn(dark ? '#ffffff' : accent),
      '--heading-font': FONTS[heading_font],
      '--radius': CORNERS[corners],
      ...(c.background && { '--background': c.background, '--paper': c.background, '--popover': c.background, '--card': c.background }),
      ...(c.surface && { '--surface': c.surface, '--muted': c.surface, '--secondary': c.surface, '--accent': c.surface }),
      ...(c.text && { '--foreground': c.text, '--ink': c.text, '--card-foreground': c.text, '--popover-foreground': c.text, '--secondary-foreground': c.text, '--accent-foreground': c.text }),
      ...(c.quiet && { '--muted-foreground': c.quiet }),
      ...(c.line && { '--border': c.line, '--input': c.line }),
      ...(k && {
        '--body-font': FONTS[k.body_font],
        '--heading-weight': WEIGHTS[k.heading_weight],
        '--heading-case': k.heading_case === 'capitals' ? 'uppercase' : undefined,
        '--heading-spacing': SPACING[k.heading_spacing],
        '--heading-scale': size === 1 ? undefined : size,
        '--title-scale': size === 1 ? undefined : 1 + (size - 1) * 0.6,
        '--space': SPACE[k.space],
        '--page': WIDTH[k.width],
        '--photo-shape': SHAPES[k.photos],
        '--line': k.lines === 'thick' ? '2px' : undefined,
      }),
    } as CSSProperties,
  };
}

/** What the styles in globals.css, and the ones of an uploaded theme, look for on the element around the store. */
export const storeAttributes = ({ character: k, theme_id }: Look) => ({
  'data-theme': theme_id || undefined,
  'data-buttons': k.buttons,
  'data-cards': k.cards,
  'data-edge': k.edge,
  'data-header': k.header,
  'data-footer': k.footer,
});
