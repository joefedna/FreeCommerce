'use client';

import { useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ArrowLeft, Banknote, CircleCheck, CreditCard, Gift, Landmark, QrCode, X, type LucideIcon } from 'lucide-react';
import { ask } from '@/components/admin/ask';
import { METHODS } from '@/components/admin/orders';
import { Notice, TextField } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { UpiQr } from '@/components/upi-qr';
import { ApiError, type Order } from '@/lib/admin/api';
import { money } from '@/lib/format';
import { pos, type Method, type Sale, type SalePayment } from '@/lib/pos/api';
import { cashSuggestions, offlineSaleOf, saleOf, upiUri, type Cart, type Customer } from '@/lib/pos/cart';
import { billPath, printPage, shownCart, whatsappLink } from '@/lib/pos/device';
import { slipOf } from '@/lib/pos/print';
import { usePos } from '@/lib/pos/use-pos';
import { RUPEES, rupees } from './dialogs';
import { Row } from './sell';

export type Finished = { order: Order | null; cart: Cart; total_cents: number; discount_cents: number; change_cents: number; payments: SalePayment[]; customer: Customer | null };
type GiftCard = { code: string; amount_cents: number };
type Way = Method | 'gift_card';

const WAYS: { way: Way; icon: LucideIcon }[] = [
  { way: 'cash', icon: Banknote },
  { way: 'upi', icon: QrCode },
  { way: 'card', icon: CreditCard },
  { way: 'bank', icon: Landmark },
  { way: 'gift_card', icon: Gift },
];

export function Pay({ onBack, onDone }: { onBack: () => void; onDone: (sale: Finished) => void }) {
  const { boot, cart, totals, till, online, waiting, setWaiting, refresh, show } = usePos();
  const [way, setWay] = useState<Way>('cash');
  const [payments, setPayments] = useState<SalePayment[]>([]);
  const [card, setCard] = useState<GiftCard | null>(() =>
    cart.credit && totals.total > 0 ? { code: cart.credit.code, amount_cents: Math.min(cart.credit.balance_cents, totals.total) } : null
  );
  const [message, setMessage] = useState('');
  const due = totals.total - (card?.amount_cents ?? 0) - payments.reduce((sum, p) => sum + p.amount_cents, 0);

  const finish = (order: Order | null, paid: SalePayment[]) => {
    const change_cents = paid.reduce((sum, p) => sum + (p.received_cents ? p.received_cents - p.amount_cents : 0), 0);
    show({ view: 'done', total_cents: totals.total, change_cents });
    onDone({ order, cart, total_cents: totals.total, discount_cents: totals.discount, change_cents, payments: paid, customer: cart.customer });
    refresh();
  };
  const sell = useMutation({
    // Without network it must not wait by itself: the person decides what happens.
    networkMode: 'always',
    mutationFn: ({ paid, gift, oversell }: { paid: SalePayment[]; gift: GiftCard | null; oversell?: boolean }) =>
      pos.sell({ ...saleOf(cart, till), ref: cart.ref, payments: paid, gift_card: gift, oversell }),
    onSuccess: (order, { paid }) => finish(order, paid),
    onError: (err) => {
      if (!(err instanceof ApiError) || err.code !== 'total_changed') return;
      setPayments([]);
      setCard(null);
      setMessage(`${err.message} It was ${money(totals.total)} here.`);
      refresh();
    },
  });

  // What the store has to look up cannot be sold without it.
  const needsNetwork =
    (card && 'Gift cards and store credit') ||
    (cart.lines.some((l) => l.kind === 'digital' || l.kind === 'gift_card') && 'Downloads and gift cards') ||
    (cart.discount && 'code' in cart.discount && 'Discount codes') ||
    null;
  const keep = () => {
    const sale: Sale = { ...offlineSaleOf(cart, till, totals.discount), ref: cart.ref, payments, gift_card: null };
    setWaiting([...waiting.filter((w) => w.sale.ref !== cart.ref), { sale, total_cents: totals.total }]);
    finish(null, payments);
  };

  /** Sells as soon as everything is paid. */
  const settle = (paid: SalePayment[], gift: GiftCard | null) => {
    setPayments(paid);
    setCard(gift);
    setMessage('');
    sell.reset();
    const left = totals.total - (gift?.amount_cents ?? 0) - paid.reduce((sum, p) => sum + p.amount_cents, 0);
    if (left > 0) return;
    if (online) sell.mutate({ paid, gift });
  };
  const take = (payment: SalePayment) => settle([...payments, payment], card);

  const back = async () => {
    const text = `You have already taken ${money(payments.reduce((sum, p) => sum + p.amount_cents, 0))}. Give it back, or take the payment again afterwards.`;
    if (!payments.length || (await ask({ title: 'Go back to the sale?', text, action: 'Go back' }))) onBack();
  };

  const upi = boot.upi && way === 'upi' && due > 0 ? boot.upi : null;
  const [upiAmount, setUpiAmount] = useState<number | null>(null);
  const asked = upiAmount && upiAmount <= due ? upiAmount : due;
  const uri = upi && upiUri(upi, asked, `${boot.store_name} ${cart.ref.slice(0, 8)}`);
  useEffect(() => {
    show({ ...shownCart(cart, totals), pay: uri && upi ? { uri, amount_cents: asked, payee: upi.payee_name, upi_id: upi.upi_id } : null });
    // `upi` is part of `uri`.
  }, [cart, totals, uri, asked, show]); // eslint-disable-line react-hooks/exhaustive-deps

  const lost = sell.error && !(sell.error instanceof ApiError);
  const short = sell.error instanceof ApiError && sell.error.code === 'insufficient_inventory';
  return (
    <div className="relative flex h-full flex-col max-md:overflow-y-auto md:flex-row-reverse">
      <div className="min-w-0 md:flex-1 md:overflow-y-auto">
        <div className="mx-auto max-w-xl space-y-6 p-4 md:px-8 md:py-10">
          <div>
            <Button variant="ghost" className="-ml-3 text-muted-foreground" disabled={sell.isPending} onClick={back}>
              <ArrowLeft />
              Back to the sale
            </Button>
            <h1 className="mt-2 text-5xl font-semibold tracking-tight tabular-nums" aria-live="polite">
              {due > 0 ? money(due) : totals.total ? 'Paid' : 'Nothing to pay'}
              {due > 0 && <span className="ml-3 text-xl font-normal tracking-normal text-muted-foreground">{payments.length || card ? 'left to pay' : 'to pay'}</span>}
            </h1>
          </div>
          {message && <Notice tone="error">{message}</Notice>}

          {due > 0 ? (
            <>
              <div role="group" aria-label="How do they pay?" className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {WAYS.map(({ way: w, icon: Icon }) => (
                  <Button key={w} variant={w === way ? 'default' : 'outline'} aria-pressed={w === way} disabled={w === 'gift_card' && !online} className="h-16 flex-col gap-1 px-1 text-xs whitespace-normal sm:text-sm" onClick={() => setWay(w)}>
                    <Icon className="size-5" />
                    {w === 'bank' ? 'Bank' : METHODS[w]}
                  </Button>
                ))}
              </div>
              {way === 'cash' && <Cash key={due} due={due} onTake={take} />}
              {way === 'upi' && (
                <div className="space-y-4">
                  {uri ? (
                    <div className="text-center">
                      <UpiQr uri={uri} label={`QR code to pay ${money(asked)}`} className="mx-auto w-full max-w-60" />
                      <p className="mt-2 text-sm">Scan with any UPI app to pay {money(asked)}.</p>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">To show a QR code with the amount here, add your UPI ID in the dashboard under Payments. Until then, use the QR code on your counter.</p>
                  )}
                  <Amount key={due} due={due} method="upi" label="UPI reference number (optional)" action="Money has arrived" onAmount={setUpiAmount} onTake={take} />
                  <p className="text-sm text-muted-foreground">Check your UPI app or the soundbox before you go on. The store cannot see this payment.</p>
                </div>
              )}
              {way === 'card' && <Amount key={due} due={due} method="card" label="Number on the slip (optional)" action="Paid on the card machine" onTake={take} />}
              {way === 'bank' && <Amount key={due} due={due} method="bank" label="Reference number (optional)" action="Money has arrived" onTake={take} />}
              {way === 'gift_card' && (card ? <p className="text-sm text-muted-foreground">One gift card can be used for each sale. Take the rest in another way.</p> : <GiftCardForm due={due} onUse={(gift) => settle(payments, gift)} />)}
            </>
          ) : (
            <div className="space-y-3">
              {sell.isPending && <p role="status">Saving the sale...</p>}
              {sell.error && !lost && <Notice tone="error">{sell.error.message}</Notice>}
              {short && (
                <>
                  <p className="text-sm text-muted-foreground">If the item is in front of you, the count in your store is wrong. You can sell it and correct the stock later.</p>
                  <Button size="lg" disabled={sell.isPending} onClick={() => sell.mutate({ paid: payments, gift: card, oversell: true })}>
                    Sell anyway
                  </Button>
                </>
              )}
              {(lost || !online) && !sell.isPending && (
                <>
                  <Notice tone="error">The store cannot be reached.</Notice>
                  {needsNetwork ? (
                    <p className="text-sm">{needsNetwork} need the network. Try again when it is back.</p>
                  ) : (
                    <p className="text-sm">You can finish the sale now. It stays on this device and is sent when the network is back. The bill gets its number then.</p>
                  )}
                </>
              )}
              <div className="flex flex-wrap gap-2">
                {(lost || !online) && !needsNetwork && !sell.isPending && (
                  <Button size="lg" onClick={keep}>
                    Finish without network
                  </Button>
                )}
                {!sell.isPending && !short && (
                  <Button size="lg" variant={lost || !online ? 'outline' : 'default'} onClick={() => sell.mutate({ paid: payments, gift: card })}>
                    {sell.error || !online ? 'Try again' : 'Finish the sale'}
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <aside aria-label="This sale" className="flex flex-col gap-4 border-t bg-muted/40 p-4 text-sm md:w-80 md:shrink-0 md:overflow-y-auto md:border-t-0 md:border-r md:p-6 lg:w-96">
        <ul className="space-y-3">
          {cart.lines.map((l) => (
            <li key={l.key} className="flex items-center gap-3">
              {l.image ? (
                <img src={l.image} alt="" className="size-11 shrink-0 rounded-md object-cover" />
              ) : (
                <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-md bg-muted font-medium text-muted-foreground">
                  {l.title.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="min-w-0 flex-1 break-words">
                {l.title}
                {l.qty > 1 && <span className="block text-muted-foreground">{`${l.qty} × ${money(l.price_cents)}`}</span>}
              </span>
              <span className="shrink-0 tabular-nums">{money(l.price_cents * l.qty)}</span>
            </li>
          ))}
        </ul>
        <div className="space-y-1.5 border-t pt-4">
          {(totals.discount > 0 || totals.shipping > 0) && <Row label="Items" value={money(totals.subtotal)} />}
          {totals.discount > 0 && <Row label={totals.label} value={`-${money(totals.discount)}`} />}
          {totals.shipping > 0 && <Row label="Shipping" value={money(totals.shipping)} />}
          <Row label="Total" value={money(totals.total)} strong />
        </div>
        {(payments.length > 0 || card) && (
          <ul className="space-y-1 border-t pt-3">
            {card && <Taken label={METHODS.gift_card} cents={card.amount_cents} busy={sell.isPending} onRemove={() => settle(payments, null)} />}
            {payments.map((p, i) => (
              <Taken key={i} label={METHODS[p.method]} cents={p.amount_cents} busy={sell.isPending} onRemove={() => settle(payments.filter((x) => x !== p), card)} />
            ))}
          </ul>
        )}
      </aside>
    </div>
  );
}

const Taken = ({ label, cents, busy, onRemove }: { label: string; cents: number; busy: boolean; onRemove: () => void }) => (
  <li className="flex items-center gap-2">
    <span className="min-w-0 flex-1">{label}</span>
    <span className="tabular-nums">{money(cents)}</span>
    <Button variant="ghost" size="icon-sm" disabled={busy} aria-label={`Remove ${label}, ${money(cents)}`} onClick={onRemove}>
      <X />
    </Button>
  </li>
);

function Cash({ due, onTake }: { due: number; onTake: (p: SalePayment) => void }) {
  const [text, setText] = useState('');
  const received = rupees(text) ?? 0;
  const give = (cents: number) => onTake({ method: 'cash', amount_cents: Math.min(cents, due), ...(cents > due && { received_cents: cents }) });
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        give(received || due);
      }}
    >
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {cashSuggestions(due).map((cents, i) => (
          <Button key={cents} type="button" variant="outline" className="h-14 text-base tabular-nums" onClick={() => give(cents)}>
            {i === 0 ? `Exactly ${money(cents)}` : money(cents)}
          </Button>
        ))}
      </div>
      <TextField
        label="Or type what they give you, in ₹"
        {...RUPEES}
        className="h-12 text-lg md:text-lg"
        value={text}
        onChange={(e) => setText(e.target.value)}
        hint={received > due ? `Change: ${money(received - due)}` : received && received < due ? `${money(due - received)} is left to pay in another way` : undefined}
      />
      <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={!received}>
        {received && received < due ? `Take ${money(received)} in cash` : 'Take cash'}
      </Button>
    </form>
  );
}

function Amount({ due, method, label, action, onAmount, onTake }: {
  due: number;
  method: Method;
  label: string;
  action: string;
  onAmount?: (cents: number | null) => void;
  onTake: (p: SalePayment) => void;
}) {
  const [text, setText] = useState((due / 100).toFixed(2).replace('.00', ''));
  const [reference, setReference] = useState('');
  const cents = rupees(text) ?? 0;
  const good = cents > 0 && cents <= due;
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!good) return;
        onAmount?.(null);
        onTake({ method, amount_cents: cents, reference: reference.trim() });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label="Amount in ₹"
          {...RUPEES}
          required
          value={text}
          hint={cents > due ? `At most ${money(due)}` : 'Enter less to split the payment'}
          onChange={(e) => {
            setText(e.target.value);
            onAmount?.(rupees(e.target.value));
          }}
        />
        <TextField label={label} maxLength={60} autoComplete="off" value={reference} onChange={(e) => setReference(e.target.value)} />
      </div>
      <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={!good}>
        {action}
      </Button>
    </form>
  );
}

function GiftCardForm({ due, onUse }: { due: number; onUse: (card: GiftCard) => void }) {
  const [code, setCode] = useState('');
  const check = useMutation({ mutationFn: () => pos.giftCard(code.trim()) });
  const card = check.data;
  const amount = Math.min(card?.balance_cents ?? 0, due);
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (card) onUse({ code: card.code, amount_cents: amount });
        else check.mutate();
      }}
    >
      <TextField
        label="Code of the gift card or store credit"
        required
        minLength={4}
        maxLength={40}
        autoComplete="off"
        className="uppercase"
        value={code}
        onChange={(e) => {
          setCode(e.target.value);
          check.reset();
        }}
      />
      {check.error && <Notice tone="error">{check.error instanceof TypeError ? 'Could not reach the store' : check.error.message}</Notice>}
      {card && <p className="text-sm">{money(card.balance_cents)} is left on this card.</p>}
      <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={check.isPending || (card && !amount)}>
        {card ? `Use ${money(amount)}` : 'Check'}
      </Button>
    </form>
  );
}

// ------------------------------------------------------------

/** After the payment: the change, the bill, and on to the next customer. */
export function Done({ sale, onNew }: { sale: Finished; onNew: () => void }) {
  const { boot, till, session } = usePos();
  const { order, change_cents, customer } = sale;
  const bill = () => printPage(order ? { path: billPath(order) } : { html: slipOf(sale, boot, till.register, session.name) });
  const printed = useRef(false);
  useEffect(() => {
    if (!boot.settings.auto_print || printed.current) return;
    printed.current = true;
    bill();
  }); // Once, whatever changes later.
  return (
    <div className="relative h-full overflow-y-auto">
      <div className="mx-auto flex min-h-full max-w-md flex-col justify-center gap-6 p-4 py-8">
        <div className="text-center">
          <CircleCheck className="mx-auto mb-3 size-12 text-success" />
          {change_cents > 0 ? (
            <>
              <h1 className="text-3xl font-semibold tabular-nums">Give {money(change_cents)} change</h1>
              <p className="mt-1 text-muted-foreground">
                {money(sale.total_cents)} paid{order && `, order ${order.number}`}
              </p>
            </>
          ) : (
            <>
              <h1 className="text-3xl font-semibold tabular-nums">{money(sale.total_cents)} paid</h1>
              <p className="mt-1 text-muted-foreground">{order ? `Order ${order.number}` : 'Saved on this device until the network is back'}</p>
            </>
          )}
        </div>
        {Boolean(order?.gift_cards.length) && (
          <div className="rounded-lg border p-4 text-sm">
            <p className="font-medium">Gift cards in this sale</p>
            {order!.gift_cards.map((g) => (
              <p key={g.code} className="mt-1 flex justify-between gap-3">
                <span className="font-mono">{g.code}</span>
                <span className="tabular-nums">{money(g.amount_cents)}</span>
              </p>
            ))}
          </div>
        )}
        <Button size="lg" className="h-14 text-lg" autoFocus onClick={onNew}>
          New sale
        </Button>
        <div className="grid gap-2">
          <Button variant="outline" size="lg" onClick={bill}>
            {order ? 'Print the bill' : 'Print a slip'}
          </Button>
          {order && (
            <>
              <Button variant="outline" size="lg" onClick={() => printPage({ path: billPath(order, '?gift=1') })}>
                Print a gift receipt
              </Button>
              <SendBill order={order} email={customer?.email ?? ''} phone={customer?.phone ?? ''} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** Sends the bill by email or WhatsApp. */
export function SendBill({ order, email: known, phone: number }: { order: Order; email: string; phone: string }) {
  const { boot } = usePos();
  const [email, setEmail] = useState(known);
  const [phone, setPhone] = useState(number);
  const send = useMutation({ mutationFn: () => pos.email(order.id, email.trim()) });
  return (
    <div className="space-y-3 pt-2">
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          window.open(whatsappLink(order, phone, boot.store_name), '_blank', 'noopener');
        }}
      >
        <div className="min-w-0 flex-1">
          <TextField label="Send the bill on WhatsApp" type="tel" required pattern="[+0-9 ]{10,16}" title="A mobile number" placeholder="Mobile number" autoComplete="off" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
        <Button type="submit" variant="outline">
          Open WhatsApp
        </Button>
      </form>
      {boot.email_ready && (
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            send.mutate();
          }}
        >
          <div className="min-w-0 flex-1">
            <TextField
              label="Or by email"
              type="email"
              required
              autoComplete="off"
              placeholder="Email address"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                send.reset();
              }}
            />
          </div>
          <Button type="submit" variant="outline" disabled={send.isPending}>
            {send.isPending ? 'Sending...' : 'Send'}
          </Button>
        </form>
      )}
      {send.isSuccess && <Notice tone="success">The bill is on its way.</Notice>}
      {send.error && <Notice tone="error">{send.error instanceof TypeError ? 'Could not reach the store' : send.error.message}</Notice>}
    </div>
  );
}
