'use client';

import { useEffect, useState } from 'react';
import { Link } from '@/components/link';
import { Heart } from 'lucide-react';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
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
    <EmptyState className="border-0" icon={Heart} title="Nothing saved yet" text="Tap the heart on a product to keep it here.">
      <Button asChild>
        <Link href="/products">See all products</Link>
      </Button>
    </EmptyState>
  );
}
