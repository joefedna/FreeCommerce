'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/admin/api';
import { WebsiteCard } from './website-card';

/** Under the logo: the store, which opens in a new tab. */
export function StoreMenu() {
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api.getSettings() });
  // Not everyone may read the settings, and everyone may open the store.
  if (settings.isPending) return null;
  return <WebsiteCard name={settings.data?.store_name ?? 'Your website'} host={location.host} />;
}
