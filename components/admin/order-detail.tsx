'use client';

import { useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Truck } from 'lucide-react';
import { EmptyState } from '@/components/empty-state';
import { api, type Order, type Role } from '@/lib/admin/api';
import { COURIERS, courierLink, knownCourier } from '@/src/couriers/list';
import { METHODS, ORDER_STATUSES, paymentText } from './orders';
import { REASONS } from './returns';
import { Link } from '@/components/link';
import { Button } from '@/components/ui/button';
import { dateTime, money } from '@/lib/format';
import { whatsappUrl } from '@/lib/whatsapp';
import { ask, tell } from './ask';
import { Check, Loading, Notice, Section, SelectField, StatusBadge, TextArea, TextField, toPaise, toRupees } from './ui';

type Props = { order: Order; role: Role; onChange: (order: Order) => void };

const PaperLink = ({ path, children }: { path: string; children: ReactNode }) => (
  <a href={path} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-4">
    {children}
  </a>
);

/** What the emails would say, for stores that write to their customers themselves. */
function updateText(o: Order) {
  const t = o.tracking;
  const news =
    o.status === 'shipped'
      ? `is on its way${t?.number ? ` with ${t.courier ?? 'the courier'}, tracking number ${t.number}` : ''}`
      : o.status === 'delivered'
        ? 'was delivered'
        : o.status === 'canceled'
          ? 'was canceled'
          : o.status === 'refunded'
            ? 'was refunded'
            : o.status === 'pending'
              ? 'has arrived, and we are checking the payment'
              : 'is confirmed';
  return `Your order ${o.number} ${news}. Follow it here with your email address: ${location.origin}/track?order=${encodeURIComponent(o.number)}`;
}

export function OrderDetail({ order, role, onChange }: Props) {
  const queryClient = useQueryClient();
  const done = (updated: Order) => {
    queryClient.invalidateQueries({ queryKey: ['inventory'] });
    queryClient.invalidateQueries({ queryKey: ['analytics'] });
    onChange(updated);
  };
  const update = useMutation({
    mutationFn: (data: Parameters<typeof api.updateOrder>[1]) => api.updateOrder(order.id, data),
    onSuccess: done,
  });
  const invoice = useMutation({ mutationFn: () => api.createInvoice(order.id), onSuccess: done });
  const { amounts, shipping, buyer, payment } = order;
  const address = shipping?.address;
  const refunded = order.refunds.filter((r) => r.status !== 'failed').reduce((sum, r) => sum + r.amount_cents, 0);
  const failed = update.error ?? invoice.error;
  const collected = payment?.paid ? amounts.total_cents : amounts.gift_card_cents;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={order.status} />
        <span className="text-muted-foreground">{dateTime(order.created_at)}</span>
      </div>
      {failed && <Notice tone="error">{failed.message}</Notice>}

      <div className="grid sm:grid-cols-2 gap-4 items-start">
        <Section title="Customer">
          <p className="break-words">
            {shipping?.name || 'Walk-in customer'}
            <br />
            {order.customer_email}
            {shipping?.phone && <span className="block">{shipping.phone}</span>}
          </p>
          {shipping?.phone && order.channel !== 'in_store' && (
            <p className="mt-2">
              <a href={whatsappUrl(shipping.phone, updateText(order))} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
                Send an update on WhatsApp
              </a>
            </p>
          )}
          {address && (
            <address className="not-italic mt-2 break-words">
              {address.line1}
              {address.line2 && `, ${address.line2}`}
              <br />
              {address.city}, {address.state} {address.postal_code}
            </address>
          )}
          {buyer && (
            <p className="mt-2">
              {buyer.company}
              <br />
              GSTIN {buyer.gstin}
            </p>
          )}
        </Section>

        <Section title="Items">
          <ul className="space-y-2">
            {order.items.map((i) => (
              <li key={i.sku} className="flex justify-between gap-3">
                <span>
                  {i.qty} × {i.title}
                  <span className="block text-xs text-muted-foreground">
                    {i.sku}
                    {i.full_price_cents !== null && `, was ${money(i.full_price_cents)}`}
                    {i.returned_qty > 0 && `, ${i.returned_qty} returned`}
                    {i.note && <span className="block">{i.note}</span>}
                  </span>
                </span>
                <span>{money(i.unit_price_cents * i.qty)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-3 space-y-1 border-t pt-3 tabular-nums">
            {(
              [
                [`Discount${order.discount ? ` (${order.discount.code})` : ''}`, -amounts.discount_cents],
                [`Shipping${shipping?.method ? ` (${shipping.method})` : ''}`, amounts.shipping_cents],
                ['Cash on delivery fee', amounts.cod_fee_cents],
              ] as const
            )
              .filter(([, cents]) => cents !== 0)
              .map(([label, cents]) => (
                <Row key={label} label={label} cents={cents} />
              ))}
            <Row label="Total" cents={amounts.total_cents} strong />
            {amounts.gift_card_cents > 0 && <Row label="Paid by gift card" cents={-amounts.gift_card_cents} />}
            {refunded > 0 && <Row label="Refunded" cents={-refunded} />}
          </dl>
          {amounts.tax_cents > 0 && (
            <p className="mt-1 text-xs text-muted-foreground">
              Includes {money(amounts.tax_cents)} GST
            </p>
          )}
        </Section>
      </div>

      <Section title="Payment">
        <p className="break-all">
          {paymentText(order)}
          {payment?.payment_id && ` (${payment.payment_id})`}
        </p>
        {order.till && (
          <div className="mt-2 space-y-1">
            {order.till.staff && (
              <p className="text-muted-foreground">
                Sold by {order.till.staff} at {[order.till.register, order.till.location].filter(Boolean).join(', ')}
              </p>
            )}
            <ul>
              {order.till.payments.map((p, i) => (
                <li key={i}>
                  {METHODS[p.method] ?? p.method}: {money(p.amount_cents)}
                  {p.reference && ` (${p.reference})`}
                </li>
              ))}
            </ul>
          </div>
        )}
        {!payment?.paid && amounts.payable_cents > 0 && !['canceled', 'refunded'].includes(order.status) && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span>Record payment of {money(amounts.payable_cents)}:</span>
            {(['cash', 'upi', 'card', 'bank'] as const).map((method) => (
              <Button type="button" variant="outline" key={method} disabled={update.isPending} onClick={() => update.mutate({ paid_with: method })}>
                {{ cash: 'Cash', upi: 'UPI', card: 'Card', bank: 'Bank' }[method]}
              </Button>
            ))}
          </div>
        )}
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
          {order.invoice ? (
            <>
              <PaperLink path={order.invoice.path}>Invoice {order.invoice.number}</PaperLink>
              {order.till && <PaperLink path={`${order.invoice.path}/receipt`}>Paper bill</PaperLink>}
            </>
          ) : (
            order.status !== 'canceled' &&
            order.items.some((i) => i.kind !== 'gift_card') && (
              <Button type="button" variant="outline" size="sm" disabled={invoice.isPending} onClick={() => invoice.mutate()}>
                Create invoice now
              </Button>
            )
          )}
          {order.refunds.map(
            (r) =>
              r.credit_note && (
                <PaperLink key={r.id} path={r.credit_note.path}>
                  Credit note {r.credit_note.number}
                </PaperLink>
              )
          )}
        </div>
        {!order.invoice && (
          <p className="mt-1 text-xs text-muted-foreground">
            The invoice is made by itself when the order ships.
          </p>
        )}
      </Section>

      <Delivery order={order} busy={update.isPending} save={(data) => update.mutate(data)} onChange={done} />

      {order.returns.length > 0 && (
        <Section title="Returns">
          <ul className="space-y-2">
            {order.returns.map((r) => (
              <li key={r.id}>
                <StatusBadge status={r.status} /> {r.items.map((i) => `${i.qty} × ${i.title}`).join(', ')}.{' '}
                {REASONS[r.reason] ?? r.reason}
              </li>
            ))}
          </ul>
          <Link href="/admin/returns" className="inline-block mt-2 underline">
            Open returns
          </Link>
        </Section>
      )}

      {(order.gift_cards.length > 0 || order.downloads.length > 0) && (
        <Section title="Sent by email">
          <ul className="space-y-1">
            {order.gift_cards.map((g) => (
              <li key={g.code}>
                Gift card <span className="font-mono">{g.code}</span>, {money(g.amount_cents)}
              </li>
            ))}
            {order.downloads.map((d) => (
              <li key={d.path}>
                <PaperLink path={d.path}>{d.name}</PaperLink>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Note key={order.note ?? ''} order={order} busy={update.isPending} onSave={(note) => update.mutate({ note })} />

      {(role === 'admin' || role === 'manager') && order.status !== 'refunded' && collected > refunded && (
        <Refund key={refunded} order={order} left={collected - refunded} onChange={done} />
      )}
    </div>
  );
}

const Row = ({ label, cents, strong }: { label: string; cents: number; strong?: boolean }) => (
  <div className={`flex justify-between ${strong ? 'font-semibold' : ''}`}>
    <dt>{label}</dt>
    <dd>{money(cents)}</dd>
  </div>
);

function Note({ order, busy, onSave }: { order: Order; busy: boolean; onSave: (note: string) => void }) {
  const [note, setNote] = useState(order.note ?? '');
  return (
    <Section>
      <TextArea label="Note" hint="Only staff see it." rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      {note !== (order.note ?? '') && (
        <Button type="button" variant="outline" className="mt-2" disabled={busy} onClick={() => onSave(note)}>
          Save note
        </Button>
      )}
    </Section>
  );
}

function Delivery({
  order,
  busy,
  save,
  onChange,
}: {
  order: Order;
  busy: boolean;
  save: (data: Parameters<typeof api.updateOrder>[1]) => void;
  onChange: (order: Order) => void;
}) {
  const [booking, setBooking] = useState(false);
  const booked = order.shipments.find((s) => s.awb && s.status !== 'canceled');
  const label = useMutation({
    mutationFn: async (id: string) => {
      const { label_url } = await api.getLabel(id);
      onChange(await api.getOrder(order.id));
      return label_url;
    },
  });
  const cancel = useMutation({
    mutationFn: api.cancelShipment,
    onSuccess: onChange,
  });
  const failed = label.error ?? cancel.error;
  const canBook =
    !booked &&
    // Already on its way with a courier of the store's own.
    !(order.status === 'shipped' && order.tracking.number) &&
    order.shipping?.address &&
    order.items.some((i) => i.kind === 'physical') &&
    ['pending', 'paid', 'processing', 'shipped'].includes(order.status);

  return (
    <Section title="Delivery">
      <div className="space-y-4">
        <SelectField
          label="Status"
          value={order.status}
          disabled={busy || order.status === 'canceled' || order.status === 'refunded'}
          onChange={async (e) => {
            const status = e.target.value;
            const text = `It cannot be reopened.${order.payment?.paid ? ' The payment is not refunded by canceling.' : ''}`;
            if (status === 'canceled' && !(await ask({ title: 'Cancel this order?', text, action: 'Cancel order', danger: true }))) return;
            save({ status });
          }}
        >
          {/* An order becomes refunded by refunding it below. */}
          {ORDER_STATUSES.filter((s) => s !== 'refunded' || order.status === s).map((s) => (
            <option key={s} value={s}>
              {s[0].toUpperCase() + s.slice(1)}
            </option>
          ))}
        </SelectField>

        {booked && (
          <div>
            <p>
              {booked.courier} has parcel <span className="font-mono">{booked.awb}</span> ({booked.status.replace(/_/g, ' ')}).
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {booked.label_url ? (
                <a href={booked.label_url} target="_blank" rel="noopener noreferrer" className="underline font-medium">
                  Print label
                </a>
              ) : (
                <Button type="button" variant="outline" disabled={label.isPending} onClick={() => label.mutate(booked.id)}>
                  {label.isPending ? 'Getting label...' : 'Get label'}
                </Button>
              )}
              {booked.status === 'booked' && (
                <Button type="button" variant="destructive" disabled={cancel.isPending}
                  onClick={async () => {
                    if (await ask({ title: 'Cancel this courier booking?', action: 'Cancel booking', danger: true })) cancel.mutate(booked.id);
                  }}
               >
                  Cancel booking
                </Button>
              )}
            </div>
          </div>
        )}
        {failed && <Notice tone="error">{failed.message}</Notice>}
        {canBook && !booking && <Button type="button" variant="outline" onClick={() => setBooking(true)}>Book with Shiprocket</Button>}
        {canBook && booking && (
          <BookCourier
            order={order}
            onDone={(updated) => {
              setBooking(false);
              onChange(updated);
            }}
          />
        )}

        {!booked && order.shipping?.address && (
          <OwnCourier key={JSON.stringify(order.tracking)} order={order} busy={busy} save={save} />
        )}
      </div>
    </Section>
  );
}

const ANOTHER = 'another';

/** For parcels the store hands over itself, to any courier. */
function OwnCourier({ order, busy, save }: { order: Order; busy: boolean; save: (data: Parameters<typeof api.updateOrder>[1]) => void }) {
  const { tracking } = order;
  const known = knownCourier(tracking.courier);
  const saved = {
    // Orders from before couriers could be chosen have only a number or a link.
    choice: known?.name ?? (tracking.courier || tracking.number || tracking.url ? ANOTHER : ''),
    name: known ? '' : (tracking.courier ?? ''),
    number: tracking.number ?? '',
    url: known ? '' : (tracking.url ?? ''),
  };
  const [parcel, setParcel] = useState(saved);
  const put = (change: Partial<typeof saved>) => setParcel({ ...parcel, ...change });
  const another = parcel.choice === ANOTHER;
  const changed = JSON.stringify(parcel) !== JSON.stringify(saved);
  const toShip =
    order.items.some((i) => i.kind === 'physical') &&
    (['paid', 'processing'].includes(order.status) || (order.status === 'pending' && order.payment?.gateway === 'cod'));
  const link = courierLink(parcel.choice, parcel.number.trim());

  const data = () => ({
    tracking_courier: (another ? parcel.name.trim() : parcel.choice) || null,
    tracking_number: (parcel.choice && parcel.number.trim()) || null,
    // The server makes the link for the couriers it knows.
    ...((another || !parcel.choice) && { tracking_url: (another && parcel.url.trim()) || null }),
  });

  return (
    <form
      className="grid sm:grid-cols-2 gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        save({ ...(changed && data()), ...(toShip && { status: 'shipped' }) });
      }}
    >
      <SelectField label="Courier" value={parcel.choice} onChange={(e) => put({ choice: e.target.value })}>
        <option value="">None</option>
        {COURIERS.map((c) => (
          <option key={c.name}>{c.name}</option>
        ))}
        <option value={ANOTHER}>Another courier</option>
      </SelectField>
      {parcel.choice && (
        <TextField label="Tracking number" maxLength={100} autoComplete="off" value={parcel.number} onChange={(e) => put({ number: e.target.value })} />
      )}
      {another && (
        <>
          <TextField label="Courier name" maxLength={60} value={parcel.name} onChange={(e) => put({ name: e.target.value })} />
          <TextField label="Tracking link" type="url" placeholder="https://" value={parcel.url} onChange={(e) => put({ url: e.target.value })} />
        </>
      )}
      {link && (
        <p className="sm:col-span-2">
          <PaperLink path={link}>Open tracking page</PaperLink>
        </p>
      )}
      {(toShip || changed) && (
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button type="submit" variant={toShip ? 'default' : 'outline'} disabled={busy}>
            {toShip ? 'Mark as shipped' : 'Save tracking'}
          </Button>
          {toShip && changed && (
            <Button type="button" variant="outline" disabled={busy} onClick={(e) => e.currentTarget.form?.reportValidity() && save(data())}>
              Save for later
            </Button>
          )}
        </div>
      )}
    </form>
  );
}

function BookCourier({ order, onDone }: { order: Order; onDone: (order: Order) => void }) {
  const [weight, setWeight] = useState('');
  const [asked, setAsked] = useState<number | undefined>();
  const { data, error, isFetching } = useQuery({
    queryKey: ['couriers', order.id, asked],
    queryFn: () => api.getCouriers(order.id, asked),
    staleTime: 0,
  });
  const book = useMutation({
    mutationFn: (courier_id: number) => api.bookCourier({ order_id: order.id, courier_id, weight_g: data!.weight_g }),
    onSuccess: ({ order: updated, warnings }) => {
      if (warnings.length) tell('The courier is booked', warnings.join('\n'));
      onDone(updated);
    },
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <TextField
          label="Packed weight in grams"
          type="number"
          min={1}
          max={50000}
          step={1}
          placeholder={data ? String(data.weight_g) : ''}
          value={weight}
          onChange={(e) => setWeight(e.target.value)}
        />
        <Button type="button" variant="outline" disabled={isFetching || !weight} onClick={() => setAsked(Number(weight))}>
          Update prices
        </Button>
      </div>
      {isFetching && <Loading />}
      {(error ?? book.error) && <Notice tone="error">{(error ?? book.error)!.message}</Notice>}
      {!isFetching && data?.items.length === 0 && <EmptyState inside icon={Truck} title="No courier found" text="No courier delivers a parcel like this to this PIN code. Change the weight, or send it yourself." />}
      {!isFetching && data && data.items.length > 0 && (
        <>
          <p>
            Prices for {data.weight_g} g{data.cod && ', cash on delivery'}. Shiprocket charges your wallet when you book.
          </p>
          <ul className="max-h-60 overflow-y-auto space-y-2">
            {data.items.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3">
                <span>
                  {c.name}, {money(c.price_cents)}
                  {c.days && `, about ${c.days} days`}
                </span>
                <Button type="button" variant="outline" disabled={book.isPending}
                  onClick={async () => {
                    const text = 'Shiprocket takes it from your wallet.';
                    if (await ask({ title: `Book ${c.name} for ${money(c.price_cents)}?`, text, action: 'Book' })) book.mutate(c.id);
                  }}
               >
                  Book
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function Refund({ order, left, onChange }: { order: Order; left: number; onChange: (order: Order) => void }) {
  const [amount, setAmount] = useState(toRupees(left));
  // Shipped items are only back in stock once they are returned.
  const [restock, setRestock] = useState(!order.tracking.shipped_at && order.status !== 'canceled');
  const cents = toPaise(amount) ?? 0;
  const online = !!order.payment && !order.payment.by_hand;
  const refund = useMutation({
    mutationFn: async () => {
      const result = await api.refundOrder(order.id, { amount_cents: cents, restock });
      return { result, order: await api.getOrder(order.id) };
    },
    onSuccess: ({ result, order: updated }) => {
      const byHand = result.amount_cents - result.gift_card_cents;
      if (result.method === 'manual' && byHand > 0) tell('The refund is recorded', `Now give the customer ${money(byHand)} yourself.`);
      onChange(updated);
    },
  });
  return (
    <Section title="Refund">
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await ask({ title: `Refund ${money(cents)}?`, text: 'This cannot be undone.', action: 'Refund', danger: true })) refund.mutate();
        }}
      >
        <TextField
          label="Amount in ₹"
          type="number"
          required
          min={0.01}
          max={left / 100}
          step={0.01}
          hint={
            order.amounts.gift_card_cents
              ? 'Money goes back first, and then the part paid by gift card.'
              : online
                ? 'Goes back to how the customer paid.'
                : 'Only recorded here. Give the money back yourself.'
          }
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
        <Check label="Put all items back in stock" checked={restock} onChange={setRestock} />
        {refund.error && <Notice tone="error">{refund.error.message}</Notice>}
        <Button variant="destructive" type="submit" disabled={refund.isPending || cents <= 0}>
          {refund.isPending ? 'Refunding...' : `Refund ${money(cents)}`}
        </Button>
      </form>
    </Section>
  );
}
