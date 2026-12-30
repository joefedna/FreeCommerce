import type { Metadata } from 'next';
import { Cart } from '@/components/store/cart';
import { Heading, type PagePart } from '@/components/store/home-section';
import { offerText } from '@/components/store/price';
import { TemplatePage } from '@/components/store/template-page';
import { getStore } from '@/lib/store';

export const metadata: Metadata = { title: 'Cart', robots: { index: false } };

export default async function CartPage() {
  const store = await getStore();
  const { offers, cod } = store;
  const cart: PagePart = (section) => (
    <>
      <Heading as="h1" section={section} instead="Your cart" className="mb-6" />
      <Cart
        notes={[
          ...offers.map((offer) => `${offerText(offer)}. Taken off at checkout.`),
          ...(cod.enabled ? ['Pay online or with cash on delivery.'] : []),
        ]}
      />
    </>
  );
  return <TemplatePage id="cart" store={store} parts={{ cart }} />;
}
