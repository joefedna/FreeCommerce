import { ArrowUpRight } from 'lucide-react';
import { cn } from 'cn';
import { Link } from '@/components/link';
import { collectionPath } from '@/lib/listing';
import type { Category } from '@/lib/shop-types';
import type { LAYOUTS } from '@/src/lib/layouts';
import { Picture } from './picture';
import { PER_ROW } from './product-card';

type Layout = (typeof LAYOUTS.collections)[number];
const ZOOM = 'transition-transform duration-300 motion-safe:group-hover:scale-[1.03]';

export function CollectionGrid({ collections, heading: Heading, layout = 'tiles', perRow = 4 }: { collections: Category[]; heading: 'h2' | 'h3'; layout?: Layout; perRow?: number }) {
  if (layout === 'pills') {
    return (
      <ul className="flex flex-wrap gap-3">
        {collections.map((c) => (
          <li key={c.id}>
            <Link href={collectionPath(c)} className="flex min-h-12 items-center gap-3 rounded-full border-(length:--line,1px) border-current/40 py-1.5 pr-5 pl-1.5 font-medium outline-offset-4 hover:bg-foreground hover:text-background focus-visible:outline-2">
              <span className="block size-10 overflow-hidden rounded-full bg-muted text-foreground">
                <Picture src={c.cover_url} alt="" />
              </span>
              {c.name}
            </Link>
          </li>
        ))}
      </ul>
    );
  }
  if (layout === 'names') {
    return (
      <ul className="border-t-(length:--line,1px)">
        {collections.map((c) => (
          <li key={c.id} className="border-b-(length:--line,1px)">
            <Link href={collectionPath(c)} className="group flex items-center justify-between gap-6 py-4 outline-offset-4 focus-visible:outline-2 sm:py-6">
              <Heading className="type-mid min-w-0 underline-offset-8 group-hover:underline">{c.name}</Heading>
              <span className="flex shrink-0 items-center gap-4 text-sm text-muted-foreground tabular-nums">
                {c.product_count} {c.product_count === 1 ? 'product' : 'products'} <ArrowUpRight aria-hidden className="size-5 text-foreground" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    );
  }
  const on = layout === 'overlay' || layout === 'mosaic' || layout === 'wide';
  const round = layout === 'circles';
  const shape = { overlay: 'aspect-[3/4] max-md:in-[li:last-child:nth-child(odd)]:aspect-[3/2]', mosaic: '', wide: 'aspect-[16/9] md:in-[li:last-child:nth-child(odd)]:aspect-[32/9]', circles: 'aspect-square rounded-full', arches: 'arch aspect-[3/4]', row: 'aspect-[3/4]', tiles: 'aspect-square' }[layout];
  return (
    // Three collections fill the row by themselves.
    <ul
      className={
        {
          tiles: cn('grid grid-cols-2 gap-x-4 gap-y-6 sm:gap-x-6', perRow === 4 ? 'md:grid-cols-3 lg:not-has-[>:nth-child(3):last-child]:grid-cols-4' : PER_ROW[perRow]),
          overlay: cn('grid gap-4 max-md:grid-cols-2', PER_ROW[Math.min(perRow, Math.max(2, collections.length))]),
          arches: cn('grid grid-cols-2 gap-x-4 gap-y-6 sm:gap-x-8', perRow === 4 ? 'md:grid-cols-3 lg:not-has-[>:nth-child(3):last-child]:grid-cols-4' : PER_ROW[perRow]),
          wide: 'grid gap-4 md:grid-cols-2',
          mosaic: 'grid auto-rows-[11rem] grid-cols-2 gap-3 sm:auto-rows-[15rem] sm:gap-4 md:grid-cols-4',
          circles: 'flex flex-wrap justify-center gap-x-6 gap-y-6 sm:gap-x-10',
          row: 'push-row',
        }[layout]
      }
    >
      {collections.map((c, i) => (
        <li
          key={c.id}
          className={cn('min-w-0', round && 'w-28 text-center sm:w-40', layout === 'row' && 'w-52 sm:w-72', layout === 'wide' && 'md:last:odd:col-span-2', layout === 'overlay' && 'max-md:last:odd:col-span-2', layout === 'mosaic' && (i % 4 === 0 ? 'col-span-2 row-span-2' : i % 4 === 1 || collections.length === 3 ? 'col-span-2' : ''), layout === 'mosaic' && collections.length === 2 && 'row-span-2')}
        >
          <Link href={collectionPath(c)} className={cn('group block rounded-xl outline-offset-4 focus-visible:outline-2', on && 'on-photo relative h-full overflow-hidden')}>
            <div className={cn('overflow-hidden bg-muted', layout !== 'arches' && !round && 'rounded-[calc(var(--radius)*1.4)]', shape, on ? 'size-full' : 'mb-3', layout === 'mosaic' && 'h-full')}>
              <Picture src={c.cover_url} alt={c.name} className={ZOOM} />
            </div>
            {on ? (
              <span className="absolute inset-0 flex items-end rounded-[calc(var(--radius)*1.4)] bg-linear-to-t from-black/75 via-black/25 to-transparent p-4 sm:p-6">
                <Heading className={cn('type-title min-w-0 underline-offset-4 group-hover:underline', layout !== 'wide' && 'max-md:text-base!')}>{c.name}</Heading>
              </span>
            ) : (
              <div className={cn('collection-words', layout === 'arches' && 'text-center')}>
                <Heading className="font-medium break-words underline-offset-4 group-hover:underline">{c.name}</Heading>
              </div>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}
