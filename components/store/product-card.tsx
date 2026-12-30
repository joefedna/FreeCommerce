import { Star } from 'lucide-react';
import { cn } from 'cn';
import { Link } from '@/components/link';
import { Badge } from '@/components/ui/badge';
import type { Product } from '@/lib/shop-types';
import { Picture } from './picture';
import { Price } from './price';
import { WishButton } from './wish-button';

const cheapestOf = (product: Product) => product.variants.reduce((a, b) => (b.price_cents < a.price_cents ? b : a));
const address = (product: Product) => `/product/${encodeURIComponent(product.slug)}`;
const PriceOf = ({ product }: { product: Product }) => {
  const cheapest = cheapestOf(product);
  return <Price variant={cheapest} from={product.variants.some((v) => v.price_cents > cheapest.price_cents)} />;
};

export function ProductCard({ product, className, large }: { product: Product; className?: string; /** As high as the ones next to it together. */ large?: boolean }) {
  return (
    <li className={cn('product-card group relative min-w-0', large && 'flex flex-col', className)}>
      <Link href={address(product)} className={cn('product-link relative block rounded-xl outline-offset-4 focus-visible:outline-2', large && 'flex flex-1 flex-col')}>
        <div className={cn('product-photo relative mb-3 overflow-hidden rounded-[calc(var(--radius)*1.4)] bg-muted', large && 'min-h-0 flex-1')}>
          <Picture src={product.image_url} alt={product.title} className={cn('transition-transform duration-300 motion-safe:group-hover:scale-[1.03]', large && 'absolute inset-0')} />
          {!product.in_stock && (
            <Badge variant="secondary" className="absolute top-3 left-3">
              Sold out
            </Badge>
          )}
        </div>
        <div className="product-words">
          <h3 className="line-clamp-2 text-sm font-medium break-words sm:text-base">{product.title}</h3>
          <p className="mt-1 text-sm">
            <PriceOf product={product} />
          </p>
          {product.rating.count > 0 && (
            <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
              <Star aria-hidden className="size-3.5 fill-warning text-warning" />
              <span className="sr-only">Rated</span> {product.rating.average} ({product.rating.count})
            </p>
          )}
        </div>
      </Link>
      <WishButton id={product.id} title={product.title} className="absolute top-2 right-2 rounded-full bg-background/90 dark:bg-background/90" />
    </li>
  );
}

/** A small photo with the name and the price beside it. */
export const ProductLine = ({ product }: { product: Product }) => (
  <li className="min-w-0 border-b">
    <Link href={address(product)} className="group flex items-center gap-4 py-3 outline-offset-2 focus-visible:outline-2">
      <span className="block size-18 shrink-0 overflow-hidden rounded-(--radius) bg-muted">
        <Picture src={product.image_url} alt="" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-medium break-words underline-offset-4 group-hover:underline">{product.title}</span>
        <span className="mt-0.5 block text-sm">
          <PriceOf product={product} />
        </span>
      </span>
    </Link>
  </li>
);

export const PER_ROW: Record<number, string> = {
  2: 'md:grid-cols-2',
  3: 'md:grid-cols-3',
  4: 'md:grid-cols-3 lg:grid-cols-4',
  5: 'md:grid-cols-3 lg:grid-cols-5',
  6: 'md:grid-cols-4 lg:grid-cols-6',
};

export function ProductGrid({ products, perRow = 4 }: { products: Product[]; perRow?: number }) {
  return (
    <ul className={cn('grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-6', PER_ROW[perRow])}>
      {products
        .filter((product) => product.variants.length)
        .map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
    </ul>
  );
}
