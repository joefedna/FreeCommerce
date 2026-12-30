'use client';

import { useEffect, useState } from 'react';
import { Link } from '@/components/link';
import { Button } from '@/components/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { shop, useWishlist } from '@/lib/shop-client';
import type { Product } from '@/lib/shop-types';
import { ProductGrid } from './product-card';

export function Wishlist() {
  const ids = useWishlist();
  const [products, setProducts] = useState<Product[] | null>(null);
  // Something taken off the list stays until the page is left, so a slip can be undone.
  const ready = ids !== null;
  useEffect(() => {
    if (!ready) return;
    Promise.all(ids.map((id) => shop.product(id).catch(() => null))).then((found) =>
      setProducts(found.filter((product) => product !== null && product.variants.length > 0) as Product[])
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  if (!products) {
    return (
      <div role="status" aria-label="Loading" className="grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((n) => (
          <Skeleton key={n} className="aspect-square rounded-xl" />
        ))}
      </div>
    );
  }
  if (products.length) return <ProductGrid products={products} />;
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>Nothing saved yet</EmptyTitle>
        <EmptyDescription>Tap the heart on a product to keep it here.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button asChild variant="outline">
          <Link href="/products">See all products</Link>
        </Button>
      </EmptyContent>
    </Empty>
  );
}
