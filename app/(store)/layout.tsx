import type { Metadata } from 'next';
import { Suspense, type ReactNode } from 'react';
import { StoreFooter } from '@/components/store/footer';
import { StoreHeader } from '@/components/store/header';
import { PreviewBridge } from '@/components/store/preview-bridge';
import { StoreStyles } from '@/components/store/store-styles';
import { StillPage } from '@/components/store/still-page';
import { getStore, inFitting, inPreview } from '@/lib/store';
import { storeAttributes } from '@/lib/theme';

export async function generateMetadata(): Promise<Metadata> {
  const { name, appearance } = await getStore();
  return {
    title: { default: name, template: `%s | ${name}` },
    description: appearance.hero_text || `Shop online at ${name}`,
    ...(appearance.url && { metadataBase: new URL(appearance.url) }),
    openGraph: { siteName: name, ...(appearance.hero_image_url && { images: [appearance.hero_image_url] }) },
  };
}

export default async function StoreLayout({ children }: { children: ReactNode }) {
  const store = await getStore();
  return (
    <div {...storeAttributes(store.appearance)} className="store flex min-h-dvh flex-col overflow-x-clip">
      <StoreStyles hash={store.appearance.theme_css} />
      {/* The key of a drawing tells the design page that its change is on the page. */}
      {inPreview() && <PreviewBridge drawn={crypto.randomUUID()} />}
      {inFitting() && <StillPage />}
      <div data-part="header" className="contents">
        <Suspense>
          <StoreHeader store={store} editable={inPreview()} />
        </Suspense>
      </div>
      <main className="store-main page py-8 sm:py-10">{children}</main>
      <StoreFooter store={store} />
    </div>
  );
}
