'use client';

import { useId, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, ImageIcon, Plus, Trash2, X } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { money } from '@/lib/format';
import {
  MAX_VARIANTS, addMissing, addOption, addValues, changeOption, missingRows, moveOption, moveValue, removeOption, removeValue,
  rowTitle, toPaise, totalStock, unitOf, type ProductForm, type Row,
} from '@/lib/admin/product-form';
import { UNITS, perUnit, unitsLike } from '@/lib/unit-price';
import { ask } from './ask';
import { Panel } from './panel';
import { Check, Field, Filter, ImagePicker, More, Notice, SelectField, TextField } from './ui';

export type Place = { id: string; name: string };
type Edit = (changes: Partial<ProductForm> | ((form: ProductForm) => Partial<ProductForm>)) => void;
type RowEdit = (changes: Partial<Row>) => void;

const number = { type: 'number', inputMode: 'decimal', min: 0, step: 'any' } as const;

/** Price, price before the sale and cost, with what is left over. */
export function PriceFields({ row, set, taxRate }: { row: Row; set: RowEdit; taxRate: number }) {
  const [price, cost] = [toPaise(row.price), toPaise(row.cost)];
  // GST is in the price, and is not the store's to keep.
  const net = price === null ? 0 : Math.round(price / (1 + taxRate / 100));
  const each = price === null ? null : perUnit(price, unitOf(row));
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField label="Price in ₹" {...number} placeholder="0" value={row.price} onChange={(e) => set({ price: e.target.value })} />
        <TextField
          label="Price before the sale in ₹"
          {...number}
          hint="Shown crossed out when it is higher."
          value={row.compare}
          onChange={(e) => set({ compare: e.target.value })}
        />
        <TextField label="Cost in ₹" {...number} hint="Shoppers do not see this." value={row.cost} onChange={(e) => set({ cost: e.target.value })} />
      </div>
      {price !== null && cost !== null && net > 0 && (
        <p className="text-muted-foreground">
          Profit {money(net - cost)}, a margin of {Math.round(((net - cost) / net) * 1000) / 10}%{taxRate > 0 && ', after GST'}.
        </p>
      )}
      <More title="Price per unit" open={Boolean(row.unit.amount)}>
        <div className="flex flex-wrap items-end gap-3">
          <TextField label="Contains" {...number} className="w-28" value={row.unit.amount} onChange={(e) => set({ unit: { ...row.unit, amount: e.target.value } })} />
          <Filter
            label="Unit of what it contains"
            value={row.unit.unit}
            onChange={(e) => {
              const unit = e.target.value;
              const like = unitsLike(unit);
              set({ unit: { ...row.unit, unit, per_unit: like.includes(row.unit.per_unit) ? row.unit.per_unit : like[like.length - 1] } });
            }}
          >
            {UNITS.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </Filter>
          <TextField label="Show the price for" {...number} className="w-28" value={row.unit.per} onChange={(e) => set({ unit: { ...row.unit, per: e.target.value } })} />
          <Filter label="Unit to compare by" value={row.unit.per_unit} onChange={(e) => set({ unit: { ...row.unit, per_unit: e.target.value } })}>
            {unitsLike(row.unit.unit).map((u) => (
              <option key={u}>{u}</option>
            ))}
          </Filter>
        </div>
        {each !== null && (
          <p className="mt-2 text-muted-foreground">
            Shoppers see {money(each)} for {row.unit.per} {row.unit.per_unit}.
          </p>
        )}
      </More>
    </div>
  );
}

/** SKU, barcode and how many there are. */
export function StockFields({ row, set, places, physical }: { row: Row; set: RowEdit; places: Place[]; physical: boolean }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="SKU" hint="Your own code for it. Made for you when empty." maxLength={100} value={row.sku} onChange={(e) => set({ sku: e.target.value })} />
        <TextField label="Barcode" hint="ISBN, EAN, UPC or GTIN." maxLength={60} value={row.barcode} onChange={(e) => set({ barcode: e.target.value })} />
      </div>
      {physical && (
        <>
          <Check label="Count the stock" checked={row.tracked} onChange={(tracked) => set({ tracked })} />
          {row.tracked && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                {[{ id: '', name: 'Main location' }, ...places].map((place) => (
                  <TextField
                    key={place.id}
                    label={places.length ? `Quantity at ${place.name}` : 'Quantity'}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={1}
                    placeholder="0"
                    value={row.stock[place.id] ?? ''}
                    onChange={(e) => set({ stock: { ...row.stock, [place.id]: e.target.value } })}
                  />
                ))}
              </div>
              <Check
                label="Keep selling when out of stock"
                hint="For items that you make or order when someone buys them."
                checked={row.sellEmpty}
                onChange={(sellEmpty) => set({ sellEmpty })}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}

export const WeightField = ({ row, set }: { row: Row; set: RowEdit }) => (
  <TextField
    label="Weight in grams"
    type="number"
    inputMode="numeric"
    min={0}
    max={100000}
    step={1}
    hint="For shipping prices and couriers."
    value={row.weight}
    onChange={(e) => set({ weight: e.target.value })}
  />
);

/** Sizes, colours and the like. Changing them changes the list of variants. */
export function Options({ form, edit, known }: { form: ProductForm; edit: Edit; known: string[] }) {
  const id = useId();
  const names = [...new Set(['Size', 'Colour', 'Material', 'Style', ...known])];
  return (
    <div className="space-y-4">
      {form.options.map((option, at) => (
        <fieldset key={option.id} className="min-w-0 rounded-lg border p-4">
          <legend className="sr-only">Option {at + 1}</legend>
          <div className="flex items-end gap-1">
            <div className="flex-1">
              <TextField
                label="Option"
                list={id}
                placeholder="Size"
                maxLength={40}
                value={option.name}
                onChange={(e) => edit((f) => changeOption(f, at, { name: e.target.value }))}
              />
            </div>
            <Button type="button" variant="ghost" size="icon" aria-label={`Move ${option.name || 'option'} up`} disabled={at === 0} onClick={() => edit((f) => moveOption(f, at, -1))}>
              <ArrowUp />
            </Button>
            <Button type="button" variant="ghost" size="icon" aria-label={`Move ${option.name || 'option'} down`} disabled={at === form.options.length - 1} onClick={() => edit((f) => moveOption(f, at, 1))}>
              <ArrowDown />
            </Button>
            <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${option.name || 'option'}`} onClick={() => edit((f) => removeOption(f, at))}>
              <Trash2 />
            </Button>
          </div>
          <ul className="mt-3 space-y-2">
            {option.values.map((value, i) => (
              <li key={value.id} className="flex items-center gap-1">
                <Input
                  aria-label={`${option.name || 'Option'} ${i + 1}`}
                  maxLength={60}
                  value={value.text}
                  onChange={(e) =>
                    edit((f) => changeOption(f, at, { values: f.options[at].values.map((v) => (v.id === value.id ? { ...v, text: e.target.value } : v)) }))
                  }
                />
                <Button type="button" variant="ghost" size="icon" aria-label={`Move ${value.text} up`} disabled={i === 0} onClick={() => edit((f) => moveValue(f, at, i, -1))}>
                  <ArrowUp />
                </Button>
                <Button type="button" variant="ghost" size="icon" aria-label={`Move ${value.text} down`} disabled={i === option.values.length - 1} onClick={() => edit((f) => moveValue(f, at, i, 1))}>
                  <ArrowDown />
                </Button>
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${value.text}`} onClick={() => edit((f) => removeValue(f, at, value.id))}>
                  <X />
                </Button>
              </li>
            ))}
          </ul>
          <AddValue first={!option.values.length} onAdd={(texts) => edit((f) => addValues(f, at, texts))} />
        </fieldset>
      ))}
      <datalist id={id}>
        {names.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      {form.options.length < 3 && (
        <Button type="button" variant="outline" onClick={() => edit((f) => addOption(f, f.options.length ? '' : 'Size'))}>
          <Plus /> {form.options.length ? 'Add another option' : 'Add options like size or colour'}
        </Button>
      )}
    </div>
  );
}

function AddValue({ first, onAdd }: { first: boolean; onAdd: (texts: string[]) => void }) {
  const [text, setText] = useState('');
  const add = () => {
    const texts = text.split(',').map((t) => t.trim().slice(0, 60)).filter(Boolean);
    if (texts.length) onAdd(texts);
    setText('');
  };
  return (
    <div className="mt-2 flex gap-2">
      <Input
        aria-label="Add a value"
        placeholder={first ? 'Small, Medium, Large' : 'Add another value'}
        value={text}
        onChange={(e) => setText(e.target.value)}
        // Someone who types a value and goes on to the next field means to add it.
        onBlur={add}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          add();
        }}
      />
      <Button type="button" variant="outline" disabled={!text.trim()} onClick={add}>
        Add
      </Button>
    </div>
  );
}

const range = (rows: Row[]) => {
  const prices = rows.filter((r) => r.price.trim()).map((r) => Number(r.price));
  if (!prices.length) return '';
  const [low, high] = [Math.min(...prices), Math.max(...prices)];
  return low === high ? String(low) : `${low} to ${high}`;
};

const Picture = ({ src }: { src: string | null }) =>
  src ? (
    <img src={src} alt="" className="size-9 shrink-0 rounded-md border object-cover" />
  ) : (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-md border">
      <ImageIcon className="size-4 text-muted-foreground" />
    </span>
  );

const SHOWN = 100;

/** Every variant with its price and stock, on its own or grouped by an option. */
export function VariantTable({ form, edit, places, taxRate }: { form: ProductForm; edit: Edit; places: Place[]; taxRate: number }) {
  const [group, setGroup] = useState(0);
  const [place, setPlace] = useState('');
  const [closed, setClosed] = useState<string[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [bulk, setBulk] = useState(false);
  const [limit, setLimit] = useState(SHOWN);
  const { options, rows } = form;
  const physical = form.kind === 'physical';
  const selected = rows.filter((r) => chosen.includes(r.key));
  const opened = rows.find((r) => r.key === open);
  const missing = missingRows(form).length;
  const change = (keys: string[], changes: Partial<Row> | ((row: Row) => Partial<Row>)) =>
    edit((f) => ({ rows: f.rows.map((r) => (keys.includes(r.key) ? { ...r, ...(typeof changes === 'function' ? changes(r) : changes) } : r)) }));

  const by = options.length > 1 && group < options.length ? group : -1;
  const groups = by < 0 ? [{ id: '', text: '', rows }] : options[by].values.map((v) => ({ ...v, rows: rows.filter((r) => r.values[by] === v.id) })).filter((g) => g.rows.length);
  const toggle = (keys: string[], on: boolean) => setChosen((c) => (on ? [...new Set([...c, ...keys])] : c.filter((k) => !keys.includes(k))));
  const tick = (label: string, keys: string[]) => {
    const n = keys.filter((k) => chosen.includes(k)).length;
    return <Checkbox aria-label={label} checked={n === 0 ? false : n === keys.length ? true : 'indeterminate'} onCheckedChange={(on) => toggle(keys, on === true)} />;
  };
  const columns = physical ? 'grid-cols-[auto_minmax(0,1fr)_6.5rem_5.5rem]' : 'grid-cols-[auto_minmax(0,1fr)_6.5rem]';
  let left = limit;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {options.length > 1 && (
          <Filter label="Group by" value={by} onChange={(e) => setGroup(Number(e.target.value))}>
            {options.map((o, i) => (
              <option key={o.id} value={i}>
                Group by {o.name || `option ${i + 1}`}
              </option>
            ))}
            <option value={-1}>No groups</option>
          </Filter>
        )}
        {physical && places.length > 0 && (
          <Filter label="Quantity at" value={place} onChange={(e) => setPlace(e.target.value)}>
            <option value="">Main location</option>
            {places.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Filter>
        )}
        {selected.length > 0 && (
          <>
            <Button type="button" variant="outline" onClick={() => setBulk(true)}>
              Edit {selected.length}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={selected.length === rows.length}
              onClick={() => {
                edit((f) => ({ rows: f.rows.filter((r) => !chosen.includes(r.key)) }));
                setChosen([]);
              }}
            >
              Remove {selected.length}
            </Button>
          </>
        )}
      </div>
      <div className="overflow-hidden rounded-lg border">
        <div className={cn('grid items-center gap-3 border-b bg-muted/50 px-3 py-2 text-xs text-muted-foreground', columns)}>
          {tick('All variants', rows.map((r) => r.key))}
          <span>
            {rows.length} {rows.length === 1 ? 'variant' : 'variants'}
          </span>
          <span>Price in ₹</span>
          {physical && <span>Quantity</span>}
        </div>
        <div className="divide-y">
          {groups.map((g) => {
            const keys = g.rows.map((r) => r.key);
            const isClosed = closed.includes(g.id);
            const shown = isClosed ? [] : g.rows.slice(0, Math.max(left, 0));
            left -= shown.length;
            return (
              <div key={g.id} className="divide-y">
                {by >= 0 && (
                  <div className={cn('grid items-center gap-3 px-3 py-2', columns)}>
                    {tick(`All of ${g.text}`, keys)}
                    <button
                      type="button"
                      aria-expanded={!isClosed}
                      className="flex min-w-0 items-center gap-2 text-left"
                      onClick={() => setClosed(isClosed ? closed.filter((c) => c !== g.id) : [...closed, g.id])}
                    >
                      {isClosed ? <ChevronRight className="size-4 shrink-0" /> : <ChevronDown className="size-4 shrink-0" />}
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{g.text}</span>
                        <span className="block text-xs text-muted-foreground">
                          {keys.length} {keys.length === 1 ? 'variant' : 'variants'}
                        </span>
                      </span>
                    </button>
                    <GroupPrice key={range(g.rows)} name={g.text} value={range(g.rows)} onChange={(price) => change(keys, { price })} />
                    {physical && <span className="px-3 tabular-nums">{g.rows.reduce((sum, r) => sum + (r.tracked ? Number(r.stock[place]) || 0 : 0), 0)}</span>}
                  </div>
                )}
                {shown.map((row) => {
                  const title = rowTitle(form, row);
                  const label = by < 0 ? title : options.filter((_, i) => i !== by).map((o) => o.values.find((v) => row.values.includes(v.id))?.text).join(' / ');
                  return (
                    <div key={row.key} className={cn('grid items-center gap-3 px-3 py-2', columns)}>
                      {tick(title, [row.key])}
                      <button type="button" aria-label={`Edit ${title}`} onClick={() => setOpen(row.key)} className={cn('group flex min-w-0 items-center gap-3 text-left', by >= 0 && 'sm:pl-6')}>
                        <Picture src={row.image} />
                        <span className="min-w-0">
                          <span className="block truncate underline-offset-4 group-hover:underline">{label}</span>
                          {row.sku && <span className="block truncate text-xs text-muted-foreground">{row.sku}</span>}
                        </span>
                      </button>
                      <Input aria-label={`Price of ${title}`} {...number} placeholder="0" value={row.price} onChange={(e) => change([row.key], { price: e.target.value })} />
                      {physical &&
                        (row.tracked ? (
                          <Input
                            aria-label={`Quantity of ${title}`}
                            type="number"
                            inputMode="numeric"
                            min={0}
                            step={1}
                            placeholder="0"
                            value={row.stock[place] ?? ''}
                            onChange={(e) => change([row.key], (r) => ({ stock: { ...r.stock, [place]: e.target.value } }))}
                          />
                        ) : (
                          <span className="text-xs text-muted-foreground">Not counted</span>
                        ))}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-muted-foreground">
        {physical && <span>{rows.reduce((sum, r) => sum + (r.tracked ? totalStock(r) : 0), 0)} in stock{places.length > 0 && ' at all locations'}</span>}
        {left < 0 || (left === 0 && rows.length > limit) ? (
          <Button type="button" variant="outline" size="sm" onClick={() => setLimit(limit + SHOWN)}>
            Show more
          </Button>
        ) : null}
        {missing > 0 && (
          <Button type="button" variant="outline" size="sm" onClick={() => edit(addMissing)}>
            Add {missing} missing {missing === 1 ? 'combination' : 'combinations'}
          </Button>
        )}
      </div>
      {rows.length > MAX_VARIANTS && <Notice tone="error">A product can have up to {MAX_VARIANTS} variants.</Notice>}

      <Panel open={!!opened} onClose={() => setOpen(null)} title={opened ? rowTitle(form, opened) : ''} size="lg">
        {opened && (
          <div className="space-y-6">
            <PhotoChoice images={form.images} value={opened.image} onChange={(image, added) => {
              change([opened.key], { image });
              if (added) edit((f) => ({ images: [...f.images, added] }));
            }} />
            <PriceFields row={opened} set={(c) => change([opened.key], c)} taxRate={taxRate} />
            <StockFields row={opened} set={(c) => change([opened.key], c)} places={places} physical={physical} />
            {physical && <WeightField row={opened} set={(c) => change([opened.key], c)} />}
            <div className="flex justify-between gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={rows.length === 1}
                onClick={() => {
                  setOpen(null);
                  edit((f) => ({ rows: f.rows.filter((r) => r.key !== opened.key) }));
                }}
              >
                Remove variant
              </Button>
              <Button type="button" onClick={() => setOpen(null)}>
                Done
              </Button>
            </div>
          </div>
        )}
      </Panel>
      <Panel open={bulk} onClose={() => setBulk(false)} title={`Edit ${selected.length} ${selected.length === 1 ? 'variant' : 'variants'}`}>
        <BulkEdit
          form={form}
          physical={physical}
          places={places}
          onApply={(changes) => {
            change(chosen, changes);
            setBulk(false);
          }}
        />
      </Panel>
    </div>
  );
}

/** Sets the price of a whole group when it is left, so that a half-typed one changes nothing. */
function GroupPrice({ name, value, onChange }: { name: string; value: string; onChange: (price: string) => void }) {
  const mixed = value.includes('to');
  const [text, setText] = useState(mixed ? '' : value);
  const apply = () => text.trim() !== '' && text !== value && onChange(text);
  return (
    <Input
      aria-label={`Price of all ${name}`}
      {...number}
      placeholder={value || '0'}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={apply}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        apply();
      }}
    />
  );
}

function PhotoChoice({ images, value, onChange }: { images: string[]; value: string | null; onChange: (image: string | null, added?: string) => void }) {
  const all = value && !images.includes(value) ? [value, ...images] : images;
  return (
    <div className="space-y-3">
      {all.length > 0 && (
        <div role="group" aria-label="Photo of this variant" className="flex flex-wrap gap-2">
          {all.map((src, i) => (
            <button
              key={src}
              type="button"
              aria-label={`Photo ${i + 1}`}
              aria-pressed={src === value}
              onClick={() => onChange(src === value ? null : src)}
              className="size-16 overflow-hidden rounded-lg border-2 border-transparent aria-pressed:border-foreground"
            >
              <img src={src} alt="" className="size-full object-cover" />
            </button>
          ))}
        </div>
      )}
      <ImagePicker label={all.length ? 'Or add another photo' : 'Photo'} images={[]} onChange={([src]) => src && onChange(src, images.includes(src) ? undefined : src)} />
    </div>
  );
}

const BULK = {
  price: 'Price in ₹',
  compare: 'Price before the sale in ₹',
  cost: 'Cost in ₹',
  stock: 'Quantity',
  weight: 'Weight in grams',
  tracked: 'Count the stock',
  sellEmpty: 'Keep selling when out of stock',
  image: 'Photo',
};

function BulkEdit({ form, physical, places, onApply }: { form: ProductForm; physical: boolean; places: Place[]; onApply: (changes: (row: Row) => Partial<Row>) => void }) {
  const [field, setField] = useState<keyof typeof BULK>('price');
  const [value, setValue] = useState('');
  const [how, setHow] = useState('set');
  const [place, setPlace] = useState('');
  const isMoney = field === 'price' || field === 'compare' || field === 'cost';
  const isChoice = field === 'tracked' || field === 'sellEmpty';
  const changes = (row: Row): Partial<Row> => {
    if (isChoice) return { [field]: value !== 'no' };
    if (field === 'image') return { image: value || null };
    if (field === 'stock') return { stock: { ...row.stock, [place]: how === 'add' ? String(Math.max((Number(row.stock[place]) || 0) + Number(value), 0)) : value } };
    if (isMoney && how !== 'set') {
      const now = Number(row[field]);
      if (row[field].trim() === '') return {};
      const next = how === 'percent' ? now * (1 + Number(value) / 100) : now + Number(value);
      return { [field]: String(Math.max(Math.round(next * 100) / 100, 0)) };
    }
    return { [field]: value };
  };
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        // A panel sits inside the form of the product.
        e.stopPropagation();
        onApply(changes);
      }}
    >
      <SelectField
        label="What to change"
        value={field}
        onChange={(e) => {
          setField(e.target.value as keyof typeof BULK);
          setValue('');
          setHow('set');
        }}
      >
        {Object.entries(BULK)
          .filter(([key]) => physical || !['stock', 'weight', 'tracked', 'sellEmpty'].includes(key))
          .map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
      </SelectField>
      {(isMoney || field === 'stock') && (
        <SelectField label="How" value={how} onChange={(e) => setHow(e.target.value)}>
          <option value="set">Set to</option>
          <option value="add">Add or take away</option>
          {isMoney && <option value="percent">Change by a percentage</option>}
        </SelectField>
      )}
      {field === 'stock' && places.length > 0 && (
        <SelectField label="At" value={place} onChange={(e) => setPlace(e.target.value)}>
          <option value="">Main location</option>
          {places.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </SelectField>
      )}
      {isChoice ? (
        <SelectField label={BULK[field]} value={value || 'yes'} onChange={(e) => setValue(e.target.value)}>
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </SelectField>
      ) : field === 'image' ? (
        <Field label="Photo" hint={form.images.length ? undefined : 'Add photos to the product first.'}>
          {(field) => (
            <div {...field} className="flex flex-wrap gap-2">
              {form.images.map((src, i) => (
                <button key={src} type="button" aria-label={`Photo ${i + 1}`} aria-pressed={src === value} onClick={() => setValue(src === value ? '' : src)} className="size-16 overflow-hidden rounded-lg border-2 border-transparent aria-pressed:border-foreground">
                  <img src={src} alt="" className="size-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </Field>
      ) : (
        <TextField
          label={how === 'percent' ? 'Percent' : BULK[field]}
          hint={how === 'set' ? undefined : 'A minus takes away.'}
          type="number"
          step={field === 'stock' ? 1 : 'any'}
          min={how === 'set' ? 0 : undefined}
          required={field === 'price' || how !== 'set'}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      )}
      <Button type="submit">Apply</Button>
    </form>
  );
}

/** Removing variants that are saved also removes their stock, so it takes a yes. */
export async function confirmRemoved(before: Row[], form: ProductForm): Promise<boolean> {
  const kept = new Set(form.rows.map((r) => r.id));
  const gone = before.filter((r) => r.id && !kept.has(r.id));
  if (!gone.length) return true;
  const units = gone.reduce((sum, r) => sum + (r.tracked ? totalStock(r) : 0), 0);
  return ask({
    title: `Remove ${gone.length} ${gone.length === 1 ? 'variant' : 'variants'}?`,
    text: units ? `The ${units} in stock of ${gone.length === 1 ? 'it' : 'them'} will no longer be counted.` : 'Orders that have them stay as they are.',
    action: 'Save and remove',
    danger: true,
  });
}
