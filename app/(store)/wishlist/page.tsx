import type { Metadata } from 'next';
import { Heading, type PagePart } from '@/components/store/home-section';
import { TemplatePage } from '@/components/store/template-page';
import { Wishlist } from '@/components/store/wishlist';
import { getStore } from '@/lib/store';

export const metadata: Metadata = { title: 'Wishlist', robots: { index: false } };

export default async function WishlistPage() {
  const wishlist: PagePart = (section) => (
    <>
      <Heading as="h1" section={section} instead="Wishlist" className="mb-6" />
      <Wishlist />
    </>
  );
  return <TemplatePage id="wishlist" store={await getStore()} parts={{ wishlist }} />;
}
