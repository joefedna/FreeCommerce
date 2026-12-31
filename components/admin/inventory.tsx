'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Boxes, History as HistoryIcon, ImageIcon, RefreshCw } from 'lucide-react';
import { useState, type Dispatch, type SetStateAction } from 'react';
import { Link } from '@/components/link';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, type InventoryItem, type StockChange } from '@/lib/admin/api';
import { dateTime } from '@/lib/format';
import { DataTable } from './data-table';
import { Locations } from './locations';
import { Panel } from './panel';
import { Filter, Loading, NoMatch, Notice, PageButton, PageHeader, SearchField, SelectField, TextField, Toolbar, usePageTabs } from './ui';

const REASONS = { restock: 'New stock', correction: 'Correction', damaged: 'Damaged', return: 'Return' };
const LOW = 5;
const SHOWN = 100;

const isOut = (i: InventoryItem) => i.available <= 0 && !i.sell_when_empty;
const isLow = (i: InventoryItem) => i.tracked && i.available > 0 && i.available <= LOW;
const nameOf = (i: InventoryItem) => [i.product_title, i.variant_title !== 'Default' && i.variant_title].filter(Boolean).join(', ') || i.sku;
const at = (i: InventoryItem, place: string) => i.locations.find((l) => (l.id ?? '') === place)?.on_hand ?? 0;

const Available = ({ item }: { item: InventoryItem }) =>
  item.tracked ? (
    <span className={isOut(item) ? 'text-destructive' : isLow(item) ? 'text-warning' : undefined}>
      {item.available}
      {isOut(item) ? ', sold out' : isLow(item) ? ', low' : ''}
    </span>
  ) : (
    <span className="text-muted-foreground">Not counted</span>
  );

/** What each filter says when nothing fits it. */
const EMPTY: Record<string, [title: string, text: string]> = {
  low: ['Nothing is running low', `Items with ${LOW} or fewer left are listed here.`],
  out: ['Nothing is sold out', 'Items that have run out are listed here.'],
  incoming: ['Nothing is on its way', 'What you order from a supplier is listed here until it arrives.'],
  unavailable: ['Nothing is set aside', 'Items that you keep off sale, such as damaged ones, are listed here.'],
};

export function Inventory() {
  const [show, tabs] = usePageTabs('inventory', 'Inventory', { '': 'Stock', locations: 'Locations' });
  // Kept here, so that a look at the locations does not lose what was typed.
  const [place, setPlace] = useState('');
  /** New counts that were typed and not saved yet, for the place that is shown. */
  const [typed, setTyped] = useState<Typed>({});
  return (
    <div className="space-y-5">
      {tabs}
      {show ? <Locations /> : <Counts place={place} setPlace={setPlace} typed={typed} setTyped={setTyped} />}
    </div>
  );
}

type Typed = Record<string, string>;

function Counts({ place, setPlace, typed, setTyped }: { place: string; setPlace: (place: string) => void; typed: Typed; setTyped: Dispatch<SetStateAction<Typed>> }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [show, setShow] = useState('');
  const [limit, setLimit] = useState(SHOWN);
  const [open, setOpen] = useState<string | null>(null);
  const { data, error, isFetching } = useQuery({ queryKey: ['inventory'], queryFn: () => api.getInventory() });

  const items = data?.items ?? [];
  const places = items[0]?.locations ?? [];
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const found = items.filter((i) => {
    const text = `${nameOf(i)} ${i.sku} ${i.barcode ?? ''}`.toLowerCase();
    return (
      words.every((w) => text.includes(w)) &&
      (show === 'low' ? isLow(i) || isOut(i) : show === 'out' ? isOut(i) : show === 'incoming' ? i.incoming > 0 : show === 'unavailable' ? i.unavailable > 0 : true)
    );
  });
  const selected = items.find((i) => i.sku === open);
  const changes = items
    .filter((i) => typed[i.sku]?.trim())
    .map((i) => ({ sku: i.sku, location_id: place || null, delta: Number(typed[i.sku]) - at(i, place) }))
    .filter((c) => c.delta);
  const save = useMutation({
    mutationFn: async () => {
      if (changes.some((c) => !Number.isInteger(c.delta)) || Object.values(typed).some((n) => Number(n) < 0)) throw new Error('Use whole numbers from 0.');
      if (changes.length > 500) throw new Error('Save at most 500 changes at a time.');
      return api.bulkInventory({ changes });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['inventory'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      setTyped({});
    },
  });

  return (
    <div>
      <PageHeader title="Inventory">
        <Button asChild variant="outline">
          <Link href="/admin/purchase-orders">Order from suppliers</Link>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="Refresh"
          disabled={isFetching}
          onClick={() => queryClient.invalidateQueries({ queryKey: ['inventory'] })}
        >
          <RefreshCw className={isFetching ? 'animate-spin' : ''} />
        </Button>
      </PageHeader>
      <Toolbar>
        <SearchField label="Search stock" placeholder="Product, SKU or barcode" value={search} onChange={(e) => setSearch(e.target.value)} />
        {places.length > 1 && (
          <Filter label="Location" value={place} disabled={changes.length > 0} onChange={(e) => {
            setTyped({});
            setPlace(e.target.value);
          }}>
            {places.map((l) => (
              <option key={l.id} value={l.id ?? ''}>
                {l.name}
              </option>
            ))}
          </Filter>
        )}
        <Filter label="Show" value={show} onChange={(e) => setShow(e.target.value)}>
          <option value="">Everything</option>
          <option value="low">{LOW} or fewer left</option>
          <option value="out">Sold out</option>
          <option value="incoming">On its way</option>
          <option value="unavailable">Set aside</option>
        </Filter>
      </Toolbar>
      {error && <Notice tone="error">{error.message}</Notice>}
      {!data ? (
        !error && <Loading />
      ) : found.length === 0 ? (
        !items.length ? (
          <EmptyState icon={Boxes} title="No stock yet" text="Every product you add is listed here with how many you have.">
            <PageButton to="products/new" variant="default">
              Add product
            </PageButton>
          </EmptyState>
        ) : words.length || !show ? (
          <NoMatch
            what="items"
            onClear={() => {
              setSearch('');
              setShow('');
            }}
          />
        ) : (
          <EmptyState icon={Boxes} title={EMPTY[show][0]} text={EMPTY[show][1]}>
            {show === 'incoming' && (
              <PageButton to="purchase-orders" variant="default">
                Order from suppliers
              </PageButton>
            )}
            <Button type="button" variant="outline" onClick={() => setShow('')}>
              See all stock
            </Button>
          </EmptyState>
        )
      ) : (
        <>
          <DataTable
            rows={found}
            limit={limit}
            id={(i) => i.sku}
            onOpen={(i) => setOpen(i.sku)}
            columns={[
              {
                label: 'Product',
                sort: nameOf,
                cell: (i) => (
                  <span className="flex items-center gap-3">
                    {i.image_url ? (
                      <img src={i.image_url} alt="" className="size-10 shrink-0 rounded object-cover" />
                    ) : (
                      <span className="flex size-10 shrink-0 items-center justify-center rounded border">
                        <ImageIcon className="size-4 text-muted-foreground" />
                      </span>
                    )}
                    <span className="min-w-0">
                      {nameOf(i)}
                      <span className="block text-xs font-normal break-all text-muted-foreground">
                        {i.sku}
                        {i.tracked && i.sell_when_empty && ', sells when out of stock'}
                      </span>
                    </span>
                  </span>
                ),
              },
              { label: 'Set aside', end: true, phone: 'hide', sort: (i) => i.unavailable, cell: (i) => i.unavailable || '-' },
              { label: 'Reserved', end: true, sort: (i) => i.reserved, cell: (i) => i.reserved || '-' },
              { label: 'On its way', end: true, phone: 'hide', sort: (i) => i.incoming, cell: (i) => i.incoming || '-' },
              { label: 'Available', end: true, phone: 'top', sort: (i) => i.available, cell: (i) => <Available item={i} /> },
              {
                label: places.length > 1 ? `At ${places.find((l) => (l.id ?? '') === place)?.name ?? 'this location'}` : 'In stock',
                end: true,
                cell: (i) =>
                  i.tracked ? (
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      step={1}
                      aria-label={`Stock of ${nameOf(i)}`}
                      className="relative z-10 ml-auto w-24 text-right"
                      value={typed[i.sku] ?? String(at(i, place))}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => {
                        save.reset();
                        setTyped((t) => ({ ...t, [i.sku]: e.target.value }));
                      }}
                    />
                  ) : (
                    '-'
                  ),
              },
            ]}
          />
          {found.length > limit && (
            <Button type="button" variant="outline" className="mt-4" onClick={() => setLimit(limit + SHOWN)}>
              Show more of {found.length}
            </Button>
          )}
        </>
      )}
      {(changes.length > 0 || save.error) && (
        <div className="sticky bottom-0 z-10 -mx-4 mt-6 border-t bg-background px-4 py-3 text-sm sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
          {save.error && <Notice tone="error">{save.error.message}</Notice>}
          <div className="flex flex-wrap items-center justify-end gap-3">
            <span role="status" className="mr-auto text-muted-foreground">
              {changes.length} {changes.length === 1 ? 'count' : 'counts'} not saved yet
            </span>
            <Button type="button" variant="outline" onClick={() => {
              save.reset();
              setTyped({});
            }}>
              Discard
            </Button>
            <Button type="button" disabled={save.isPending || !changes.length} onClick={() => save.mutate()}>
              {save.isPending ? 'Saving...' : 'Save'}
            </Button>
          </div>
        </div>
      )}
      <Panel open={!!selected} onClose={() => setOpen(null)} title={selected ? nameOf(selected) : ''} size="lg">
        {selected && <Stock key={selected.sku} item={selected} />}
      </Panel>
    </div>
  );
}

const Places = ({ item }: { item: InventoryItem }) =>
  item.locations.map((l) => (
    <option key={l.id} value={l.id ?? ''}>
      {l.name} ({l.on_hand})
    </option>
  ));

const useRefresh = () => {
  const queryClient = useQueryClient();
  return () => {
    for (const key of ['inventory', 'products', 'locations', 'stock-history']) queryClient.invalidateQueries({ queryKey: [key] });
  };
};

function Stock({ item }: { item: InventoryItem }) {
  const NUMBERS = { on_hand: 'In the building', unavailable: 'Set aside', reserved: 'Reserved', available: 'Available', incoming: 'On its way' } as const;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-mono break-all text-muted-foreground">{item.sku}</p>
        {item.product_id && (
          <Link href={`/admin/products/${item.product_id}`} className="underline underline-offset-4">
            Open the product
          </Link>
        )}
      </div>
      {item.tracked ? (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {(Object.keys(NUMBERS) as (keyof typeof NUMBERS)[]).map((key) => (
              <div key={key} className="rounded-lg border p-3">
                <dt className="text-xs text-muted-foreground">{NUMBERS[key]}</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums">{item[key]}</dd>
              </div>
            ))}
          </dl>
          <Change item={item} />
          <SetAside item={item} />
          {item.locations.length > 1 && <Transfer item={item} />}
        </>
      ) : (
        <p>The stock of this is not counted. You can change that on the page of the product.</p>
      )}
      <History sku={item.sku} />
    </div>
  );
}

function Change({ item }: { item: InventoryItem }) {
  const refresh = useRefresh();
  const [form, setForm] = useState({ delta: '', reason: 'restock', place: '', note: '' });
  const adjust = useMutation({
    mutationFn: () =>
      api.adjustInventory(item.sku, { delta: Number(form.delta), reason: form.reason, location_id: form.place || null, note: form.note }),
    onSuccess: () => {
      refresh();
      setForm({ ...form, delta: '', note: '' });
    },
  });
  const change = Number(form.delta) || 0;
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        adjust.mutate();
      }}
    >
      <h3 className="font-semibold">Change the stock</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Add or take away"
          type="number"
          required
          step={1}
          placeholder="50, or -10"
          hint={change ? `Makes it ${item.available + change} available.` : 'A minus takes away.'}
          value={form.delta}
          onChange={(e) => setForm({ ...form, delta: e.target.value })}
        />
        <SelectField label="Reason" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })}>
          {Object.entries(REASONS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
        {item.locations.length > 1 && (
          <SelectField label="At" value={form.place} onChange={(e) => setForm({ ...form, place: e.target.value })}>
            <Places item={item} />
          </SelectField>
        )}
        <TextField label="Note (optional)" maxLength={200} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
      </div>
      {adjust.error && <Notice tone="error">{adjust.error.message}</Notice>}
      {adjust.isSuccess && !form.delta && <Notice tone="success">Stock changed.</Notice>}
      <Button type="submit" disabled={adjust.isPending || !change}>
        {adjust.isPending ? 'Saving...' : 'Change stock'}
      </Button>
    </form>
  );
}

function SetAside({ item }: { item: InventoryItem }) {
  const refresh = useRefresh();
  const [form, setForm] = useState({ action: 'hold' as 'hold' | 'release' | 'discard', qty: '', place: '', note: '' });
  const action = item.unavailable ? form.action : 'hold';
  const save = useMutation({
    mutationFn: () => api.setAside(item.sku, { action, qty: Number(form.qty), location_id: form.place || null, note: form.note }),
    onSuccess: () => {
      refresh();
      setForm({ ...form, qty: '', note: '' });
    },
  });
  return (
    <form
      className="space-y-4 border-t pt-5"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div>
        <h3 className="font-semibold">Set aside</h3>
        <p className="text-muted-foreground">For items that are damaged, being checked or kept back. They are not sold.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {item.unavailable > 0 && (
          <SelectField label="What to do" value={action} onChange={(e) => setForm({ ...form, action: e.target.value as typeof form.action })}>
            <option value="hold">Set more aside</option>
            <option value="release">Put back on sale</option>
            <option value="discard">Throw away</option>
          </SelectField>
        )}
        <TextField
          label="How many"
          type="number"
          required
          min={1}
          max={action === 'hold' ? undefined : item.unavailable}
          step={1}
          value={form.qty}
          onChange={(e) => setForm({ ...form, qty: e.target.value })}
        />
        {item.locations.length > 1 && action !== 'discard' && (
          <SelectField label={action === 'hold' ? 'From' : 'To'} value={form.place} onChange={(e) => setForm({ ...form, place: e.target.value })}>
            <Places item={item} />
          </SelectField>
        )}
        <TextField label="Note (optional)" maxLength={200} placeholder="Torn packaging" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
      </div>
      {save.error && <Notice tone="error">{save.error.message}</Notice>}
      {save.isSuccess && !form.qty && <Notice tone="success">Saved.</Notice>}
      <Button type="submit" variant="outline" disabled={save.isPending}>
        {{ hold: 'Set aside', release: 'Put back on sale', discard: 'Throw away' }[action]}
      </Button>
    </form>
  );
}

function Transfer({ item }: { item: InventoryItem }) {
  const refresh = useRefresh();
  const [form, setForm] = useState({ from: '', to: item.locations[1].id ?? '', qty: '' });
  const move = useMutation({
    mutationFn: () => api.transferStock(item.sku, { from: form.from || null, to: form.to || null, qty: Number(form.qty) }),
    onSuccess: () => {
      setForm((f) => ({ ...f, qty: '' }));
      refresh();
    },
  });
  return (
    <form
      className="space-y-4 border-t pt-5"
      onSubmit={(e) => {
        e.preventDefault();
        move.mutate();
      }}
    >
      <h3 className="font-semibold">Move between locations</h3>
      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField label="From" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })}>
          <Places item={item} />
        </SelectField>
        <SelectField label="To" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })}>
          <Places item={item} />
        </SelectField>
        <TextField
          label="How many"
          type="number"
          required
          min={1}
          step={1}
          value={form.qty}
          onChange={(e) => setForm({ ...form, qty: e.target.value })}
        />
      </div>
      {move.error && <Notice tone="error">{move.error.message}</Notice>}
      {move.isSuccess && !form.qty && <Notice tone="success">Moved.</Notice>}
      <Button type="submit" variant="outline" disabled={move.isPending || form.from === form.to}>
        Move
      </Button>
    </form>
  );
}

const WHAT: Record<string, string> = {
  hold: 'Set aside', release: 'Put back on sale', discard: 'Thrown away', move: 'Moved', purchase_order: 'Arrived from a supplier',
  restock: 'New stock', correction: 'Correction', damaged: 'Damaged', return: 'Returned', sale: 'Sold',
};

function History({ sku }: { sku: string }) {
  const { data, error } = useQuery({ queryKey: ['stock-history', sku], queryFn: () => api.getStockHistory(sku) });
  const about = (c: StockChange) => [c.location, c.note, c.actor].filter(Boolean).join(', ');
  return (
    <section className="border-t pt-5">
      <h3 className="mb-3 font-semibold">History</h3>
      {error && <Notice tone="error">{error.message}</Notice>}
      {!data ? (
        !error && <Loading />
      ) : data.items.length === 0 ? (
        <EmptyState inside icon={HistoryIcon} title="No changes yet" text="Sales, new stock and corrections are listed here." />
      ) : (
        <ul className="divide-y">
          {data.items.map((c) => (
            <li key={c.id} className="flex items-baseline gap-4 py-2.5">
              <span className="w-12 shrink-0 text-right font-medium tabular-nums">{c.delta > 0 ? `+${c.delta}` : c.delta}</span>
              <span className="min-w-0 flex-1 break-words">
                {WHAT[c.detail ?? c.reason] ?? c.reason}
                {about(c) && <span className="block text-xs text-muted-foreground">{about(c)}</span>}
              </span>
              <time dateTime={c.created_at} className="shrink-0 text-xs text-muted-foreground">
                {dateTime(c.created_at)}
              </time>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
