'use client';

import { useRef, type ReactNode } from 'react';
import { cn } from 'cn';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

const SIZES = { md: 'sm:max-w-lg', lg: 'sm:max-w-3xl' };

/** A form or a record on top of the page. It fills the screen on a phone. */
export function Panel({ open, onClose, title, size = 'md', children }: {
  open: boolean;
  onClose: () => void;
  title: string;
  size?: keyof typeof SIZES;
  children: ReactNode;
}) {
  // Whoever opens it often forgets the content on closing. Keep it while the panel fades out.
  const last = useRef({ title, children });
  if (open) last.current = { title, children };
  const shown = last.current;
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        aria-describedby={undefined}
        onOpenAutoFocus={(e) => {
          // Focusing a field would push the keyboard of a phone over the panel.
          if (!matchMedia('(pointer: coarse)').matches) return;
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus();
        }}
        className={cn(
          'flex max-h-dvh flex-col gap-0 p-0 max-sm:h-dvh max-sm:max-w-none max-sm:rounded-none max-sm:border-0 sm:max-h-[calc(100dvh-4rem)]',
          SIZES[size]
        )}
      >
        <DialogHeader className="border-b px-5 py-4 pr-14 text-left">
          <DialogTitle className="leading-snug break-words">{shown.title}</DialogTitle>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 text-sm">{shown.children}</div>
      </DialogContent>
    </Dialog>
  );
}
