'use client';

import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardList, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from '@/components/link';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { api, type Customer } from '@/lib/admin/api';
import { date, money } from '@/lib/format';
import { whatsappUrl } from '@/lib/whatsapp';
import { DataTable } from './data-table';
import { Panel } from './panel';
import { CopyField, Loading, NoMatch, Notice, OpenStore, PageButton, PageHeader, SearchField, Section, StatusBadge, TextField, Toolbar } from './ui';

export function Customers() {
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<Customer | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setSearch(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);

  const list = useInfiniteQuery({
    queryKey: ['customers', search],
    queryFn: ({ pageParam }) => api.getCustomers({ limit: 50, search, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.pagination.next_cursor ?? undefined,
    placeholderData: keepPreviousData,
  });
  const customers = list.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div>
      <PageHeader title="Customers" />
      <Toolbar>
        <SearchField
          label="Search customers"
          placeholder="Name, email or mobile number"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </Toolbar>
      {list.error && <Notice tone="error">{list.error.message}</Notice>}
      {list.isLoading ? (
        <Loading />
      ) : customers.length === 0 ? (
        !list.error && (
          search ? (
            <NoMatch
              what="customers"
              onClear={() => {
                setText('');
                setSearch('');
              }}
            />
          ) : (
            <EmptyState icon={Users} title="No customers yet" text="Customers are added when they place their first order.">
              <PageButton to="orders">Go to orders</PageButton>
              <OpenStore />
            </EmptyState>
          )
        )
      ) : (
        <DataTable
          rows={customers}
          id={(c) => c.id}
          onOpen={setOpen}
          columns={[
            {
              label: 'Customer',
              cell: (c) => (
                <>
                  {c.name || c.email}
                  {c.name && <span className="block font-normal break-all text-muted-foreground">{c.email}</span>}
                </>
              ),
            },
            { label: 'Orders', end: true, cell: (c) => c.stats.order_count },
            { label: 'Spent', end: true, phone: 'top', cell: (c) => money(c.stats.total_spent_cents) },
            { label: 'Since', cell: (c) => date(c.created_at) },
          ]}
        />
      )}
      {list.hasNextPage && (
        <Button
          type="button"
          variant="outline"
          className="mt-4"
          onClick={() => list.fetchNextPage()}
          disabled={list.isFetchingNextPage}
        >
          Show more
        </Button>
      )}
      <Panel open={!!open} onClose={() => setOpen(null)} title={open?.name || open?.email || ''} size="lg">
        {open && <Details key={open.id} customer={open} />}
      </Panel>
    </div>
  );
}

/** Lets a customer in without email. */
function SignInLink({ customer, phone }: { customer: Customer; phone: string }) {
  const make = useMutation({ mutationFn: () => api.makeSignInLink(customer.id) });
  // The code comes after the #, so that a link preview cannot use it up and no server logs it.
  const link = make.data && `${location.origin}/account#link=${make.data.code}`;
  return (
    <Section title="Sign-in link" text="Lets this customer see their orders and ask for returns, without a code by email. You send it yourself.">
      {link ? (
        <div className="space-y-4">
          <p>It works once, for 48 hours. Whoever opens it sees the orders and addresses of this customer, so only send it to a number or address you know is theirs.</p>
          <CopyField label="Link" value={link} />
          <Button asChild variant="outline" className="h-auto min-h-9 whitespace-normal">
            <a href={whatsappUrl(phone, `Open this link to sign in and see your orders: ${link}`)} target="_blank" rel="noopener noreferrer">
              {phone ? `Send on WhatsApp to ${phone}` : 'Send on WhatsApp'}
            </a>
          </Button>
        </div>
      ) : (
        <>
          {make.error && <Notice tone="error">{make.error.message}</Notice>}
          <Button type="button" variant="outline" disabled={make.isPending} onClick={() => make.mutate()}>
            Make a link
          </Button>
        </>
      )}
    </Section>
  );
}

function Details({ customer }: { customer: Customer }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ name: customer.name ?? '', phone: customer.phone ?? '' });
  const [saved, setSaved] = useState(form);
  const detail = useQuery({ queryKey: ['customer', customer.id], queryFn: () => api.getCustomer(customer.id) });
  const orders = useQuery({
    queryKey: ['customer-orders', customer.id],
    queryFn: () => api.getCustomerOrders(customer.id, { limit: 10 }),
  });
  const save = useMutation({
    mutationFn: () => api.updateCustomer(customer.id, { name: form.name || undefined, phone: form.phone || undefined }),
    onSuccess: () => {
      setSaved(form);
      queryClient.invalidateQueries({ queryKey: ['customers'] });
    },
  });
  const changed = form.name !== saved.name || form.phone !== saved.phone;
  const failed = detail.error ?? orders.error;
  const { order_count, total_spent_cents, last_order_at } = customer.stats;

  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[
          ['Orders', order_count],
          ['Spent', money(total_spent_cents)],
          ['Last order', last_order_at ? date(last_order_at) : 'None'],
          ['Customer since', date(customer.created_at)],
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 text-base font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {failed && <Notice tone="error">{failed.message}</Notice>}
      <div className="grid items-start gap-5 md:grid-cols-2">
        <div className="space-y-5">
          <Section title="Contact">
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                save.mutate();
              }}
            >
              <p>
                <a href={`mailto:${customer.email}`} className="break-all underline underline-offset-4">
                  {customer.email}
                </a>
              </p>
              <TextField label="Name" maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <TextField label="Mobile number" type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              {save.error && <Notice tone="error">{save.error.message}</Notice>}
              {changed && (
                <Button type="submit" disabled={save.isPending}>
                  Save
                </Button>
              )}
            </form>
          </Section>
          <SignInLink customer={customer} phone={saved.phone} />
          {!!detail.data?.addresses.length && (
            <Section title="Addresses">
              <ul className="space-y-4">
                {detail.data.addresses.map((a) => (
                  <li key={a.id}>
                    {(a.label || a.is_default) && (
                      <p className="text-muted-foreground">{[a.label, a.is_default && 'Default'].filter(Boolean).join(', ')}</p>
                    )}
                    <address className="break-words not-italic">
                      {[a.name, a.company, a.line1, a.line2].filter(Boolean).map((line, i) => (
                        <span key={i} className="block">
                          {line}
                        </span>
                      ))}
                      {[a.city, a.state].filter(Boolean).join(', ')} {a.postal_code}
                    </address>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>
        <Section title="Recent orders">
          {!orders.data ? (
            !orders.error && <Loading />
          ) : orders.data.items.length === 0 ? (
            <EmptyState inside icon={ClipboardList} title="No orders yet" text="What this customer orders is listed here." />
          ) : (
            <ul className="divide-y">
              {orders.data.items.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div>
                    <Link href={`/admin/orders?q=${o.number}`} className="font-medium underline underline-offset-4">
                      {o.number}
                    </Link>
                    <span className="block text-muted-foreground">{date(o.created_at)}</span>
                  </div>
                  <div className="space-y-1 text-right">
                    <span className="block tabular-nums">{money(o.amounts.total_cents)}</span>
                    <StatusBadge status={o.status} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}
