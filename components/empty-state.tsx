import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from 'cn';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';

/**
 * What a list shows when there is nothing in it: what belongs there, and buttons for what to do next.
 * `inside` is for a card or a panel, which has its own border.
 */
export function EmptyState({ icon: Icon, title, text, inside, className, children }: {
  icon: LucideIcon;
  title: string;
  text?: ReactNode;
  inside?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <Empty className={cn(inside ? 'gap-4 p-4 md:p-6' : 'border px-6 py-12 md:py-16', className)}>
      <EmptyHeader className={inside ? undefined : 'max-w-md'}>
        <EmptyMedia variant="icon">
          <Icon aria-hidden />
        </EmptyMedia>
        <EmptyTitle className={inside ? 'text-base' : undefined}>{title}</EmptyTitle>
        {text && <EmptyDescription>{text}</EmptyDescription>}
      </EmptyHeader>
      {/* A button that this person may not use draws nothing. */}
      <EmptyContent className="max-w-md flex-row flex-wrap justify-center gap-2 empty:hidden">{children}</EmptyContent>
    </Empty>
  );
}
