'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Check, Clock, Copy, ImagePlus, X } from 'lucide-react';
import { SubmitButton } from '@/components/submit-button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { UpiQr } from '@/components/upi-qr';
import { useAction } from '@/hooks/use-action';
import { money } from '@/lib/format';
import type { CheckoutPage, UpiPayment as Payment } from '@/src/routes/hosted-checkout';
import { CheckoutError, post } from './payment';

type Props = {
  id: string;
  payment: Payment;
  /** The store can keep a screenshot of the payment. */
  screenshots: boolean;
  onChange: (payment: Payment) => void;
  /** Back to the form. */
  onLeave: () => void;
};

/** Paying by QR code: pay, report the reference number, then wait for the store. */
export function UpiPayment({ id, payment, screenshots, onChange, onLeave }: Props) {
  if (payment.status === 'waiting') return <Waiting id={id} payment={payment} onChange={onChange} />;
  const open = payment.status === 'unpaid' && !payment.over;
  return (
    <div className="space-y-8">
      {payment.status === 'rejected' && (
        <Alert variant="destructive">
          <AlertTitle>The store could not find your payment</AlertTitle>
          <AlertDescription>
            {payment.note && <p className="break-words">{payment.note}</p>}
            <p>Your order was not placed. If you did pay, check the reference number below and send it again.</p>
          </AlertDescription>
        </Alert>
      )}
      {payment.status === 'unpaid' && payment.over && (
        <Alert>
          <AlertTitle>This checkout has expired</AlertTitle>
          <AlertDescription>Do not pay now. If you already paid, enter the reference number below. If not, go back to the store to start again.</AlertDescription>
        </Alert>
      )}
      {open && <HowToPay payment={payment} />}
      <Report id={id} payment={payment} screenshots={screenshots} onChange={onChange} step={open} />
      {open && (
        <Button type="button" variant="ghost" onClick={onLeave}>
          Change my details
        </Button>
      )}
    </div>
  );
}

function HowToPay({ payment }: { payment: Payment }) {
  return (
    <section>
      <h2 className="mb-1 text-lg font-semibold">1. Pay {money(payment.amount_cents)} with any UPI app</h2>
      <p className="mb-5 text-sm text-muted-foreground">
        Your app should show <span className="font-medium break-words text-foreground">{payment.payee}</span> or the name of the account owner. Pay the exact
        amount.
      </p>
      <div className="mb-6 hidden grid-cols-2 gap-3 pointer-coarse:grid">
        {payment.apps.map((app) => (
          <Button key={app.name} asChild variant="outline" className="h-12">
            <a href={app.url}>{app.name}</a>
          </Button>
        ))}
      </div>
      <div className="grid items-center gap-5 sm:grid-cols-[13rem_minmax(0,1fr)]">
        <UpiQr
          uri={payment.uri}
          label={`QR code to pay ${money(payment.amount_cents)} to ${payment.upi_id}`}
          className="mx-auto w-52 sm:mx-0"
        />
        <dl className="space-y-3 text-sm">
          <Detail label="UPI ID" value={payment.upi_id} />
          <Detail label="Amount" value={money(payment.amount_cents)} copy={(payment.amount_cents / 100).toFixed(2)} />
          <Detail label="Note" value={`Order ${payment.reference}`} />
        </dl>
      </div>
    </section>
  );
}

function Detail({ label, value, copy = value }: { label: string; value: string; copy?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <dt className="text-muted-foreground">{label}</dt>
        <dd className="font-medium break-all">{value}</dd>
      </div>
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label={copied ? `${label} copied` : `Copy ${label}`}
        onClick={async () => {
          await navigator.clipboard.writeText(copy);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? <Check /> : <Copy />}
      </Button>
    </div>
  );
}

function Report({ id, payment, screenshots, onChange, step }: Omit<Props, 'onLeave'> & { step: boolean }) {
  const [utr, setUtr] = useState(payment.utr ?? '');
  const [picture, setPicture] = useState<File | null>(null);
  const [pictureError, setPictureError] = useState('');
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setPictureError('');
    action.run(async () => {
      const form = new FormData();
      form.set('attempt_id', payment.attempt_id);
      form.set('utr', utr);
      if (picture) form.set('screenshot', picture);
      try {
        await post(id, 'claim', form);
      } catch (err) {
        if (!(err instanceof CheckoutError) || err.field !== 'screenshot') throw err;
        setPictureError(err.message);
        return;
      }
      onChange({ ...payment, status: 'waiting', utr, note: null, screenshot: payment.screenshot || Boolean(picture) });
    });
  };
  return (
    <form onSubmit={submit} noValidate>
      <h2 className="mb-4 text-lg font-semibold">{step ? '2. Tell the store that you paid' : 'Already paid?'}</h2>
      <Field data-invalid={Boolean(action.error) || undefined}>
        <FieldLabel htmlFor="utr">UPI reference number</FieldLabel>
        <Input
          id="utr"
          inputMode="numeric"
          autoComplete="off"
          maxLength={16}
          className="font-mono"
          aria-invalid={Boolean(action.error) || undefined}
          aria-describedby="utr-help"
          value={utr}
          onChange={(event) => setUtr(event.target.value.replace(/[^\d ]/g, ''))}
        />
        <FieldDescription id="utr-help">
          12 digits. Open the payment in your UPI app: it is called UPI transaction ID, UTR or UPI Ref No.
        </FieldDescription>
        {action.error && <FieldError>{action.error}</FieldError>}
      </Field>
      {screenshots && (
        <Screenshot
          file={picture}
          error={pictureError}
          sent={payment.screenshot}
          onChange={(file, error = '') => {
            setPicture(file);
            setPictureError(error);
          }}
        />
      )}
      <SubmitButton size="lg" className="mt-5 h-12 w-full text-base" busy={action.busy}>
        I have paid
      </SubmitButton>
      <p className="mt-3 text-center text-sm text-muted-foreground">Your order is placed after the store finds your payment.</p>
    </form>
  );
}

/** A picture of the payment in the customer's UPI app. It only helps the store to find the payment. */
function Screenshot({ file, error, sent, onChange }: { file: File | null; error: string; /** One was sent before */ sent: boolean; onChange: (file: File | null, error?: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const help = useId();
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!file) return setUrl('');
    const made = URL.createObjectURL(file);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [file]);
  return (
    <Field className="mt-6" data-invalid={Boolean(error) || undefined}>
      <FieldLabel asChild>
        <span>Screenshot of the payment (optional)</span>
      </FieldLabel>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(event) => {
          const [chosen] = event.target.files ?? [];
          event.target.value = '';
          if (!chosen) return;
          if (!['image/jpeg', 'image/png', 'image/webp'].includes(chosen.type)) return onChange(null, 'Choose a JPEG, PNG or WebP image');
          if (chosen.size > 10 * 1024 * 1024) return onChange(null, 'The screenshot can be up to 10 MB');
          onChange(chosen);
        }}
      />
      {file ? (
        <div className="flex items-center gap-3 rounded-lg border p-3">
          {url && <img src={url} alt="" className="size-14 shrink-0 rounded-md border object-cover object-top" />}
          <span className="min-w-0 flex-1 truncate text-sm">{file.name}</span>
          <Button type="button" variant="outline" onClick={() => input.current?.click()}>
            Change
          </Button>
          <Button type="button" variant="ghost" size="icon" aria-label="Remove screenshot" onClick={() => onChange(null)}>
            <X />
          </Button>
        </div>
      ) : (
        <Button type="button" variant="outline" size="lg" className="h-12 w-full" aria-describedby={help} onClick={() => input.current?.click()}>
          <ImagePlus /> {sent ? 'Replace screenshot' : 'Add screenshot'}
        </Button>
      )}
      <FieldDescription id={help}>
        {sent && !file ? 'The store still has the one you sent before.' : 'It helps the store to find your payment. Only the store sees it.'}
      </FieldDescription>
      {error && <FieldError>{error}</FieldError>}
    </Field>
  );
}

function Waiting({ id, payment, onChange }: Pick<Props, 'id' | 'payment' | 'onChange'>) {
  useEffect(() => {
    const timer = setInterval(async () => {
      if (document.hidden) return;
      const details = (await fetch(`/checkout/${id}/session`)
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null)) as CheckoutPage | null;
      if (details?.state === 'paid') location.replace(details.redirect_url);
      else if (details?.state === 'open' && details.upi && details.upi.status !== 'waiting') onChange(details.upi);
    }, 15_000);
    return () => clearInterval(timer);
  }, [id, onChange]);

  return (
    <section role="status" className="rounded-xl border p-6">
      <Clock className="mb-4 size-6 text-muted-foreground" aria-hidden />
      <h2 className="text-lg font-semibold">The store is checking your payment</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Your items are reserved. You will get an email when your order is placed, so you can close this page. Do not pay again.
      </p>
      <dl className="mt-5 space-y-2 border-t pt-4 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Amount</dt>
          <dd className="font-medium">{money(payment.amount_cents)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">UPI reference number</dt>
          <dd className="font-mono break-all">{payment.utr}</dd>
        </div>
        {payment.screenshot && (
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">Screenshot</dt>
            <dd className="font-medium">Sent</dd>
          </div>
        )}
      </dl>
    </section>
  );
}
