import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Link } from '@/components/link';
import { ProductList } from '@/components/store/product-list';
import type { PagePart } from '@/components/store/home-section';
import { TemplatePage } from '@/components/store/template-page';
import { Button } from '@/components/ui/button';
import { collectionPath, readFilters, type SearchParams } from '@/lib/listing';
import { getStore } from '@/lib/store';

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<SearchParams> };

async function find({ params }: Props) {
  const slug = decodeURIComponent((await params).slug);
  const store = await getStore();
  const { categories } = store;
  const collection = categories.find((c) => c.slug === slug) ?? notFound();
  return { store, collection, children: categories.filter((c) => c.parent_id === collection.id && c.product_count > 0) };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { collection } = await find(props);
  const description = collection.seo_description || collection.description;
  return {
    title: collection.seo_title || collection.name,
    ...(description && { description }),
    alternates: { canonical: collectionPath(collection) },
    ...(collection.cover_url && { openGraph: { images: [collection.cover_url] } }),
  };
}

export default async function CollectionPage(props: Props) {
  const { store, collection, children } = await find(props);
  const filters = readFilters(await props.searchParams);
  const intro: PagePart = () => (
      <div>
        {collection.image_url && (
          <img src={collection.image_url} alt="" fetchPriority="high" className="mb-6 h-40 w-full rounded-xl object-cover sm:h-64" />
        )}
        <h1 className="type-mid break-words">{collection.name}</h1>
        {collection.description && <p className="mt-2 max-w-2xl whitespace-pre-line text-muted-foreground">{collection.description}</p>}
        {children.length > 0 && (
          <nav aria-label={`Inside ${collection.name}`} className="mt-4 flex flex-wrap gap-2">
            {children.map((c) => (
              <Button key={c.id} asChild variant="outline" className="rounded-full">
                <Link href={collectionPath(c)}>{c.name}</Link>
              </Button>
            ))}
          </nav>
        )}
      </div>
  );
  const collection_products: PagePart = () => <ProductList filters={filters} category={collection.slug} order={collection.sort} />;
  return <TemplatePage id="collection" store={store} parts={{ intro, collection_products }} />;
}
