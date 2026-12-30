'use client';

import { Check, Minus, Plus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { cn } from 'cn';
import { Link } from '@/components/link';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { money } from '@/lib/format';
import { perUnit } from '@/lib/unit-price';
import { addToCart } from '@/lib/shop-client';
import type { Product, Variant } from '@/lib/shop-types';
import { Picture } from './picture';
import { Price } from './price';
import { WishButton } from './wish-button';

export function Quantity({ value, onChange, label }: { value: number; onChange: (value: number) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex h-10 items-center rounded-md border pointer-coarse:h-11">
      <Button type="button" variant="ghost" size="icon" aria-label="One fewer" disabled={value <= 1} onClick={() => onChange(value - 1)}>
        <Minus />
      </Button>
      <span aria-live="polite" className="min-w-7 text-center text-sm tabular-nums">
        {value}
      </span>
      <Button type="button" variant="ghost" size="icon" aria-label="One more" disabled={value >= 99} onClick={() => onChange(value + 1)}>
        <Plus />
      </Button>
    </div>
  );
}

function Choices({ label, options, value, onChange }: {
  label: string;
  options: { value: string; label: string; inStock: boolean }[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <p className="mb-2 text-sm font-medium">{label}</p>
      <ToggleGroup
        type="single"
        variant="outline"
        spacing={2}
        aria-label={label}
        value={value}
        onValueChange={(next) => next && onChange(next)}
        className="flex-wrap"
      >
        {options.map((option) => (
          <ToggleGroupItem
            key={option.value}
            value={option.value}
            className="h-10 min-w-11 px-4 data-[state=on]:border-foreground data-[state=on]:bg-foreground data-[state=on]:text-background pointer-coarse:h-11"
          >
            <span className={cn(!option.inStock && 'line-through opacity-60')}>{option.label}</span>
            {!option.inStock && <span className="sr-only">, sold out</span>}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

/** The photos and everything needed to choose and buy. The two depend on each other. */
/** `photos` is how they are laid out: small ones below or on the left of a large one, or all of them large. */
export function BuyBox({ product, photos = 'thumbs', heading, note, children }: { product: Product; photos?: 'thumbs' | 'left' | 'stack' | 'pairs'; heading: ReactNode; note: string; children: ReactNode }) {
  const { variants, option_names: names } = product;
  const images = [...new Set([...product.images, ...variants.map((v) => v.image_url)].filter((src) => !!src))] as string[];
  const [chosen, setChosen] = useState<Variant | undefined>(() => variants.find((v) => v.in_stock) ?? variants[0]);
  const [photo, setPhoto] = useState(chosen?.image_url || images[0] || null);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);

  const each = chosen ? perUnit(chosen.price_cents, chosen.unit_price) : null;

  // Separate pickers need every variant to have a value for each option.
  const separate = names.length > 0 && variants.length > 0 && variants.every((v) => v.option_values.length === names.length);
  /** The variant with this value and the other values that are chosen now. */
  const match = (option: number, value: string) =>
    variants.find((v) => v.option_values.every((own, i) => own === (i === option ? value : chosen?.option_values[i])));

  const choose = (variant?: Variant) => {
    if (!variant) return;
    setChosen(variant);
    setAdded(false);
    if (variant.image_url) setPhoto(variant.image_url);
  };
  const chooseValue = (option: number, value: string) => {
    // Not every combination has to exist. Go to one that does, in stock if possible.
    const same = variants.filter((v) => v.option_values[option] === value);
    choose(match(option, value) ?? same.find((v) => v.in_stock) ?? same[0]);
  };

  const all = (photos === 'stack' || photos === 'pairs') && images.length > 1;
  return (
    <div className={cn('grid gap-8 md:grid-cols-2 lg:gap-14', all && 'lg:grid-cols-[1.35fr_1fr]')}>
      <div className={cn('min-w-0 md:sticky md:top-32 md:self-start', photos === 'left' && 'md:flex md:flex-row-reverse md:gap-4')}>
        {all && (
          <ul aria-label="Photos" className={cn('max-md:push-row md:grid md:gap-4', photos === 'pairs' && 'md:grid-cols-2')}>
            {/* The one that was chosen comes first, so that it is in sight. */}
            {[...images].sort((a, b) => Number(b === photo) - Number(a === photo)).map((src, i) => (
              <li key={src} className={cn('overflow-hidden rounded-[calc(var(--radius)*1.4)] bg-muted [aspect-ratio:var(--photo-shape,1/1)] max-md:w-[86%]', photos === 'pairs' && images.length % 2 === 1 && i === 0 && 'md:col-span-2')}>
                <Picture src={src} alt={i === 0 ? product.title : ''} eager={i === 0} />
              </li>
            ))}
          </ul>
        )}
        {!all && (
          <div className="min-w-0 flex-1 overflow-hidden rounded-[calc(var(--radius)*1.4)] bg-muted [aspect-ratio:var(--photo-shape,1/1)]">
            <Picture src={photo} alt={product.title} eager />
          </div>
        )}
        {!all && images.length > 1 && (
          <ul aria-label="Photos" className={cn('flex gap-3 p-0.5', photos === 'left' ? 'max-md:mt-3 max-md:overflow-x-auto md:max-h-[80vh] md:flex-col md:overflow-y-auto' : 'mt-3 overflow-x-auto')}>
            {images.map((src, i) => (
              <li key={src} className="shrink-0">
                <button
                  type="button"
                  aria-label={`Photo ${i + 1}`}
                  aria-pressed={src === photo}
                  onClick={() => setPhoto(src)}
                  className="size-16 overflow-hidden rounded-lg border-2 border-transparent bg-muted aria-pressed:border-foreground"
                >
                  <Picture src={src} alt="" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className={cn('min-w-0 space-y-6', all && 'md:sticky md:top-32 md:self-start')}>
        <div>
          {heading}
          {chosen && (
            <p className="mt-4 text-xl font-medium">
              <Price variant={chosen} />
            </p>
          )}
          {each !== null && chosen?.unit_price && (
            <p className="mt-1 text-sm text-muted-foreground">
              {money(each)} for {chosen.unit_price.per} {chosen.unit_price.per_unit}
            </p>
          )}
          <p className="mt-1 text-sm text-muted-foreground">{note}</p>
        </div>

        {separate
          ? names.map((name, i) => (
              <Choices
                key={name}
                label={name}
                value={chosen?.option_values[i] ?? ''}
                onChange={(value) => chooseValue(i, value)}
                options={[...new Set(variants.map((v) => v.option_values[i]))].map((value) => ({
                  value,
                  label: value,
                  inStock: Boolean(match(i, value)?.in_stock),
                }))}
              />
            ))
          : variants.length > 1 && (
              <Choices
                label="Option"
                value={chosen?.sku ?? ''}
                onChange={(sku) => choose(variants.find((v) => v.sku === sku))}
                options={variants.map((v) => ({ value: v.sku, label: v.title, inStock: v.in_stock }))}
              />
            )}

        <div>
          <div className="flex flex-wrap gap-3">
            <Quantity label="Quantity" value={qty} onChange={setQty} />
            <Button
              size="lg"
              className="solid min-w-36 flex-1"
              disabled={!chosen?.in_stock}
              onClick={() => {
                if (!chosen) return;
                addToCart(product, chosen, qty);
                setAdded(true);
              }}
            >
              {chosen?.in_stock ? 'Add to cart' : 'Sold out'}
            </Button>
            <WishButton id={product.id} title={product.title} size="icon-lg" />
          </div>
          <p role="status" className="mt-3 flex min-h-6 items-center gap-2 text-sm">
            {added && (
              <>
                <Check aria-hidden className="size-4 text-success" /> Added to your cart.
                <Link href="/cart" className="underline underline-offset-4">
                  Go to cart
                </Link>
              </>
            )}
          </p>
        </div>
        {children}
      </div>
    </div>
  );
}
