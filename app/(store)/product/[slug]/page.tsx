import { ChevronDown } from 'lucide-react';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Link } from '@/components/link';
import { offerText } from '@/components/store/price';
import { BuyBox } from '@/components/store/buy-box';
import { PinCheck } from '@/components/store/pin-check';
import { Heading, type PagePart } from '@/components/store/home-section';
import { ProductGrid } from '@/components/store/product-card';
import { ReviewForm } from '@/components/store/review-form';
import { ShareButton } from '@/components/store/share-button';
import { Stars } from '@/components/store/stars';
import { TemplatePage } from '@/components/store/template-page';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { date, money } from '@/lib/format';
import type { Product, ProductList, Review } from '@/lib/shop-types';
import { collectionPath } from '@/lib/listing';
import { getStore, read } from '@/lib/store';

type Props = { params: Promise<{ slug: string }> };
const find = async ({ params }: Props) =>
  read<Product>(`/v1/products/${encodeURIComponent(decodeURIComponent((await params).slug))}`);
const address = (product: Product) => `/product/${encodeURIComponent(product.slug)}`;

export async function generateMetadata(props: Props): Promise<Metadata> {
  const product = await find(props);
  const title = product.seo_title || product.title;
  const description = (product.seo_description || product.description || '').slice(0, 320) || undefined;
  return {
    title,
    description,
    // Whoever has the link can see it, and nobody finds it by searching.
    ...(product.status === 'unlisted' && { robots: { index: false } }),
    alternates: { canonical: address(product) },
    openGraph: { title, description, url: address(product), ...(product.image_url && { images: [product.image_url] }) },
  };
}

const GTIN = /^(\d{8}|\d{12,14})$/;

/** Lets search engines show the price, stock and rating. */
function structuredData(product: Product) {
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.title,
    description: product.seo_description || product.description || '',
    image: product.images,
    ...(product.vendor && { brand: { '@type': 'Brand', name: product.vendor } }),
    ...(product.product_type && { category: product.product_type }),
    offers: product.variants.map((v) => ({
      '@type': 'Offer',
      sku: v.sku,
      ...(GTIN.test(v.barcode ?? '') && { gtin: v.barcode }),
      price: (v.price_cents / 100).toFixed(2),
      priceCurrency: 'INR',
      availability: `https://schema.org/${v.in_stock ? 'InStock' : 'OutOfStock'}`,
    })),
    ...(product.rating.count && {
      aggregateRating: { '@type': 'AggregateRating', ratingValue: product.rating.average, reviewCount: product.rating.count },
    }),
  }).replace(/</g, '\\u003c');
}

const Fold = ({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) => (
  <details open={open} className="group">
    <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 font-medium [&::-webkit-details-marker]:hidden">
      {title}
      <ChevronDown aria-hidden className="size-4 shrink-0 transition-transform group-open:rotate-180" />
    </summary>
    <div className="pb-5">{children}</div>
  </details>
);

const TAX_NOTE = {
  physical: 'Price includes GST.',
  digital: 'A download, sent by email after you pay. Price includes GST.',
  gift_card: 'A code to spend in this store, sent by email after you pay.',
};

export default async function ProductPage(props: Props) {
  const [product, store] = await Promise.all([find(props), getStore()]);
  const category = product.categories[0];
  const nearby = category?.slug ?? store.categories.find((c) => c.product_count > 1)?.slug;
  const [reviews, others] = await Promise.all([
    read<{ items: Review[] }>(`/v1/reviews?product_id=${product.id}`),
    nearby ? read<ProductList>(`/v1/products?${new URLSearchParams({ category: nearby, limit: '5' })}`) : null,
  ]);
  const related = (others?.items ?? []).filter((p) => p.id !== product.id && p.variants.length).slice(0, 4);
  const physical = product.kind === 'physical';
  const details = [...product.details, ...(product.country_of_origin ? [{ name: 'Country of origin', value: product.country_of_origin }] : [])];
  const promises = [
    ...store.offers.map(offerText),
    ...(physical && store.cod.enabled ? ['Cash on delivery available'] : []),
    ...(physical && store.free_shipping_above_cents
      ? [`Free shipping on orders above ${money(store.free_shipping_above_cents)}`]
      : []),
    ...(physical && store.returns.enabled ? [`Returns within ${store.returns.days} days of delivery`] : []),
  ];

  const folded = store.appearance.character.details === 'folded';
  const about = product.description_html ? (
    // The server built this from a short list of tags. See src/lib/rich-text.ts.
    <div className="rich-text" dangerouslySetInnerHTML={{ __html: product.description_html }} />
  ) : (
    product.description && <p className="leading-relaxed break-words whitespace-pre-line">{product.description}</p>
  );
  const facts = (
    <dl className={folded ? 'divide-y text-sm' : 'divide-y border-y text-sm'}>
      {details.map((d) => (
        <div key={d.name} className="grid grid-cols-[2fr_3fr] gap-4 py-2.5">
          <dt className="text-muted-foreground">{d.name}</dt>
          <dd className="min-w-0 break-words">{d.value}</dd>
        </div>
      ))}
    </dl>
  );
  const assured = (
    <ul className="space-y-1.5 text-sm text-muted-foreground">
      {promises.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );

  const main: PagePart = () => (
    <>
      <Breadcrumb className="mb-6">
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link href="/products">Shop</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          {category && (
            <>
              <BreadcrumbItem>
                <BreadcrumbLink asChild>
                  <Link href={collectionPath(category)}>{category.name}</Link>
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
            </>
          )}
          <BreadcrumbItem className="min-w-0">
            <BreadcrumbPage className="break-words">{product.title}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <BuyBox
        key={product.id}
        product={product}
        photos={store.appearance.character.product}
        heading={
          <>
            {product.vendor && <p className="mb-1 text-sm text-muted-foreground">{product.vendor}</p>}
            <h1 className="type-mid break-words">{product.title}</h1>
            {product.rating.count > 0 && (
              <a href="#reviews" className="mt-2 inline-flex items-center gap-2 text-sm">
                <Stars rating={product.rating.average ?? 0} />
                <span className="underline underline-offset-4">
                  {product.rating.count} {product.rating.count === 1 ? 'review' : 'reviews'}
                </span>
              </a>
            )}
          </>
        }
        note={TAX_NOTE[product.kind]}
      >
        {folded ? (
          <div className="divide-y border-y">
            {(product.description_html || product.description) && <Fold title="About it" open>{about}</Fold>}
            {details.length > 0 && <Fold title="Details">{facts}</Fold>}
            {promises.length > 0 && <Fold title="Delivery and returns">{assured}</Fold>}
          </div>
        ) : (
          <>
            {about}
            {details.length > 0 && facts}
            {promises.length > 0 && assured}
          </>
        )}
        {physical && store.pin_check && <PinCheck codEnabled={store.cod.enabled} />}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          {store.appearance.url && <ShareButton title={product.title} slug={product.slug} />}
          {product.tags.map((tag) => (
            <Link key={tag} href={`/products?tag=${encodeURIComponent(tag)}`} className="text-muted-foreground underline underline-offset-4 hover:text-foreground">
              {tag}
            </Link>
          ))}
        </div>
      </BuyBox>
    </>
  );
  const given: PagePart = (section) => (
      <div id="reviews" className="max-w-2xl scroll-mt-32">
        <Heading section={section} instead="Reviews" className="mb-4" />
        {reviews.items.length === 0 && <p className="text-muted-foreground">No reviews yet.</p>}
        <ul className="divide-y">
          {reviews.items.map((review) => (
            <li key={review.id} className="space-y-1.5 py-5 first:pt-0">
              <Stars rating={review.rating} />
              {review.body && <p className="break-words whitespace-pre-line">{review.body}</p>}
              <p className="text-sm text-muted-foreground">
                {review.author}, {date(review.created_at)}
              </p>
            </li>
          ))}
        </ul>
        <ReviewForm productId={product.id} />
      </div>
  );
  const alike: PagePart = (section) =>
    related.length > 0 && (
      <>
        <Heading section={section} instead="You may also like" className="mb-6" />
        <ProductGrid products={related} />
      </>
    );
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredData(product) }} />
      <TemplatePage id="product" store={store} parts={{ product: main, reviews: given, related: alike }} />
    </>
  );
}
