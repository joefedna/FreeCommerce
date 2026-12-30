'use client';

import { useEffect, useState } from 'react';
import { cn } from 'cn';

const PARTS = [['days', 86400], ['hours', 3600], ['minutes', 60], ['seconds', 1]] as const;

/** The time that is left. Nothing is drawn on the server, whose clock is not the one of the shopper. */
export function Countdown({ to, large, preview }: { to: string; large?: boolean; preview?: boolean }) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const end = to ? Date.parse(to) : Date.now() + 3 * 86400_000;
    const tick = () => setLeft(Math.max(0, Math.floor((end - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [to]);
  if (left === 0 && !preview) return <p className="font-medium">This has ended.</p>;
  let rest = left ?? 0;
  return (
    <dl role="timer" className="flex gap-3 sm:gap-5">
      {PARTS.map(([name, size]) => {
        const n = Math.floor(rest / size);
        rest -= n * size;
        return (
          <div key={name} className={cn('flex flex-col-reverse text-center', large ? 'min-w-16 sm:min-w-24' : 'min-w-12')}>
            <dt className="text-xs opacity-80 sm:text-sm">{name}</dt>
            <dd className={cn('font-heading tabular-nums', large ? 'text-4xl sm:text-6xl' : 'text-2xl')}>{left === null ? '--' : String(n).padStart(2, '0')}</dd>
          </div>
        );
      })}
    </dl>
  );
}
