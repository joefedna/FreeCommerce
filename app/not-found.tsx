import { Button } from '@/components/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty';

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <Empty>
        <EmptyHeader>
          <EmptyTitle role="heading" aria-level={1}>Page not found</EmptyTitle>
          <EmptyDescription>Check the link, or go back to the shop.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button asChild>
            <a href="/">Go to the shop</a>
          </Button>
        </EmptyContent>
      </Empty>
    </main>
  );
}
