'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, CircleCheck, Circle } from 'lucide-react';
import { Link } from '@/components/link';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/admin/api';
import { useSession } from '@/lib/admin/use-session';
import { RemoveSamples } from './remove-samples';
import { Notice, Section } from './ui';

/** What is left to do before a new store can open. The owner puts it away. */
export function StoreChecklist() {
  const { role } = useSession();
  const client = useQueryClient();
  const { data } = useQuery({ queryKey: ['checklist'], queryFn: api.getChecklist, enabled: role === 'admin' });
  const hide = useMutation({ mutationFn: api.hideChecklist, onSuccess: () => client.invalidateQueries({ queryKey: ['checklist'] }) });
  const list = data?.checklist;
  if (!list) return null;

  const items = [
    { done: list.setup, text: 'Finish setting up your store', href: '/setup' },
    { done: list.own_products > 0, text: 'Add your own products', href: '/admin/products' },
    { done: list.payments, text: 'Choose how customers pay', href: '/admin/payments' },
    ...(list.hosted ? [] : [{ done: list.email, text: list.basic_email ? 'Set up email, so that customers get order updates' : 'Set up email, so that customers get order updates and can sign in', href: '/admin/notifications?show=service' }]),
  ];
  return (
    <Section
      title="Get your store ready"
      action={
        <Button type="button" variant="ghost" size="sm" disabled={hide.isPending} onClick={() => hide.mutate()}>
          Hide
        </Button>
      }
    >
      <ul className="-my-2 divide-y">
        {items.map(({ done, text, href }) => (
          <li key={text}>
            {done ? (
              <span className="flex items-center gap-2.5 py-2.5 text-muted-foreground">
                <CircleCheck aria-label="Done" className="size-4 shrink-0 text-success" />
                {text}
              </span>
            ) : (
              <Link href={href} className="flex items-center gap-2.5 py-2.5 hover:underline">
                <Circle aria-label="To do" className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">{text}</span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            )}
          </li>
        ))}
        <li>
          <Link href="/admin/build/editor" className="flex items-center gap-2.5 py-2.5 hover:underline">
            <Circle aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1">Put your own photos and words on the home page</span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        </li>
        <li>
          <Link href="/admin/build" className="flex items-center gap-2.5 py-2.5 hover:underline">
            <Circle aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1">Read your pages about returns, privacy and terms, and change what is different for you</span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        </li>
      </ul>
      {/* The collections go with the products. */}
      {data.samples.products.length > 0 ? (
        <RemoveSamples kind="products" count={data.samples.products.length} className="mt-4" />
      ) : (
        <RemoveSamples kind="collections" count={data.samples.collections.length} className="mt-4" />
      )}
      {hide.error && <Notice tone="error">{hide.error.message}</Notice>}
    </Section>
  );
}
