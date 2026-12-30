'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from '@/components/link';
import { SubmitButton } from '@/components/submit-button';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useAction } from '@/hooks/use-action';
import { money } from '@/lib/format';
import { cartLine, getCart, saveCart, setQuantity, shop, ShopError, useCart, useToken, type CartLine } from '@/lib/shop-client';
import { Quantity } from './buy-box';
import { Line } from './lines';
import { Picture } from './picture';

const GONE = 'No longer available. Remove it to continue.';

/** Prices and stock may have changed since these were added. */
async function refreshCart() {
  const fresh = await Promise.all(
    getCart().map(async (line): Promise<CartLine> => {
      const key = line.product_id ?? line.slug;
      if (!key) return line;
      try {
        const product = await shop.product(key);
        const variant = product.variants.find((v) => v.sku === line.sku);
        if (!variant) return { ...line, problem: GONE };
        return {
          ...cartLine(product, variant),
          qty: line.qty,
          ...(!variant.in_stock && { problem: 'Sold out. Remove it to continue.' }),
        };
      } catch (err) {
        return err instanceof ShopError && err.status === 404 ? { ...line, problem: GONE } : line;
      }
    })
  );
  // Keep what was changed while this was loading.
  const now = new Map(getCart().map((line) => [line.sku, line.qty]));
  const found = new Map(fresh.map((line) => [line.sku, line]));
  saveCart(getCart().map((line) => ({ ...(found.get(line.sku) ?? line), qty: now.get(line.sku)! })));
}

export function Cart({ notes }: { notes: string[] }) {
  const cart = useCart();
  const token = useToken();
  const email = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState('');
  const [discount, setDiscount] = useState<{ code: string; amount_cents: number } | null>(null);
  const apply = useAction();
  const checkout = useAction();

  useEffect(() => void refreshCart(), []);
  useEffect(() => {
    if (!token) return;
    shop.me().then(
      (me) => {
        if (email.current && !email.current.value) email.current.value = me.email;
      },
      () => {}
    );
  }, [token]);

  if (!cart) return <Skeleton className="h-64 w-full rounded-xl" />;
  if (!cart.length) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>Your cart is empty</EmptyTitle>
          <EmptyDescription>Products you add will wait for you here.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button asChild size="lg">
            <Link href="/products">Start shopping</Link>
          </Button>
        </EmptyContent>
      </Empty>
    );
  }

  const subtotal = cart.reduce((sum, line) => sum + line.price_cents * line.qty, 0);
  const change = (sku: string, qty: number) => {
    setQuantity(sku, qty);
    // The discount depends on what is in the cart, so it is worked out again at checkout.
    setDiscount(null);
  };
  const prepare = async () => {
    const address = email.current?.value.trim() ?? '';
    if (!/^\S+@\S+\.\S+$/.test(address)) {
      email.current?.focus();
      throw new Error('Enter your email address first.');
    }
    const prepared = await shop.prepareCart(address, getCart(), code.trim());
    setDiscount(prepared.discount);
    return prepared;
  };
  const pay = (event: FormEvent) => {
    event.preventDefault();
    checkout.run(async () => {
      const { id } = await prepare();
      const { checkout_url } = await shop.startCheckout(id);
      // The page after payment empties the cart, so it survives a payment that was not finished.
      location.href = checkout_url;
      await new Promise(() => {});
    });
  };

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-12">
      <ul className="divide-y border-y">
        {cart.map((line) => (
          <li key={line.sku} className="flex gap-4 py-5">
            <Link
              href={`/product/${encodeURIComponent(line.slug ?? line.product_id ?? '')}`}
              tabIndex={-1}
              aria-hidden
              className="size-20 shrink-0 overflow-hidden rounded-lg bg-muted sm:size-24"
            >
              <Picture src={line.image_url} alt={line.title} />
            </Link>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <Link href={`/product/${encodeURIComponent(line.slug ?? line.product_id ?? '')}`} className="font-medium break-words hover:underline">
                    {line.title}
                  </Link>
                  {line.option && <p className="text-sm text-muted-foreground">{line.option}</p>}
                </div>
                <p className="shrink-0 font-medium tabular-nums">{money(line.price_cents * line.qty)}</p>
              </div>
              {line.problem && <p className="mt-1 text-sm text-destructive">{line.problem}</p>}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Quantity label={`Quantity of ${line.title}`} value={line.qty} onChange={(qty) => change(line.sku, qty)} />
                <Button variant="ghost" onClick={() => change(line.sku, 0)}>
                  Remove<span className="sr-only"> {line.title}</span>
                </Button>
              </div>
            </div>
          </li>
        ))}
      </ul>

      <Card className="shadow-none lg:sticky lg:top-32">
        <CardContent>
          <form onSubmit={pay} noValidate>
            <FieldGroup className="gap-5">
              <Field>
                <FieldLabel htmlFor="email">Email, for your order updates</FieldLabel>
                <Input ref={email} id="email" type="email" autoComplete="email" placeholder="you@example.com" />
              </Field>
              <Field>
                <FieldLabel htmlFor="code">Discount code</FieldLabel>
                <div className="flex gap-2">
                  <Input
                    id="code"
                    value={code}
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    onChange={(event) => {
                      setCode(event.target.value);
                      apply.setError('');
                    }}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter') return;
                      event.preventDefault();
                      apply.run(prepare);
                    }}
                  />
                  <SubmitButton type="button" variant="outline" busy={apply.busy} disabled={!code.trim()} onClick={() => apply.run(prepare)}>
                    Apply
                  </SubmitButton>
                </div>
                {apply.error && <FieldError>{apply.error}</FieldError>}
              </Field>
              <dl className="space-y-2 border-t pt-5 text-sm">
                <Line label="Subtotal" value={money(subtotal)} />
                {discount && (
                  <Line label={discount.code} value={discount.amount_cents ? `-${money(discount.amount_cents)}` : 'Free shipping'} className="text-success" />
                )}
                <Line strong label="Total before shipping" value={money(subtotal - (discount?.amount_cents ?? 0))} className="pt-2" />
              </dl>
              <p className="text-sm text-muted-foreground">Prices include GST. Choose shipping and use gift cards at checkout.</p>
              {checkout.error && <FieldError>{checkout.error}</FieldError>}
              <SubmitButton size="lg" busy={checkout.busy} disabled={cart.some((line) => line.problem)}>
                Checkout
              </SubmitButton>
              {notes.length > 0 && (
                <ul className="space-y-1 text-center text-sm text-muted-foreground">
                  {notes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              )}
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
