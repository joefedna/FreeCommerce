import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { Checkout } from '@/components/checkout/checkout';
import { Message } from '@/components/checkout/message';
import { callApi } from '@/lib/store';
import type { CheckoutPage as Details } from '@/src/routes/hosted-checkout';

export const metadata: Metadata = { title: 'Checkout', robots: { index: false } };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ returned?: string }> };

export default async function CheckoutPage({ params, searchParams }: Props) {
  const { id } = await params;
  const returned = (await searchParams).returned === '1';
  const res = await callApi(`/checkout/${encodeURIComponent(id)}/session${returned ? '?returned=1' : ''}`);
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error(`Checkout answered ${res.status}`);
  const details = (await res.json()) as Details;
  if (details.state === 'paid') redirect(details.redirect_url);
  if (details.state === 'expired') {
    return (
      <Message title="This checkout has expired" back={details.back_url}>
        You have not been charged. Go back to the store to start again.
      </Message>
    );
  }
  return <Checkout details={details} />;
}
