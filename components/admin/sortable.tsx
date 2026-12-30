import { useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, GripVertical, X } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';

export function moved<T>(list: T[], from: number, to: number) {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** Rows that move by dragging or with the arrows. Without `onMove` they stay where they are. */
export function Sortable<T>({ items, id, name, children, below, onMove, onRemove, stacked }: {
  items: T[];
  id: (item: T, index: number) => string;
  /** What the buttons call a row, for people who cannot see it. */
  name: (item: T) => string;
  children: (item: T, index: number) => ReactNode;
  /** Takes the whole width under a row. */
  below?: (item: T, index: number) => ReactNode;
  onMove?: (from: number, to: number) => void;
  onRemove?: (index: number) => void;
  /** Puts the buttons above the content, where there is little room beside it. */
  stacked?: boolean;
}) {
  const [dragged, setDragged] = useState<number | null>(null);
  return (
    <ul className="divide-y rounded-lg border">
      {items.map((item, i) => (
        <li
          key={id(item, i)}
          onDragOver={(e) => dragged !== null && e.preventDefault()}
          onDragEnter={() => {
            if (!onMove || dragged === null || dragged === i) return;
            onMove(dragged, i);
            setDragged(i);
          }}
          className={cn('flex items-start gap-2 p-2.5', (stacked || below) && 'flex-wrap', dragged === i && 'opacity-40')}
        >
          {onMove && (
            // Only the handle drags, so that text in the fields of a row can still be selected.
            <span
              draggable
              aria-hidden
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = 'move';
                if (e.currentTarget.parentElement) e.dataTransfer.setDragImage(e.currentTarget.parentElement, 12, 12);
                setDragged(i);
              }}
              onDragEnd={() => setDragged(null)}
              className="flex h-8 cursor-grab items-center text-muted-foreground pointer-coarse:hidden"
            >
              <GripVertical className="size-4" />
            </span>
          )}
          <div className={cn('min-w-0 flex-1', stacked && 'order-last basis-full')}>{children(item, i)}</div>
          <span className={cn('flex shrink-0', stacked && 'ml-auto')}>
            {onMove && (
              <>
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move ${name(item)} up`} disabled={i === 0} onClick={() => onMove(i, i - 1)}>
                  <ArrowUp />
                </Button>
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move ${name(item)} down`} disabled={i === items.length - 1} onClick={() => onMove(i, i + 1)}>
                  <ArrowDown />
                </Button>
              </>
            )}
            {onRemove && (
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${name(item)}`} onClick={() => onRemove(i)}>
                <X />
              </Button>
            )}
          </span>
          {below?.(item, i)}
        </li>
      ))}
    </ul>
  );
}
