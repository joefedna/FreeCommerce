'use client';

import { useEffect, useState } from 'react';
import { CircleCheck, ExternalLink, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Says that something worked, with a page of the store to look at in a new tab. It goes away by itself, but not while someone is on it. */
export function StoreToast({ text, href, onClose }: { text: string; href: string; onClose: () => void }) {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!text || held) return;
    const timer = setTimeout(onClose, 10_000);
    return () => clearTimeout(timer);
  }, [text, held, onClose]);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
      {text && (
        <div
          className="pointer-events-auto flex items-center gap-2 rounded-xl border bg-popover py-2 pr-2 pl-4 text-sm text-popover-foreground shadow-lg motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2"
          onMouseEnter={() => setHeld(true)}
          onMouseLeave={() => setHeld(false)}
          onFocus={() => setHeld(true)}
          onBlur={() => setHeld(false)}
        >
          <CircleCheck aria-hidden className="size-4 shrink-0" />
          <span className="mr-2">{text}</span>
          <Button asChild variant="outline" size="sm" className="pointer-coarse:h-11">
            <a href={href} target="_blank" rel="noopener">
              <ExternalLink /> Open store
            </a>
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" className="pointer-coarse:size-11" aria-label="Close" onClick={onClose}>
            <X />
          </Button>
        </div>
      )}
    </div>
  );
}
