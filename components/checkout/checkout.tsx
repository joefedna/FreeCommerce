'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Line } from '@/components/store/lines';
import { SubmitButton } from '@/components/submit-button';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldTitle } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAction } from '@/hooks/use-action';
import { money } from '@/lib/format';
import { INDIAN_STATES } from '@/src/lib/india';
import type { CheckoutPage, CheckoutQuote } from '@/src/routes/hosted-checkout';
import { CheckoutError, confirmPayment, free, pay, post, type Outcome } from './payment';
import { UpiPayment } from './upi-payment';

type Details = Extract<CheckoutPage, { state: 'open' }>;

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section>
    <h2 className="mb-4 text-lg font-semibold">{title}</h2>
    {children}
  </section>
);

function Choice({ value, title, description, price }: { value: string; title: string; description?: string; price?: string }) {
  return (
    <FieldLabel htmlFor={`choice-${value}`}>
      <Field orientation="horizontal">
        <RadioGroupItem id={`choice-${value}`} value={value} />
        <FieldContent>
          <FieldTitle>{title}</FieldTitle>
          {description && <FieldDescription>{description}</FieldDescription>}
        </FieldContent>
        {price && <span className="text-sm font-medium tabular-nums">{price}</span>}
      </Field>
    </FieldLabel>
  );
}

export function Checkout({ details }: { details: Details }) {
  const { id, totals, gateway, collect_shipping: shipping } = details;
  const form = useRef<HTMLFormElement>(null);
  const [quote, setQuote] = useState<CheckoutQuote | null>(details.quote);
  const [rateId, setRateId] = useState(details.quote?.rates[0]?.id ?? '');
  const [method, setMethod] = useState<'online' | 'cod'>(gateway ? 'online' : 'cod');
  const [pin, setPin] = useState('');
  const [state, setState] = useState('');
  const [wrong, setWrong] = useState<{ field?: string; message: string } | null>(null);
  const [status, setStatus] = useState<'idle' | 'busy' | 'checking' | 'waiting'>(details.returned ? 'checking' : 'idle');
  const [gift, setGift] = useState<{ code: string; available_cents: number } | null>(null);
  const [giftCode, setGiftCode] = useState('');
  const giftAction = useAction();
  const [upi, setUpi] = useState(details.upi);

  // ---------- What it costs ----------

  const rate = quote?.rates.find((r) => r.id === rateId);
  const undeliverable = shipping && quote !== null && !quote.rates.length;
  const codOffered = Boolean(quote?.cod) && !undeliverable;
  const cod = codOffered && method === 'cod';
  const fee = cod ? quote!.cod!.fee_cents : 0;
  const total = totals.total_cents + (rate?.amount_cents ?? 0) + fee;
  const fromGift = Math.min(gift?.available_cents ?? 0, total);
  const due = total - fromGift;
  const gst = rate ? (cod ? rate.cod_tax_cents : rate.online_tax_cents) : totals.tax_cents;
  // Once there is a QR code, the amounts are the ones it was made for.
  const shown = upi
    ? { shipping: upi.totals.shipping_cents, fee: 0, total: upi.totals.total_cents, due: upi.amount_cents, gst: upi.totals.tax_cents }
    : { shipping: rate?.amount_cents ?? 0, fee, total, due, gst };
  // Without a gateway only cash on delivery works, and it can depend on the address.
  const stuck = due > 0 && !cod && !gateway && (quote !== null || !shipping);

  // ---------- Prices for the address ----------

  const askQuote = !details.quote && shipping && /^[1-9]\d{5}$/.test(pin) && state !== '';
  useEffect(() => {
    if (!askQuote) return;
    let current = true;
    post<CheckoutQuote>(id, 'quote', { postal_code: pin, state }).then(
      (next) => {
        if (!current) return;
        setQuote(next);
        setRateId((chosen) => (next.rates.some((r) => r.id === chosen) ? chosen : (next.rates[0]?.id ?? '')));
        if (!next.cod && gateway) setMethod('online');
      },
      (err: Error) => current && setWrong({ message: err.message })
    );
    return () => {
      current = false;
    };
  }, [askQuote, pin, state, id, gateway]);

  // ---------- Paying ----------

  const finish = (outcome: Outcome) => {
    if (outcome === 'left') return;
    if (outcome === 'waiting') return setStatus('waiting');
    setStatus('idle');
    setWrong({
      message: outcome === 'closed' ? 'Payment was not completed. You can try again.' : 'The payment did not go through. You can try again.',
    });
  };

  const { returned } = details;
  const asked = useRef(false);
  useEffect(() => {
    if (!returned || asked.current) return;
    asked.current = true;
    confirmPayment(id).then(finish);
  }, [returned, id]);

  // Coming back from a gateway's own page with the back button shows this page as it was left.
  useEffect(() => {
    const back = (event: PageTransitionEvent) => event.persisted && setStatus('idle');
    window.addEventListener('pageshow', back);
    return () => window.removeEventListener('pageshow', back);
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (status !== 'idle' || undeliverable || stuck) return;
    const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    const { line1, line2, city, ...buyer } = values;
    setStatus('busy');
    setWrong(null);
    try {
      const outcome = await pay(
        id,
        {
          ...buyer,
          shipping_rate_id: rateId || null,
          payment_method: cod ? 'cod' : 'online',
          ...(gift && { gift_card_code: gift.code }),
          ...(shipping && { address: { line1, line2, city, state, postal_code: pin } }),
        },
        () => setStatus('checking')
      );
      if (typeof outcome === 'string') return finish(outcome);
      setStatus('idle');
      setUpi(outcome);
      window.scrollTo({ top: 0 });
    } catch (err) {
      const field = err instanceof CheckoutError ? err.field?.replace('address.', '') : undefined;
      setStatus('idle');
      setWrong({ field, message: err instanceof Error ? err.message : 'Something went wrong. Please try again.' });
      if (field) requestAnimationFrame(() => form.current?.querySelector<HTMLElement>(`#${CSS.escape(field)}`)?.focus());
    }
  };

  const applyGift = () =>
    giftAction.run(async () => {
      setGift(null);
      if (giftCode.trim()) setGift(await post(id, 'gift-card', { code: giftCode.trim() }));
    });

  const label =
    status === 'waiting'
      ? 'Waiting for confirmation'
      : status !== 'idle'
        ? 'Please wait'
        : undeliverable
          ? 'Not available for your PIN code'
          : stuck
            ? 'Payment is not available'
            : due && !cod
              ? `${gateway?.manual ? 'Continue to pay' : 'Pay'} ${money(due)}`
              : 'Place order';

  const invalid = (name: string) => wrong?.field === name;
  const text = (name: string, title: string, props: React.ComponentProps<typeof Input> = {}) => (
    <Field data-invalid={invalid(name) || undefined}>
      <FieldLabel htmlFor={name}>{title}</FieldLabel>
      <Input id={name} name={name} aria-invalid={invalid(name) || undefined} aria-describedby={invalid(name) ? `${name}-error` : undefined} {...props} />
      {invalid(name) && <FieldError id={`${name}-error`}>{wrong!.message}</FieldError>}
    </Field>
  );
  const ownField = ['email', 'name', 'phone', 'line1', 'line2', 'city', 'state', 'postal_code', 'gstin', 'company'].some(invalid);

  return (
    <>
      {gateway?.test_mode && (
        <p className="border-b bg-muted px-4 py-2 text-center text-sm">Test mode. No real money will be charged.</p>
      )}
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-10">
        <header className="mb-8 flex items-center justify-between gap-4">
          <h1 className="min-w-0 text-xl font-semibold break-words">
            {details.store.logo_url ? (
              <img src={details.store.logo_url} alt={details.store.name} className="h-10 max-w-48 object-contain object-left" />
            ) : (
              details.store.name
            )}
          </h1>
          <form method="post" action={`/checkout/${id}/cancel`}>
            <Button type="submit" variant="ghost">
              Back to store
            </Button>
          </form>
        </header>

        <div className="grid items-start gap-8 md:grid-cols-[minmax(0,1fr)_20rem] lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-14">
          <aside className="rounded-xl border bg-card p-5 md:sticky md:top-6 md:order-last">
            <h2 className="mb-4 font-semibold">Order summary</h2>
            <dl className="space-y-2.5 text-sm">
              {details.items.map((item, i) => (
                <Line key={i} label={`${item.title} x ${item.qty}`} value={money(item.unit_price_cents * item.qty)} />
              ))}
              <Line label="Subtotal" value={money(totals.subtotal_cents)} className="border-t pt-3" />
              {totals.discount_cents > 0 && (
                <Line
                  label={`Discount${details.discount_name ? ` (${details.discount_name})` : ''}`}
                  value={`-${money(totals.discount_cents)}`}
                  className="text-success"
                />
              )}
              {shipping && (
                <Line
                  label="Shipping"
                  value={upi || rate ? free(shown.shipping) : undeliverable ? 'Not available' : 'Enter your address'}
                />
              )}
              {shown.fee > 0 && <Line label="Cash on delivery fee" value={money(shown.fee)} />}
              <Line strong label="Total" value={money(shown.total)} className="border-t pt-3" />
              {shown.total > shown.due && (
                <>
                  <Line label="Gift card" value={`-${money(shown.total - shown.due)}`} />
                  <Line strong label="Left to pay" value={money(shown.due)} />
                </>
              )}
            </dl>
            {shown.gst > 0 && <p className="mt-3 text-sm text-muted-foreground">Includes {money(shown.gst)} GST</p>}
          </aside>

          {upi && (
            <div className="min-w-0">
              <UpiPayment id={id} payment={upi} screenshots={details.screenshots} onChange={setUpi} onLeave={() => setUpi(null)} />
            </div>
          )}

          {/* Kept on the page while the QR code shows, so nothing has to be typed again. */}
          <form
            ref={form}
            onSubmit={submit}
            onInput={() => wrong?.field && setWrong(null)}
            noValidate
            hidden={Boolean(upi)}
            className="min-w-0 space-y-10"
          >
            <Section title="Contact">
              <FieldGroup className="gap-5">
                {text('email', 'Email', {
                  type: 'email',
                  autoComplete: 'email',
                  defaultValue: details.email,
                  readOnly: Boolean(details.email),
                })}
                <div className="grid gap-5 sm:grid-cols-2">
                  {text('name', 'Full name', { autoComplete: 'name' })}
                  {text('phone', 'Mobile number', { type: 'tel', inputMode: 'numeric', autoComplete: 'tel' })}
                </div>
                {details.whatsapp && (
                  <Field orientation="horizontal">
                    <Checkbox id="whatsapp_opt_in" name="whatsapp_opt_in" />
                    <FieldLabel htmlFor="whatsapp_opt_in" className="font-normal">
                      {details.whatsapp_from ? `Send me order updates on WhatsApp, from ${details.whatsapp_from}` : 'Send me order updates on WhatsApp'}
                    </FieldLabel>
                  </Field>
                )}
              </FieldGroup>
            </Section>

            {shipping && (
              <>
                <Section title="Delivery address">
                  <FieldGroup className="gap-5">
                    {text('line1', 'Flat, house, street', { autoComplete: 'address-line1' })}
                    {text('line2', 'Area, landmark (optional)', { autoComplete: 'address-line2' })}
                    <div className="grid gap-5 sm:grid-cols-2">
                      {text('postal_code', 'PIN code', {
                        inputMode: 'numeric',
                        maxLength: 6,
                        autoComplete: 'postal-code',
                        value: pin,
                        onChange: (event) => setPin(event.target.value.replace(/\D/g, '')),
                      })}
                      {text('city', 'City', { autoComplete: 'address-level2' })}
                    </div>
                    <Field data-invalid={invalid('state') || undefined}>
                      <FieldLabel htmlFor="state">State</FieldLabel>
                      <Select name="state" autoComplete="address-level1" value={state} onValueChange={setState}>
                        <SelectTrigger id="state" aria-invalid={invalid('state') || undefined}>
                          <SelectValue placeholder="Choose a state" />
                        </SelectTrigger>
                        <SelectContent>
                          {INDIAN_STATES.map((name) => (
                            <SelectItem key={name} value={name}>
                              {name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {invalid('state') && <FieldError>{wrong!.message}</FieldError>}
                    </Field>
                  </FieldGroup>
                </Section>
                <Section title="Shipping method">
                  {quote?.rates.length ? (
                    <RadioGroup value={rateId} onValueChange={setRateId} aria-label="Shipping method">
                      {quote.rates.map((r) => (
                        <Choice key={r.id} value={r.id} title={r.name} description={r.description} price={free(r.amount_cents)} />
                      ))}
                    </RadioGroup>
                  ) : (
                    <p aria-live="polite" className="text-sm text-muted-foreground">
                      {quote
                        ? 'Sorry, this store does not deliver to your PIN code.'
                        : 'Enter your PIN code and state to see the delivery options.'}
                    </p>
                  )}
                </Section>
              </>
            )}

            {codOffered && (
              <Section title="Payment">
                <RadioGroup value={method} onValueChange={(value) => setMethod(value as typeof method)} aria-label="Payment method">
                  {gateway && (
                    <Choice
                      value="online"
                      title={gateway.manual ? 'UPI' : 'Pay online'}
                      description={gateway.manual ? 'Scan a QR code or open your UPI app' : 'UPI, cards, net banking and wallets'}
                    />
                  )}
                  <Choice
                    value="cod"
                    title="Cash on delivery"
                    description="Pay when your order arrives"
                    price={quote!.cod!.fee_cents ? `+ ${money(quote!.cod!.fee_cents)}` : undefined}
                  />
                </RadioGroup>
              </Section>
            )}

            <Accordion type="multiple" className="border-y">
              <AccordionItem value="gift">
                <AccordionTrigger>Use a gift card</AccordionTrigger>
                <AccordionContent className="px-1">
                  <Field>
                    <FieldLabel htmlFor="gift-code">Gift card code</FieldLabel>
                    <div className="flex gap-2">
                      <Input
                        id="gift-code"
                        value={giftCode}
                        autoComplete="off"
                        autoCapitalize="characters"
                        spellCheck={false}
                        onChange={(event) => setGiftCode(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key !== 'Enter') return;
                          event.preventDefault();
                          applyGift();
                        }}
                      />
                      <SubmitButton type="button" variant="outline" busy={giftAction.busy} onClick={applyGift}>
                        Apply
                      </SubmitButton>
                    </div>
                    <p role="status" className="text-sm empty:hidden">
                      {gift && `This card has ${money(gift.available_cents)} on it.`}
                    </p>
                    {giftAction.error && <FieldError>{giftAction.error}</FieldError>}
                  </Field>
                </AccordionContent>
              </AccordionItem>
              {details.business && (
                <AccordionItem value="business">
                  <AccordionTrigger>Buying for a business? Add your GSTIN</AccordionTrigger>
                  {/* Kept on the page when closed, so what was typed is still sent. */}
                  <AccordionContent forceMount className="px-1 data-[state=closed]:hidden">
                    <div className="grid gap-5 sm:grid-cols-2">
                      {text('gstin', 'GSTIN', { maxLength: 15, autoCapitalize: 'characters', autoComplete: 'off' })}
                      {text('company', 'Company name', { autoComplete: 'organization' })}
                    </div>
                  </AccordionContent>
                </AccordionItem>
              )}
            </Accordion>

            <div className="space-y-4">
              <div aria-live="polite">
                {status === 'checking' && (
                  <Alert>
                    <AlertDescription>Checking your payment...</AlertDescription>
                  </Alert>
                )}
                {status === 'waiting' && (
                  <Alert>
                    <AlertDescription>
                      Your bank has not confirmed the payment yet. Do not pay again. Your order will be placed as soon as it is confirmed.
                    </AlertDescription>
                  </Alert>
                )}
                {wrong && !ownField && (
                  <Alert variant="destructive">
                    <AlertDescription>{wrong.message}</AlertDescription>
                  </Alert>
                )}
              </div>
              <SubmitButton
                size="lg"
                className="h-12 w-full text-base"
                busy={status === 'busy' || status === 'checking'}
                disabled={status === 'waiting' || undeliverable || stuck}
              >
                {label}
              </SubmitButton>
              {gateway && (
                <p className="text-center text-sm text-muted-foreground">
                  {gateway.manual
                    ? 'You pay the store directly with any UPI app. The store checks each payment before it places the order.'
                    : `Online payments are handled securely by ${gateway.name}.`}
                </p>
              )}
            </div>
          </form>
        </div>
      </main>
    </>
  );
}
