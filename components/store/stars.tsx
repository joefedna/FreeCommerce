import { Star } from 'lucide-react';
import { cn } from 'cn';

export function Stars({ rating, className }: { rating: number; className?: string }) {
  return (
    <span role="img" aria-label={`${rating} out of 5`} className={cn('inline-flex gap-0.5', className)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} aria-hidden className={cn('size-4', n <= Math.round(rating) ? 'fill-warning text-warning' : 'text-border')} />
      ))}
    </span>
  );
}
