import { Link } from '@/components/link';
import { Button } from '@/components/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import { apiQuery, type Filters } from '@/lib/listing';
import type { Category, ProductList as List } from '@/lib/shop-types';
import { read } from '@/lib/store';
import { ListControls, MoreProducts } from './list-controls';
import { ProductGrid } from './product-card';

/** `order` is how the products are sorted until a shopper chooses something else. */
export async function ProductList({ filters, category, order = 'newest', perRow }: { filters: Filters; category?: string; order?: Category['sort']; perRow?: number }) {
  const { items, total } = await read<List>(`/v1/products?${apiQuery(filters, category)}`);
  const narrowed = Object.values(filters).some(Boolean);
  if (!total && !narrowed) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>No products yet</EmptyTitle>
          <EmptyDescription>New products will appear here.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return (
    <>
      <ListControls filters={filters} total={total} order={order} />
      {total ? (
        <>
          <ProductGrid products={items} perRow={perRow} />
          <MoreProducts key={apiQuery(filters, category)} filters={filters} category={category} shown={items.length} total={total} perRow={perRow} />
        </>
      ) : (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>Nothing matches</EmptyTitle>
            <EmptyDescription>Try other words, or remove a filter.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild variant="outline">
              <Link href="/products">See all products</Link>
            </Button>
          </EmptyContent>
        </Empty>
      )}
    </>
  );
}
