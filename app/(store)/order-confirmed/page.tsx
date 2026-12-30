import { CircleCheck } from 'lucide-react';
import type { Metadata } from 'next';
import { Link } from '@/components/link';
import { EmptyCart } from '@/components/store/empty-cart';
import { Heading, type PagePart } from '@/components/store/home-section';
import { TemplatePage } from '@/components/store/template-page';
import { Button } from '@/components/ui/button';
import { getStore, inFitting, inPreview } from '@/lib/store';

export const metadata: Metadata = { title: 'Order confirmed', robots: { index: false } };

export default async function OrderConfirmed({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const { order } = await searchParams;
  const thanks: PagePart = (section) => (
    <div className="mx-auto max-w-lg py-10 text-center">
      {!inPreview() && !inFitting() && <EmptyCart />}
      <CircleCheck aria-hidden className="mx-auto mb-4 size-10 text-success" />
      <Heading as="h1" section={section} instead="Thank you for your order" />
      {typeof order === 'string' && (
        <p className="mt-3 text-muted-foreground">
          Your order number is <span className="font-medium break-all text-foreground">{order}</span>. We will email you the details.
        </p>
      )}
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Button asChild size="lg">
          <Link href="/products">Continue shopping</Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link href={typeof order === 'string' ? `/track?order=${encodeURIComponent(order)}` : '/track'}>Track this order</Link>
        </Button>
      </div>
    </div>
  );
  return <TemplatePage id="confirmed" store={await getStore()} parts={{ thanks }} />;
}
