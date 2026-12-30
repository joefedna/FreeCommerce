import type { CSSProperties, ReactNode } from 'react';
import { cn } from 'cn';
import { Link } from '@/components/link';
import { Button } from '@/components/ui/button';
import { collectionPath } from '@/lib/listing';
import { isPainted, look, paint } from '@/lib/look';
import type { HomeSection, Product, Store } from '@/lib/shop-types';
import { inPreview, readIfThere } from '@/lib/store';
import { playable } from '@/lib/video';
import type { Block, Style } from '@/src/lib/sections';
import { waysToReach } from './contact-section';
import { QuestionList } from './home-section';
import { Icon } from './icon';
import { Picture } from './picture';
import { ProductCard } from './product-card';
import { VideoFrame } from './video-frame';
import { Words } from './words';

/** Whether a block has something to show to shoppers. */
export function blockFilled(block: Block) {
  switch (block.type) {
    case 'heading':
    case 'text':
    case 'list':
    case 'quote':
      return Boolean(block.text);
    case 'button':
    case 'image':
      return Boolean(block.url);
    case 'video':
      return playable(block.url) !== null;
    case 'product':
      return Boolean(block.product_id);
    case 'collection':
      return Boolean(block.collection_id);
    case 'tile':
      return Boolean(block.image_url || block.title);
    case 'icon':
      return Boolean(block.title || block.text);
    case 'number':
      return Boolean(block.value);
    case 'photos':
      return block.images.some(Boolean);
    case 'questions':
      return block.items.some((q) => q.question && q.answer);
    default:
      return true;
  }
}

const Empty = ({ el, children }: { el: string; children: ReactNode }) => (
  <div data-el={el} className="mt-4 grid min-h-32 place-items-center rounded-lg border border-dashed border-current/30 p-4 text-center text-sm opacity-70 first:mt-0">
    {children}
  </div>
);

const ROUND = 'rounded-[calc(var(--radius)*1.4)]';
const SHAPES = { square: 'aspect-square', tall: 'aspect-[3/4]', wide: 'aspect-[16/9]' };

function Tile({ block, el, flush }: { block: Extract<Block, { type: 'tile' }>; el: string; flush: boolean }) {
  const preview = inPreview();
  const title = (className: string) => <Words as="h3" text={block.title} hint="Write a heading" at={`${el}.title`} max={80} className={className} />;
  const text = (className: string) => <Words text={block.text} hint="A line about it" at={`${el}.text`} max={300} className={className} />;
  const press = (block.button_text || preview) && (
    <span className="mt-3 inline-block border-b border-current pb-0.5 text-sm font-medium">
      <Words as="span" text={block.button_text} hint="Text on the link" at={`${el}.button_text`} max={40} />
    </span>
  );
  const picture = block.image_url ? (
    <Picture src={block.image_url} alt="" className="transition-transform duration-500 motion-safe:group-hover:scale-[1.03]" />
  ) : (
    <span className="grid size-full place-items-center bg-(--ink)/70 text-sm text-(--paper)">{preview && 'Choose a photo'}</span>
  );
  const inside =
    block.place === 'on' ? (
      <span className={cn('on-photo relative block overflow-hidden', !flush && ROUND, SHAPES[block.shape])}>
        <span className="absolute inset-0">{picture}</span>
        <span className="absolute inset-0 flex flex-col justify-end bg-linear-to-t from-black/75 via-black/30 to-transparent p-5 sm:p-7">
          <span className="block">
            {title('type-title')}
            {text('mt-1.5 text-sm break-words')}
            {press}
          </span>
        </span>
      </span>
    ) : (
      <span className="block">
        <span className={cn('block overflow-hidden bg-muted', !flush && ROUND, SHAPES[block.shape])}>{picture}</span>
        <span className="mt-4 block">
          {title('type-small')}
          {text('mt-1.5 text-sm leading-relaxed break-words opacity-85')}
          {press}
        </span>
      </span>
    );
  // Only things that belong in a line of text may be in a link, so the words are drawn as blocks by their classes.
  return block.button_url ? (
    <Link href={block.button_url} className="group block outline-offset-4 focus-visible:outline-2">
      {inside}
    </Link>
  ) : (
    <div className="group">{inside}</div>
  );
}

type BlockProps = { block: Block; el: string; store: Store; flush: boolean };

/** A block on a colour of its own: the box takes the colour and the place, and the letters stay with the block. */
function BlockView({ block, ...rest }: BlockProps) {
  const colour = block.type === 'button' ? null : paint(block.look);
  if (!colour) return <BlockItself block={block} {...rest} />;
  const split = ({ size, weight, font, ...box }: Style) => [{ size, weight, font }, box];
  const [letters, box] = split(block.look.all);
  const [phoneLetters, phoneBox] = split(block.look.phone);
  const looks = look({ all: box, phone: phoneBox });
  return (
    <div {...looks} style={{ ...looks.style, ...colour.style }} className={cn(colour.className, 'mt-4 p-5 first:mt-0 sm:p-6', !rest.flush && ROUND)}>
      <BlockItself block={{ ...block, look: { all: letters, phone: phoneLetters } }} {...rest} />
    </div>
  );
}

async function BlockItself({ block, el, store, flush }: BlockProps) {
  const own = look(block.look);
  const at = `${el}.text`;
  const wrap = (children: ReactNode, className?: string) => (
    <div data-el={el} {...own} className={cn('mt-4 first:mt-0', className)}>
      {children}
    </div>
  );
  switch (block.type) {
    case 'heading':
      return <Words as="h2" text={block.text} hint="Write a heading" at={at} el={el} max={200} own={block.look} className="type-title mt-6 first:mt-0" />;
    case 'text':
      return <Words text={block.text} hint="Write some text" at={at} el={el} max={5000} lines own={block.look} className="mt-4 max-w-prose leading-relaxed break-words whitespace-pre-line first:mt-0" />;
    case 'button': {
      const outline = block.kind === 'outline';
      return (
        <Button
          asChild
          size="lg"
          variant={outline ? 'outline' : 'default'}
          className={cn('mt-6 flex w-fit first:mt-0', outline && 'border-current bg-transparent text-inherit hover:bg-transparent hover:text-inherit hover:opacity-80 dark:border-current dark:bg-transparent')}
        >
          <Link href={block.url || '#'} data-el={el} {...own}>
            <Words as="span" text={block.text} instead="Read more" at={at} max={40} />
          </Link>
        </Button>
      );
    }
    case 'image': {
      if (!block.url) return <Empty el={el}>Click to choose a photo</Empty>;
      const image = <img src={block.url} alt={block.alt} loading="lazy" decoding="async" className={cn('w-full', flush ? '' : 'photo')} />;
      return wrap(block.link ? <Link href={block.link}>{image}</Link> : image);
    }
    case 'video': {
      const video = playable(block.url);
      if (!video) return <Empty el={el}>{block.url ? 'This address is not a video from YouTube or Vimeo, or an .mp4 file' : 'Click to add a video'}</Empty>;
      return wrap(<VideoFrame video={video} title="Video" still={inPreview()} />);
    }
    case 'product': {
      const product = block.product_id ? await readIfThere<Product>(`/v1/products/${encodeURIComponent(block.product_id)}`) : null;
      if (!product?.variants.length) {
        return inPreview() ? <Empty el={el}>{block.product_id ? 'This product is not in the store any more' : 'Click to choose a product'}</Empty> : null;
      }
      return (
        <ul data-el={el} {...own} className="mt-4 max-w-sm first:mt-0">
          <ProductCard product={product} />
        </ul>
      );
    }
    case 'collection': {
      const collection = store.categories.find((c) => c.id === block.collection_id && c.product_count > 0);
      if (!collection) return inPreview() ? <Empty el={el}>Click to choose a collection</Empty> : null;
      return wrap(
        <Link href={collectionPath(collection)} className="group block outline-offset-4 focus-visible:outline-2">
          <span className={cn('mb-3 block aspect-square overflow-hidden bg-muted', !flush && ROUND)}>
            <Picture src={collection.cover_url} alt="" />
          </span>
          <span className="font-medium underline-offset-4 group-hover:underline">{collection.name}</span>
        </Link>
      );
    }
    case 'tile':
      return wrap(<Tile block={block} el={el} flush={flush} />);
    case 'icon':
      return wrap(
        <>
          <Icon name={block.icon} className="mb-3 size-7 text-primary [[data-s~=to-center]>&]:mx-auto" />
          <Words as="h3" text={block.title} hint="Write a heading" at={`${el}.title`} max={80} className="type-small" />
          <Words text={block.text} hint="A line about it" at={at} max={300} lines className="mt-1.5 leading-relaxed break-words whitespace-pre-line opacity-85" />
        </>
      );
    case 'list': {
      const lines = block.text.split('\n').filter((l) => l.trim());
      if (!lines.length) return <Empty el={el}>Click to write a list</Empty>;
      return (
        <ul data-el={el} {...own} className="mt-4 space-y-2.5 first:mt-0">
          {lines.map((l, i) => (
            <li key={i} className="flex gap-3">
              {block.icon ? <Icon name={block.icon} className="size-5 shrink-0 translate-y-0.5 text-primary" /> : <span aria-hidden className="mt-2.5 size-1.5 shrink-0 rounded-full bg-current" />}
              <span className="min-w-0 break-words">{l}</span>
            </li>
          ))}
        </ul>
      );
    }
    case 'quote':
      return wrap(
        <figure className="border-l-2 border-primary pl-5">
          <Words as="blockquote" text={block.text} hint="What someone said" at={at} max={600} lines className="type-small font-normal whitespace-pre-line" />
          <Words as="figcaption" text={block.name} hint="Who said it" at={`${el}.name`} max={80} className="mt-3 text-sm opacity-80" />
        </figure>,
        'mt-6'
      );
    case 'number':
      return wrap(
        <>
          <Words text={block.value} hint="1,200" at={`${el}.value`} max={20} className="type-big tabular-nums" />
          <Words text={block.text} hint="What it counts" at={at} max={120} className="mt-1 text-sm opacity-85" />
        </>
      );
    case 'photos': {
      const images = block.images.filter(Boolean);
      if (!images.length) return <Empty el={el}>Click to add photos</Empty>;
      return wrap(
        <ul className={cn('grid gap-3', images.length > 1 && 'grid-cols-2')}>
          {images.map((src) => (
            <li key={src}>
              <img src={src} alt="" loading="lazy" className="photo aspect-square w-full" />
            </li>
          ))}
        </ul>
      );
    }
    case 'questions':
      return wrap(<QuestionList items={block.items} at={`${el}.`} />);
    case 'social': {
      const ways = waysToReach(store.appearance).filter((w) => w.href);
      if (!ways.length) return inPreview() ? <Empty el={el}>Your links appear here. Fill them in under Footer.</Empty> : null;
      return wrap(
        <ul className="flex flex-wrap gap-3">
          {ways.map((w) => (
            <li key={w.name}>
              <a href={w.href} {...(w.away && { target: '_blank', rel: 'noopener' })} className="flex min-h-11 items-center gap-2 rounded-full border border-current/40 px-4 text-sm font-medium hover:bg-foreground hover:text-background">
                <Icon name={w.icon} className="size-4" /> {w.name}
              </a>
            </li>
          ))}
        </ul>
      );
    }
    case 'line':
      return <hr data-el={el} {...own} className="my-6 border-t-(length:--line,1px) border-current/40 first:mt-0" />;
    case 'space':
      return <div data-el={el} aria-hidden style={{ height: block.height }} />;
  }
}

/** Columns with anything in them, next to each other on a computer. */
export function FreeSection({ section, store }: { section: Extract<HomeSection, { type: 'free' }>; store: Store }) {
  const preview = inPreview();
  const { columns, gap, phone } = section;
  const flush = gap === 'none';
  const many = columns.length > 4;
  return (
    <div
      style={{ '--columns': columns.map((c) => `minmax(0, ${c.span}fr)`).join(' ') } as CSSProperties}
      className={cn(
        phone === 'row' ? 'max-md:push-row md:grid' : phone === 'pairs' ? 'grid max-md:grid-cols-2' : 'grid',
        many ? 'md:max-lg:grid-cols-3 lg:grid-cols-(--columns)' : 'md:grid-cols-(--columns)',
        { none: '', small: 'gap-4 sm:gap-5', normal: 'gap-8 lg:gap-12' }[gap],
        section.middle ? 'items-center' : columns.some(isPainted) ? 'items-stretch' : 'items-start'
      )}
    >
      {columns.map((column, c) => {
        const painted = isPainted(column);
        const colour = paint({ all: { background: column.background }, phone: {} });
        return (
        <div
          key={c}
          style={colour?.style}
          data-col={preview ? c : undefined}
          className={cn('min-w-0', phone === 'row' && 'max-md:w-64', painted && cn(colour?.className ?? `tone-${column.tone}`, 'p-6 sm:p-9', !flush && ROUND), column.center && 'flex flex-col justify-center')}
        >
          {column.blocks.map((block, b) => (preview || blockFilled(block)) && <BlockView key={b} block={block} el={`columns.${c}.blocks.${b}`} store={store} flush={flush && !painted} />)}
          {preview && column.blocks.length === 0 && (
            <button type="button" data-add={c} className="grid min-h-40 w-full place-items-center rounded-lg border border-dashed border-current/30 p-4 text-sm opacity-70 hover:opacity-100">
              Add something here
            </button>
          )}
        </div>
        );
      })}
    </div>
  );
}
