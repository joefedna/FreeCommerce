import type { Metadata } from 'next';
import { Account } from '@/components/store/account';
import type { PagePart } from '@/components/store/home-section';
import { TemplatePage } from '@/components/store/template-page';
import { getStore } from '@/lib/store';

export const metadata: Metadata = { title: 'Your account', robots: { index: false } };

export default async function AccountPage() {
  const store = await getStore();
  const { name, login_available, appearance } = store;
  const { whatsapp, contact_email: email, contact_phone: phone } = appearance;
  const account: PagePart = () => <Account loginAvailable={login_available} contact={{ store: name, whatsapp, email, phone }} />;
  return <TemplatePage id="account" store={store} parts={{ account }} />;
}
