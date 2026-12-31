'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Settings2, Undo2 } from 'lucide-react';
import { api, type ReturnRow, type StoreSettings } from '@/lib/admin/api';
import { Link } from '@/components/link';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { useSession } from '@/lib/admin/use-session';
import { date, money } from '@/lib/format';
import { Panel } from './panel';
import { Check, Loading, Notice, PageHeader, Section, StatusBadge, TextArea, TextField, Toolbar, Views } from './ui';

export const REASONS: Record<string, string> = {
  damaged: 'Damaged or faulty',
  wrong_item: 'Wrong item',
  not_as_described: 'Not as described',
  does_not_fit: 'Does not fit',
  changed_mind: 'Changed their mind',
  other: 'Other',
};

/** What each tab says when it is empty. */
const EMPTY: Record<string, [title: string, text: string]> = {
  requested: ['No returns to answer', 'When a customer asks to return something, you approve or reject it here.'],
  approved: ['Nothing on its way back', 'Returns that you approve wait here until the items arrive.'],
  received: ['No returns received', 'Returns that arrived are listed here.'],
  rejected: ['No rejected returns', 'Returns that you turn down are listed here.'],
  '': ['No returns yet', 'Customers ask for a return from their account.'],
};

export function Returns() {
  const { role } = useSession();
  const [status, setStatus] = useState('requested');
  const [setting, setSetting] = useState(false);
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api.getSettings() }).data;
  const off = settings?.returns.enabled === false;
  const { data, error } = useQuery({ queryKey: ['returns', status], queryFn: () => api.getReturns(status) });
  const settingsButton = role === 'admin' && (
    <Button type="button" variant="outline" disabled={!settings} onClick={() => setSetting(true)}>
      <Settings2 /> Return settings
    </Button>
  );
  return (
    <div>
      <PageHeader title="Returns">
        {settingsButton}
      </PageHeader>
      <Toolbar>
        <Views
          label="Status"
          value={status}
          onChange={setStatus}
          options={{ requested: 'Waiting for you', approved: 'On their way back', received: 'Received', rejected: 'Rejected', '': 'All' }}
        />
      </Toolbar>
      {error && <Notice tone="error">{error.message}</Notice>}
      {!data && !error && <Loading />}
      {data?.items.length === 0 && (
        <EmptyState
          icon={Undo2}
          title={EMPTY[status][0]}
          text={off && (!status || status === 'requested') ? 'Returns are off, so customers cannot ask for one from their account.' : EMPTY[status][1]}
        >
          {off && settingsButton}
          {status && (
            <Button type="button" variant="outline" onClick={() => setStatus('')}>
              See all returns
            </Button>
          )}
        </EmptyState>
      )}
      <div className="space-y-3">{data?.items.map((r) => <ReturnCard key={r.id} row={r} />)}</div>
      <Panel open={setting} onClose={() => setSetting(false)} title="Return settings">
        {setting && settings && <ReturnSettings initial={settings.returns} onDone={() => setSetting(false)} />}
      </Panel>
    </div>
  );
}

function ReturnSettings({ initial, onDone }: { initial: StoreSettings['returns']; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [on, setOn] = useState(initial.enabled);
  const [days, setDays] = useState(String(initial.days));
  const save = useMutation({
    // Everything else stays as it is now, also when another page saved a moment ago.
    mutationFn: async () => api.saveSettings({ ...(await api.getSettings()), returns: { enabled: on, days: Number(days) || 7 } }),
    onSuccess: (settings) => {
      queryClient.setQueryData(['settings'], settings);
      onDone();
    },
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <Check label="Let customers ask to return items" hint="From their account in your store. You approve or reject each one." checked={on} onChange={setOn} />
      {on && <TextField label="Days after delivery" type="number" required min={1} max={365} step={1} value={days} onChange={(e) => setDays(e.target.value)} />}
      {save.error && <Notice tone="error">{save.error.message}</Notice>}
      <Button type="submit" disabled={save.isPending}>
        {save.isPending ? 'Saving...' : 'Save'}
      </Button>
    </form>
  );
}

function ReturnCard({ row }: { row: ReturnRow }) {
  const queryClient = useQueryClient();
  const [reply, setReply] = useState(row.reply);
  const [restock, setRestock] = useState(row.reason !== 'damaged');
  const update = useMutation({
    mutationFn: (status: string) => api.updateReturn(row.id, { status, reply, restock }),
    onSuccess: () => {
      for (const key of ['returns', 'orders', 'inventory', 'analytics']) queryClient.invalidateQueries({ queryKey: [key] });
    },
  });
  const open = row.status === 'requested' || row.status === 'approved';

  return (
    <Section>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link href={`/admin/orders?q=${row.order.number}`} className="font-semibold underline">
          {row.order.number}
        </Link>
        <span>{row.order.name || row.order.customer_email}</span>
        <StatusBadge status={row.status} />
      </div>
      <ul className="my-2">
        {row.items.map((i) => (
          <li key={i.sku}>
            {i.qty} × {i.title}
          </li>
        ))}
      </ul>
      <p className="whitespace-pre-line break-words">
        {REASONS[row.reason] ?? row.reason}
        {row.note && `: ${row.note}`}
      </p>
      <p className="text-xs my-2 text-muted-foreground">
        Asked on {date(row.created_at)}
      </p>
      {row.status === 'requested' && (
        <TextArea
          label="Message to the customer"
          hint="Emailed when you approve or reject. Say where to send the items, or why not."
          rows={2}
          maxLength={1000}
          value={reply}
          onChange={(e) => setReply(e.target.value)}
        />
      )}
      {open && (
        <div className="mt-3 space-y-3">
          <Check label="Put the items back in stock when received" checked={restock} onChange={setRestock} />
          <div className="flex flex-wrap gap-2">
            {row.status === 'requested' && (
              <Button type="button" disabled={update.isPending} onClick={() => update.mutate('approved')}>
                Approve
              </Button>
            )}
            <Button type="button" variant={row.status === 'approved' ? 'default' : 'outline'} disabled={update.isPending} onClick={() => update.mutate('received')}>
              Mark received
            </Button>
            <Button type="button" variant="destructive" disabled={update.isPending} onClick={() => update.mutate('rejected')}>
              Reject
            </Button>
          </div>
        </div>
      )}
      {row.status === 'received' && row.order.status !== 'refunded' && (
        <p>
          These items cost {money(row.suggested_refund_cents)} after discounts.{' '}
          <Link href={`/admin/orders?q=${row.order.number}`} className="underline underline-offset-4">
            Open the order to refund
          </Link>
        </p>
      )}
      {update.error && <Notice tone="error">{update.error.message}</Notice>}
    </Section>
  );
}
