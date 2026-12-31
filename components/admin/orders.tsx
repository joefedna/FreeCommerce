'use client';

import { useEffect, useState } from 'react';
import { keepPreviousData, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { CircleX, ClipboardList, PackageCheck, PackageOpen, Plus, RefreshCw, Truck, type LucideIcon, Wallet } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { api, type Order } from '@/lib/admin/api';
import { NewOrder } from './new-order';
import { OrderDetail } from './order-detail';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { useSession } from '@/lib/admin/use-session';
import { date, money } from '@/lib/format';
import { DataTable } from './data-table';
import { Panel } from './panel';
import { PaymentsToCheck, useClaims } from './payments-to-check';
import { CopyField, Loading, NoMatch, Notice, OpenStore, PageHeader, SearchField, StatusBadge, Toolbar, Views } from './ui';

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
/** The tabs, and the statuses in each. The first one has payments to check, which are not orders yet. */
const VIEWS = { waiting: '', send: 'paid,processing', unpaid: 'pending', shipped: 'shipped', delivered: 'delivered', closed: 'canceled,refunded', '': '' };
type View = keyof typeof VIEWS;
/** What each tab says when it is empty. */
const EMPTY: Record<Exclude<View, 'waiting'>, { icon: LucideIcon; title: string; text: string }> = {
  send: { icon: PackageCheck, title: 'Nothing to send', text: 'Paid orders and cash on delivery orders wait here until you mark them shipped.' },
  unpaid: { icon: Wallet, title: 'No unpaid orders', text: 'Orders that you add for a customer who has not paid yet are listed here.' },
  shipped: { icon: Truck, title: 'Nothing on its way', text: 'Orders that you mark as shipped are listed here until they are delivered.' },
  delivered: { icon: PackageOpen, title: 'No delivered orders', text: 'Orders that have arrived are listed here.' },
  closed: { icon: CircleX, title: 'No canceled or refunded orders', text: 'Orders that you cancel or refund in full are listed here.' },
  '': { icon: ClipboardList, title: 'No orders yet', text: 'Orders from your store, the point of sale and payment links are listed here. You can also add one for a customer.' },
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
  const asked = useSearchParams();
  const wanted = asked.get('q') ?? '';
  const show = asked.get('show') ?? '';
  const queryClient = useQueryClient();
  const [text, setText] = useState(wanted);
  const [q, setQ] = useState(wanted);
  const [picked, setPicked] = useState<View | null>(show && Object.hasOwn(VIEWS, show) ? (show as View) : wanted ? '' : null);
  const claims = useClaims();
  const waiting = claims.data?.items.filter((p) => p.status === 'waiting').length ?? 0;
  // The page opens on what waits for the owner, if anything does. Later payments only change the number.
  if (picked === null && (claims.data || claims.error)) setPicked(waiting ? 'waiting' : '');
  const view: View = picked ?? '';
  const status = VIEWS[view];
  const [open, setOpen] = useState<Order | null>(null);
  const [adding, setAdding] = useState(false);
  const [link, setLink] = useState<string | null>(null);

  useEffect(() => {
    setText(wanted);
    if (wanted) setPicked('');
  }, [wanted]);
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
    enabled: picked !== null && view !== 'waiting',
  });
  const orders = list.data?.pages.flatMap((p) => p.items) ?? [];
  const refresh = () => {
    for (const key of ['orders', 'payment-claims']) queryClient.invalidateQueries({ queryKey: [key] });
  };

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
      <Toolbar>
        <Views
          label="Orders"
          value={view}
          onChange={setPicked}
          options={{ waiting: waiting ? `Waiting for you (${waiting})` : 'Waiting for you', send: 'To send', unpaid: 'Unpaid', shipped: 'Shipped', delivered: 'Delivered', closed: 'Canceled or refunded', '': 'All' }}
        />
        {view !== 'waiting' && <SearchField label="Search orders" placeholder="Order number, name, email or phone" value={text} onChange={(e) => setText(e.target.value)} />}
      </Toolbar>
      {view !== 'waiting' && list.error && <Notice tone="error">{list.error.message}</Notice>}
      {view === 'waiting' ? (
        <PaymentsToCheck onApproved={(id) => api.getOrder(id).then(setOpen)} onSeeAll={() => setPicked('')} />
      ) : picked === null || list.isLoading ? (
        <Loading />
      ) : orders.length === 0 ? (
        !list.error &&
        (q ? (
          <NoMatch
            what="orders"
            onClear={() => {
              setText('');
              setQ('');
            }}
          >
            {view && (
              <Button type="button" variant="outline" onClick={() => setPicked('')}>
                Search all orders
              </Button>
            )}
          </NoMatch>
        ) : (
          <EmptyState icon={EMPTY[view].icon} title={EMPTY[view].title} text={EMPTY[view].text}>
            {(view === '' || view === 'unpaid') && (
              <Button type="button" onClick={() => setAdding(true)}>
                <Plus /> New order
              </Button>
            )}
            {view === 'shipped' && (
              <Button type="button" variant="outline" onClick={() => setPicked('send')}>
                See what to send
              </Button>
            )}
            {view ? (
              <Button type="button" variant="outline" onClick={() => setPicked('')}>
                See all orders
              </Button>
            ) : (
              <OpenStore />
            )}
          </EmptyState>
        ))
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
      {view !== 'waiting' && list.hasNextPage && (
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
