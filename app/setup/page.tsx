import type { Metadata } from 'next';
import { LOGO_ICON } from '@/components/logo';
import { Setup } from '@/components/admin/setup';

export const metadata: Metadata = {
  title: 'Set up your store',
  icons: LOGO_ICON,
  robots: { index: false },
  referrer: 'no-referrer',
};

export default function SetupPage() {
  return <Setup />;
}
