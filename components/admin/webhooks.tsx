'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Send, Webhook as WebhookIcon } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/admin/api';
import { dateTime } from '@/lib/format';
import { ask } from './ask';
import { DataTable } from './data-table';
import { Panel } from './panel';
import { Check, CopyField, Loading, Notice, PageHeader, StatusBadge, TextField } from './ui';

const EVENTS = [
  { value: 'order.created', label: 'New order', hint: 'When an order is placed.' },
  { value: 'order.updated', label: 'Order changed', hint: 'When the status of an order changes.' },
  { value: 'order.shipped', label: 'Order shipped', hint: 'When an order is marked shipped.' },
  { value: 'order.refunded', label: 'Order refunded', hint: 'When money is given back.' },
  { value: 'inventory.low', label: 'Low stock', hint: 'When few of an item are left.' },
  { value: 'order.*', label: 'Everything about orders', hint: 'Also events that are added later.' },
  { value: '*', label: 'Everything', hint: 'All events, also those that are added later.' },
];
const labelOf = (event: string) => EVENTS.find((e) => e.value === event)?.label ?? event;

export function Webhooks() {
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const { data, error } = useQuery({ queryKey: ['webhooks'], queryFn: () => api.getWebhooks() });

  return (
    <div>
      <PageHeader title="Developer">
        <Button type="button" onClick={() => setAdding(true)}>
          <Plus /> Add webhook
        </Button>
      </PageHeader>
      {error && <Notice tone="error">{error.message}</Notice>}
      {!data ? (
        !error && <Loading />
      ) : data.items.length === 0 ? (
        <EmptyState icon={WebhookIcon} title="No webhooks yet" text="A webhook tells your own software when something happens in the store. Payment gateways do not need one.">
          <Button type="button" onClick={() => setAdding(true)}>
            <Plus /> Add webhook
          </Button>
        </EmptyState>
      ) : (
        <DataTable
          rows={data.items}
          id={(w) => w.id}
          onOpen={(w) => setOpen(w.id)}
          columns={[
            { label: 'Address', cell: (w) => <span className="break-all">{w.url}</span> },
            { label: 'Events', cell: (w) => w.events.map(labelOf).join(', ') },
            { label: 'Status', phone: 'top', cell: (w) => <StatusBadge status={w.status} /> },
          ]}
        />
      )}
      <Panel open={adding} onClose={() => setAdding(false)} title="Add webhook">
        <NewWebhook
          onDone={(made) => {
            setAdding(false);
            setSecret(made);
            queryClient.invalidateQueries({ queryKey: ['webhooks'] });
          }}
        />
      </Panel>
      <Panel open={!!open} onClose={() => setOpen(null)} title="Webhook" size="lg">
        {open && <Details key={open} id={open} onSecret={setSecret} onClose={() => setOpen(null)} />}
      </Panel>
      <Panel open={!!secret} onClose={() => setSecret(null)} title="Webhook secret">
        {secret && (
          <CopyField
            label="Secret"
            value={secret}
            hint="Copy it now. It is not shown again. Use it to check the X-FreeCommerce-Signature header of each delivery."
          />
        )}
      </Panel>
    </div>
  );
}

function NewWebhook({ onDone }: { onDone: (secret: string) => void }) {
  const [url, setUrl] = useState('');
  const [events, setEvents] = useState(['order.created']);
  const save = useMutation({ mutationFn: () => api.createWebhook({ url, events }), onSuccess: (made) => onDone(made.secret) });
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <TextField label="Address" type="url" required placeholder="https://example.com/webhook" value={url} onChange={(e) => setUrl(e.target.value)} />
      <fieldset>
        <legend className="mb-3 text-sm font-medium">Send these</legend>
        <div className="space-y-3">
          {EVENTS.map((event) => (
            <Check
              key={event.value}
              label={event.label}
              hint={event.hint}
              checked={events.includes(event.value)}
              onChange={(on) => setEvents(on ? [...events, event.value] : events.filter((e) => e !== event.value))}
            />
          ))}
        </div>
      </fieldset>
      {save.error && <Notice tone="error">{save.error.message}</Notice>}
      <Button type="submit" disabled={save.isPending || events.length === 0}>
        {save.isPending ? 'Saving...' : 'Add webhook'}
      </Button>
    </form>
  );
}

function Details({ id, onSecret, onClose }: { id: string; onSecret: (secret: string) => void; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { data: webhook, error } = useQuery({ queryKey: ['webhook', id], queryFn: () => api.getWebhook(id) });
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['webhooks'] });
    queryClient.invalidateQueries({ queryKey: ['webhook', id] });
  };
  const update = useMutation({ mutationFn: (status: string) => api.updateWebhook(id, { status }), onSuccess: refresh });
  const rotate = useMutation({ mutationFn: () => api.rotateWebhookSecret(id), onSuccess: (made) => onSecret(made.secret) });
  const remove = useMutation({
    mutationFn: () => api.deleteWebhook(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['webhooks'] });
      onClose();
    },
  });
  if (error) return <Notice tone="error">{error.message}</Notice>;
  if (!webhook) return <Loading />;
  const failed = update.error ?? rotate.error ?? remove.error;
  const active = webhook.status === 'active';

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <p className="font-mono break-all">{webhook.url}</p>
        <div className="flex flex-wrap gap-2">
          <StatusBadge status={webhook.status} />
          {webhook.events.map((event) => (
            <Badge key={event} variant="secondary">
              {labelOf(event)}
            </Badge>
          ))}
        </div>
      </div>
      <section>
        <h3 className="mb-2 font-semibold">Recent deliveries</h3>
        {webhook.recent_deliveries.length === 0 ? (
          <EmptyState inside className="border" icon={Send} title="Nothing sent yet" text="Deliveries are listed here when one of these events happens." />
        ) : (
          <ul className="divide-y rounded-lg border">
            {webhook.recent_deliveries.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
                <span className="flex items-center gap-2">
                  <StatusBadge status={d.status} /> {labelOf(d.event_type)}
                </span>
                <span className="text-muted-foreground">
                  {d.response_code && `Answered ${d.response_code}, `}
                  {d.attempts} {d.attempts === 1 ? 'try' : 'tries'}, {dateTime(d.created_at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {failed && <Notice tone="error">{failed.message}</Notice>}
      <div className="flex flex-wrap gap-2 border-t pt-5">
        <Button type="button" variant="outline" disabled={update.isPending} onClick={() => update.mutate(active ? 'disabled' : 'active')}>
          {active ? 'Turn off' : 'Turn on'}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={rotate.isPending}
          onClick={async () => {
            const text = 'The one in use stops working at once.';
            if (await ask({ title: 'Make a new secret?', text, action: 'Make new secret' })) rotate.mutate();
          }}
        >
          New secret
        </Button>
        <Button
          type="button"
          variant="destructive"
          disabled={remove.isPending}
          onClick={async () => {
            if (await ask({ title: 'Delete this webhook?', text: 'This cannot be undone.', action: 'Delete', danger: true })) remove.mutate();
          }}
        >
          Delete
        </Button>
      </div>
    </div>
  );
}
