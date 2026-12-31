import type { ReactNode } from 'react';
import { cn } from 'cn';
import { Link } from '@/components/link';
import { Button } from '@/components/ui/button';
import { look } from '@/lib/look';
import { inPreview } from '@/lib/store';
import type { LAYOUTS } from '@/src/lib/layouts';
import type { Styles } from '@/src/lib/sections';
import { Photo } from './photo';
import { Words } from './words';

export type BannerLayout = (typeof LAYOUTS.banner)[number];
/** The ones that are only words. */
export const NO_PHOTO: BannerLayout[] = ['plain', 'headline', 'boxed', 'strip'];
/** The ones whose photo does not reach the corner, so that buttons cannot stand on it. */
export const LOOSE: BannerLayout[] = [...NO_PHOTO, 'card', 'arch', 'circle', 'side-left', 'overlap', 'duo', 'mosaic'];
/** The ones that fill their section from edge to edge. */
export const FILLED: BannerLayout[] = ['photo', 'center', 'middle', 'tall', 'frame', 'card', 'halves', 'halves-left'];
/** Whether a single banner does so. Without a photo it is only words, except in the editor, which shows where the photo of halves goes. */
export const reachesEdges = (layout: BannerLayout, photo: string) => FILLED.includes(layout) && (Boolean(photo) || (layout.startsWith('halves') && inPreview()));

type Props = {
  title: string;
  text: string;
  photo: string;
  /** The second and third photo of the layouts that have them. */
  more?: string[];
  layout?: BannerLayout;
  button: { text: string; url: string };
  /** The one at the top, which has the main heading of the page. */
  first?: boolean;
  /** One of several, which are all as high as the highest one. */
  slide?: boolean;
  /** The heading when nobody wrote one. */
  name?: string;
  /** What the names of its texts start with. */
  at?: string;
  styles: Styles;
  /** From one side of the screen to the other. */
  wide?: boolean;
  /** It already has a colour behind it. */
  painted?: boolean;
  children?: ReactNode;
};

/** A photo with words on it, beside it or under it. Without a photo, only the words. */
export function Hero(props: Props) {
  const { title, text, photo, more = [], button, first, slide, name = '', at = '', styles, wide, painted, children } = props;
  const chosen = props.layout ?? 'photo';
  // Shoppers never see an empty place for a photo.
  const layout: BannerLayout | 'words' = !photo && !NO_PHOTO.includes(chosen) && (slide || !inPreview() || ['photo', 'center', 'middle', 'tall', 'frame', 'card'].includes(chosen)) ? 'words' : chosen;
  const large = first || slide;

  const heading = (className?: string) => (
    <Words as={first ? 'h1' : 'h2'} text={title} instead={name} hint="Write a heading" at={`${at}title`} el="title" max={large ? 120 : 80} own={styles.title} className={cn(large ? 'type-hero' : 'type-mid', 'max-w-3xl', className)} />
  );
  const line = (className?: string) => (
    <Words text={text} hint="Write a line under it" at={`${at}text`} el="text" max={300} lines own={styles.text} className={cn('mt-4 max-w-xl text-base text-pretty break-words whitespace-pre-line sm:text-lg', className)} />
  );
  const press = (className?: string) =>
    (photo || button.url) && (
      <Button asChild size="lg" className={cn('mt-7 flex w-fit', className)}>
        <Link href={button.url || '/products'} data-el={inPreview() ? 'button' : undefined} {...look(styles.button)}>
          <Words as="span" text={button.text} instead="Shop all products" at={`${at}button_text`} max={40} />
        </Link>
      </Button>
    );
  const words = (
    <>
      {heading()}
      {line()}
      {children}
      {press()}
    </>
  );
  const centered = (
    <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
      {heading()}
      {line()}
      {children}
      {press()}
    </div>
  );
  const own = styles.image;
  const corners = !wide && 'rounded-[calc(var(--radius)*1.4)]';

  /** Words on a photo, which gets darker so that light letters can be read on any photo. */
  const cover = (inside: ReactNode, { high, shade, place, extra }: { high: string; shade: string; place: string; extra?: ReactNode }) => (
    <div className={cn('on-photo relative flex h-full overflow-hidden p-6 sm:p-12', high, place, slide && 'pb-16 sm:pb-20', corners)}>
      <img src={photo} alt="" {...(first ? { fetchPriority: 'high' as const } : { loading: 'lazy' as const })} className="absolute inset-0 size-full object-cover" />
      <span className={cn('absolute inset-0', shade)} />
      {extra}
      <div className={cn('relative w-full min-w-0', wide && 'mx-auto max-w-[calc(var(--page,80rem)-3rem)]')}>{inside}</div>
    </div>
  );
  const HIGH = 'min-h-96 sm:min-h-[34rem]';
  const beside = (picture: ReactNode, left?: boolean) => (
    <div className="grid h-full items-center gap-8 md:grid-cols-2 lg:gap-14">
      <div className={cn('min-w-0 max-md:order-last', left && 'md:order-last')}>{words}</div>
      {picture}
    </div>
  );

  switch (layout) {
    case 'words':
      if (slide) return <div className={cn('flex h-full min-h-96 flex-col justify-center rounded-xl p-6 sm:min-h-[34rem] sm:p-12', !painted && 'bg-(--surface)')}>{words}</div>;
      return <div className={first && !painted ? 'border-b pt-4 pb-12 sm:pt-12 sm:pb-16' : ''}>{words}</div>;
    case 'photo':
      return cover(words, { high: HIGH, place: 'items-end', shade: 'bg-linear-to-t from-black/80 via-black/50 to-black/15 sm:bg-linear-to-r' });
    case 'center':
      return cover(centered, { high: HIGH, place: 'items-center', shade: 'bg-black/50' });
    case 'middle':
      return cover(centered, { high: 'min-h-[30rem] sm:min-h-[44rem]', place: 'items-center', shade: 'bg-radial from-black/60 to-black/35' });
    case 'tall':
      return cover(words, { high: 'min-h-[34rem] sm:min-h-[46rem]', place: 'items-end', shade: 'bg-linear-to-t from-black/80 via-black/35 to-black/5' });
    case 'frame':
      return cover(<div className="px-4 py-10 sm:px-14">{centered}</div>, {
        high: HIGH,
        place: 'items-center',
        shade: 'bg-black/50',
        extra: <span aria-hidden className="absolute inset-3 border border-white/70 outline-1 outline-offset-4 outline-white/35 sm:inset-6" />,
      });
    case 'card':
      return (
        <div className={cn('relative flex h-full items-end overflow-hidden p-4 pt-56 sm:min-h-[34rem] sm:p-10', corners)}>
          <img src={photo} alt="" className="absolute inset-0 size-full object-cover" {...(first ? { fetchPriority: 'high' as const } : { loading: 'lazy' as const })} />
          <div className="relative w-full max-w-xl rounded-[calc(var(--radius)*1.2)] bg-background p-6 text-foreground sm:p-9">{words}</div>
        </div>
      );
    case 'side':
    case 'side-left':
      return beside(<Photo src={photo} first={first} own={own} className="aspect-[4/5] max-md:aspect-[4/3]" />, layout === 'side-left');
    case 'arch':
      return beside(<Photo src={photo} first={first} own={own} className="arch mx-auto aspect-[4/5] max-w-md" />);
    case 'circle':
      return beside(<Photo src={photo} first={first} own={own} className="mx-auto aspect-square max-w-lg rounded-full" />);
    case 'overlap':
      return (
        <div className="grid h-full items-center md:grid-cols-12">
          <Photo src={photo} first={first} own={own} className="aspect-[4/3] md:col-span-9 md:col-start-4 md:row-start-1 md:aspect-[16/10]" />
          <div className="relative min-w-0 bg-background p-6 max-md:mx-4 max-md:-mt-12 sm:p-10 md:[grid-column:1/7] md:row-start-1 lg:[grid-column:1/6]">{words}</div>
        </div>
      );
    case 'halves':
    case 'halves-left':
      return (
        <div className={cn('grid h-full overflow-hidden md:grid-cols-2', !painted && 'tone-brand', corners)}>
          <div className={cn('flex min-w-0 flex-col justify-center px-6 py-12 sm:px-12 sm:py-16 lg:px-16', slide && 'max-md:pb-20', layout === 'halves-left' && 'md:order-last')}>{words}</div>
          <Photo src={photo} first={first} own={own} className="h-full rounded-none max-md:order-first max-md:aspect-[4/3] md:min-h-[32rem]" />
        </div>
      );
    case 'duo':
      return (
        <div className="grid h-full items-center gap-8 lg:grid-cols-[1fr_1.15fr] lg:gap-14">
          <div className="min-w-0">{words}</div>
          <div className="grid grid-cols-2 items-start gap-4 sm:gap-6">
            <Photo src={photo} first={first} own={own} className="aspect-[3/4]" />
            <Photo src={more[0] ?? ''} className="mt-12 aspect-[3/4] sm:mt-20" />
          </div>
        </div>
      );
    case 'mosaic':
      return (
        <div className="grid h-full items-center gap-8 lg:grid-cols-[1fr_1.3fr] lg:gap-14">
          <div className="min-w-0">{words}</div>
          <div className="grid aspect-[6/5] grid-cols-[1.5fr_1fr] grid-rows-2 gap-3 sm:gap-4">
            <Photo src={photo} first={first} own={own} className="row-span-2 h-full min-h-0" />
            <Photo src={more[0] ?? ''} className="h-full min-h-0" />
            <Photo src={more[1] ?? ''} className="h-full min-h-0" />
          </div>
        </div>
      );
    case 'poster':
      return (
        <div className="flex h-full flex-col">
          <div className="mb-8 grid items-end gap-x-12 gap-y-2 md:grid-cols-[1.7fr_1fr]">
            {heading('max-w-none')}
            <div className="min-w-0">
              {line('md:mt-0')}
              {children}
              {press('mt-5')}
            </div>
          </div>
          <Photo src={photo} first={first} own={own} className="aspect-[4/3] grow sm:aspect-[21/9]" />
        </div>
      );
    case 'strip':
      return (
        <div className={cn('flex flex-wrap items-center justify-between gap-x-10 gap-y-5', !painted && 'tone-soft rounded-[calc(var(--radius)*1.4)] p-6 sm:p-8')}>
          <div className="min-w-0 flex-1 basis-72">
            {heading(large ? 'type-mid' : 'type-title')}
            {line('mt-1.5')}
            {children}
          </div>
          {press('mt-0')}
        </div>
      );
    case 'plain':
      return <div className={cn(first && !painted && 'py-6 sm:py-16')}>{centered}</div>;
    case 'headline':
      return (
        <div className={cn(first && !painted && 'pt-4 sm:pt-10')}>
          {heading('type-hero max-w-none')}
          <div className="mt-6 flex flex-wrap items-end justify-between gap-x-10 gap-y-2 border-t-(length:--line,1px) pt-6">
            <div className="min-w-0 flex-1 basis-80">
              {line('mt-0')}
              {children}
            </div>
            {press('mt-2')}
          </div>
        </div>
      );
    case 'boxed':
      return <div className="rounded-[calc(var(--radius)*1.4)] border-(length:--line,1px) border-current/40 px-6 py-12 sm:px-12 sm:py-16">{centered}</div>;
  }
}
