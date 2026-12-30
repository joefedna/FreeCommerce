import type { ReactNode } from 'react';
import { cn } from 'cn';

/** A name on the left and an amount on the right. Used by the cart, checkout and orders. */
export function Line({ label, value, strong, className }: { label: ReactNode; value: ReactNode; strong?: boolean; className?: string }) {
  return (
    <div className={cn('flex justify-between gap-4', strong && 'text-base font-medium', className)}>
      <dt className="min-w-0 break-words">{label}</dt>
      <dd className="shrink-0 tabular-nums">{value}</dd>
    </div>
  );
}
