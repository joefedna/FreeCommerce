import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { LOGO_ICON } from '@/components/logo';

export const metadata: Metadata = {
  title: 'Point of sale',
  icons: LOGO_ICON,
  robots: { index: false },
  referrer: 'no-referrer',
  // Added to the home screen of a tablet, it opens without the bars of the browser.
  manifest: '/pos.webmanifest',
  appleWebApp: { capable: true, title: 'POS', statusBarStyle: 'default' },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function PosLayout({ children }: { children: ReactNode }) {
  return children;
}
