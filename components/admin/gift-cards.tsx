'use client';

import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Gift, Plus } from 'lucide-react';
import { api, type GiftCard } from '@/lib/admin/api';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { date, money } from '@/lib/format';
import { DataTable } from './data-table';
import { Panel } from './panel';
import { CopyField, Loading, NoMatch, Notice, PageButton, PageHeader, SearchField, StatusBadge, TextField, Toolbar, toPaise } from './ui';

const state = (g: GiftCard) =>
  g.status === 'disabled' ? 'disabled' : g.expires_at && g.expires_at < new Date().toISOString() ? 'expired' : g.balance_cents === 0 ? 'used up' : 'active';

export function GiftCards() {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | 'new' | null>(null);
  const { data, error } = useQuery({
    queryKey: ['gift-cards', q],
    queryFn: () => api.getGiftCards(q.trim()),
    placeholderData: keepPreviousData,
  });
  return (
    <div>
      <PageHeader title="Gift cards">
        <Button type="button" onClick={() => setOpen('new')}>
          <Plus /> Issue gift card
        </Button>
      </PageHeader>
      <Toolbar>
        <SearchField
          label="Search gift cards"
          placeholder="Search by code or email"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </Toolbar>
      {error && <Notice tone="error">{error.message}</Notice>}
      {!data && !error && <Loading />}
      {data?.items.length === 0 &&
        (q.trim() ? (
          <NoMatch what="gift cards" onClear={() => setQ('')} />
        ) : (
          <EmptyState icon={Gift} title="No gift cards yet" text="Issue one to a customer yourself. To sell them, add a product and choose Gift card as its type.">
            <Button type="button" onClick={() => setOpen('new')}>
              <Plus /> Issue gift card
            </Button>
            <PageButton to="products/new">Add product</PageButton>
          </EmptyState>
        ))}
      {!!data?.items.length && (
        <DataTable
          rows={data.items}
          id={(g) => g.id}
          onOpen={(g) => setOpen(g.id)}
          columns={[
            { label: 'Code', cell: (g) => <span className="font-mono whitespace-nowrap">{g.code}</span> },
            { label: 'Balance', cell: (g) => `${money(g.balance_cents)} of ${money(g.initial_cents)}` },
            { label: 'For', cell: (g) => g.email ?? '-' },
            { label: 'From', cell: (g) => g.order_number ?? 'Issued by staff' },
            { label: 'Status', phone: 'top', cell: (g) => <StatusBadge status={state(g)} /> },
          ]}
        />
      )}
      <Panel open={open !== null} onClose={() => setOpen(null)} title={open === 'new' ? 'Issue gift card' : 'Gift card'}>
        {open === 'new' ? <IssueForm /> : open && <Details id={open} />}
      </Panel>
    </div>
  );
}

function Details({ id }: { id: string }) {
  const queryClient = useQueryClient();
  const { data: card, error } = useQuery({ queryKey: ['gift-cards', 'one', id], queryFn: () => api.getGiftCard(id) });
  const change = useMutation({
    mutationFn: (status: string) => api.updateGiftCard(id, { status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['gift-cards'] }),
  });
  if (error) return <Notice tone="error">{error.message}</Notice>;
  if (!card) return <Loading />;
  return (
    <div className="space-y-4">
      <CopyField label="Code" value={card.code} />
      <p>
        {money(card.balance_cents)} left of {money(card.initial_cents)}.
        {card.expires_at && ` Expires on ${date(card.expires_at)}.`}
      </p>
      {card.note && <p className="whitespace-pre-line">{card.note}</p>}
      {card.entries.length > 0 && (
        <ul className="space-y-1">
          {card.entries.map((e, i) => (
            <li key={i} className="flex justify-between">
              <span>
                {e.order_number ? `Order ${e.order_number}` : 'Changed'}, {date(e.created_at)}
              </span>
              <span>{money(e.amount_cents)}</span>
            </li>
          ))}
        </ul>
      )}
      {change.error && <Notice tone="error">{change.error.message}</Notice>}
      {card.status === 'active' ? (
        <Button type="button" variant="destructive" disabled={change.isPending} onClick={() => change.mutate('disabled')}>
          Turn off
        </Button>
      ) : (
        <Button type="button" variant="outline" disabled={change.isPending} onClick={() => change.mutate('active')}>
          Turn on again
        </Button>
      )}
    </div>
  );
}

function IssueForm() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ amount: '', email: '', note: '', expires: '' });
  const set = (changes: Partial<typeof form>) => setForm((f) => ({ ...f, ...changes }));
  const save = useMutation({
    mutationFn: () =>
      api.createGiftCard({
        amount_cents: toPaise(form.amount)!,
        email: form.email || null,
        note: form.note || null,
        expires_at: form.expires ? new Date(`${form.expires}T23:59:59`).toISOString() : null,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['gift-cards'] }),
  });
  if (save.data) {
    return (
      <div className="space-y-4">
        <CopyField label="Code" value={save.data.code} />
        <p>
          {save.data.emailed
            ? `Emailed to ${save.data.email}.`
            : save.data.email
              ? 'The email was not sent. Give the customer this code yourself.'
              : 'Give the customer this code.'}
        </p>
      </div>
    );
  }
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <TextField label="Amount in ₹" type="number" required min={1} max={100000} step={0.01} value={form.amount} onChange={(e) => set({ amount: e.target.value })} />
      <TextField label="Email the code to (optional)" type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} />
      <TextField label="Last day (optional)" type="date" value={form.expires} onChange={(e) => set({ expires: e.target.value })} />
      <TextField label="Note (optional)" hint="Only staff see it." maxLength={300} value={form.note} onChange={(e) => set({ note: e.target.value })} />
      {save.error && <Notice tone="error">{save.error.message}</Notice>}
      <Button type="submit" disabled={save.isPending}>
        Issue
      </Button>
    </form>
  );
}
