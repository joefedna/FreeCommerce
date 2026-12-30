import type { Metadata } from 'next';
import { CollectionGrid } from '@/components/store/collection-grid';
import { Heading, type PagePart } from '@/components/store/home-section';
import { TemplatePage } from '@/components/store/template-page';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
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
        <Empty>
          <EmptyHeader>
            <EmptyTitle>No collections yet</EmptyTitle>
            <EmptyDescription>New collections will appear here.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </>
  );
  return <TemplatePage id="collections" store={store} parts={{ all_collections }} />;
}
