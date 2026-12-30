'use client';

import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { Children, useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from 'cn';

const SECONDS = 7;

/** Slides that a finger can push, next to each other. They move on by themselves until someone touches them. */
export function HeroSlider({ still, wide, edge, under, beside, children }: { /** The slides touch the sides of the screen, so the buttons need room of their own */ edge?: boolean; /** The words are next to the photo, so the marks can be on either */ beside?: boolean; /** The buttons stand under the slides, not on them */ under?: boolean; /** From one side of the screen to the other */ wide?: boolean; /** For the design page, where slides only move when asked. */ still?: boolean; children: ReactNode }) {
  const slides = Children.toArray(children);
  const row = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [resting, setResting] = useState(false);

  // Only once it is known that the visitor does not mind things that move.
  useEffect(() => {
    if (!still && !matchMedia('(prefers-reduced-motion: reduce)').matches) setPlaying(true);
  }, [still]);

  const show = (index: number) => {
    const e = row.current;
    if (!e) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    e.scrollTo({ left: ((index + slides.length) % slides.length) * e.clientWidth, behavior: calm ? 'instant' : 'smooth' });
  };
  useEffect(() => {
    if (!playing || resting) return;
    const timer = setInterval(() => !document.hidden && show(now + 1), SECONDS * 1000);
    return () => clearInterval(timer);
  }, [playing, resting, now]);

  const pick = (index: number) => {
    setPlaying(false);
    show(index);
  };
  const button = cn('grid size-9 place-items-center rounded-full pointer-coarse:size-11', under ? 'border hover:bg-(--surface)' : 'bg-background/90 text-foreground hover:bg-background');
  return (
    <div
      className="relative"
      onPointerEnter={(e) => e.pointerType === 'mouse' && setResting(true)}
      onPointerLeave={() => setResting(false)}
      onFocus={() => setResting(true)}
      onBlur={() => setResting(false)}
    >
      <div
        ref={row}
        onScroll={(e) => setNow(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
        onTouchStart={() => setPlaying(false)}
        className={cn('flex snap-x snap-mandatory overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden', !wide && 'rounded-[calc(var(--radius)*1.4)]')}
      >
        {slides.map((slide, i) => (
          <div key={i} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${slides.length}`} inert={!still && i !== now} className={cn('w-full shrink-0 snap-start snap-always', under && !edge && 'px-px pb-1')}>
            {slide}
          </div>
        ))}
      </div>
      <div data-tool className={under ? cn('mt-5 flex flex-row-reverse items-center justify-between gap-4', edge && 'px-4 sm:px-6') : 'contents'}>
      {/* The design page leaves these alone, so that every slide can be reached there. */}
      <div className={cn('flex items-center gap-1.5', !under && 'absolute right-4 bottom-4 sm:right-6 sm:bottom-6')}>
        {!still && (
          <button type="button" className={button} aria-label={playing ? 'Stop the slides' : 'Play the slides'} onClick={() => setPlaying(!playing)}>
            {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
          </button>
        )}
        <button type="button" className={button} aria-label="Previous slide" onClick={() => pick(now - 1)}>
          <ChevronLeft className="size-5" />
        </button>
        <button type="button" className={button} aria-label="Next slide" onClick={() => pick(now + 1)}>
          <ChevronRight className="size-5" />
        </button>
      </div>
      <div className={cn('flex', !under && 'absolute bottom-4 left-6 sm:bottom-6 sm:left-12', !under && beside && 'rounded-full bg-background/80 pr-1.5 pl-3')}>
        {slides.map((_, i) => (
          <button key={i} type="button" aria-label={`Slide ${i + 1}`} aria-current={i === now || undefined} onClick={() => pick(i)} className="group grid h-9 place-items-center pr-1.5 pointer-coarse:h-11">
            <span className={cn('block h-1 rounded-full transition-[width,opacity] duration-300 motion-reduce:transition-none', under || beside ? 'bg-foreground' : 'bg-white', i === now ? 'w-8' : 'w-4 opacity-60 group-hover:opacity-100')} />
          </button>
        ))}
      </div>
      </div>
    </div>
  );
}
