'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from '@/components/link';
import { SubmitButton } from '@/components/submit-button';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { ShoppingBag } from 'lucide-react';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useAction } from '@/hooks/use-action';
import { date, money } from '@/lib/format';
import { setToken, shop, ShopError, useToken } from '@/lib/shop-client';
import { whatsappUrl } from '@/lib/whatsapp';
import type { Customer, MyOrder } from '@/lib/shop-types';
import { OrderDetails } from './order-details';

type Contact = { store: string; whatsapp: string; email: string; phone: string };

export function Account({ loginAvailable, contact }: { loginAvailable: boolean; contact: Contact }) {
  const token = useToken();
  const [link, setLink] = useState('');
  // A link that the store sent. Also when it is opened in a tab that already shows this page.
  useEffect(() => {
    const read = () => setLink(location.hash.match(/^#link=(\w+)$/)?.[1] ?? '');
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  const forget = () => {
    history.replaceState(history.state, '', location.pathname);
    setLink('');
  };
  if (token === undefined) return <Loading />;
  if (link) return <OpenLink key={link} code={link} store={contact.store} onDone={forget} />;
  if (token) return <Orders />;
  if (loginAvailable) return <SignIn />;
  return <AskForLink contact={contact} />;
}

/** For stores without email. They send sign-in links themselves. */
function AskForLink({ contact: { store, whatsapp, email, phone } }: { contact: Contact }) {
  const text = `Hello, please send me a sign-in link for my account at ${store}. My email address is: `;
  const ask = whatsapp
    ? { href: whatsappUrl(whatsapp, text), label: 'Ask on WhatsApp' }
    : email
      ? { href: `mailto:${email}?subject=${encodeURIComponent('Sign-in link')}&body=${encodeURIComponent(text)}`, label: 'Ask by email' }
      : phone
        ? { href: `tel:${phone.replace(/[^\d+]/g, '')}`, label: `Call ${phone}` }
        : null;
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle role="heading" aria-level={1}>
          {ask ? 'Sign in with a link' : 'Sign in is not available'}
        </EmptyTitle>
        <EmptyDescription>
          {ask ? 'If you have ordered before, ask us for a link to your account. You can also follow an order with its number.' : 'You can still follow an order with its number.'}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <div className="flex flex-wrap justify-center gap-3">
          {ask && (
            <Button asChild>
              <a href={ask.href} {...(whatsapp && { target: '_blank', rel: 'noopener noreferrer' })}>
                {ask.label}
              </a>
            </Button>
          )}
          <Button asChild variant={ask ? 'outline' : 'default'}>
            <Link href="/track">Track an order</Link>
          </Button>
        </div>
      </EmptyContent>
    </Empty>
  );
}

/** Waits for a tap, so that a program that only looks at the link does not use it up. */
function OpenLink({ code, store, onDone }: { code: string; store: string; onDone: () => void }) {
  const { busy, error, run } = useAction();
  return (
    <div className="mx-auto max-w-sm py-6">
      <h1 className="type-mid mb-2 break-words">Sign in to {store}</h1>
      <p className="mb-6 text-muted-foreground">See your orders and invoices, and ask for returns. No password needed.</p>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          run(async () => {
            setToken((await shop.openLink(code)).token);
            onDone();
          });
        }}
      >
        {error && <FieldError>{error}</FieldError>}
        <SubmitButton size="lg" busy={busy} className="w-full">
          Sign in
        </SubmitButton>
        {error && (
          <Button type="button" variant="ghost" className="w-full" onClick={onDone}>
            Go back
          </Button>
        )}
      </form>
    </div>
  );
}

const Loading = () => (
  <div role="status" aria-label="Loading" className="mx-auto max-w-3xl space-y-4">
    <Skeleton className="h-9 w-48" />
    <Skeleton className="h-40 w-full rounded-xl" />
  </div>
);

function SignIn() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState<{ dev_code?: string } | null>(null);
  const [code, setCode] = useState('');
  const { busy, error, setError, run } = useAction();

  const send = (event: FormEvent) => {
    event.preventDefault();
    run(async () => setSent(await shop.sendCode(email.trim())));
  };
  const verify = (value: string) =>
    run(async () => {
      try {
        setToken((await shop.verifyCode(email.trim(), value)).token);
      } catch (err) {
        setCode('');
        throw err;
      }
    });

  return (
    <div className="mx-auto max-w-sm py-6">
      <h1 className="type-mid mb-2 break-words">{sent ? 'Enter your code' : 'Sign in'}</h1>
      <p className="mb-6 break-words text-muted-foreground">
        {!sent ? (
          'We will email you a code. No password needed.'
        ) : sent.dev_code ? (
          <>
            Email is not set up on this test store, so here it is: <span className="font-medium text-foreground">{sent.dev_code}</span>
          </>
        ) : (
          `We sent 6 digits to ${email.trim()}.`
        )}
      </p>
      {sent ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            verify(code);
          }}
        >
          <FieldGroup className="gap-5">
            <Field>
              <FieldLabel htmlFor="code">Code</FieldLabel>
              <InputOTP id="code" maxLength={6} autoFocus value={code} onChange={setCode} onComplete={verify} disabled={busy}>
                <InputOTPGroup className="w-full">
                  {[0, 1, 2, 3, 4, 5].map((n) => (
                    <InputOTPSlot key={n} index={n} className="h-12 flex-1 text-lg" />
                  ))}
                </InputOTPGroup>
              </InputOTP>
            </Field>
            {error && <FieldError>{error}</FieldError>}
            <SubmitButton size="lg" busy={busy} disabled={code.length < 6}>
              Sign in
            </SubmitButton>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setSent(null);
                setCode('');
                setError('');
              }}
            >
              Use another email or get a new code
            </Button>
          </FieldGroup>
        </form>
      ) : (
        <form onSubmit={send}>
          <FieldGroup className="gap-5">
            <Field>
              <FieldLabel htmlFor="email">Email</FieldLabel>
              <Input id="email" type="email" required autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
            </Field>
            {error && <FieldError>{error}</FieldError>}
            <SubmitButton size="lg" busy={busy}>
              Email me a code
            </SubmitButton>
          </FieldGroup>
        </form>
      )}
    </div>
  );
}

function Orders() {
  const [data, setData] = useState<{ me: Customer; orders: MyOrder[] } | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      const [me, { items }] = await Promise.all([shop.me(), shop.orders()]);
      setData({ me, orders: items });
      setError('');
    } catch (err) {
      // An ended session goes back to signing in.
      if (!(err instanceof ShopError && err.status === 401)) setError((err as Error).message);
    }
  }, []);
  useEffect(() => void load(), [load]);

  if (error && !data) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle role="heading" aria-level={1}>
            Your account could not be loaded
          </EmptyTitle>
          <EmptyDescription>{error}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button onClick={load}>Try again</Button>
        </EmptyContent>
      </Empty>
    );
  }
  if (!data) return <Loading />;
  const { me, orders } = data;
  const signOut = async () => {
    await shop.logout().catch(() => {});
    setToken(null);
  };

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="type-mid break-words">Your account</h1>
          <p className="mt-1 break-words text-muted-foreground">{[me.name, me.email].filter(Boolean).join(', ')}</p>
        </div>
        <Button variant="outline" onClick={signOut}>
          Sign out
        </Button>
      </div>

      <h2 className="mb-2 text-lg font-semibold">Orders</h2>
      {orders.length === 0 && (
        <EmptyState icon={ShoppingBag} title="No orders yet" text="Your orders, their bills and where they are will be listed here.">
          <Button asChild>
            <Link href="/products">Start shopping</Link>
          </Button>
        </EmptyState>
      )}
      <Accordion type="single" collapsible defaultValue={orders[0]?.number} className="border-y">
        {orders.map((order) => (
          <AccordionItem key={order.number} value={order.number}>
            <AccordionTrigger>
              <span className="min-w-0 break-words">
                {order.number}
                <span className="block font-normal text-muted-foreground tabular-nums">
                  {date(order.created_at)}, {money(order.amounts.total_cents)}
                </span>
              </span>
            </AccordionTrigger>
            <AccordionContent>
              <Order order={order} onChange={load} />
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>

      {me.addresses.length > 0 && (
        <>
          <h2 className="mt-10 mb-4 text-lg font-semibold">Addresses</h2>
          <ul className="grid gap-4 sm:grid-cols-2">
            {me.addresses.map((a) => (
              <li key={a.id} className="rounded-xl border p-4 text-sm leading-relaxed break-words whitespace-pre-line">
                {[a.name, a.line1, a.line2, `${a.city}, ${a.state ?? ''} ${a.postal_code}`, a.phone].filter(Boolean).join('\n')}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

const RETURNS = {
  requested: 'Return asked for',
  approved: 'Return approved',
  rejected: 'Return not accepted',
  received: 'Return received',
} as Record<string, string>;

function Order({ order, onChange }: { order: MyOrder; onChange: () => Promise<void> }) {
  const [returning, setReturning] = useState(false);
  const link = 'inline-block py-1 underline underline-offset-4';
  const bought = order.status === 'canceled' ? [] : order.items.filter((item) => item.product_id);
  const toReview = [...new Map(bought.map((item) => [item.product_id, item])).values()];
  const creditNotes = order.refunds.filter((refund) => refund.credit_note);
  return (
    <div className="space-y-6 pt-2">
      <OrderDetails order={order} />
      {(order.invoice || toReview.length > 0 || creditNotes.length > 0) && (
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          {order.invoice && (
            <a href={order.invoice.path} target="_blank" rel="noopener" className={link}>
              Invoice
            </a>
          )}
          {creditNotes.map((refund) => (
            <a key={refund.id} href={refund.credit_note!.path} target="_blank" rel="noopener" className={link}>
              Credit note for {money(refund.amount_cents)}
            </a>
          ))}
          {toReview.map((item) => (
            <Link key={item.product_id} href={`/product/${item.product_id}#reviews`} className={link}>
              Review {item.title}
            </Link>
          ))}
        </div>
      )}
      {order.downloads.length > 0 && (
        <div>
          <h3 className="mb-1 font-medium">Your downloads</h3>
          <ul>
            {order.downloads.map((file) => (
              <li key={file.path}>
                <a href={file.path} className={`${link} break-all`}>
                  {file.name}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      {order.gift_cards.length > 0 && (
        <div>
          <h3 className="mb-1 font-medium">Gift card codes</h3>
          <ul className="space-y-1">
            {order.gift_cards.map((card) => (
              <li key={card.code}>
                <span className="font-mono break-all">{card.code}</span>, {money(card.amount_cents)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {order.returns.map((r) => (
        <div key={r.id}>
          <p className="font-medium break-words">
            {RETURNS[r.status]}: {r.items.map((item) => `${item.title} x ${item.qty}`).join(', ')}
          </p>
          {r.reply && <p className="break-words whitespace-pre-line text-muted-foreground">{r.reply}</p>}
        </div>
      ))}
      {order.returnable_items.length > 0 &&
        (returning ? (
          <ReturnForm order={order} onDone={onChange} onCancel={() => setReturning(false)} />
        ) : (
          <Button variant="outline" onClick={() => setReturning(true)}>
            Return something (until {date(order.return_until!)})
          </Button>
        ))}
    </div>
  );
}

const REASONS = {
  damaged: 'It is damaged or faulty',
  wrong_item: 'I got the wrong item',
  not_as_described: 'It is not as described',
  does_not_fit: 'It does not fit',
  changed_mind: 'I changed my mind',
  other: 'Something else',
};

function ReturnForm({ order, onDone, onCancel }: { order: MyOrder; onDone: () => Promise<void>; onCancel: () => void }) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [reason, setReason] = useState('');
  const { busy, error, setError, run } = useAction();
  const ask = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const note = String(new FormData(event.currentTarget).get('note'));
    const items = Object.entries(counts).flatMap(([sku, qty]) => (qty ? [{ sku, qty }] : []));
    if (!items.length) return setError('Choose how many to return.');
    if (!reason) return setError('Choose a reason.');
    run(async () => {
      await shop.askReturn(order.number, { items, reason, note });
      await onDone();
      onCancel();
    });
  };
  return (
    <form onSubmit={ask} className="rounded-xl border p-4">
      <FieldGroup className="gap-5">
        {order.returnable_items.map((item) => (
          <Field key={item.sku} orientation="horizontal">
            <FieldLabel htmlFor={`return-${item.sku}`} className="min-w-0 break-words">
              {item.title}
            </FieldLabel>
            <Select value={String(counts[item.sku] ?? 0)} onValueChange={(n) => setCounts({ ...counts, [item.sku]: Number(n) })}>
              <SelectTrigger id={`return-${item.sku}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: item.qty + 1 }, (_, n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        ))}
        <Field>
          <FieldLabel htmlFor="reason">Why?</FieldLabel>
          <Select value={reason} onValueChange={setReason}>
            <SelectTrigger id="reason">
              <SelectValue placeholder="Choose a reason" />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(REASONS).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel htmlFor="note">Anything else? (optional)</FieldLabel>
          <Textarea id="note" name="note" rows={2} maxLength={1000} />
          <FieldDescription>The store will answer by email.</FieldDescription>
        </Field>
        {error && <FieldError>{error}</FieldError>}
        <div className="flex flex-wrap gap-2">
          <SubmitButton busy={busy}>Ask to return</SubmitButton>
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}
