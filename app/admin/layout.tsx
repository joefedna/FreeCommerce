import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { LOGO_ICON } from '@/components/logo';
import { Shell } from '@/components/admin/shell';

export const metadata: Metadata = {
  title: { default: 'FreeCommerce', template: '%s | FreeCommerce' },
  icons: LOGO_ICON,
  robots: { index: false },
  // An invitation is part of its address, so other sites must not be told where a visitor came from.
  referrer: 'no-referrer',
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <Shell>{children}</Shell>;
}
