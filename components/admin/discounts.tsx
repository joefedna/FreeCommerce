'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, TicketPercent } from 'lucide-react';
import { api, type Discount } from '@/lib/admin/api';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { money } from '@/lib/format';
import { DataTable } from './data-table';
import { Panel } from './panel';
import { Check, Loading, Notice, PageHeader, SelectField, StatusBadge, TextField, toPaise, toRupees } from './ui';

const describe = (d: Discount) => {
  const off =
    d.type === 'percentage'
      ? `${d.value}% off${d.max_discount_cents ? `, up to ${money(d.max_discount_cents)}` : ''}`
      : `${money(d.value)} off`;
  const parts = [];
  if (d.buy_qty && d.get_qty) parts.push(`Buy ${d.buy_qty}, get ${d.get_qty} ${d.value === 100 ? 'free' : `at ${d.value}% off`}`);
  else if (d.value > 0) parts.push(off);
  if (d.free_shipping) parts.push('free shipping');
  return parts.join(', ');
};

function state(d: Discount) {
  if (d.status !== 'active') return 'inactive';
  const now = new Date().toISOString();
  if (d.expires_at && d.expires_at < now) return 'expired';
  if (d.starts_at && d.starts_at > now) return 'scheduled';
  if (d.usage_limit !== null && d.usage_count >= d.usage_limit) return 'used up';
  return 'active';
}

export function Discounts() {
  const [editing, setEditing] = useState<Discount | 'new' | null>(null);
  const { data, error } = useQuery({ queryKey: ['discounts'], queryFn: () => api.getDiscounts() });
  if (error) return <Notice tone="error">{error.message}</Notice>;
  if (!data) return <Loading />;

  return (
    <div>
      <PageHeader title="Discounts">
        <Button type="button" onClick={() => setEditing('new')}>
          <Plus /> Add discount
        </Button>
      </PageHeader>
      {data.items.length === 0 ? (
        <EmptyState icon={TicketPercent} title="No discounts yet" text="Add a code that customers enter in their cart, such as DIWALI10, or an offer that applies by itself.">
          <Button type="button" onClick={() => setEditing('new')}>
            <Plus /> Add discount
          </Button>
        </EmptyState>
      ) : (
        <DataTable
          rows={data.items}
          id={(d) => d.id}
          onOpen={setEditing}
          columns={[
            {
              label: 'Code or offer',
              cell: (d) => (
                <>
                  {d.automatic ? d.title : d.code}
                  {d.automatic && <span className="block text-xs font-normal text-muted-foreground">Automatic</span>}
                </>
              ),
            },
            { label: 'Discount', cell: describe },
            { label: 'Minimum order', cell: (d) => (d.min_purchase_cents ? money(d.min_purchase_cents) : '-') },
            { label: 'Used', cell: (d) => `${d.usage_count}${d.usage_limit !== null ? ` of ${d.usage_limit}` : ''}` },
            { label: 'Status', phone: 'top', cell: (d) => <StatusBadge status={state(d)} /> },
          ]}
        />
      )}
      <Panel
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Add discount' : 'Edit discount'}
      >
        {editing && (
          <DiscountForm discount={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />
        )}
      </Panel>
    </div>
  );
}

const toDay = (iso: string | null | undefined) => {
  if (!iso) return '';
  const d = new Date(iso);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
};

function DiscountForm({ discount, onDone }: { discount: Discount | null; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    automatic: discount?.automatic ?? false,
    title: discount?.title ?? '',
    offer: discount?.buy_qty ? 'bxgy' : discount?.free_shipping && !discount.value ? 'shipping' : (discount?.type ?? 'percentage'),
    freeShipping: discount?.free_shipping ?? false,
    category: discount?.category_id ?? '',
    buy: String(discount?.buy_qty ?? 2),
    get: String(discount?.get_qty ?? 1),
    code: discount?.code ?? '',
    value: discount ? (discount.type === 'percentage' ? String(discount.value) : toRupees(discount.value)) : '',
    min: discount?.min_purchase_cents ? toRupees(discount.min_purchase_cents) : '',
    max: toRupees(discount?.max_discount_cents),
    starts: toDay(discount?.starts_at),
    expires: toDay(discount?.expires_at),
    limit: discount?.usage_limit ? String(discount.usage_limit) : '',
    once: discount ? discount.usage_limit_per_customer === 1 : true,
    active: discount ? discount.status === 'active' : true,
  });
  const set = (changes: Partial<typeof form>) => setForm((f) => ({ ...f, ...changes }));
  const categories = useQuery({ queryKey: ['categories'], queryFn: () => api.getCategories() }).data?.items ?? [];
  const type: Discount['type'] = form.offer === 'fixed_amount' ? 'fixed_amount' : 'percentage';
  const shippingOnly = form.offer === 'shipping';

  const save = useMutation({
    mutationFn: async () => {
      const percentage = type === 'percentage';
      const value = shippingOnly ? 0 : percentage ? Number(form.value) : toPaise(form.value)!;
      const terms = {
        value,
        title: form.title || null,
        automatic: form.automatic,
        code: form.automatic ? null : form.code,
        free_shipping: shippingOnly || form.freeShipping,
        category_id: form.category || null,
        buy_qty: form.offer === 'bxgy' ? Number(form.buy) : null,
        get_qty: form.offer === 'bxgy' ? Number(form.get) : null,
        min_purchase_cents: toPaise(form.min) ?? 0,
        max_discount_cents: percentage ? toPaise(form.max) || null : null,
        starts_at: form.starts ? new Date(`${form.starts}T00:00:00`).toISOString() : null,
        expires_at: form.expires ? new Date(`${form.expires}T23:59:59`).toISOString() : null,
        usage_limit: form.limit ? Number(form.limit) : null,
        usage_limit_per_customer: form.once ? 1 : null,
      };
      if (discount) {
        return api.updateDiscount(discount.id, {
          ...terms,
          status: form.active ? 'active' : 'inactive',
        });
      }
      return api.createDiscount({ type, ...terms });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['discounts'] });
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
      <SelectField label="How it applies" value={form.automatic ? 'auto' : 'code'} onChange={(e) => {
          const automatic = e.target.value === 'auto';
          // An offer for everyone usually applies to every order.
          set({ automatic, ...(!discount && { once: !automatic }) });
        }}>
        <option value="code">Customers enter a code</option>
        <option value="auto">By itself, for everyone</option>
      </SelectField>
      {form.automatic ? (
        <TextField
          label="Name of the offer"
          required
          maxLength={60}
          placeholder="Diwali offer"
          hint="Customers see it. If several offers fit, they get the one worth most. A code replaces it."
          value={form.title}
          onChange={(e) => set({ title: e.target.value })}
        />
      ) : (
      <TextField
        label="Code"
        required
        maxLength={40}
        placeholder="DIWALI10"
        value={form.code}
        onChange={(e) => set({ code: e.target.value.toUpperCase().replace(/\s/g, '') })}
      />
      )}
      <div className="grid sm:grid-cols-2 gap-4">
        <SelectField
          label="Offer"
          value={form.offer}
          disabled={!!discount}
          onChange={(e) => set({ offer: e.target.value, value: e.target.value === 'bxgy' ? '100' : '' })}
        >
          <option value="percentage">Percentage off</option>
          <option value="fixed_amount">Amount off</option>
          <option value="bxgy">Buy some, get some</option>
          <option value="shipping">Free shipping</option>
        </SelectField>
        {!shippingOnly && (
          <TextField
            label={form.offer === 'bxgy' ? 'Percent off the extra items' : type === 'percentage' ? 'Percent off' : 'Rupees off'}
            type="number"
            required
            min={type === 'percentage' ? 1 : 0.01}
            max={type === 'percentage' ? 100 : undefined}
            step={type === 'percentage' ? 1 : 0.01}
            hint={form.offer === 'bxgy' ? '100 makes them free.' : undefined}
            value={form.value}
            onChange={(e) => set({ value: e.target.value })}
          />
        )}
        {form.offer === 'bxgy' && (
          <>
            <TextField label="Buy" type="number" required min={1} max={100} step={1} value={form.buy} onChange={(e) => set({ buy: e.target.value })} />
            <TextField label="Get" type="number" required min={1} max={100} step={1} hint="The cheapest ones." value={form.get} onChange={(e) => set({ get: e.target.value })} />
          </>
        )}
        <SelectField label="Applies to" value={form.category} onChange={(e) => set({ category: e.target.value })}>
          <option value="">All products</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Minimum order in ₹ (optional)"
          type="number"
          min={0}
          step={0.01}
          value={form.min}
          onChange={(e) => set({ min: e.target.value })}
        />
        {type === 'percentage' && !shippingOnly && (
          <TextField
            label="Largest discount in ₹ (optional)"
            type="number"
            min={0}
            step={0.01}
            value={form.max}
            onChange={(e) => set({ max: e.target.value })}
          />
        )}
        <TextField label="First day (optional)" type="date" value={form.starts} onChange={(e) => set({ starts: e.target.value })} />
        <TextField
          label="Last day (optional)"
          type="date"
          min={form.starts || undefined}
          value={form.expires}
          onChange={(e) => set({ expires: e.target.value })}
        />
        <TextField
          label="Total uses (optional)"
          type="number"
          min={1}
          step={1}
          value={form.limit}
          onChange={(e) => set({ limit: e.target.value })}
        />
      </div>
      {!shippingOnly && (
        <Check label="Free shipping as well" checked={form.freeShipping} onChange={(on) => set({ freeShipping: on })} />
      )}
      <Check label="Once per customer" checked={form.once} onChange={(on) => set({ once: on })} />
      {discount && (
        <Check
          label="Active"
          hint="Turn off to stop it from working."
          checked={form.active}
          onChange={(on) => set({ active: on })}
        />
      )}
      {save.error && <Notice tone="error">{save.error.message}</Notice>}
      <div className="flex justify-end">
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? 'Saving...' : 'Save'}
        </Button>
      </div>
    </form>
  );
}
