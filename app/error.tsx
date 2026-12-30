'use client';

import { Button } from '@/components/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty';

export default function ErrorPage() {
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <Empty>
        <EmptyHeader>
          <EmptyTitle role="heading" aria-level={1}>This page could not be loaded</EmptyTitle>
          <EmptyDescription>Wait a moment and try again. Your cart is safe.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button onClick={() => location.reload()}>Try again</Button>
        </EmptyContent>
      </Empty>
    </main>
  );
}
