'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, CircleCheck, Circle } from 'lucide-react';
import { Link } from '@/components/link';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/admin/api';
import { useSession } from '@/lib/admin/use-session';
import { ask } from './ask';
import { Notice, Section } from './ui';

/** What is left to do before a new store can open. The owner puts it away. */
export function StoreChecklist() {
  const { role } = useSession();
  const client = useQueryClient();
  const { data } = useQuery({ queryKey: ['checklist'], queryFn: api.getChecklist, enabled: role === 'admin' });
  const hide = useMutation({ mutationFn: api.hideChecklist, onSuccess: () => client.invalidateQueries({ queryKey: ['checklist'] }) });
  const remove = useMutation({ mutationFn: api.removeSamples, onSuccess: () => client.invalidateQueries() });
  const list = data?.checklist;
  if (!list) return null;

  const items = [
    { done: list.setup, text: 'Finish setting up your store', href: '/setup' },
    { done: list.own_products > 0, text: 'Add your own products', href: '/admin/products' },
    { done: list.payments, text: 'Choose how customers pay', href: '/admin/payments' },
    ...(list.hosted ? [] : [{ done: list.email, text: 'Set up email, so that customers get order updates and can sign in', href: '/admin/settings?tab=notifications' }]),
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
      {list.samples > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted/60 p-4">
          <p className="min-w-0 flex-1 basis-60">
            {list.samples === 1 ? 'One sample product is' : `${list.samples} sample products are`} in your store, and customers can order {list.samples === 1 ? 'it' : 'them'}. Remove {list.samples === 1 ? 'it' : 'them'} before you open.
          </p>
          <Button
            type="button"
            variant="outline"
            disabled={remove.isPending}
            onClick={async () => {
              const sure = await ask({
                title: 'Remove the sample products?',
                text: 'Products that you changed stay. Your home page and other pages stay too.',
                action: 'Remove',
              });
              if (sure) remove.mutate();
            }}
          >
            {remove.isPending ? 'Removing' : 'Remove sample products'}
          </Button>
        </div>
      )}
      {(remove.error || hide.error) && <Notice tone="error">{(remove.error ?? hide.error)!.message}</Notice>}
    </Section>
  );
}
