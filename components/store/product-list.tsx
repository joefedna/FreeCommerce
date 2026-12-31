import { Package, SearchX } from 'lucide-react';
import { Link } from '@/components/link';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { apiQuery, type Filters } from '@/lib/listing';
import type { Category, ProductList as List } from '@/lib/shop-types';
import { read } from '@/lib/store';
import { ListControls, MoreProducts } from './list-controls';
import { ProductGrid } from './product-card';

/** `inPage` is for a list that is one part of a page. `order` is how the products are sorted until a shopper chooses something else. */
export async function ProductList({ filters, category, order = 'newest', perRow, inPage }: { filters: Filters; category?: string; order?: Category['sort']; perRow?: number; inPage?: boolean }) {
  const { items, total } = await read<List>(`/v1/products?${apiQuery(filters, category)}`);
  const narrowed = Object.values(filters).some(Boolean);
  if (!total && !narrowed) {
    return (
      <EmptyState className="border-0" icon={Package} title="No products yet" text="New products will appear here.">
        {!inPage && (
          <Button asChild variant="outline">
            <Link href="/">Go to the home page</Link>
          </Button>
        )}
      </EmptyState>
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
        <EmptyState className="border-0" icon={SearchX} title="Nothing matches" text="Try other words, or remove a filter.">
          <Button asChild variant="outline">
            <Link href="/products">See all products</Link>
          </Button>
        </EmptyState>
      )}
    </>
  );
}
