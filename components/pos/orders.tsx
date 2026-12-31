'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ReceiptText } from 'lucide-react';
import { METHODS } from '@/components/admin/orders';
import { Panel } from '@/components/admin/panel';
import { Check, Loading, NoMatch, Notice, SearchField, SelectField, StatusBadge, TextField, toRupees } from '@/components/admin/ui';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import type { Order } from '@/lib/admin/api';
import { dateTime, money } from '@/lib/format';
import { pos, type ReturnResult } from '@/lib/pos/api';
import { NOBODY } from '@/lib/pos/cart';
import { billPath, printPage } from '@/lib/pos/device';
import { usePos } from '@/lib/pos/use-pos';
import { RUPEES, rupees } from './dialogs';
import { SendBill } from './pay';
import { Row } from './sell';

export function PosOrders({ onSell }: { onSell: () => void }) {
  const { rights } = usePos();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<Order | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);
  const orders = useQuery({ queryKey: ['pos', 'orders', q], queryFn: () => pos.orders(q), staleTime: 0 });
  return (
    <>
      <h1 className="sr-only">Orders</h1>
      <SearchField label={rights.prices ? 'Search all orders' : 'Search sales'} placeholder="Order or bill number, name, mobile number" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="mt-4">
        {orders.isLoading && <Loading />}
        {orders.error && <Notice tone="error">{orders.error instanceof TypeError ? 'Could not reach the store' : orders.error.message}</Notice>}
        {orders.data &&
          !orders.data.items.length &&
          (q ? (
            <NoMatch
              what="orders"
              onClear={() => {
                setText('');
                setQ('');
              }}
            />
          ) : (
            <EmptyState icon={ReceiptText} title="No sales yet" text={`What you sell here shows up in this list.${rights.prices ? ' Search to find online orders too.' : ''}`}>
              <Button onClick={onSell}>Start selling</Button>
            </EmptyState>
          ))}
        <ul className="divide-y">
          {orders.data?.items.map((o) => (
            <li key={o.id}>
              <button type="button" className="flex min-h-16 w-full items-center gap-3 py-2.5 text-left text-sm hover:bg-accent/50" onClick={() => setOpen(o)}>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">
                    {o.number}
                    {o.shipping?.name && <span className="font-normal text-muted-foreground"> {o.shipping.name}</span>}
                  </span>
                  <span className="block truncate text-muted-foreground">
                    {dateTime(o.created_at)}, {o.items.map((i) => i.title).join(', ')}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-medium tabular-nums">{money(o.amounts.total_cents)}</span>
                  <span className="text-muted-foreground">{o.payment && (METHODS[o.payment.gateway] ?? '')}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <Panel open={open !== null} onClose={() => setOpen(null)} title={open?.number ?? ''}>
        {open && <OrderView key={open.id} order={open} onChange={setOpen} />}
      </Panel>
    </>
  );
}

const left = (order: Order) =>
  ['canceled', 'refunded', 'pending'].includes(order.status) ? [] : order.items.filter((i) => ['physical', 'custom'].includes(i.kind) && i.qty > i.returned_qty);

function OrderView({ order: o, onChange }: { order: Order; onChange: (order: Order | null) => void }) {
  const { rights, startExchange } = usePos();
  const [returning, setReturning] = useState(false);
  const [result, setResult] = useState<ReturnResult | null>(null);
  const boss = rights.manages;
  const customer = { ...NOBODY, name: o.shipping?.name ?? '', phone: o.shipping?.phone ?? '', email: o.customer_email ?? '', gstin: o.buyer?.gstin ?? '', company: o.buyer?.company ?? '' };

  if (returning) {
    return (
      <ReturnForm
        order={o}
        onCancel={() => setReturning(false)}
        onDone={(r) => {
          setReturning(false);
          setResult(r);
          onChange(r.order);
        }}
      />
    );
  }
  return (
    <div className="space-y-5">
      {result && (
        <div className="space-y-3 rounded-lg border p-4">
          <Notice tone="success">
            {result.credit
              ? `Returned. The customer has ${money(result.credit.amount_cents)} of store credit: ${result.credit.code}`
              : result.refund
                ? `Returned. ${money(result.refund.amount_cents)} ${result.refund.method === 'gateway' ? 'is on its way back to the customer.' : 'goes back to the customer.'}`
                : 'Returned.'}
          </Notice>
          <div className="flex flex-wrap gap-2">
            {result.credit && (
              <Button
                onClick={() => {
                  onChange(null);
                  startExchange({ code: result.credit!.code, balance_cents: result.credit!.amount_cents }, Object.values(customer).some(Boolean) ? customer : null);
                }}
              >
                Choose something else now
              </Button>
            )}
            {result.refund && (
              <Button variant="outline" onClick={() => printPage({ path: billPath(o, `?refund=${result.refund!.refund_id}`) })}>
                Print the refund
              </Button>
            )}
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
        <StatusBadge status={o.status} />
        <span>{dateTime(o.created_at)}</span>
        {o.till?.staff && <span>by {o.till.staff}</span>}
      </div>
      {(customer.name || customer.phone || customer.email) && <p>{[customer.name, customer.phone, customer.email].filter(Boolean).join(', ')}</p>}
      <ul className="divide-y border-y">
        {o.items.map((i) => (
          <li key={i.sku} className="flex justify-between gap-3 py-2.5">
            <span className="min-w-0">
              <span className="break-words">
                {i.qty} × {i.title}
              </span>
              {i.note && <span className="block text-muted-foreground">{i.note}</span>}
              {i.returned_qty > 0 && <span className="block text-muted-foreground">{i.returned_qty} returned</span>}
            </span>
            <span className="shrink-0 tabular-nums">{money(i.unit_price_cents * i.qty)}</span>
          </li>
        ))}
      </ul>
      <div className="space-y-1">
        {o.amounts.discount_cents > 0 && <Row label="Discount" value={`-${money(o.amounts.discount_cents)}`} />}
        {o.amounts.shipping_cents > 0 && <Row label="Shipping" value={money(o.amounts.shipping_cents)} />}
        <Row label="Total" value={money(o.amounts.total_cents)} strong />
        {o.till?.payments.map((p, i) => (
          <Row key={i} label={`${METHODS[p.method] ?? p.method}${p.amount_cents < 0 ? ' refund' : ''}${p.reference ? `, ${p.reference}` : ''}`} value={money(p.amount_cents)} />
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => printPage({ path: billPath(o) })}>
          Print the bill
        </Button>
        <Button variant="outline" onClick={() => printPage({ path: billPath(o, '?gift=1') })}>
          Gift receipt
        </Button>
        {left(o).length > 0 && boss && (
          <Button variant="outline" onClick={() => setReturning(true)}>
            Return or exchange
          </Button>
        )}
      </div>
      {left(o).length > 0 && !boss && <p className="text-muted-foreground">A manager or an admin can take items back.</p>}
      <SendBill order={o} email={customer.email} phone={customer.phone} />
    </div>
  );
}

function ReturnForm({ order: o, onCancel, onDone }: { order: Order; onCancel: () => void; onDone: (result: ReturnResult) => void }) {
  const { till, refresh } = usePos();
  const client = useQueryClient();
  const items = left(o);
  const online = o.payment && !o.payment.by_hand && !o.till;
  const [qty, setQty] = useState<Record<string, number>>(() => Object.fromEntries(items.map((i) => [i.sku, items.length === 1 && i.qty - i.returned_qty === 1 ? 1 : 0])));
  const [broken, setBroken] = useState(false);
  const [method, setMethod] = useState<string>(online ? 'original' : ['cash', 'upi', 'card', 'bank'].includes(o.payment?.gateway ?? '') ? o.payment!.gateway : 'cash');
  const [amount, setAmount] = useState<string | null>(null);
  const [reason, setReason] = useState('');

  // The same sums as the store: a discount on the order is spread over its items.
  const { subtotal_cents: subtotal, discount_cents: discount, total_cents: total } = o.amounts;
  const value = items.reduce((sum, i) => sum + i.unit_price_cents * (qty[i.sku] ?? 0), 0);
  const refunded = o.refunds.filter((r) => r.status !== 'failed').reduce((sum, r) => sum + r.amount_cents, 0);
  const worth = Math.min(subtotal ? Math.round((value * (subtotal - discount)) / subtotal) : 0, total - refunded);
  const cents = amount === null ? worth : rupees(amount);

  const save = useMutation({
    mutationFn: () =>
      pos.takeBack(o.id, {
        ...till,
        items: items.filter((i) => qty[i.sku]).map((i) => ({ sku: i.sku, qty: qty[i.sku], restock: !broken })),
        method: method as 'cash',
        amount_cents: cents ?? 0,
        reason: reason.trim(),
      }),
    onSuccess: (result) => {
      refresh();
      client.invalidateQueries({ queryKey: ['pos', 'orders'] });
      onDone(result);
    },
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <ul className="divide-y">
        {items.map((i) => (
          <li key={i.sku} className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
            <span className="min-w-0 break-words">
              {i.title}
              <span className="block text-muted-foreground">{money(i.unit_price_cents)} each</span>
            </span>
            <div className="w-28 shrink-0">
              <SelectField
                label="Take back"
                aria-label={`How many of ${i.title} come back?`}
                value={qty[i.sku]}
                onChange={(e) => {
                  setQty((all) => ({ ...all, [i.sku]: Number(e.target.value) }));
                  setAmount(null);
                }}
              >
                {Array.from({ length: i.qty - i.returned_qty + 1 }, (_, n) => (
                  <option key={n}>{n}</option>
                ))}
              </SelectField>
            </div>
          </li>
        ))}
      </ul>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label="Give the money back as" value={method} onChange={(e) => setMethod(e.target.value)}>
          <option value="cash">Cash</option>
          <option value="upi">UPI</option>
          <option value="card">Card</option>
          <option value="bank">Bank transfer</option>
          <option value="credit">Store credit or exchange</option>
          {online && <option value="original">The way they paid online</option>}
        </SelectField>
        <TextField label="Amount in ₹" {...RUPEES} required value={amount ?? toRupees(worth)} hint={`The items were ${money(worth)}`} onChange={(e) => setAmount(e.target.value)} />
      </div>
      <TextField label="Reason (optional)" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
      <Check label="They cannot be sold again" hint="They do not go back into your stock." checked={broken} onChange={setBroken} />
      {['upi', 'card', 'bank'].includes(method) && <p className="text-muted-foreground">Send the money yourself. This writes it down.</p>}
      {save.error && <Notice tone="error">{save.error instanceof TypeError ? 'Could not reach the store. Open the order again to see if the return was saved.' : save.error.message}</Notice>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={save.isPending || !value || cents === null || cents > total - refunded}>
          {save.isPending ? 'Saving...' : cents ? `Take back and return ${money(cents)}` : 'Take back'}
        </Button>
        <Button type="button" variant="outline" disabled={save.isPending} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
