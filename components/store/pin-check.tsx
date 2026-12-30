'use client';

import { useState, type FormEvent } from 'react';
import { SubmitButton } from '@/components/submit-button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useAction } from '@/hooks/use-action';
import { shop } from '@/lib/shop-client';

export function PinCheck({ codEnabled }: { codEnabled: boolean }) {
  const [answer, setAnswer] = useState('');
  const { busy, error, run } = useAction();
  const check = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const pin = String(new FormData(event.currentTarget).get('pin'));
    setAnswer('');
    run(async () => {
      const { delivers, cod } = await shop.checkPin(pin);
      setAnswer(
        !delivers
          ? 'Sorry, we do not deliver there.'
          : codEnabled
            ? `We deliver there${cod ? ', with cash on delivery' : '. Cash on delivery is not available'}.`
            : 'We deliver there.'
      );
    });
  };
  return (
    <form onSubmit={check}>
      <Field>
        <FieldLabel htmlFor="pin">Check delivery to your PIN code</FieldLabel>
        <div className="flex max-w-xs gap-2">
          <Input id="pin" name="pin" inputMode="numeric" maxLength={6} pattern="[1-9][0-9]{5}" title="6 digits" required autoComplete="postal-code" />
          <SubmitButton variant="outline" busy={busy}>
            Check
          </SubmitButton>
        </div>
        <p role="status" className="text-sm empty:hidden">
          {answer}
        </p>
        {error && <FieldError>{error}</FieldError>}
      </Field>
    </form>
  );
}
