'use client';

import { useState, type FormEvent } from 'react';
import { SubmitButton } from '@/components/submit-button';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useAction } from '@/hooks/use-action';
import { date } from '@/lib/format';
import { shop } from '@/lib/shop-client';
import type { TrackedOrder } from '@/lib/shop-types';
import { OrderDetails } from './order-details';

export function TrackOrder({ number }: { number: string }) {
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const { busy, error, run } = useAction();
  const track = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setOrder(null);
    run(async () => setOrder(await shop.track(String(form.get('number')), String(form.get('email')))));
  };
  return (
    <>
      <form onSubmit={track}>
        <FieldGroup className="gap-5">
          <Field>
            <FieldLabel htmlFor="number">Order number</FieldLabel>
            <Input id="number" name="number" required defaultValue={number} placeholder="ORD-..." autoCapitalize="characters" autoComplete="off" />
          </Field>
          <Field>
            <FieldLabel htmlFor="email">Email you ordered with</FieldLabel>
            <Input id="email" name="email" type="email" required autoComplete="email" />
          </Field>
          {error && <FieldError>{error}</FieldError>}
          <SubmitButton size="lg" busy={busy}>
            Track order
          </SubmitButton>
        </FieldGroup>
      </form>
      <div aria-live="polite">
        {order && (
          <section className="mt-8 rounded-xl border p-5">
            <h2 className="mb-5 font-medium break-words">
              {order.number}, {date(order.created_at)}
            </h2>
            <OrderDetails order={order} />
          </section>
        )}
      </div>
    </>
  );
}
