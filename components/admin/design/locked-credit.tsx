'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { Spot } from '@/lib/preview';

/** The credit line looks like the other fields. Pressing it, here or on the page, says how it can be changed. */
export function LockedCredit({ spot, children }: { spot: Spot | null; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (spot?.el !== 'credit') return;
    box.current?.scrollIntoView({ block: 'center' });
    setOpen(true);
  }, [spot]);
  return (
    <div ref={box} className="space-y-1.5">
      <p className="text-sm leading-none font-medium">Credit line</p>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger className="flex min-h-9 w-full items-center gap-2 rounded-md border border-input px-3 py-1.5 text-left text-sm text-muted-foreground hover:bg-muted pointer-coarse:min-h-11">
          <span className="min-w-0 flex-1">Built with ♥︎ in India by FreeCommerce</span>
          <Lock aria-hidden className="size-4 shrink-0" />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-80 max-w-[calc(100vw-2rem)] space-y-3 p-4 text-sm">
          {children}
        </PopoverContent>
      </Popover>
    </div>
  );
}
