import type { Metadata } from 'next';
import { Message } from '@/components/checkout/message';

export const metadata: Metadata = { title: 'Checkout', robots: { index: false } };

/** Where customers land after paying through a link that staff sent them. */
export default async function CheckoutDone({ searchParams }: { searchParams: Promise<{ order?: string; canceled?: string }> }) {
  const { order, canceled } = await searchParams;
  if (canceled) return <Message title="Checkout canceled">You have not been charged.</Message>;
  return (
    <Message title="Thank you for your order">
      {order && `Your order number is ${order}. `}We will email you the details. You can close this page.
    </Message>
  );
}
