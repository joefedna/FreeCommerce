'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Truck, X } from 'lucide-react';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, type PurchaseOrder, type PurchaseOrderRow } from '@/lib/admin/api';
import { toPaise, toRupees } from '@/lib/admin/product-form';
import { date, money } from '@/lib/format';
import { ask } from './ask';
import { DataTable } from './data-table';
import { Panel } from './panel';
import { Loading, Notice, PageButton, PageHeader, SelectField, StatusBadge, TextArea, TextField } from './ui';

const state = (o: { status: string }, arrived: boolean) => (o.status === 'ordered' && arrived ? 'partly received' : o.status);

export function PurchaseOrders() {
  const [open, setOpen] = useState<string | null>(null);
  const { data, error } = useQuery({ queryKey: ['purchase-orders'], queryFn: api.getPurchaseOrders });
  const current = data?.items.find((o) => o.id === open);
  return (
    <div>
      <PageHeader title="Supplier orders">
        <Button type="button" onClick={() => setOpen('new')}>
          <Plus /> New order
        </Button>
      </PageHeader>
      {error && <Notice tone="error">{error.message}</Notice>}
      {!data ? (
        !error && <Loading />
      ) : data.items.length === 0 ? (
        <EmptyState icon={Truck} title="No supplier orders yet" text="What you order shows as on its way in your inventory, and is added to the stock when it arrives.">
          <Button type="button" onClick={() => setOpen('new')}>
            <Plus /> New order
          </Button>
          <PageButton to="inventory">Go to inventory</PageButton>
        </EmptyState>
      ) : (
        <DataTable<PurchaseOrderRow>
          rows={data.items}
          id={(o) => o.id}
          onOpen={(o) => setOpen(o.id)}
          columns={[
            { label: 'Number', cell: (o) => o.number },
            { label: 'Supplier', sort: (o) => o.supplier, cell: (o) => o.supplier || '-' },
            { label: 'Status', phone: 'top', cell: (o) => <StatusBadge status={state(o, o.received + o.rejected > 0)} /> },
            { label: 'Arrived', end: true, sort: (o) => o.received, cell: (o) => `${o.received} of ${o.units}` },
            { label: 'Expected', sort: (o) => o.expected_at ?? '', cell: (o) => (o.expected_at ? date(o.expected_at) : '-') },
            { label: 'Total', end: true, sort: (o) => o.total_cents, cell: (o) => money(o.total_cents) },
          ]}
        />
      )}
      <Panel open={open !== null} onClose={() => setOpen(null)} title={current?.number ?? 'New supplier order'} size="lg">
        {open === 'new' ? <Editor key="new" order={null} onOpen={setOpen} /> : open && <Order key={open} id={open} onOpen={setOpen} />}
      </Panel>
    </div>
  );
}

function Order({ id, onOpen }: { id: string; onOpen: (id: string | null) => void }) {
  const { data, error } = useQuery({ queryKey: ['purchase-orders', id], queryFn: () => api.getPurchaseOrder(id) });
  if (error) return <Notice tone="error">{error.message}</Notice>;
  if (!data) return <Loading />;
  const started = data.items.some((i) => i.received || i.rejected);
  return (
    <div className="space-y-6">
      {data.status === 'ordered' && <Receive key={data.items.map((i) => i.received + i.rejected).join()} order={data} />}
      {data.status === 'draft' || (data.status === 'ordered' && !started) ? (
        <Editor key={data.status} order={data} onOpen={onOpen} />
      ) : (
        <Summary order={data} />
      )}
    </div>
  );
}

const useRefresh = () => {
  const client = useQueryClient();
  return () => {
    for (const key of ['purchase-orders', 'inventory', 'products', 'stock-history', 'locations']) client.invalidateQueries({ queryKey: [key] });
  };
};

type Line = { variant_id: string; title: string; sku: string | null; qty: string; cost: string };

function Editor({ order, onOpen }: { order: PurchaseOrder | null; onOpen: (id: string | null) => void }) {
  const refresh = useRefresh();
  const locations = useQuery({ queryKey: ['locations'], queryFn: api.getLocations }).data?.items ?? [];
  const suppliers = useQuery({ queryKey: ['purchase-orders'], queryFn: api.getPurchaseOrders }).data?.items ?? [];
  const [form, setForm] = useState({
    supplier: order?.supplier ?? '',
    reference: order?.reference ?? '',
    note: order?.note ?? '',
    location: order?.location ? (order.location_id ?? '') : '',
    expected: order?.expected_at ?? '',
  });
  const [lines, setLines] = useState<Line[]>(
    () => order?.items.map((i) => ({ variant_id: i.variant_id, title: i.title, sku: i.sku, qty: String(i.qty), cost: i.cost_cents ? toRupees(i.cost_cents) : '' })) ?? []
  );
  const set = (changes: Partial<typeof form>) => {
    save.reset();
    setForm((f) => ({ ...f, ...changes }));
  };
  const setLine = (id: string, changes: Partial<Line>) => {
    save.reset();
    setLines((all) => all.map((l) => (l.variant_id === id ? { ...l, ...changes } : l)));
  };
  const total = lines.reduce((sum, l) => sum + (Number(l.qty) || 0) * (toPaise(l.cost) ?? 0), 0);

  const save = useMutation({
    mutationFn: async (then: 'keep' | 'order') => {
      const saved = await api.savePurchaseOrder(order?.id ?? null, {
        supplier: form.supplier,
        reference: form.reference,
        note: form.note,
        location_id: form.location || null,
        expected_at: form.expected || null,
        items: lines.map((l) => ({ variant_id: l.variant_id, qty: Number(l.qty), cost_cents: toPaise(l.cost) ?? 0 })),
      });
      return then === 'order' ? api.movePurchaseOrder(saved.id, 'order') : saved;
    },
    onSuccess: (saved) => {
      refresh();
      onOpen(saved.id);
    },
    // The draft can be saved even when ordering it failed.
    onError: refresh,
  });
  const remove = useMutation({
    mutationFn: () => api.deletePurchaseOrder(order!.id),
    onSuccess: () => {
      onOpen(null);
      refresh();
    },
  });
  const failed = save.error ?? remove.error;

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate((e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'order' ? 'order' : 'keep');
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Supplier" list="suppliers" maxLength={120} value={form.supplier} onChange={(e) => set({ supplier: e.target.value })} />
        <datalist id="suppliers">
          {[...new Set(suppliers.map((o) => o.supplier).filter(Boolean))].map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        <TextField label="Their order number (optional)" maxLength={120} value={form.reference} onChange={(e) => set({ reference: e.target.value })} />
        <TextField label="Expected on (optional)" type="date" value={form.expected} onChange={(e) => set({ expected: e.target.value })} />
        {locations.length > 0 && (
          <SelectField label="Arrives at" value={form.location} onChange={(e) => set({ location: e.target.value })}>
            <option value="">Main location</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </SelectField>
        )}
      </div>
      <Pick
        onAdd={(line) => {
          save.reset();
          setLines((all) => (all.some((l) => l.variant_id === line.variant_id) ? all : [...all, line]));
        }}
      />
      {lines.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {lines.map((l) => (
            <li key={l.variant_id} className="flex flex-wrap items-end gap-3 p-3">
              <span className="min-w-0 basis-full self-center break-words sm:flex-1 sm:basis-0">
                {l.title}
                {l.sku && <span className="block text-xs text-muted-foreground">{l.sku}</span>}
              </span>
              <div className="w-24">
                <TextField label="How many" type="number" required min={1} step={1} value={l.qty} onChange={(e) => setLine(l.variant_id, { qty: e.target.value })} />
              </div>
              <div className="w-28">
                <TextField label="Cost each in ₹" type="number" min={0} step="any" placeholder="0" value={l.cost} onChange={(e) => setLine(l.variant_id, { cost: e.target.value })} />
              </div>
              <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${l.title}`} onClick={() => setLines((all) => all.filter((x) => x !== l))}>
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {total > 0 && <p className="text-right font-medium">Total {money(total)}</p>}
      <TextArea label="Note (optional)" rows={2} maxLength={2000} value={form.note} onChange={(e) => set({ note: e.target.value })} />
      {failed && <Notice tone="error">{failed.message}</Notice>}
      {save.isSuccess && <Notice tone="success">Saved.</Notice>}
      <div className="flex flex-wrap justify-end gap-2">
        {order && (
          <Button
            type="button"
            variant="destructive"
            className="mr-auto"
            onClick={async () => {
              if (await ask({ title: `Delete ${order.number}?`, text: 'This cannot be undone.', action: 'Delete', danger: true })) remove.mutate();
            }}
          >
            Delete
          </Button>
        )}
        <Button type="submit" value="keep" variant="outline" disabled={save.isPending}>
          {order?.status === 'ordered' ? 'Save changes' : 'Save draft'}
        </Button>
        {order?.status !== 'ordered' && (
          <Button type="submit" value="order" disabled={save.isPending || !lines.length}>
            Mark as ordered
          </Button>
        )}
      </div>
    </form>
  );
}

function Pick({ onAdd }: { onAdd: (line: Line) => void }) {
  const [q, setQ] = useState('');
  const words = q.trim();
  const { data, isFetching } = useQuery({
    queryKey: ['products', 'pick-any', words],
    queryFn: () => api.getProducts({ q: words, limit: 10 }),
    enabled: words.length > 1,
  });
  const found = (data?.items ?? []).filter((p) => p.kind === 'physical');
  return (
    <div>
      <TextField label="Add products" type="search" placeholder="Search by name, SKU or barcode" value={q} onChange={(e) => setQ(e.target.value)} />
      {words.length > 1 && (
        <ul className="mt-1 max-h-60 overflow-y-auto rounded-md border">
          {found.flatMap((p) =>
            p.variants.map((v) => {
              const title = p.variants.length > 1 ? `${p.title}, ${v.title}` : p.title;
              return (
                <li key={v.id}>
                  <button
                    type="button"
                    className="flex w-full justify-between gap-3 px-3 py-2.5 text-left hover:bg-muted"
                    onClick={() => {
                      onAdd({ variant_id: v.id, title, sku: v.sku, qty: '1', cost: toRupees(v.cost_cents) });
                      setQ('');
                    }}
                  >
                    <span className="min-w-0 break-words">{title}</span>
                    <span className="shrink-0 text-muted-foreground">{v.available} left</span>
                  </button>
                </li>
              );
            })
          )}
          {!isFetching && found.length === 0 && <li className="px-3 py-2">No products match.</li>}
        </ul>
      )}
    </div>
  );
}

function Receive({ order }: { order: PurchaseOrder }) {
  const refresh = useRefresh();
  const waiting = order.items.filter((i) => i.received + i.rejected < i.qty);
  const [counts, setCounts] = useState<Record<string, { accept: string; reject: string }>>({});
  const of = (id: string) => counts[id] ?? { accept: '', reject: '' };
  const set = (id: string, changes: Partial<{ accept: string; reject: string }>) => setCounts((c) => ({ ...c, [id]: { ...of(id), ...changes } }));
  const receive = useMutation({
    mutationFn: () =>
      api.receivePurchaseOrder(
        order.id,
        waiting.map((i) => ({ id: i.id, accept: Number(of(i.id).accept) || 0, reject: Number(of(i.id).reject) || 0 })).filter((i) => i.accept || i.reject)
      ),
    onSuccess: refresh,
  });
  const close = useMutation({ mutationFn: () => api.movePurchaseOrder(order.id, 'close'), onSuccess: refresh });
  const failed = receive.error ?? close.error;
  const entered = waiting.some((i) => Number(of(i.id).accept) || Number(of(i.id).reject));
  return (
    <form
      className="space-y-4 rounded-lg border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        receive.mutate();
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">What arrived</h3>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setCounts(Object.fromEntries(waiting.map((i) => [i.id, { accept: String(i.qty - i.received - i.rejected), reject: '' }])))}
        >
          All of it
        </Button>
      </div>
      <ul className="divide-y">
        {waiting.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-3 py-3">
            <span className="min-w-0 basis-full break-words sm:flex-1 sm:basis-0">
              {i.title}
              <span className="block text-xs text-muted-foreground">Waiting for {i.qty - i.received - i.rejected}</span>
            </span>
            <label className="flex items-center gap-2">
              Good <Input type="number" min={0} step={1} className="w-20" placeholder="0" aria-label={`Good ones of ${i.title}`} value={of(i.id).accept} onChange={(e) => set(i.id, { accept: e.target.value })} />
            </label>
            <label className="flex items-center gap-2">
              Sent back <Input type="number" min={0} step={1} className="w-20" placeholder="0" aria-label={`Sent back of ${i.title}`} value={of(i.id).reject} onChange={(e) => set(i.id, { reject: e.target.value })} />
            </label>
          </li>
        ))}
      </ul>
      {failed && <Notice tone="error">{failed.message}</Notice>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          className="mr-auto"
          onClick={async () => {
            if (await ask({ title: 'Stop waiting for the rest?', text: 'It will no longer count as on its way.', action: 'Stop waiting' })) close.mutate();
          }}
        >
          The rest will not come
        </Button>
        <Button type="submit" disabled={receive.isPending || !entered}>
          {receive.isPending ? 'Saving...' : 'Add to stock'}
        </Button>
      </div>
    </form>
  );
}

function Summary({ order }: { order: PurchaseOrder }) {
  const facts = [
    ['Supplier', order.supplier],
    ['Their order number', order.reference],
    ['Arrives at', order.location ?? 'Main location'],
    ['Expected on', order.expected_at && date(order.expected_at)],
    ['Total', money(order.total_cents)],
    ['Note', order.note],
  ].filter(([, value]) => value);
  return (
    <div className="space-y-5">
      <StatusBadge status={state(order, true)} />
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
        {facts.map(([name, value]) => (
          <div key={name} className="contents">
            <dt className="text-muted-foreground">{name}</dt>
            <dd className="break-words whitespace-pre-line">{value}</dd>
          </div>
        ))}
      </dl>
      <ul className="divide-y rounded-lg border">
        {order.items.map((i) => (
          <li key={i.id} className="flex justify-between gap-4 p-3">
            <span className="min-w-0 break-words">
              {i.title}
              {i.sku && <span className="block text-xs text-muted-foreground">{i.sku}</span>}
            </span>
            <span className="shrink-0 text-right">
              {i.received} of {i.qty} arrived
              {i.rejected > 0 && <span className="block text-xs text-muted-foreground">{i.rejected} sent back</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
