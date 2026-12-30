'use client';

import { useState, type FormEvent } from 'react';
import { Link } from '@/components/link';
import { SubmitButton } from '@/components/submit-button';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useAction } from '@/hooks/use-action';
import { shop, useToken } from '@/lib/shop-client';

const LABELS = ['Excellent', 'Good', 'Okay', 'Poor', 'Bad'];

export function ReviewForm({ productId }: { productId: string }) {
  const token = useToken();
  const [sent, setSent] = useState(false);
  const { busy, error, run, setError } = useAction();
  if (token === undefined) return null;
  if (!token) {
    return (
      <p className="mt-6 text-sm text-muted-foreground">
        <Link href="/account" className="text-foreground underline underline-offset-4">
          Sign in
        </Link>{' '}
        to review something you bought.
      </p>
    );
  }
  if (sent) {
    return (
      <p role="status" className="mt-8">
        Thank you. Your review will appear once the store has checked it.
      </p>
    );
  }
  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const rating = Number(form.get('rating'));
    if (!rating) return setError('Choose a rating first.');
    run(async () => {
      await shop.review({ product_id: productId, rating, body: String(form.get('body')) });
      setSent(true);
    });
  };
  return (
    <form onSubmit={send} className="mt-8 border-t pt-8">
      <h3 className="mb-4 font-medium">Bought this? Write a review</h3>
      <FieldGroup className="gap-5">
        <Field>
          <FieldLabel htmlFor="rating">Rating</FieldLabel>
          <Select name="rating">
            <SelectTrigger id="rating" className="max-w-60">
              <SelectValue placeholder="Choose a rating" />
            </SelectTrigger>
            <SelectContent>
              {LABELS.map((label, i) => (
                <SelectItem key={label} value={String(5 - i)}>
                  {5 - i}, {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel htmlFor="review">Your review (optional)</FieldLabel>
          <Textarea id="review" name="body" rows={4} maxLength={2000} />
        </Field>
        {error && <FieldError>{error}</FieldError>}
        <SubmitButton busy={busy} className="self-start">
          Send review
        </SubmitButton>
      </FieldGroup>
    </form>
  );
}
