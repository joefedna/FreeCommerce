'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShoppingBasket, UserSearch } from 'lucide-react';
import { ask } from '@/components/admin/ask';
import { Panel } from '@/components/admin/panel';
import { Check, Loading, Notice, SearchField, SelectField, TextArea, TextField, toPaise, toRupees } from '@/components/admin/ui';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { dateTime, money } from '@/lib/format';
import { INDIAN_STATES } from '@/src/lib/india';
import { pos, type PosProduct, type Variant } from '@/lib/pos/api';
import { EMPTY, isEmpty, NOBODY, variantTitle, type Cart, type Customer, type Line } from '@/lib/pos/cart';
import { usePos } from '@/lib/pos/use-pos';

const GST_RATES = [0, 5, 12, 18, 28, 40];
/** Rupees in a field. Phones show the number keys. */
export const RUPEES = { inputMode: 'decimal', autoComplete: 'off', pattern: '\\d*(\\.\\d{0,2})?', title: 'Rupees, such as 99 or 99.50' } as const;
export const rupees = (text: string) => {
  const paise = /^\d*\.?\d{0,2}$/.test(text.trim()) ? toPaise(text) : null;
  return paise === null || Number.isNaN(paise) ? null : paise;
};

const Buttons = ({ children }: { children: React.ReactNode }) => <div className="flex flex-wrap items-center gap-2 pt-1">{children}</div>;

// ------------------------------------------------------------

export function VariantPicker({ product, onPick, onClose }: { product: PosProduct | null; onPick: (p: PosProduct, v: Variant) => void; onClose: () => void }) {
  return (
    <Panel open={product !== null} onClose={onClose} title={product?.title ?? ''}>
      <ul className="grid gap-2 sm:grid-cols-2">
        {product?.variants.map((v) => (
          <li key={v.sku}>
            <Button variant="outline" className="h-auto min-h-14 w-full justify-between gap-3 px-4 py-2 text-left whitespace-normal" onClick={() => onPick(product, v)}>
              <span className="min-w-0 break-words">
                {v.title}
                <Stock variant={v} />
              </span>
              <span className="shrink-0 tabular-nums">{money(v.price_cents)}</span>
            </Button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export function Stock({ variant: { stock, elsewhere } }: { variant: Pick<Variant, 'stock' | 'elsewhere'> }) {
  if (stock === null) return null;
  return (
    <span className={`block text-xs font-normal ${stock ? 'text-muted-foreground' : 'text-warning'}`}>
      {stock ? `${stock} in stock` : elsewhere ? `None here, ${elsewhere} elsewhere` : 'Out of stock'}
    </span>
  );
}

// ------------------------------------------------------------

export function LineEditor({ line, onSave, onRemove, onClose }: { line: Line | null; onSave: (line: Line) => void; onRemove: () => void; onClose: () => void }) {
  return (
    <Panel open={line !== null} onClose={onClose} title={line?.title ?? ''}>
      {line && <LineForm line={line} onSave={onSave} onRemove={onRemove} />}
    </Panel>
  );
}

function LineForm({ line, onSave, onRemove }: { line: Line; onSave: (line: Line) => void; onRemove: () => void }) {
  const { rights } = usePos();
  const [qty, setQty] = useState(String(line.qty));
  const [price, setPrice] = useState(toRupees(line.price_cents));
  const [note, setNote] = useState(line.note);
  const cents = rupees(price);
  const locked = !rights.prices && !line.custom;
  const fixed = line.kind === 'gift_card' || locked;
  const off = (percent: number) => setPrice(toRupees(Math.round((line.full_price_cents * (100 - percent)) / 100)));
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (cents === null) return;
        onSave({ ...line, qty: Number(qty), price_cents: cents, note: note.trim(), ...(line.custom && { full_price_cents: cents }) });
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Quantity" type="number" inputMode="numeric" min={1} max={1000} required value={qty} onChange={(e) => setQty(e.target.value)} />
        <TextField
          label="Price of one, in ₹"
          {...RUPEES}
          required
          disabled={fixed}
          hint={locked ? 'Only a manager can change it.' : !line.custom && cents !== line.full_price_cents ? `Usually ${money(line.full_price_cents)}` : undefined}
          value={price}
          onChange={(e) => setPrice(e.target.value)}
        />
      </div>
      {!line.custom && !fixed && (
        <div className="flex flex-wrap gap-2">
          {[5, 10, 20, 50].map((percent) => (
            <Button key={percent} type="button" variant="outline" onClick={() => off(percent)}>
              {percent}% off
            </Button>
          ))}
          {cents !== line.full_price_cents && (
            <Button type="button" variant="ghost" onClick={() => off(0)}>
              Usual price
            </Button>
          )}
        </div>
      )}
      <TextField label="Note on the bill (optional)" maxLength={200} placeholder="Such as a serial number" value={note} onChange={(e) => setNote(e.target.value)} />
      <Buttons>
        <Button type="submit">Save</Button>
        <Button type="button" variant="ghost" className="text-destructive" onClick={onRemove}>
          Remove from the sale
        </Button>
      </Buttons>
    </form>
  );
}

// ------------------------------------------------------------

export function CustomItem({ open, title, onAdd, onClose }: { open: boolean; title: string; onAdd: (line: Line) => void; onClose: () => void }) {
  return (
    <Panel open={open} onClose={onClose} title="Custom item">
      <CustomForm title={title} onAdd={onAdd} />
    </Panel>
  );
}

function CustomForm({ title, onAdd }: { title: string; onAdd: (line: Line) => void }) {
  const { boot } = usePos();
  const [form, setForm] = useState({ title, price: '', qty: '1', gst: String(boot.gst_rate_percent), hsn: '', note: '' });
  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value })),
  });
  const rates = [...new Set([...GST_RATES, boot.gst_rate_percent])].sort((a, b) => a - b);
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const cents = rupees(form.price);
        if (cents === null) return;
        onAdd({
          key: `custom-${crypto.randomUUID()}`,
          custom: true,
          title: form.title.trim(),
          image: null,
          kind: 'custom',
          qty: Number(form.qty),
          price_cents: cents,
          full_price_cents: cents,
          gst_rate_percent: Number(form.gst),
          hsn_code: form.hsn.trim(),
          note: form.note.trim(),
        });
      }}
    >
      <TextField label="Name" required maxLength={200} placeholder="Such as alteration or gift wrap" {...field('title')} />
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Price of one, in ₹" {...RUPEES} required {...field('price')} />
        <TextField label="Quantity" type="number" inputMode="numeric" min={1} max={1000} required {...field('qty')} />
        <SelectField label="GST in the price" {...field('gst')}>
          {rates.map((r) => (
            <option key={r} value={r}>
              {r}%
            </option>
          ))}
        </SelectField>
        <TextField label="HSN or SAC (optional)" inputMode="numeric" pattern="\d{4,8}" title="4 to 8 digits" {...field('hsn')} />
      </div>
      <TextField label="Note on the bill (optional)" maxLength={200} {...field('note')} />
      <Button type="submit">Add to the sale</Button>
    </form>
  );
}

// ------------------------------------------------------------

export function DiscountEditor({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Panel open={open} onClose={onClose} title="Discount">
      <DiscountForm onClose={onClose} />
    </Panel>
  );
}

function DiscountForm({ onClose }: { onClose: () => void }) {
  const { cart, change, totals, online, rights } = usePos();
  // Store staff only enter codes.
  const d = rights.prices || (cart.discount && 'code' in cart.discount) ? cart.discount : null;
  const [kind, setKind] = useState(!rights.prices || (d && 'code' in d) ? 'code' : d && 'amount_cents' in d ? 'amount' : 'percent');
  const [value, setValue] = useState(!d ? '' : 'code' in d ? d.code : 'percent' in d ? String(d.percent) : toRupees(d.amount_cents));
  const [error, setError] = useState('');
  const loose = totals.total % 1000;
  const save = (discount: Cart['discount']) => {
    change({ discount });
    onClose();
  };
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (kind === 'code') return save({ code: value.trim().toUpperCase() });
        const number = kind === 'percent' ? Number(value) : rupees(value);
        if (!number || !(number > 0)) return setError('Enter more than 0.');
        if (kind === 'percent') return number > 100 ? setError('Enter at most 100.') : save({ percent: number });
        if (number > totals.goods) return setError(`The items cost ${money(totals.goods)}.`);
        save({ amount_cents: number });
      }}
    >
      {rights.prices && (
        <SelectField
          label="Kind"
          value={kind}
          onChange={(e) => {
            setKind(e.target.value);
            setValue('');
            setError('');
          }}
        >
          <option value="percent">Percent off</option>
          <option value="amount">Rupees off</option>
          <option value="code" disabled={!online}>
            Discount code
          </option>
        </SelectField>
      )}
      {kind === 'percent' && (
        <div className="flex flex-wrap gap-2">
          {[5, 10, 15, 20, 25].map((percent) => (
            <Button key={percent} type="button" variant="outline" onClick={() => save({ percent })}>
              {percent}%
            </Button>
          ))}
        </div>
      )}
      <TextField
        label={kind === 'percent' ? 'Percent' : kind === 'amount' ? 'Amount in ₹' : 'Code'}
        required
        autoComplete="off"
        {...(kind === 'code' ? { maxLength: 60, className: 'uppercase' } : { inputMode: 'decimal' as const, pattern: '\\d*(\\.\\d{0,2})?', title: 'A number' })}
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      {error && <Notice tone="error">{error}</Notice>}
      <Buttons>
        <Button type="submit">Apply</Button>
        {rights.prices && loose > 0 && totals.goods > totals.discount + loose && !(d && 'code' in d) && (
          <Button type="button" variant="outline" onClick={() => save({ amount_cents: totals.discount + loose })}>
            Round down to {money(totals.total - loose)}
          </Button>
        )}
        {d && (
          <Button type="button" variant="ghost" onClick={() => save(null)}>
            Remove
          </Button>
        )}
      </Buttons>
    </form>
  );
}

// ------------------------------------------------------------

export function NoteEditor({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Panel open={open} onClose={onClose} title="Note">
      <NoteForm onClose={onClose} />
    </Panel>
  );
}

function NoteForm({ onClose }: { onClose: () => void }) {
  const { cart, change } = usePos();
  const [note, setNote] = useState(cart.note);
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        change({ note: note.trim() });
        onClose();
      }}
    >
      <TextArea label="Note for your team" hint="Customers do not see it." maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      <Button type="submit">Save</Button>
    </form>
  );
}

// ------------------------------------------------------------

export function CustomerPicker({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Panel open={open} onClose={onClose} title="Customer">
      <CustomerForm onClose={onClose} />
    </Panel>
  );
}

const NO_ADDRESS = { line1: '', line2: '', city: '', state: '', postal_code: '' };

function CustomerForm({ onClose }: { onClose: () => void }) {
  const { cart, change, boot, online } = usePos();
  const [q, setQ] = useState('');
  const [form, setForm] = useState<Customer | null>(cart.customer);
  const [address, setAddress] = useState({ ...NO_ADDRESS, ...cart.customer?.address });
  const [ship, setShip] = useState(Boolean(cart.customer?.address));
  const [cost, setCost] = useState(toRupees(cart.shipping_cents || null));
  const [error, setError] = useState('');
  const found = useQuery({ queryKey: ['pos-customers', q.trim()], queryFn: () => pos.customers(q.trim()), enabled: !form && online && q.trim().length >= 2 });

  if (!form) {
    const start = () => {
      const text = q.trim();
      const phone = /^[+\d\s-]{6,}$/.test(text);
      setForm({ ...NOBODY, ...(phone ? { phone: text } : text.includes('@') ? { email: text } : { name: text }) });
    };
    return (
      <div className="space-y-4">
        <SearchField label="Find a customer" placeholder="Name, mobile number or email" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && start()} />
        {found.isLoading && <Loading />}
        {found.error && <Notice tone="error">{found.error instanceof TypeError ? 'Could not reach the store' : found.error.message}</Notice>}
        {found.data && (
          <ul className="divide-y">
            {found.data.items.map((p, i) => (
              <li key={`${p.email}${p.phone}${i}`}>
                <button
                  type="button"
                  className="flex min-h-14 w-full items-center justify-between gap-3 py-2 text-left hover:underline"
                  onClick={() => setForm({ ...NOBODY, name: p.name, email: p.email, phone: p.phone, gstin: p.gstin, company: p.company })}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{p.name || p.phone || p.email}</span>
                    <span className="block truncate text-muted-foreground">{[p.name && p.phone, p.name && p.email].filter(Boolean).join(', ')}</span>
                  </span>
                  <span className="shrink-0 text-right text-muted-foreground">
                    {p.orders === 1 ? '1 order' : `${p.orders} orders`}
                    <span className="block tabular-nums">{money(p.spent_cents)}</span>
                  </span>
                </button>
              </li>
            ))}
            {!found.data.items.length && (
              <li>
                <EmptyState inside icon={UserSearch} title="Nobody found" text="Try their mobile number or email, or add them below." />
              </li>
            )}
          </ul>
        )}
        <Button variant="outline" onClick={start}>
          New customer
        </Button>
      </div>
    );
  }

  const field = (key: 'name' | 'email' | 'phone' | 'gstin' | 'company') => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }),
  });
  const place = (key: keyof typeof address) => ({
    value: address[key],
    required: key !== 'line2',
    onChange: (e: { target: { value: string } }) => setAddress((a) => ({ ...a, [key]: e.target.value })),
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const phone = form.phone.replace(/\D/g, '').replace(/^(?:0|91)(?=\d{10}$)/, '');
        if (phone && !/^[6-9]\d{9}$/.test(phone)) return setError('Enter a 10-digit Indian mobile number.');
        if (![form.name, form.email, phone, form.gstin].some((v) => v.trim())) return setError('Enter a name, a mobile number or an email address.');
        const customer = { ...form, name: form.name.trim(), email: form.email.trim().toLowerCase(), phone, gstin: form.gstin.trim().toUpperCase(), company: form.company.trim() };
        change({ customer: { ...customer, address: ship ? address : null }, shipping_cents: ship ? (rupees(cost) ?? 0) : 0 });
        onClose();
      }}
    >
      <TextField label="Name" maxLength={100} autoComplete="off" {...field('name')} />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="Mobile number" type="tel" autoComplete="off" {...field('phone')} />
        <TextField label="Email" type="email" maxLength={200} autoComplete="off" {...field('email')} />
        <TextField label="GSTIN (optional)" maxLength={15} minLength={15} className="uppercase" autoComplete="off" {...field('gstin')} />
        <TextField label="Company (optional)" maxLength={120} autoComplete="off" {...field('company')} />
      </div>
      <Check label="Send the items to the customer" hint="Otherwise they take them now." checked={ship} onChange={setShip} />
      {ship && (
        <>
          <TextField label="Address" minLength={3} maxLength={200} {...place('line1')} />
          <TextField label="Area or landmark (optional)" maxLength={200} {...place('line2')} />
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label="City" minLength={2} maxLength={100} {...place('city')} />
            <TextField label="PIN code" inputMode="numeric" pattern="[1-9]\d{5}" title="6 digits" {...place('postal_code')} />
            <SelectField label="State" {...place('state')}>
              <option value="">Choose</option>
              {INDIAN_STATES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </SelectField>
            <TextField label="Shipping in ₹" {...RUPEES} placeholder="0" value={cost} onChange={(e) => setCost(e.target.value)} />
          </div>
          {boot.shipping_rates.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {boot.shipping_rates.map((r) => (
                <Button key={r.id} type="button" variant="outline" onClick={() => setCost(toRupees(r.amount_cents))}>
                  {r.name}, {money(r.amount_cents)}
                </Button>
              ))}
            </div>
          )}
        </>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      <Buttons>
        <Button type="submit">{cart.customer ? 'Save' : 'Add to the sale'}</Button>
        <Button type="button" variant="outline" onClick={() => setForm(null)}>
          Someone else
        </Button>
        {cart.customer && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              change({ customer: null, shipping_cents: 0 });
              onClose();
            }}
          >
            Remove
          </Button>
        )}
      </Buttons>
    </form>
  );
}

// ------------------------------------------------------------

/** Sets this sale aside for later, or picks one up again. */
export function SavedCarts({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Panel open={open} onClose={onClose} title="Sales set aside">
      <Saved onClose={onClose} />
    </Panel>
  );
}

function Saved({ onClose }: { onClose: () => void }) {
  const { cart, change, totals } = usePos();
  const client = useQueryClient();
  const [name, setName] = useState(cart.customer?.name ?? '');
  const carts = useQuery({ queryKey: ['pos-carts'], queryFn: pos.carts, staleTime: 0 });
  const again = () => client.invalidateQueries({ queryKey: ['pos-carts'] });
  const save = useMutation({
    mutationFn: () => {
      const time = new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
      return pos.saveCart({ name: name.trim() || `Sale at ${time}`, total_cents: totals.total, data: { ...cart, ref: '' } });
    },
    onSuccess: () => {
      change(EMPTY);
      again();
      onClose();
    },
  });
  // Removed first, so that two registers cannot sell the same one.
  const open = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Record<string, unknown> }) => {
      await pos.removeCart(id);
      return { ...EMPTY, ...data } as Cart;
    },
    onSuccess: (saved) => {
      change(saved);
      onClose();
    },
    onSettled: again,
  });
  const remove = useMutation({ mutationFn: pos.removeCart, onSettled: again });
  const failed = save.error ?? open.error ?? remove.error ?? carts.error;
  return (
    <div className="space-y-5">
      {failed && <Notice tone="error">{failed instanceof TypeError ? 'Could not reach the store' : failed.message}</Notice>}
      {cart.lines.length > 0 && (
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <div className="min-w-0 flex-1">
            <TextField label="Set this sale aside as" maxLength={100} placeholder="Such as red shirt, back in 5 minutes" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <Button type="submit" disabled={save.isPending}>
            Set aside
          </Button>
        </form>
      )}
      {carts.isLoading && <Loading />}
      {carts.data && !carts.data.items.length && <EmptyState inside icon={ShoppingBasket} title="Nothing is set aside" text="Sales that you set aside wait here. Other registers see the same list." />}
      <ul className="divide-y">
        {carts.data?.items.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-2 py-3">
            <span className="min-w-40 flex-1">
              <span className="block font-medium break-words">{c.name}</span>
              <span className="text-muted-foreground">
                {money(c.total_cents)}, {c.staff}, {dateTime(c.created_at)}
              </span>
            </span>
            <Button variant="outline" disabled={open.isPending || !isEmpty(cart)} onClick={() => open.mutate(c)}>
              Pick up
            </Button>
            <Button
              variant="ghost"
              onClick={async () => {
                if (await ask({ title: `Remove "${c.name}"?`, action: 'Remove', danger: true })) remove.mutate(c.id);
              }}
            >
              Remove
            </Button>
          </li>
        ))}
      </ul>
      {!isEmpty(cart) && Boolean(carts.data?.items.length) && <p className="text-muted-foreground">Finish or set aside the current sale to pick up another one.</p>}
    </div>
  );
}
