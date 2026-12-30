import type { ElementType } from 'react';
import { look } from '@/lib/look';
import { inPreview } from '@/lib/store';
import type { Look } from '@/src/lib/sections';

/** Text that can be changed by clicking it on the design page. Without any text, shoppers do not get the element. */
export function Words({ as: Tag = 'p', text, instead = '', hint, at, el, max, lines, own, className }: {
  as?: ElementType;
  text: string;
  /** Shown when nothing was written. */
  instead?: string;
  hint?: string;
  /** Where the text is kept, such as "items.0.title". */
  at: string;
  /** Which element it is, when it has a look of its own. */
  el?: string;
  max: number;
  /** May have more than one line. */
  lines?: boolean;
  own?: Look;
  className?: string;
}) {
  const shown = text || instead;
  if (!inPreview()) return shown ? <Tag {...look(own)} className={className}>{shown}</Tag> : null;
  return (
    <Tag
      {...look(own)}
      className={className}
      data-edit={at}
      data-el={el}
      data-max={max}
      data-lines={lines || undefined}
      data-instead={instead || undefined}
      data-hint={hint ?? 'Write something'}
    >
      {shown}
    </Tag>
  );
}
