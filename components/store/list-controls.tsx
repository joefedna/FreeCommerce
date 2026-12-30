'use client';

import { SlidersHorizontal, X } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ProductGrid } from '@/components/store/product-card';
import { SubmitButton } from '@/components/submit-button';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { useAction } from '@/hooks/use-action';
import { apiQuery, listAddress, SORTS, type Filters } from '@/lib/listing';
import { shop } from '@/lib/shop-client';
import type { Category, Product } from '@/lib/shop-types';

export function ListControls({ filters, total, order }: { filters: Filters; total: number; order: Category['sort'] }) {
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const go = (next: Filters) => router.push(listAddress(path, next), { scroll: false });

  const apply = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '') || undefined;
    const yes = (name: string) => (form.get(name) ? 'true' : undefined);
    setOpen(false);
    go({ ...filters, min: text('min'), max: text('max'), in_stock: yes('in_stock'), on_sale: yes('on_sale') });
  };

  const active = [
    filters.tag && { label: filters.tag, without: { tag: undefined } },
    filters.min && { label: `From ₹${filters.min}`, without: { min: undefined } },
    filters.max && { label: `Up to ₹${filters.max}`, without: { max: undefined } },
    filters.in_stock && { label: 'In stock', without: { in_stock: undefined } },
    filters.on_sale && { label: 'On sale', without: { on_sale: undefined } },
  ].filter((f) => !!f);

  return (
    <div className="mb-6 space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <p className="w-full text-sm text-muted-foreground tabular-nums sm:mr-auto sm:w-auto">
          {total} {total === 1 ? 'product' : 'products'}
        </p>
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="outline">
              <SlidersHorizontal /> Filters
            </Button>
          </SheetTrigger>
          <SheetContent>
            <form onSubmit={apply} className="flex h-full flex-col">
              <SheetHeader>
                <SheetTitle>Filters</SheetTitle>
                <SheetDescription>Narrow down what you see.</SheetDescription>
              </SheetHeader>
              <FieldGroup className="flex-1 overflow-y-auto px-4">
                <div className="grid grid-cols-2 gap-4">
                  {(['min', 'max'] as const).map((name) => (
                    <Field key={name}>
                      <FieldLabel htmlFor={`filter-${name}`}>{name === 'min' ? 'Lowest price' : 'Highest price'}</FieldLabel>
                      <Input
                        id={`filter-${name}`}
                        name={name}
                        type="number"
                        min={0}
                        inputMode="numeric"
                        placeholder="₹"
                        defaultValue={filters[name]}
                      />
                    </Field>
                  ))}
                </div>
                {(['in_stock', 'on_sale'] as const).map((name) => (
                  <Field key={name} orientation="horizontal">
                    <Checkbox id={`filter-${name}`} name={name} value="true" defaultChecked={!!filters[name]} />
                    <FieldLabel htmlFor={`filter-${name}`}>{name === 'in_stock' ? 'Only in stock' : 'Only on sale'}</FieldLabel>
                  </Field>
                ))}
              </FieldGroup>
              <SheetFooter>
                <Button type="submit">Show products</Button>
              </SheetFooter>
            </form>
          </SheetContent>
        </Sheet>
        <Select value={filters.sort ?? order} onValueChange={(sort) => go({ ...filters, sort: sort === order ? undefined : sort })}>
          <SelectTrigger aria-label="Sort by" className="min-w-44 flex-1 sm:flex-none">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries({ ...(order === 'manual' && { manual: 'Featured' }), ...SORTS }).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {active.length > 0 && (
        <ul aria-label="Filters in use" className="flex flex-wrap gap-2">
          {active.map(({ label, without }) => (
            <li key={label}>
              <Button variant="secondary" size="sm" className="rounded-full" onClick={() => go({ ...filters, ...without })}>
                {label} <X aria-hidden />
                <span className="sr-only">Remove filter</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The first page comes from the server. The rest are added here. */
export function MoreProducts({ filters, category, shown, total, perRow }: { filters: Filters; category?: string; shown: number; total: number; perRow?: number }) {
  const [more, setMore] = useState<Product[]>([]);
  const { busy, error, run } = useAction();
  const count = shown + more.length;
  const load = () =>
    run(async () => {
      const { items } = await shop.products(apiQuery(filters, category, count));
      setMore((before) => [...before, ...items]);
    });
  return (
    <>
      {more.length > 0 && (
        <div className="mt-8">
          <ProductGrid products={more} perRow={perRow} />
        </div>
      )}
      {count < total && (
        <div className="mt-10 text-center">
          <SubmitButton type="button" variant="outline" size="lg" busy={busy} onClick={load}>
            Show more
          </SubmitButton>
          <p role="alert" className="mt-3 text-sm text-destructive">
            {error}
          </p>
        </div>
      )}
    </>
  );
}
