import type { Metadata } from 'next';
import { Heading, type PagePart } from '@/components/store/home-section';
import { ProductList } from '@/components/store/product-list';
import { TemplatePage } from '@/components/store/template-page';
import { readFilters, type Filters, type SearchParams } from '@/lib/listing';
import { getStore } from '@/lib/store';

type Props = { searchParams: Promise<SearchParams> };
const heading = ({ q, tag }: Filters) => (q ? `Results for "${q}"` : (tag ?? 'All products'));

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const filters = readFilters(await searchParams);
  // Search engines should list the products and not every way to filter them.
  return { title: heading(filters), ...(Object.values(filters).some(Boolean) && { robots: { index: false } }) };
}

export default async function Products({ searchParams }: Props) {
  const filters = readFilters(await searchParams);
  const all_products: PagePart = (section) => (
    <>
      {filters.q || filters.tag ? <h1 className="type-mid mb-4 break-words">{heading(filters)}</h1> : <Heading as="h1" section={section} instead="All products" className="mb-4" />}
      <ProductList filters={filters} />
    </>
  );
  return <TemplatePage id="products" store={await getStore()} parts={{ all_products }} />;
}
