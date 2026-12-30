'use client';

import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { api, type ManualOrder } from '@/lib/admin/api';
import { INDIAN_STATES } from '@/src/lib/india';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { money } from '@/lib/format';
import { Notice, SelectField, TextArea, TextField, toPaise } from './ui';

type Line = { sku: string; title: string; price: number; qty: number };

export function NewOrder({
  onDone,
}: {
  onDone: (result: Awaited<ReturnType<typeof api.createOrder>>) => void;
}) {
  const [lines, setLines] = useState<Line[]>([]);
  const [form, setForm] = useState({
    inStore: true,
    payment: 'cash' as ManualOrder['payment'],
    location: 'auto',
    name: '', phone: '', email: '', gstin: '', company: '',
    line1: '', line2: '', city: '', state: '', postal_code: '',
    discount: '', shipping: '', note: '',
  });
  const set = (changes: Partial<typeof form>) => setForm((f) => ({ ...f, ...changes }));
  const field = (key: keyof typeof form) => ({
    value: form[key] as string,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => set({ [key]: e.target.value }),
  });
  const locations = useQuery({ queryKey: ['locations'], queryFn: api.getLocations }).data?.items ?? [];

  const isLink = form.payment === 'link';
  const total =
    lines.reduce((sum, l) => sum + l.price * l.qty, 0) -
    (toPaise(form.discount) ?? 0) +
    (form.inStore ? 0 : (toPaise(form.shipping) ?? 0));

  const save = useMutation({
    mutationFn: () =>
      api.createOrder({
        items: lines.map(({ sku, qty }) => ({ sku, qty })),
        customer: {
          name: form.name,
          phone: form.phone,
          email: form.email,
          gstin: form.gstin,
          company: form.company,
          address:
            !form.inStore && form.line1
              ? { line1: form.line1, line2: form.line2, city: form.city, state: form.state, postal_code: form.postal_code }
              : null,
        },
        discount_cents: toPaise(form.discount) ?? 0,
        shipping_cents: form.inStore ? 0 : (toPaise(form.shipping) ?? 0),
        payment: form.payment,
        in_store: form.inStore,
        ...(form.location !== 'auto' && { location_id: form.location || null }),
        note: form.note,
      }),
    onSuccess: onDone,
  });

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <ProductSearch
        onAdd={(line) =>
          setLines((all) =>
            all.some((l) => l.sku === line.sku)
              ? all.map((l) => (l.sku === line.sku ? { ...l, qty: l.qty + 1 } : l))
              : [...all, line]
          )
        }
      />
      {lines.length > 0 && (
        <ul className="space-y-2">
          {lines.map((l) => (
            <li key={l.sku} className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="basis-full sm:flex-1 sm:basis-0">{l.title}</span>
              <Input
                type="number"
                aria-label={`Quantity of ${l.title}`}
                min={1}
                max={1000}
                value={l.qty}
                onChange={(e) =>
                  setLines((all) => all.map((x) => (x.sku === l.sku ? { ...x, qty: Math.max(1, Math.floor(Number(e.target.value)) || 1) } : x)))
                }
                className="w-20"
              />
              <span className="ml-auto w-24 text-right tabular-nums">{money(l.price * l.qty)}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove ${l.title}`}
                onClick={() => setLines((all) => all.filter((x) => x.sku !== l.sku))}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <div className="grid sm:grid-cols-2 gap-4">
        <SelectField
          label="Sale"
          value={form.inStore ? 'store' : 'later'}
          onChange={(e) => {
            const inStore = e.target.value === 'store';
            set({ inStore, payment: inStore ? 'cash' : 'link' });
          }}
        >
          <option value="store">In the shop, taken now</option>
          <option value="later">By phone or message</option>
        </SelectField>
        <SelectField label="Payment" {...field('payment')}>
          {!form.inStore && <option value="link">Send a payment link</option>}
          <option value="cash">Paid in cash</option>
          <option value="upi">Paid by UPI</option>
          <option value="card">Paid by card</option>
          <option value="bank">Paid by bank transfer</option>
          {!form.inStore && <option value="unpaid">Not paid yet</option>}
        </SelectField>
        {locations.length > 0 && !isLink && (
          <SelectField label="Take stock from" {...field('location')}>
            <option value="auto">Wherever there is enough</option>
            <option value="">Main location</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </SelectField>
        )}
      </div>

      {isLink ? (
        <p className="text-muted-foreground">The customer enters their own details and address when they pay.</p>
      ) : (
        <div className="grid sm:grid-cols-2 gap-4">
          <TextField label={form.inStore ? 'Customer name (optional)' : 'Customer name'} required={!form.inStore} maxLength={100} {...field('name')} />
          <TextField label="Mobile number (optional)" type="tel" {...field('phone')} />
          <TextField label="Email (optional)" type="email" hint="Gets the order confirmation." {...field('email')} />
          <TextField label="GSTIN (optional)" maxLength={15} hint="For a business invoice." {...field('gstin')} />
          {form.gstin && <TextField label="Business name" maxLength={120} {...field('company')} />}
        </div>
      )}
      {!form.inStore && !isLink && (
        <fieldset className="grid sm:grid-cols-2 gap-4">
          <legend className="font-medium mb-2">Delivery address (leave empty if nothing is sent)</legend>
          <TextField label="Address" maxLength={200} {...field('line1')} />
          <TextField label="Area or landmark (optional)" maxLength={200} {...field('line2')} />
          <TextField label="City" required={!!form.line1} {...field('city')} />
          <SelectField label="State" required={!!form.line1} {...field('state')}>
            <option value="">Choose a state</option>
            {INDIAN_STATES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </SelectField>
          <TextField label="PIN code" inputMode="numeric" pattern="[1-9]\d{5}" title="6 digits" required={!!form.line1} {...field('postal_code')} />
        </fieldset>
      )}
      <div className="grid sm:grid-cols-2 gap-4">
        <TextField label="Discount in ₹" type="number" min={0} step={0.01} {...field('discount')} />
        {!form.inStore && <TextField label="Shipping in ₹" type="number" min={0} step={0.01} {...field('shipping')} />}
      </div>
      {!isLink && <TextArea label="Note (optional)" hint="Only staff see it." rows={2} maxLength={1000} {...field('note')} />}

      {save.error && <Notice tone="error">{save.error.message}</Notice>}
      <div className="flex items-center justify-between">
        <span className="text-base font-semibold">Total {money(total)}</span>
        <Button type="submit" disabled={save.isPending || lines.length === 0 || total < 0}>
          {save.isPending ? 'Saving...' : isLink ? 'Make payment link' : 'Save order'}
        </Button>
      </div>
    </form>
  );
}

function ProductSearch({ onAdd }: { onAdd: (line: Line) => void }) {
  const [q, setQ] = useState('');
  const { data, isFetching } = useQuery({
    queryKey: ['products', 'pick', q.trim()],
    queryFn: () => api.getProducts({ q: q.trim(), status: 'active', limit: 10 }),
    enabled: q.trim().length > 1,
  });
  const found =
    data?.items.flatMap((p) =>
      p.variants.map((v) => ({
        sku: v.sku,
        title: p.variants.length > 1 ? `${p.title}, ${v.title}` : p.title,
        price: v.price_cents,
        stock: v.sell_when_empty ? null : (v.available ?? 0),
      }))
    ) ?? [];
  return (
    <div>
      <TextField label="Add products" type="search" placeholder="Search by name or SKU" value={q} onChange={(e) => setQ(e.target.value)} />
      {q.trim().length > 1 && (
        <ul className="mt-1 max-h-60 overflow-y-auto rounded-md border">
          {found.map((v) => (
            <li key={v.sku}>
              <button
                type="button"
                disabled={v.stock !== null && v.stock <= 0}
                className="w-full flex justify-between gap-3 px-3 py-2.5 text-left hover:bg-muted disabled:opacity-50"
                onClick={() => {
                  onAdd({ sku: v.sku, title: v.title, price: v.price, qty: 1 });
                  setQ('');
                }}
              >
                <span>{v.title}</span>
                <span className="whitespace-nowrap">
                  {money(v.price)}
                  {v.stock !== null && `, ${v.stock} left`}
                </span>
              </button>
            </li>
          ))}
          {!isFetching && found.length === 0 && <li className="px-3 py-2">No products match.</li>}
        </ul>
      )}
    </div>
  );
}
