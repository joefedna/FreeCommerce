import type { Metadata } from 'next';
import { Tags } from 'lucide-react';
import { EmptyState } from '@/components/empty-state';
import { Link } from '@/components/link';
import { CollectionGrid } from '@/components/store/collection-grid';
import { Heading, type PagePart } from '@/components/store/home-section';
import { TemplatePage } from '@/components/store/template-page';
import { Button } from '@/components/ui/button';
import { getStore } from '@/lib/store';

export const metadata: Metadata = { title: 'Collections', alternates: { canonical: '/collections' } };

export default async function Collections() {
  const store = await getStore();
  const collections = store.categories.filter((c) => c.product_count > 0);
  const all_collections: PagePart = (section) => (
    <>
      <Heading as="h1" section={section} instead="Collections" className="mb-6" />
      {collections.length ? (
        <CollectionGrid collections={collections} heading="h2" />
      ) : (
        <EmptyState className="border-0" icon={Tags} title="No collections yet" text="New collections will appear here.">
          <Button asChild variant="outline">
            <Link href="/products">See all products</Link>
          </Button>
        </EmptyState>
      )}
    </>
  );
  return <TemplatePage id="collections" store={store} parts={{ all_collections }} />;
}
