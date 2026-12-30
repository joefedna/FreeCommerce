import type { CSSProperties } from 'react';
import type { Look, Style } from '@/src/lib/sections';
import { inkOn } from '@/src/lib/text';
import { FONTS } from './theme';

const WEIGHTS = { normal: 400, medium: 500, bold: 700 };

function values({ size, weight, font, color, background, align, above, below, width }: Style) {
  // Text on a colour that was chosen stays readable until someone picks a colour for it.
  const ink = color ?? (background && inkOn(background));
  const px = (n?: number) => (n === undefined ? undefined : `${n}px`);
  return {
    size: px(size),
    weight: weight && WEIGHTS[weight],
    font: font && FONTS[font],
    color: ink,
    background,
    align,
    above: px(above),
    below: px(below),
    width: width && `${width}%`,
  };
}

/** The attributes that give an element its own look. The rules for them are in globals.css. */
export function look(own?: Look) {
  if (!own) return {};
  const style: Record<string, string | number> = {};
  const names = (prefix: 's' | 'p', from: Style) => {
    const used = Object.entries(values(from)).filter(([, value]) => value !== undefined);
    for (const [name, value] of used) style[`--${prefix}-${name}`] = value!;
    return [...used.map(([name]) => name), ...(from.align ? [`to-${from.align}`] : [])].join(' ') || undefined;
  };
  const all = names('s', own.all);
  const phone = names('p', own.phone);
  return { 'data-s': all, 'data-p': phone, style: style as CSSProperties };
}
