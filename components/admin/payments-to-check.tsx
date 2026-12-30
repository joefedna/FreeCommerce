'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api, type PaymentClaim } from '@/lib/admin/api';
import { dateTime, money } from '@/lib/format';
import { ask, tell } from './ask';
import { CopyButton, More, Notice, Section, TextArea } from './ui';

/** Payments by QR code that customers say they made. Shows nothing in stores that have none. */
export function PaymentsToCheck({ onApproved }: { onApproved: (orderId: string) => void }) {
  const { data, error } = useQuery({
    queryKey: ['payment-claims'],
    queryFn: () => api.getPaymentClaims(),
    refetchInterval: 30_000,
  });
  if (error) return <Notice tone="error">{error.message}</Notice>;
  const waiting = data?.items.filter((p) => p.status === 'waiting') ?? [];
  const rejected = data?.items.filter((p) => p.status === 'rejected') ?? [];
  if (!waiting.length && !rejected.length) return null;

  return (
    <div className="mb-6 space-y-3">
      {waiting.length > 0 && (
        <Section
          title={`UPI payments to check (${waiting.length})`}
          text="Look for each payment in your bank or UPI app, not in a screenshot. Approving places the order. The items stay reserved until you decide."
        >
          <ul className="divide-y">
            {waiting.map((p) => (
              <Claim key={p.id} claim={p} onApproved={onApproved} />
            ))}
          </ul>
        </Section>
      )}
      {rejected.length > 0 && (
        <More title={`UPI payments rejected in the last 30 days (${rejected.length})`}>
          <Section text="If the money turns up after all, you can still approve it.">
            <ul className="divide-y">
              {rejected.map((p) => (
                <Claim key={p.id} claim={p} onApproved={onApproved} />
              ))}
            </ul>
          </Section>
        </More>
      )}
    </div>
  );
}

function Claim({ claim, onApproved }: { claim: PaymentClaim; onApproved: (orderId: string) => void }) {
  const queryClient = useQueryClient();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const refresh = () => {
    for (const key of ['payment-claims', 'orders', 'inventory', 'analytics']) queryClient.invalidateQueries({ queryKey: [key] });
  };
  const amount = money(claim.amount_cents);
  const approve = useMutation({
    mutationFn: () => api.approvePaymentClaim(claim.id),
    onSuccess: ({ status, order }) => {
      refresh();
      if (status === 'approved') return onApproved(order.id);
      tell(
        `Send ${amount} back`,
        `This checkout was already paid in another way, as order ${order.number}. No second order was made, so return this payment from your UPI app.`
      );
    },
    onError: refresh,
  });
  const reject = useMutation({
    mutationFn: () => api.rejectPaymentClaim(claim.id, note),
    onSuccess: refresh,
  });
  const busy = approve.isPending || reject.isPending;
  const failure = approve.error ?? reject.error;

  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="text-lg font-semibold tabular-nums">{amount}</span>
        <span className="text-xs text-muted-foreground">{dateTime(claim.claimed_at)}</span>
      </div>
      <p className="break-words">
        {claim.name}, {claim.phone}, <span className="break-all">{claim.email}</span>
      </p>
      <p className="text-muted-foreground">{claim.items.map((i) => `${i.qty} × ${i.title}`).join(', ')}</p>
      <dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted-foreground">UPI reference number</dt>
          <dd className="flex flex-wrap items-center gap-2 font-mono">
            {claim.utr} <CopyButton text={claim.utr} />
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Note on the payment</dt>
          <dd className="font-mono">Order {claim.reference}</dd>
          <dd className="text-xs break-all text-muted-foreground">Paid to {claim.upi_id}</dd>
        </div>
      </dl>
      {(claim.used_by_order || claim.shared) && (
        <p className="mt-3 flex items-start gap-2 text-destructive">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          {claim.used_by_order
            ? `This reference number already paid for order ${claim.used_by_order}. It cannot be used again.`
            : 'This reference number was entered for another checkout too. One payment can only pay for one of them.'}
        </p>
      )}
      {claim.status === 'rejected' && claim.note && <p className="mt-3 break-words">You told the customer: {claim.note}</p>}
      {failure && <Notice tone="error">{failure.message}</Notice>}

      {rejecting ? (
        <form
          className="mt-3 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            reject.mutate();
          }}
        >
          <TextArea
            label="Message to the customer (optional)"
            hint="Emailed with the news that the order was not placed. The items go back in stock."
            rows={2}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="destructive" disabled={busy}>
              {reject.isPending ? 'Rejecting...' : 'Reject payment'}
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setRejecting(false)}>
              Back
            </Button>
          </div>
        </form>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={busy || Boolean(claim.used_by_order)}
            onClick={async () => {
              const text = `Only continue if you can see ${amount} with reference ${claim.utr} in your account.`;
              if (await ask({ title: 'Has the money arrived?', text, action: 'Yes, place the order' })) approve.mutate();
            }}
          >
            {approve.isPending ? 'Approving...' : 'Approve'}
          </Button>
          {claim.status === 'waiting' && (
            <Button type="button" variant="outline" disabled={busy} onClick={() => setRejecting(true)}>
              Reject
            </Button>
          )}
        </div>
      )}
    </li>
  );
}
