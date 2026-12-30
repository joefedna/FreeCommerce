'use client';

import { useEffect, useState } from 'react';
import { keepPreviousData, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, RefreshCw } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { api, type Order } from '@/lib/admin/api';
import { NewOrder } from './new-order';
import { OrderDetail } from './order-detail';
import { Button } from '@/components/ui/button';
import { useSession } from '@/lib/admin/use-session';
import { date, money } from '@/lib/format';
import { DataTable } from './data-table';
import { Panel } from './panel';
import { PaymentsToCheck } from './payments-to-check';
import { CopyField, Filter, Loading, Nothing, Notice, PageHeader, SearchField, StatusBadge, Toolbar } from './ui';

export const ORDER_STATUSES = ['pending', 'paid', 'processing', 'shipped', 'delivered', 'refunded', 'canceled'] as const;

export const METHODS: Record<string, string> = {
  cod: 'Cash on delivery',
  cash: 'Cash',
  upi: 'UPI',
  card: 'Card',
  bank: 'Bank transfer',
  razorpay: 'Razorpay',
  cashfree: 'Cashfree',
  phonepe: 'PhonePe',
  paytm: 'Paytm',
  upi_qr: 'UPI QR code',
  split: 'Paid in several ways',
  gift_card: 'Gift card',
  credit: 'Store credit',
  original: 'Online payment',
};
const CHANNELS = { online: '', link: 'Payment link', manual: 'Added by staff', in_store: 'In the shop' };

export function paymentText(order: Order) {
  const { payment, amounts } = order;
  if (!payment) return amounts.gift_card_cents ? 'Gift card' : amounts.total_cents ? 'No payment taken' : 'Free';
  const name = METHODS[payment.gateway] ?? payment.gateway;
  if (payment.paid) return name;
  return payment.gateway === 'cod' ? 'Cash on delivery, not collected' : 'Unpaid';
}

export function Orders() {
  const { role } = useSession();
  // Links elsewhere open this page with an order number already searched for.
  const wanted = useSearchParams().get('q') ?? '';
  const queryClient = useQueryClient();
  const [text, setText] = useState(wanted);
  const [q, setQ] = useState(wanted);
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState<Order | null>(null);
  const [adding, setAdding] = useState(false);
  const [link, setLink] = useState<string | null>(null);

  useEffect(() => setText(wanted), [wanted]);
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);

  const list = useInfiniteQuery({
    queryKey: ['orders', status, q],
    queryFn: ({ pageParam }) => api.getOrders({ limit: 50, status, q, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.pagination.next_cursor ?? undefined,
    placeholderData: keepPreviousData,
  });
  const orders = list.data?.pages.flatMap((p) => p.items) ?? [];
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['orders'] });

  return (
    <div>
      <PageHeader title="Orders">
        <Button type="button" variant="outline" size="icon" aria-label="Refresh" onClick={refresh} disabled={list.isFetching}>
          <RefreshCw className={list.isFetching ? 'animate-spin' : ''} />
        </Button>
        <Button type="button" onClick={() => setAdding(true)}>
          <Plus /> New order
        </Button>
      </PageHeader>
      <PaymentsToCheck onApproved={(id) => api.getOrder(id).then(setOpen)} />
      <Toolbar>
        <SearchField
          label="Search orders"
          placeholder="Order number, name, email or phone"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Filter label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {ORDER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s[0].toUpperCase() + s.slice(1)}
            </option>
          ))}
        </Filter>
      </Toolbar>
      {list.error && <Notice tone="error">{list.error.message}</Notice>}
      {list.isLoading ? (
        <Loading />
      ) : orders.length === 0 ? (
        !list.error && <Nothing>{q || status ? 'No orders match.' : 'No orders yet.'}</Nothing>
      ) : (
        <DataTable
          rows={orders}
          id={(o) => o.id}
          onOpen={setOpen}
          columns={[
            {
              label: 'Order',
              cell: (o) => (
                <>
                  <span className="whitespace-nowrap">{o.number}</span>
                  {CHANNELS[o.channel] && (
                    <span className="block text-xs font-normal text-muted-foreground">{CHANNELS[o.channel]}</span>
                  )}
                </>
              ),
            },
            {
              label: 'Customer',
              cell: (o) => (
                <>
                  {o.shipping?.name || (o.customer_email ? '' : 'Walk-in customer')}
                  <span className="block break-all text-muted-foreground">{o.customer_email}</span>
                </>
              ),
            },
            {
              label: 'Status',
              cell: (o) => (
                <>
                  <StatusBadge status={o.status} />
                  {o.returns.some((r) => r.status === 'requested') && <span className="mt-1 block text-xs">Return requested</span>}
                </>
              ),
            },
            { label: 'Payment', phone: 'hide', cell: paymentText },
            { label: 'Total', end: true, phone: 'top', cell: (o) => money(o.amounts.total_cents) },
            { label: 'Date', cell: (o) => <span className="whitespace-nowrap">{date(o.created_at)}</span> },
          ]}
        />
      )}
      {list.hasNextPage && (
        <Button type="button" variant="outline" className="mt-3" onClick={() => list.fetchNextPage()} disabled={list.isFetchingNextPage}>
          Show more
        </Button>
      )}

      <Panel open={!!open} onClose={() => setOpen(null)} title={open ? `Order ${open.number}` : ''} size="lg">
        {open && (
          <OrderDetail
            key={open.id}
            order={open}
            role={role}
            onChange={(order) => {
              setOpen(order);
              refresh();
            }}
          />
        )}
      </Panel>
      <Panel open={adding} onClose={() => setAdding(false)} title="New order" size="lg">
        {adding && (
          <NewOrder
            onDone={({ order, checkout_url }) => {
              setAdding(false);
              refresh();
              queryClient.invalidateQueries({ queryKey: ['inventory'] });
              setOpen(order);
              setLink(checkout_url);
            }}
          />
        )}
      </Panel>
      <Panel open={!!link} onClose={() => setLink(null)} title="Payment link">
        {link && (
          <div className="space-y-4">
            <p>Send this to the customer. It works for 3 days, and the items stay reserved until then. The order appears here once they pay.</p>
            <CopyField label="Link" value={link} />
          </div>
        )}
      </Panel>
    </div>
  );
}
