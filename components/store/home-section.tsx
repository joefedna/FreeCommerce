import type { ReactNode } from 'react';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { cn } from 'cn';
import { Link } from '@/components/link';
import { Button } from '@/components/ui/button';
import { collectionPath } from '@/lib/listing';
import { isPainted, look, paint } from '@/lib/look';
import type { HomeSection as Section, ProductList as List, Store } from '@/lib/shop-types';
import { inPreview, read } from '@/lib/store';
import { playable } from '@/lib/video';
import type { Part, SectionType } from '@/src/lib/layouts';
import { CollectionGrid } from './collection-grid';
import { ContactSection } from './contact-section';
import { Countdown } from './countdown';
import { FreeSection, blockFilled } from './free-section';
import { FILLED, Hero } from './hero';
import { Icon } from './icon';
import { Photo } from './photo';
import { ProductCard, ProductGrid, ProductLine } from './product-card';
import { ProductList } from './product-list';
import { Quotes } from './quotes';
import { VideoFrame } from './video-frame';
import { Words } from './words';

type Of<T extends SectionType> = Extract<Section, { type: T }>;
/** What the page itself puts between the sections, such as the cart. */
export type PagePart = (section: Of<'part'>) => ReactNode;
export type PageParts = Partial<Record<Part, PagePart>>;

export const Heading = ({ section, instead, className, as = 'h2' }: { section: Section; instead?: string; className?: string; as?: 'h1' | 'h2' }) => (
  <Words as={as} text={section.title} instead={instead} hint="Write a heading" at="title" el="title" max={80} own={section.styles.title} className={cn(as === 'h1' ? 'type-mid' : 'type-title', className)} />
);
const Text = ({ section, hint, className, max = 2000 }: { section: Section & { text: string }; hint: string; className?: string; max?: number }) => (
  <Words text={section.text} hint={hint} at="text" el="text" max={max} lines own={section.styles.text} className={cn('mt-4 leading-relaxed text-pretty break-words whitespace-pre-line', className)} />
);

const ViewAll = ({ href, title }: { href: string; title: string }) => (
  <Link href={href} className="shrink-0 text-sm underline underline-offset-4">
    View all<span className="sr-only"> of {title}</span>
  </Link>
);
function Titled({ section, instead, href, center, children }: { section: Section; instead?: string; href?: string; center?: boolean; children: ReactNode }) {
  const title = section.title || instead;
  return (
    <>
      {(title || inPreview()) && (
        <div className={cn('mb-6 flex items-baseline justify-between gap-4', center && 'flex-col items-center text-center')}>
          <Heading section={section} instead={instead} className={cn('min-w-0', !center && 'flex-1')} />
          {href && <ViewAll href={href} title={title ?? ''} />}
        </div>
      )}
      {children}
    </>
  );
}
/** The heading on the left and the rest beside it. */
const Aside = ({ section, instead, under, children }: { section: Section; instead?: string; under?: ReactNode; children: ReactNode }) => (
  <div className="grid gap-x-14 gap-y-6 md:grid-cols-[1fr_2fr]">
    <div className="min-w-0">
      <Heading section={section} instead={instead} />
      {under}
    </div>
    <div className="min-w-0">{children}</div>
  </div>
);

/** Whether a banner reaches the edges of its section, so that there is no space around it. */
const fills = (s: Section) =>
  (s.type === 'banner' && FILLED.includes(s.layout) && (Boolean(s.image_url) || s.layout.startsWith('halves'))) ||
  (s.type === 'story' && s.layout === 'cover' && Boolean(s.image_url)) ||
  (s.type === 'countdown' && s.layout === 'photo' && Boolean(s.image_url)) ||
  (s.type === 'photos' && s.layout === 'strip') ||
  (s.type === 'free' && s.gap === 'none');

/** The section itself: its colour, the space in it, and how wide it is. */
function Box({ section, children }: { section: Section; children: ReactNode }) {
  const own = section.styles.box;
  const painted = isPainted(section);
  const colour = paint(own);
  const looks = look(own);
  const edge = fills(section);
  const thin = section.type === 'ticker';
  return (
    <div
      data-box
      {...looks}
      style={{ ...looks.style, ...colour?.style }}
      className={cn(
        colour ? colour.className : section.tone !== 'none' && `tone-${section.tone}`,
        painted && !edge && !thin && 'painted',
        thin && 'overflow-hidden',
        section.wide ? cn('band', !painted && !edge && !thin && 'px-4 sm:px-6') : painted && 'overflow-hidden rounded-[calc(var(--radius)*1.4)]'
      )}
    >
      {section.wide && painted && !edge && !thin ? <div className="mx-auto max-w-[calc(var(--page,80rem)-3rem)]">{children}</div> : children}
    </div>
  );
}

type WithButton = Extract<Section, { button_url: string }>;
const Action = ({ section, className }: { section: WithButton; className?: string }) =>
  section.button_url && (
    <Button asChild size="lg" className={cn('mt-6 flex w-fit', className)}>
      <Link href={section.button_url} data-el={inPreview() ? 'button' : undefined} {...look(section.styles.button)}>
        <Words as="span" text={section.button_text} instead="Read more" at="button_text" max={40} />
      </Link>
    </Button>
  );

/** Whether shoppers get to see it. The ones with collections find out while they are drawn. */
function filled(section: Section) {
  switch (section.type) {
    case 'banner':
      return Boolean(section.title || section.image_url);
    case 'story':
      return Boolean(section.text || section.image_url);
    case 'text':
      return Boolean(section.text);
    case 'points':
    case 'steps':
      return section.items.some((p) => p.title || p.text);
    case 'questions':
      return section.items.some((q) => q.question && q.answer);
    case 'photos':
    case 'logos':
      return section.images.some(Boolean);
    case 'numbers':
      return section.items.some((n) => n.value);
    case 'ticker':
      return section.items.some((n) => n.text);
    case 'quotes':
      return section.from === 'reviews' || section.items.some((q) => q.quote);
    case 'countdown':
      return Boolean(section.ends_at);
    case 'video':
      return playable(section.url) !== null;
    case 'free':
      return section.columns.some((c) => c.blocks.some(blockFilled));
    default:
      return true;
  }
}

function Banner({ section: s }: { section: Of<'banner'> }) {
  return (
    <Hero title={s.title} text={s.text} photo={s.image_url} more={s.more_images} layout={s.layout} painted={isPainted(s)} button={{ text: s.button_text, url: s.button_url }} styles={s.styles} wide={s.wide} />
  );
}

async function Collection({ section, store }: { section: Of<'collection'>; store: Store }) {
  const collection = store.categories.find((c) => c.id === section.collection_id && c.product_count > 0)!;
  const { items } = await read<List>(`/v1/products?${new URLSearchParams({ category: collection.id, limit: String(section.limit) })}`);
  const products = items.filter((p) => p.variants.length);
  const title = { section, instead: collection.name };
  const href = collectionPath(collection);
  switch (section.layout) {
    case 'grid':
      return (
        <Titled {...title} href={href}>
          <ProductGrid products={products} perRow={section.per_row} />
        </Titled>
      );
    case 'row':
      return (
        <Titled {...title} href={href}>
          <ul className="push-row sm:gap-6">
            {products.map((p) => (
              <ProductCard key={p.id} product={p} className="w-44 sm:w-64" />
            ))}
          </ul>
        </Titled>
      );
    case 'spotlight': {
      // Two or four beside the large one. More start a row of their own, so that no place stays empty.
      const beside = products.length >= 5 ? 4 : 2;
      const shown = products.length > 2 ? products.slice(0, 1 + beside + Math.floor((products.length - 1 - beside) / 4) * 4) : products;
      const large = shown.length > 2;
      return (
        <Titled {...title} href={href}>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-6 lg:grid-cols-4">
            {shown.map((p, i) => (
              <ProductCard key={p.id} product={p} large={i === 0 && large} className={i === 0 && large ? cn('col-span-2 min-h-96', beside === 4 ? 'lg:row-span-2' : 'lg:min-h-0 lg:[&_.product-photo]:aspect-auto!') : ''} />
            ))}
          </ul>
        </Titled>
      );
    }
    case 'list':
      return (
        <Titled {...title} href={href}>
          <ul className="grid gap-x-10 border-t sm:grid-cols-2 lg:grid-cols-3">
            {products.map((p) => (
              <ProductLine key={p.id} product={p} />
            ))}
          </ul>
        </Titled>
      );
    case 'side':
      return (
        <div className="grid items-center gap-x-10 gap-y-6 lg:grid-cols-[1fr_3fr]">
          <div className="min-w-0">
            <Heading {...title} className="type-mid" />
            {collection.description && <p className="mt-3 line-clamp-4 text-muted-foreground">{collection.description}</p>}
            <Button asChild variant="outline" className="mt-5 bg-transparent">
              <Link href={href}>
                View all<span className="sr-only"> of {title.section.title || collection.name}</span> <ArrowRight aria-hidden />
              </Link>
            </Button>
          </div>
          <ul className="push-row min-w-0 sm:gap-6">
            {products.map((p) => (
              <ProductCard key={p.id} product={p} className="w-44 sm:w-60" />
            ))}
          </ul>
        </div>
      );
    case 'uneven': {
      // One alone in the last row would leave a hole beside it, so it waits behind "View all".
      const perRow = section.per_row > 2 ? 3 : 2;
      const even = products.length > perRow && products.length % perRow === 1 ? products.slice(0, -1) : products;
      return (
        <Titled {...title} href={href}>
          <ul className={cn('grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-8', section.per_row > 2 && 'md:grid-cols-3')}>
            {even.map((p, i) => (
              <ProductCard key={p.id} product={p} className={cn(i % 2 === 1 && 'max-md:mt-10 max-md:-mb-10', section.per_row > 2 ? i % 3 === 1 && 'md:mt-16 md:-mb-16' : i % 2 === 1 && 'md:mt-16 md:-mb-16')} />
            ))}
          </ul>
          <div className="h-10 md:h-16" />
        </Titled>
      );
    }
  }
}

function Story({ section: s }: { section: Of<'story'> }) {
  const words = (
    <>
      <Heading section={s} />
      <Text section={s} hint="Tell shoppers who makes your products, and why" />
      <Action section={s} />
    </>
  );
  const picture = Boolean(s.image_url) || inPreview();
  const right = s.image_side === 'right';
  const photo = (className: string) => <Photo src={s.image_url} own={s.styles.image} className={className} />;
  if (!picture) return <div className="max-w-prose min-w-0">{words}</div>;
  switch (s.layout) {
    case 'side':
      return (
        <div className="grid items-center gap-8 md:grid-cols-2 lg:gap-14">
          {photo(cn('aspect-[4/3]', right && 'md:order-last'))}
          <div className="max-w-prose min-w-0">{words}</div>
        </div>
      );
    case 'arch':
      return (
        <div className="grid items-center gap-8 md:grid-cols-2 lg:gap-14">
          {photo(cn('arch mx-auto aspect-[4/5] max-w-sm', right && 'md:order-last'))}
          <div className="max-w-prose min-w-0">{words}</div>
        </div>
      );
    case 'wide':
      return (
        <div className={cn('grid items-end gap-8 lg:gap-14', right ? 'md:grid-cols-[1fr_2fr]' : 'md:grid-cols-[2fr_1fr]')}>
          {photo(cn('aspect-[4/3]', right && 'md:order-last'))}
          <div className="min-w-0">{words}</div>
        </div>
      );
    case 'overlap':
      return (
        <div className="grid items-center md:grid-cols-12">
          {photo(cn('aspect-[4/3] md:row-start-1', right ? 'md:col-span-8 md:col-start-5' : 'md:col-span-8 md:col-start-1'))}
          <div className={cn('relative min-w-0 bg-background p-6 max-md:mx-4 max-md:-mt-12 sm:p-10 md:col-span-6 md:row-start-1', right ? 'md:col-start-1' : 'md:col-start-7')}>{words}</div>
        </div>
      );
    case 'panel':
      return (
        <div className={cn('grid overflow-hidden rounded-[calc(var(--radius)*1.4)] md:grid-cols-2', !isPainted(s) && 'tone-soft')}>
          {photo(cn('h-full min-h-72 rounded-none', right && 'md:order-last'))}
          <div className="flex min-w-0 flex-col justify-center p-6 sm:p-12">{words}</div>
        </div>
      );
    case 'cover':
      if (!s.image_url) return <div className="max-w-prose min-w-0">{words}</div>;
      return (
        <div className={cn('on-photo relative flex min-h-96 items-center overflow-hidden p-6 sm:min-h-[32rem] sm:p-14', !s.wide && 'rounded-[calc(var(--radius)*1.4)]')}>
          <img src={s.image_url} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />
          <span className="absolute inset-0 bg-black/55" />
          <div className={cn('relative w-full', s.wide && 'mx-auto max-w-[calc(var(--page,80rem)-3rem)]')}>
            <div className={cn('max-w-prose min-w-0', right && 'ml-auto')}>{words}</div>
          </div>
        </div>
      );
    case 'stack':
      return (
        <div className="mx-auto max-w-3xl text-center">
          {photo('aspect-[16/9]')}
          <div className="mt-8">
            <Heading section={s} />
            <Text section={s} hint="Tell shoppers who makes your products, and why" className="mx-auto max-w-prose" />
            <Action section={s} className="mx-auto" />
          </div>
        </div>
      );
    case 'offset':
      return (
        <div className="grid gap-x-14 gap-y-6 md:grid-cols-12">
          <div className={cn('min-w-0 md:col-span-5 md:pt-24', right ? '' : 'md:order-last')}>{words}</div>
          {photo('aspect-[4/5] md:col-span-7')}
        </div>
      );
  }
}

function TextSection({ section: s }: { section: Of<'text'> }) {
  const center = s.align === 'center';
  const hint = 'Write something about your store';
  switch (s.layout) {
    case 'plain':
      return (
        <div className={cn('max-w-2xl', center && 'mx-auto text-center')}>
          <Heading section={s} />
          <Text section={s} hint={hint} className="sm:text-lg" />
          <Action section={s} className={center ? 'mx-auto' : ''} />
        </div>
      );
    case 'statement':
      return (
        <div className={cn('max-w-5xl', center && 'mx-auto text-center')}>
          <Heading section={s} className="mb-4 text-base" />
          <Words as={s.title ? 'p' : 'h2'} text={s.text} hint={hint} at="text" el="text" max={2000} lines own={s.styles.text} className="type-mid leading-snug whitespace-pre-line" />
          <Action section={s} className={cn('mt-8', center && 'mx-auto')} />
        </div>
      );
    case 'columns':
      return (
        <Aside section={s}>
          <Text section={s} hint={hint} className="mt-0 max-w-prose sm:text-lg" />
          <Action section={s} />
        </Aside>
      );
    case 'card':
      return (
        <div className={cn('mx-auto max-w-3xl rounded-[calc(var(--radius)*1.4)] p-6 sm:p-12', center && 'text-center', !isPainted(s) ? 'tone-soft' : 'border-(length:--line,1px)')}>
          <Heading section={s} />
          <Text section={s} hint={hint} />
          <Action section={s} className={center ? 'mx-auto' : ''} />
        </div>
      );
    case 'ruled':
      return (
        <div className="grid gap-x-14 gap-y-3 border-y-(length:--line,1px) border-current/50 py-8 sm:py-10 md:grid-cols-2">
          <Heading section={s} />
          <div className="min-w-0">
            <Text section={s} hint={hint} className="mt-0" />
            <Action section={s} />
          </div>
        </div>
      );
    case 'quote':
      return (
        <figure className={cn('max-w-3xl', center && 'mx-auto text-center')}>
          <span aria-hidden className="type-hero block h-10 text-primary sm:h-14">
            &ldquo;
          </span>
          <Words as="blockquote" text={s.text} hint="A sentence that someone said" at="text" el="text" max={2000} lines own={s.styles.text} className="type-title font-normal whitespace-pre-line" />
          <Words as="figcaption" text={s.title} hint="Who said it" at="title" el="title" max={80} own={s.styles.title} className="mt-4 text-sm" />
          <Action section={s} className={center ? 'mx-auto' : ''} />
        </figure>
      );
  }
}

function Points({ section: s }: { section: Of<'points'> }) {
  const preview = inPreview();
  const { styles } = s;
  const items = s.items.map((p, i) => ({ ...p, i })).filter((p) => preview || p.title || p.text);
  const title = (i: number, text: string, className = 'font-medium') => (
    <Words as="h3" text={text} hint="A reason to buy" at={`items.${i}.title`} el="item_title" max={80} own={styles.item_title} className={cn('break-words', className)} />
  );
  const line = (i: number, text: string, className = 'mt-1.5 text-sm') => (
    <Words text={text} hint="A line about it" at={`items.${i}.text`} el="item_text" max={300} own={styles.item_text} className={cn('leading-relaxed break-words opacity-85', className)} />
  );
  const across = { 1: '', 2: 'sm:grid-cols-2', 4: 'sm:grid-cols-2 lg:grid-cols-4', 7: 'sm:grid-cols-2 lg:grid-cols-4', 8: 'sm:grid-cols-2 lg:grid-cols-4' }[items.length] ?? 'sm:grid-cols-2 lg:grid-cols-3';
  switch (s.layout) {
    case 'columns':
      return (
        <Titled section={s}>
          <ul className={cn('grid gap-x-10 gap-y-8', across)}>
            {items.map((p) => (
              <li key={p.i} className="min-w-0">
                <Icon name={p.icon} className="mb-3 size-6 text-primary" />
                {title(p.i, p.title)}
                {line(p.i, p.text)}
              </li>
            ))}
          </ul>
        </Titled>
      );
    case 'cards':
      return (
        <Titled section={s}>
          <ul className={cn('grid gap-4 sm:gap-6', across)}>
            {items.map((p) => (
              <li key={p.i} className={cn('min-w-0 rounded-[calc(var(--radius)*1.4)] p-6', !isPainted(s) ? 'tone-soft' : 'bg-card')}>
                <Icon name={p.icon} className="mb-6 size-7 text-primary" />
                {title(p.i, p.title, 'type-small')}
                {line(p.i, p.text)}
              </li>
            ))}
          </ul>
        </Titled>
      );
    case 'icons':
      return (
        <Titled section={s} center>
          <ul className="flex flex-wrap justify-center gap-x-10 gap-y-10">
            {items.map((p) => (
              <li key={p.i} className="w-full max-w-64 text-center">
                {p.icon && (
                  <span className="mx-auto mb-4 grid size-16 place-items-center rounded-full bg-primary text-primary-foreground">
                    <Icon name={p.icon} className="size-7" />
                  </span>
                )}
                {title(p.i, p.title, 'type-small')}
                {line(p.i, p.text)}
              </li>
            ))}
          </ul>
        </Titled>
      );
    case 'strip':
      return (
        <>
          {(s.title || preview) && <Heading section={s} className="mb-5" />}
          <ul className="grid gap-x-8 divide-current/20 border-y-(length:--line,1px) max-md:divide-y md:auto-cols-fr md:grid-flow-col">
            {items.map((p) => (
              <li key={p.i} className="flex min-w-0 items-center gap-4 py-5">
                <Icon name={p.icon} className="size-6 shrink-0 text-primary" />
                <div className="min-w-0">
                  {title(p.i, p.title)}
                  {line(p.i, p.text, 'text-sm')}
                </div>
              </li>
            ))}
          </ul>
        </>
      );
    case 'side':
      return (
        <Aside section={s}>
          <ul className="divide-y divide-current/20 border-y border-current/20">
            {items.map((p) => (
              <li key={p.i} className="grid min-w-0 gap-x-8 gap-y-1 py-5 sm:grid-cols-[1fr_1.5fr]">
                <span className="flex min-w-0 items-start gap-3">
                  <Icon name={p.icon} className="size-5 shrink-0 translate-y-0.5 text-primary" />
                  {title(p.i, p.title)}
                </span>
                {line(p.i, p.text, '')}
              </li>
            ))}
          </ul>
        </Aside>
      );
    case 'big':
      return (
        <Titled section={s}>
          <ul className="space-y-6 sm:space-y-8">
            {items.map((p) => (
              <li key={p.i} className="grid items-baseline gap-x-10 gap-y-2 border-t-(length:--line,1px) pt-5 md:grid-cols-[2fr_1fr]">
                {title(p.i, p.title, 'type-big')}
                {line(p.i, p.text, '')}
              </li>
            ))}
          </ul>
        </Titled>
      );
  }
}

export function QuestionList({ items, at, layout = 'lines', own }: { items: { question: string; answer: string }[]; at: string; layout?: Of<'questions'>['layout']; own?: Section['styles'] }) {
  const preview = inPreview();
  const shown = items.map((q, i) => ({ ...q, i })).filter((q) => preview || (q.question && q.answer));
  const ask = (q: (typeof shown)[number], className = 'min-w-0 flex-1 break-words') => (
    <Words as="span" text={q.question} hint="What shoppers ask" at={`${at}items.${q.i}.question`} el={own && 'item_title'} max={200} own={own?.item_title} className={className} />
  );
  const answer = (q: (typeof shown)[number], className: string) => (
    <Words text={q.answer} hint="Your answer" at={`${at}items.${q.i}.answer`} el={own && 'item_text'} max={2000} lines own={own?.item_text} className={cn('leading-relaxed break-words whitespace-pre-line opacity-85', className)} />
  );
  if (layout === 'open') {
    return (
      <div className="grid gap-x-14 gap-y-10 md:grid-cols-2">
        {shown.map((q) => (
          <div key={q.i} className="min-w-0">
            <h3>{ask(q, 'type-small block')}</h3>
            {answer(q, 'mt-2')}
          </div>
        ))}
      </div>
    );
  }
  const cards = layout === 'cards';
  return (
    <div className={cards ? 'space-y-3' : 'divide-y divide-current/20 border-y border-current/20'}>
      {shown.map((q) => (
        <details key={q.i} open={preview || undefined} className={cn('group', cards && 'rounded-[calc(var(--radius)*1.2)] bg-muted px-5')}>
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-medium [&::-webkit-details-marker]:hidden">
            {ask(q)}
            <ChevronDown aria-hidden className="size-4 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
          </summary>
          {answer(q, 'pb-5 max-w-prose')}
        </details>
      ))}
    </div>
  );
}

function Questions({ section: s }: { section: Of<'questions'> }) {
  const list = <QuestionList items={s.items} at="" layout={s.layout} own={s.styles} />;
  if (s.layout === 'side') return <Aside section={s}>{list}</Aside>;
  return (
    <Titled section={s}>
      {list}
    </Titled>
  );
}

/** How big a photo of the mosaic is. Some are twice as wide, so that the last row is always full. */
function sizeInMosaic(i: number, count: number) {
  if (count < 3) return count === 1 ? 'col-span-2 row-span-2 md:col-span-4' : 'md:col-span-2 md:row-span-2';
  if (i === 0) return 'col-span-2 row-span-2';
  const others = count - 1;
  const doubles = Math.ceil(others / 4) * 4 - others;
  return (doubles % 2 === 1 && i === 1) || (doubles > 1 && i > others - 2) ? 'col-span-2' : '';
}

function Photos({ section: s }: { section: Of<'photos'> }) {
  const images = s.images.filter(Boolean);
  const image = (src: string, className: string) => <img src={src} alt="" loading="lazy" decoding="async" className={cn('photo w-full', className)} />;
  const list = {
    grid: (
      <ul className={cn('grid grid-cols-2 gap-3 sm:gap-4', { 2: '', 3: 'md:grid-cols-3', 4: 'md:grid-cols-4', 5: 'md:grid-cols-5', 6: 'md:grid-cols-6' }[s.per_row])}>
        {images.map((src) => (
          <li key={src}>{image(src, 'aspect-square')}</li>
        ))}
      </ul>
    ),
    arches: (
      <ul className={cn('grid grid-cols-2 gap-4 sm:gap-6', { 2: '', 3: 'md:grid-cols-3', 4: 'md:grid-cols-4', 5: 'md:grid-cols-5', 6: 'md:grid-cols-6' }[s.per_row])}>
        {images.map((src) => (
          <li key={src}>{image(src, 'arch aspect-[3/4]')}</li>
        ))}
      </ul>
    ),
    mosaic: (
      <ul className="grid auto-rows-[9rem] grid-cols-2 gap-3 sm:auto-rows-[14rem] sm:gap-4 md:grid-cols-4">
        {images.map((src, i) => (
          <li key={src} className={cn('min-h-0', sizeInMosaic(i, images.length))}>
            {image(src, 'h-full')}
          </li>
        ))}
      </ul>
    ),
    row: (
      <ul className="push-row">
        {images.map((src) => (
          <li key={src}>{image(src, 'h-64 w-auto max-w-[80vw] sm:h-96')}</li>
        ))}
      </ul>
    ),
    masonry: (
      <ul className="columns-2 gap-3 sm:gap-4 md:columns-3">
        {images.map((src) => (
          <li key={src} className="mb-3 break-inside-avoid sm:mb-4">
            {image(src, 'h-auto')}
          </li>
        ))}
      </ul>
    ),
    strip: (
      <ul className="grid auto-cols-fr grid-flow-col max-sm:grid-flow-row max-sm:grid-cols-3">
        {images.slice(0, 6).map((src) => (
          <li key={src} className="min-w-0">
            {image(src, 'aspect-[3/4] rounded-none')}
          </li>
        ))}
      </ul>
    ),
    pair: (
      <ul className="grid gap-4 sm:gap-6 md:grid-cols-2">
        {images.map((src, i) => (
          <li key={src} className={i % 4 > 1 ? 'md:first:mt-0' : ''}>
            {image(src, 'aspect-[4/5]')}
          </li>
        ))}
      </ul>
    ),
  }[s.layout];
  return s.layout === 'strip' && !s.title && !inPreview() ? list : (
    <>
      {s.layout === 'strip' ? (s.title && <Heading section={s} className="mx-auto max-w-[calc(var(--page,80rem)-3rem)] py-6 max-sm:px-4" />) : null}
      {s.layout === 'strip' ? list : <Titled section={s}>{list}</Titled>}
    </>
  );
}

function Numbers({ section: s }: { section: Of<'numbers'> }) {
  const items = s.items.map((n, i) => ({ ...n, i })).filter((n) => inPreview() || n.value);
  return (
    <Titled section={s}>
      <dl className={cn('grid gap-6 sm:gap-10', { 1: '', 2: 'grid-cols-2', 3: 'sm:grid-cols-3', 4: 'grid-cols-2 lg:grid-cols-4' }[items.length] ?? 'grid-cols-2 lg:grid-cols-3', s.layout === 'cards' && 'sm:gap-6')}>
        {items.map((n) => (
          <div key={n.i} className={cn('flex min-w-0 flex-col-reverse justify-end', s.layout === 'cards' && cn('rounded-[calc(var(--radius)*1.4)] p-6', !isPainted(s) ? 'tone-soft' : 'bg-card'), s.layout === 'row' && 'border-l-(length:--line,1px) border-current/40 pl-5')}>
            <Words as="dt" text={n.label} hint="What it counts" at={`items.${n.i}.label`} el="item_text" max={120} own={s.styles.item_text} className="mt-1.5 text-sm break-words opacity-85" />
            <Words as="dd" text={n.value} hint="1,200" at={`items.${n.i}.value`} el="item_title" max={20} own={s.styles.item_title} className={cn(s.layout === 'big' ? 'type-hero' : 'type-big', 'tabular-nums')} />
          </div>
        ))}
      </dl>
    </Titled>
  );
}

function Steps({ section: s }: { section: Of<'steps'> }) {
  const items = s.items.map((p, i) => ({ ...p, i })).filter((p) => inPreview() || p.title || p.text);
  const list = s.layout === 'list';
  const body = (
    <ol className={list ? 'space-y-8' : cn('grid gap-x-10 gap-y-8', { 2: 'sm:grid-cols-2', 4: 'sm:grid-cols-2 lg:grid-cols-4' }[items.length] ?? 'md:grid-cols-3', s.layout === 'cards' && 'gap-4 sm:gap-6')}>
      {items.map((p, n) => (
        <li key={p.i} className={cn('min-w-0', list && 'flex gap-5', s.layout === 'cards' && cn('rounded-[calc(var(--radius)*1.4)] p-6', !isPainted(s) ? 'tone-soft' : 'bg-card'), s.layout === 'row' && 'border-t-(length:--line,1px) border-current/50 pt-4')}>
          <span aria-hidden className={cn('font-heading text-lg tabular-nums', list ? 'grid size-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground' : 'text-primary')}>
            {n + 1}
          </span>
          <div className={cn('min-w-0', !list && 'mt-3')}>
            <Words as="h3" text={p.title} hint="What happens" at={`items.${p.i}.title`} el="item_title" max={80} own={s.styles.item_title} className="type-small" />
            <Words text={p.text} hint="A line about it" at={`items.${p.i}.text`} el="item_text" max={300} own={s.styles.item_text} className="mt-1.5 leading-relaxed break-words opacity-85" />
          </div>
        </li>
      ))}
    </ol>
  );
  return list ? <Aside section={s}>{body}</Aside> : <Titled section={s}>{body}</Titled>;
}

function Logos({ section: s }: { section: Of<'logos'> }) {
  const images = s.images.filter(Boolean);
  const boxes = s.layout === 'boxes';
  return (
    <Titled section={s} center={s.layout === 'row'}>
      <ul className={s.layout === 'row' ? 'flex flex-wrap items-center justify-center gap-x-12 gap-y-8' : cn('grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6', boxes ? 'gap-3' : 'gap-8')}>
        {images.map((src) => (
          <li key={src} className={cn('grid place-items-center', boxes && 'rounded-(--radius) bg-white p-5')}>
            <img src={src} alt="" loading="lazy" className="h-10 max-w-36 object-contain sm:h-12" />
          </li>
        ))}
      </ul>
    </Titled>
  );
}

function Ticker({ section: s }: { section: Of<'ticker'> }) {
  const items = s.items.map((n, i) => ({ ...n, i })).filter((n) => inPreview() || n.text);
  const large = s.layout !== 'line';
  const once = (copy: boolean) => (
    <ul aria-hidden={copy || undefined}>
      {items.map((n) => (
        <li key={n.i} className={cn('flex items-center whitespace-nowrap', large ? 'gap-10 px-5' : 'gap-8 px-4')}>
          {copy ? (
            <span className={cn(large && 'type-big', s.layout === 'outline' && '[-webkit-text-stroke:1.5px_currentColor] [-webkit-text-fill-color:transparent]')}>{n.text}</span>
          ) : (
            <Words as="span" text={n.text} hint="A few words" at={`items.${n.i}.text`} el="item_title" max={120} own={s.styles.item_title} className={cn(large && 'type-big', s.layout === 'outline' && '[-webkit-text-stroke:1.5px_currentColor] [-webkit-text-fill-color:transparent]')} />
          )}
          <span aria-hidden className={cn('rounded-full bg-current', large ? 'size-3' : 'size-1.5')} />
        </li>
      ))}
    </ul>
  );
  // On the design page it stands still, so that the words can be clicked.
  return (
    <div className={cn('ticker font-medium', large ? 'py-4 sm:py-6' : 'py-3', inPreview() && '[&>*]:animate-none!')}>
      {once(false)}
      {once(true)}
    </div>
  );
}

function CountdownSection({ section: s }: { section: Of<'countdown'> }) {
  const words = (
    <>
      <Heading section={s} instead={inPreview() ? '' : undefined} className={s.layout === 'bar' ? '' : 'type-mid'} />
      <Text section={s} hint="What ends at that moment" max={300} className={s.layout === 'bar' ? 'mt-1' : ''} />
    </>
  );
  const clock = <Countdown to={s.ends_at} large={s.layout !== 'bar'} preview={inPreview()} />;
  if (s.layout === 'bar') {
    return (
      <div className={cn('flex flex-wrap items-center justify-between gap-x-10 gap-y-5', !isPainted(s) && 'tone-soft rounded-[calc(var(--radius)*1.4)] p-6')}>
        <div className="min-w-0 flex-1 basis-64">{words}</div>
        {clock}
        <Action section={s} className="mt-0" />
      </div>
    );
  }
  const inside = (
    <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
      {words}
      <div className="mt-8">{clock}</div>
      <Action section={s} className="mt-8" />
    </div>
  );
  if (s.layout === 'photo' && s.image_url) {
    return (
      <div className={cn('on-photo relative grid min-h-96 place-items-center overflow-hidden p-6 sm:p-14', !s.wide && 'rounded-[calc(var(--radius)*1.4)]')}>
        <img src={s.image_url} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />
        <span className="absolute inset-0 bg-black/60" />
        <div className="relative w-full">{inside}</div>
      </div>
    );
  }
  return inside;
}

function VideoSection({ section: s }: { section: Of<'video'> }) {
  const video = playable(s.url);
  const frame = video ? <VideoFrame video={video} title={s.title || 'Video'} still={inPreview()} /> : inPreview() ? <div className="photo grid aspect-video place-items-center border border-dashed border-current/30 text-sm">Add the address of a video</div> : null;
  const words = (
    <>
      <Heading section={s} />
      <Text section={s} hint="What there is to see" />
      <Action section={s} />
    </>
  );
  if (s.layout === 'side') {
    return (
      <div className="grid items-center gap-8 md:grid-cols-[1.6fr_1fr] lg:gap-14">
        {frame}
        <div className="min-w-0">{words}</div>
      </div>
    );
  }
  return (
    <div className={s.layout === 'frame' ? 'mx-auto max-w-3xl text-center' : ''}>
      <div className={cn('mb-7', s.layout === 'frame' ? '[&_[data-slot=button]]:mx-auto' : 'max-w-prose')}>{words}</div>
      <div className={s.layout === 'frame' ? 'rounded-[calc(var(--radius)*1.8)] border-(length:--line,1px) p-2 sm:p-4' : ''}>{frame}</div>
    </div>
  );
}

/** What a section shows. Null when its collection is empty or gone, or it has no photos. */
async function content(section: Section, store: Store, parts: PageParts): Promise<ReactNode> {
  const all = store.categories.filter((c) => c.product_count > 0);
  switch (section.type) {
    case 'part':
      return parts[section.name]?.(section) || null;
    case 'products':
      return (
        <Titled section={section} instead="All products">
          <ProductList inPage filters={{}} perRow={section.per_row} />
        </Titled>
      );
    case 'collections': {
      const chosen = section.collection_ids.length
        ? section.collection_ids.flatMap((id) => all.find((c) => c.id === id) ?? [])
        : all.filter((c) => c.in_menu && !c.parent_id);
      return chosen.length ? (
        <Titled section={section} instead="Shop by collection" href="/collections" center={section.layout === 'circles' || section.layout === 'arches'}>
          <CollectionGrid collections={chosen} heading="h3" layout={section.layout} perRow={section.per_row} />
        </Titled>
      ) : null;
    }
    case 'collection':
      return all.some((c) => c.id === section.collection_id) ? <Collection section={section} store={store} /> : null;
    case 'banner':
      return <Banner section={section} />;
    case 'story':
      return <Story section={section} />;
    case 'text':
      return <TextSection section={section} />;
    case 'points':
      return <Points section={section} />;
    case 'questions':
      return <Questions section={section} />;
    case 'photos':
      return section.images.some(Boolean) ? <Photos section={section} /> : null;
    case 'quotes':
      return Quotes({ section, titled: (children, center) => <Titled section={section} center={center}>{children}</Titled>, aside: (children) => <Aside section={section}>{children}</Aside> });
    case 'numbers':
      return <Numbers section={section} />;
    case 'steps':
      return <Steps section={section} />;
    case 'logos':
      return section.images.some(Boolean) ? <Logos section={section} /> : null;
    case 'ticker':
      return <Ticker section={section} />;
    case 'countdown':
      // A sale that is over is not announced any more.
      return !inPreview() && Date.parse(section.ends_at) <= Date.now() ? null : <CountdownSection section={section} />;
    case 'contact':
      return <ContactSection section={section} store={store} heading={<Heading section={section} instead="Contact" className="type-mid" />} />;
    case 'video':
      return <VideoSection section={section} />;
    case 'free':
      return <FreeSection section={section} store={store} />;
  }
}

const TO_CHOOSE: Partial<Record<SectionType, string>> = {
  collection: 'Choose a collection that has products.',
  collections: 'Collections appear here when they have products.',
  photos: 'Click to add photos.',
  logos: 'Click to add logos.',
  quotes: 'Reviews with four or five stars appear here when you have approved some.',
  part: 'This only shows when there is something in it.',
};

export async function HomeSection({ section, store, part, parts = {} }: { section: Section; store: Store; part: string; parts?: PageParts }) {
  const preview = inPreview();
  const ready = filled(section);
  if (!ready && !preview) return null;
  const shown = await content(section, store, parts);
  if (!shown && !preview) return null;
  const painted = isPainted(section) || fills(section);
  return (
    <section data-part={part} data-section={section.type} data-layout={'layout' in section ? section.layout : undefined} data-band={(section.wide && painted) || undefined} data-fixed={(section.type === 'part' && preview) || undefined}>
      <Box section={section}>
        {shown ?? (
          <div className="rounded-xl border border-dashed border-current/30 px-6 py-12 text-center">
            <p>{TO_CHOOSE[section.type]}</p>
          </div>
        )}
        {(!ready || !shown) && <p data-unfilled className="mt-4 text-sm opacity-70">Shoppers do not see this section until {section.type === 'part' ? 'then' : 'you fill it in'}.</p>}
      </Box>
    </section>
  );
}

/** The sections of a page, from top to bottom. */
export const Sections = ({ sections, store, parts }: { sections: Section[]; store: Store; parts?: PageParts }) => (
  <>
    {sections.map((section, i) => (
      <HomeSection key={i} section={section} store={store} part={`section-${i}`} parts={parts} />
    ))}
  </>
);
