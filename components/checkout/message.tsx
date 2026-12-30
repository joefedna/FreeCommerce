import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty';

export function Message({ title, back, children }: { title: string; back?: string; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <Empty>
        <EmptyHeader>
          <EmptyTitle role="heading" aria-level={1}>
            {title}
          </EmptyTitle>
          <EmptyDescription>{children}</EmptyDescription>
        </EmptyHeader>
        {back && (
          <EmptyContent>
            <Button asChild>
              <a href={back}>Back to the store</a>
            </Button>
          </EmptyContent>
        )}
      </Empty>
    </main>
  );
}
