import type { ReactNode } from 'react';
import { cn } from 'cn';
import { isPainted } from '@/lib/look';
import type { HomeSection } from '@/lib/shop-types';
import { inPreview, read } from '@/lib/store';
import { Stars } from './stars';
import { Words } from './words';

type Quote = { quote: string; name: string; image_url: string; rating?: number };
export type GoodReview = { id: string; rating: number; body: string; author: string; product: string };

/** What customers said: written down by the owner, or the best reviews in the store. */
export async function Quotes({ section: s, titled, aside }: {
  section: Extract<HomeSection, { type: 'quotes' }>;
  titled: (children: ReactNode, center?: boolean) => ReactNode;
  aside: (children: ReactNode) => ReactNode;
}): Promise<ReactNode> {
  const real = s.from === 'reviews';
  const items: Quote[] = real
    ? (await read<{ items: GoodReview[] }>('/v1/store/reviews')).items.map((r) => ({ quote: r.body, name: `${r.author}, about ${r.product}`, image_url: '', rating: r.rating }))
    : s.items;
  const shown = items.map((q, i) => ({ ...q, i })).filter((q) => q.quote || (inPreview() && !real));
  if (!shown.length) return null;
  const one = (q: (typeof shown)[number], { large, className }: { large?: boolean; className?: string }) => {
    const text = cn(large ? 'type-title font-normal' : 'leading-relaxed text-pretty', 'break-words whitespace-pre-line');
    const by = cn('mt-4 text-sm opacity-80', large && 'mt-6');
    return (
      <figure key={q.i} className={cn('min-w-0', className)}>
        {q.image_url && <img src={q.image_url} alt="" loading="lazy" className={cn('mb-4 size-14 rounded-full object-cover', large && 'mx-auto size-20')} />}
        {q.rating && (
          <span className={cn('mb-3 flex', large && 'justify-center')}>
            <Stars rating={q.rating} />
          </span>
        )}
        {real ? (
          <>
            <blockquote className={text}>{q.quote}</blockquote>
            <figcaption className={by}>{q.name}</figcaption>
          </>
        ) : (
          <>
            <Words as="blockquote" text={q.quote} hint="What a customer told you" at={`items.${q.i}.quote`} el="item_text" max={600} lines own={s.styles.item_text} className={text} />
            <Words as="figcaption" text={q.name} hint="Who said it" at={`items.${q.i}.name`} el="item_title" max={80} own={s.styles.item_title} className={by} />
          </>
        )}
      </figure>
    );
  };
  const card = cn('rounded-[calc(var(--radius)*1.4)] p-6', !isPainted(s) ? 'tone-soft' : 'bg-card');
  switch (s.layout) {
    case 'cards':
      return titled(<div className={cn('grid gap-4 sm:gap-6', shown.length > 1 && 'md:grid-cols-2', shown.length > 2 && 'lg:grid-cols-3')}>{shown.slice(0, 6).map((q) => one(q, { className: card }))}</div>);
    case 'wall':
      return titled(<div className="gap-6 sm:columns-2 lg:columns-3">{shown.map((q) => one(q, { className: cn(card, 'mb-6 break-inside-avoid') }))}</div>);
    case 'row':
      return titled(<div className="push-row sm:gap-6">{shown.map((q) => one(q, { className: cn(card, 'w-72 sm:w-96') }))}</div>);
    case 'big':
      return titled(one(shown[0], { large: true, className: 'mx-auto max-w-3xl text-center' }), true);
    case 'side':
      return aside(<div className="divide-y divide-current/20 border-y border-current/20">{shown.slice(0, 5).map((q) => one(q, { className: 'py-6' }))}</div>);
  }
}
