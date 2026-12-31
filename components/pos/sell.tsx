'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Camera, Minus, Package, Plus, SearchX, ShoppingCart, UserPlus, UserRound } from 'lucide-react';
import { cn } from 'cn';
import { ask } from '@/components/admin/ask';
import { SearchField } from '@/components/admin/ui';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { money } from '@/lib/format';
import type { PosProduct, Variant } from '@/lib/pos/api';
import { EMPTY, findCode, isEmpty, isReduced, lineOf, usualPrices, variantTitle, withNewPrices, type Line } from '@/lib/pos/cart';
import { shownCart } from '@/lib/pos/device';
import { usePos } from '@/lib/pos/use-pos';
import { CustomerPicker, CustomItem, DiscountEditor, LineEditor, NoteEditor, SavedCarts, Stock, VariantPicker } from './dialogs';
import { Done, Pay, type Finished } from './pay';
import { CameraScanner, canScan, useScanner } from './scan';

const PAGE = 60;
type Open = 'custom' | 'customer' | 'discount' | 'note' | 'saved' | 'camera' | null;

export function Sell() {
  const { boot, rights, products, cart, change, totals, pricing, problem, view, show } = usePos();
  const [step, setStep] = useState<'cart' | 'pay'>('cart');
  const [done, setDone] = useState<Finished | null>(null);
  const [open, setOpen] = useState<Open>(null);
  const [picking, setPicking] = useState<PosProduct | null>(null);
  const [editing, setEditing] = useState<Line | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [said, setSaid] = useState('');
  const close = () => setOpen(null);
  const selling = view === 'sell' && step === 'cart' && !done;

  const add = (line: Line) => {
    const known = !line.custom && cart.lines.find((l) => l.key === line.key);
    change({ lines: known ? cart.lines.map((l) => (l === known ? { ...l, qty: l.qty + 1 } : l)) : [...cart.lines, line] });
    setSaid(`${line.title} added`);
    return `${line.title} added`;
  };
  const pick = (p: PosProduct, v: Variant) => {
    setPicking(null);
    return add(lineOf(p, v));
  };
  const choose = (p: PosProduct) => (p.variants.length === 1 ? pick(p, p.variants[0]) : setPicking(p));
  const scan = (code: string) => {
    const hit = findCode(products, code);
    if (hit) return pick(hit.product, hit.variant);
    setSaid(`No product has the barcode ${code}`);
    return `No product has the barcode ${code}`;
  };
  useScanner(selling && !open && !picking && !editing, scan);

  // A price that was changed in the store meanwhile.
  useEffect(() => {
    const lines = withNewPrices(cart.lines, products);
    if (lines !== cart.lines) change({ lines });
  }, [products, cart.lines, change]);

  useEffect(() => {
    if (step === 'pay' || done) return;
    show(cart.lines.length ? shownCart(cart, totals) : { view: 'idle' });
  }, [cart, totals, step, done, show]);

  const ready = cart.lines.length > 0 && !pricing && !problem;
  const pay = () => {
    if (!ready) return;
    if (!cart.ref) change({ ref: crypto.randomUUID() });
    setStep('pay');
  };
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (!selling || open || picking || editing) return;
    const typing = (e.target as HTMLElement).closest('input, textarea, select');
    const run = (act: () => void) => {
      e.preventDefault();
      act();
    };
    if (e.key === '/' && !typing) run(() => document.getElementById('pos-search')?.focus());
    else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) run(pay);
    else if (e.altKey && e.code === 'KeyC') run(() => setOpen('custom'));
    else if (e.altKey && e.code === 'KeyD' && cart.lines.length) run(() => setOpen('discount'));
    else if (e.altKey && e.code === 'KeyU') run(() => setOpen('customer'));
    else if (e.altKey && e.code === 'KeyH') run(() => setOpen('saved'));
  };
  useEffect(() => {
    const press = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);

  if (done) {
    return (
      <Done
        sale={done}
        onNew={() => {
          setDone(null);
          setCartOpen(false);
        }}
      />
    );
  }
  if (step === 'pay') {
    return (
      <Pay
        onBack={() => setStep('cart')}
        onDone={(sale) => {
          setDone(sale);
          setStep('cart');
          change(EMPTY);
        }}
      />
    );
  }

  const setQty = (line: Line, qty: number) => change({ lines: qty > 0 ? cart.lines.map((l) => (l.key === line.key ? { ...l, qty } : l)) : cart.lines.filter((l) => l.key !== line.key) });

  return (
    <div className="flex h-full">
      <p role="status" className="sr-only">
        {said}
      </p>
      <Catalogue className={cn(cartOpen && 'max-md:hidden')} onChoose={choose} onScan={scan} onCustom={() => setOpen('custom')} onCamera={() => setOpen('camera')}>
        <div className="border-t p-3 md:hidden">
          <Button className="h-12 w-full justify-between px-4 text-base" onClick={() => setCartOpen(true)}>
            <span className="flex items-center gap-2">
              <ShoppingCart className="size-5" />
              {totals.count === 1 ? '1 item' : `${totals.count} items`}
            </span>
            <span className="tabular-nums">{money(totals.total)}</span>
          </Button>
        </div>
      </Catalogue>

      <section aria-label="This sale" className={cn('flex min-h-0 w-full flex-col md:w-80 md:shrink-0 md:border-l lg:w-96', !cartOpen && 'max-md:hidden')}>
        <div className="flex items-center gap-1 border-b p-2">
          <Button variant="ghost" size="icon" className="md:hidden" aria-label="Back to the products" onClick={() => setCartOpen(false)}>
            <ArrowLeft />
          </Button>
          <Button variant="ghost" className="min-w-0 flex-1 justify-start px-2" onClick={() => setOpen('customer')}>
            {cart.customer ? <UserRound /> : <UserPlus />}
            <span className="truncate">{cart.customer ? cart.customer.name || cart.customer.phone || cart.customer.email || cart.customer.gstin : 'Add customer'}</span>
          </Button>
          <Button variant="ghost" className="px-2" onClick={() => setOpen('saved')}>
            {cart.lines.length ? 'Set aside' : 'Pick up'}
          </Button>
          {!isEmpty(cart) && (
            <Button
              variant="ghost"
              className="px-2"
              onClick={async () => {
                const text = cart.credit ? `The store credit ${cart.credit.code} stays valid. Write it down for the customer.` : undefined;
                if (await ask({ title: 'Clear this sale?', text, action: 'Clear', danger: true })) change(EMPTY);
              }}
            >
              Clear
            </Button>
          )}
        </div>

        <ul className="min-h-0 flex-1 divide-y overflow-y-auto px-3">
          {!cart.lines.length && (
            <li>
              <EmptyState inside icon={ShoppingCart} title="No items yet" text="Tap a product or scan a barcode to start." />
            </li>
          )}
          {cart.lines.map((line) => (
            <CartLine key={line.key} line={line} onEdit={() => setEditing(line)} onQty={(qty) => setQty(line, qty)} />
          ))}
        </ul>

        <div className="space-y-2 border-t p-3 text-sm">
          {cart.credit && <Row label={`Store credit ${cart.credit.code}`} value={money(cart.credit.balance_cents)} />}
          {cart.lines.length > 0 && (
            <>
              <div className="-mx-2 flex">
                <Button variant="ghost" className="px-2" onClick={() => setOpen('discount')}>
                  {`${cart.discount && (rights.prices || 'code' in cart.discount) ? 'Change' : 'Add'} ${rights.prices ? 'discount' : 'discount code'}`}
                </Button>
                <Button variant="ghost" className="px-2" onClick={() => setOpen('note')}>
                  {cart.note ? 'Change note' : 'Add note'}
                </Button>
              </div>
              {problem && (
                <p role="alert" className="text-destructive">
                  {problem}
                </p>
              )}
              {!rights.prices && isReduced(cart) && (
                <Button variant="outline" className="w-full" onClick={() => change(usualPrices(cart))}>
                  Use the usual prices
                </Button>
              )}
              {(totals.discount > 0 || totals.shipping > 0) && <Row label="Items" value={money(totals.subtotal)} />}
              {totals.discount > 0 && <Row label={totals.label} value={`-${money(totals.discount)}`} />}
              {totals.shipping > 0 && <Row label="Shipping" value={money(totals.shipping)} />}
              {boot.gst_registered && totals.tax > 0 && <Row label="GST included" value={money(totals.tax)} />}
            </>
          )}
          <Button className="h-14 w-full justify-between px-5 text-lg" disabled={!ready} onClick={pay}>
            <span>{pricing ? 'Checking...' : 'Pay'}</span>
            <span className="tabular-nums">{money(totals.total)}</span>
          </Button>
        </div>
      </section>

      <VariantPicker product={picking} onPick={pick} onClose={() => setPicking(null)} />
      <LineEditor
        line={editing}
        onSave={(line) => {
          change({ lines: cart.lines.map((l) => (l.key === line.key ? line : l)) });
          setEditing(null);
        }}
        onRemove={() => {
          setQty(editing!, 0);
          setEditing(null);
        }}
        onClose={() => setEditing(null)}
      />
      <CustomItem
        open={open === 'custom'}
        title=""
        onAdd={(line) => {
          add(line);
          close();
        }}
        onClose={close}
      />
      <CustomerPicker open={open === 'customer'} onClose={close} />
      <DiscountEditor open={open === 'discount'} onClose={close} />
      <NoteEditor open={open === 'note'} onClose={close} />
      <SavedCarts open={open === 'saved'} onClose={close} />
      <CameraScanner open={open === 'camera'} onClose={close} onCode={scan} />
    </div>
  );
}

export const Row = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => (
  <p className={cn('flex justify-between gap-3', strong ? 'text-base font-semibold' : 'text-muted-foreground')}>
    <span className="min-w-0 break-words">{label}</span>
    <span className="shrink-0 tabular-nums">{value}</span>
  </p>
);

function CartLine({ line, onEdit, onQty }: { line: Line; onEdit: () => void; onQty: (qty: number) => void }) {
  const { products } = usePos();
  const stock = line.custom ? null : (products.flatMap((p) => p.variants).find((v) => v.sku === line.key)?.stock ?? null);
  const cut = line.full_price_cents > line.price_cents;
  return (
    <li className="py-2.5 text-sm">
      <button type="button" onClick={onEdit} className="flex w-full items-start justify-between gap-3 rounded-sm text-left hover:underline" aria-label={`Change ${line.title}`}>
        <span className="min-w-0 font-medium break-words">{line.title}</span>
        <span className="shrink-0 tabular-nums">{money(line.price_cents * line.qty)}</span>
      </button>
      <div className="mt-1 flex items-center justify-between gap-3">
        <span className="min-w-0 text-xs text-muted-foreground">
          {money(line.price_cents)} each {cut && <s>{money(line.full_price_cents)}</s>}
          {line.note && <span className="block break-words">{line.note}</span>}
          {stock !== null && line.qty > stock && <span className="block text-warning">{stock ? `Only ${stock} in stock here` : 'Not in stock here'}</span>}
        </span>
        <span className="flex shrink-0 items-center">
          <Button variant="outline" size="icon" aria-label={line.qty === 1 ? `Remove ${line.title}` : `One ${line.title} less`} onClick={() => onQty(line.qty - 1)}>
            <Minus />
          </Button>
          <span className="w-9 text-center tabular-nums">{line.qty}</span>
          <Button variant="outline" size="icon" aria-label={`One more ${line.title}`} disabled={line.qty >= 1000} onClick={() => onQty(line.qty + 1)}>
            <Plus />
          </Button>
        </span>
      </div>
    </li>
  );
}

function Catalogue({ className, onChoose, onScan, onCustom, onCamera, children }: {
  className?: string;
  onChoose: (p: PosProduct) => void;
  onScan: (code: string) => void;
  onCustom: () => void;
  onCamera: () => void;
  children: React.ReactNode;
}) {
  const { boot, products, cart } = usePos();
  const [q, setQ] = useState('');
  const [collection, setCollection] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [camera, setCamera] = useState(false);
  useEffect(() => setCamera(canScan()), []);

  const { collections } = boot;
  const children_ = (id: string | null) => collections.filter((c) => c.parent_id === id);
  // Its parents too, so that their rows stay open.
  const path: string[] = [];
  for (let id: string | null = collection || null; id && !path.includes(id); id = collections.find((c) => c.id === id)?.parent_id ?? null) path.unshift(id);

  const found = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const inside = new Set(collection ? [collection] : []);
    // A collection shows what is in the ones below it as well.
    for (const id of inside) for (const c of boot.collections) if (c.parent_id === id) inside.add(c.id);
    return products.filter((p) => {
      // A search looks everywhere.
      if (!words.length) return !collection || p.collections.some((id) => inside.has(id));
      const text = `${p.title} ${p.variants.map((v) => `${v.title} ${v.sku} ${v.barcode ?? ''}`).join(' ')}`.toLowerCase();
      return words.every((w) => text.includes(w));
    });
  }, [products, q, collection, boot.collections]);
  useEffect(() => setLimit(PAGE), [q, collection]);

  const enter = () => {
    if (!q.trim()) return;
    if (findCode(products, q)) onScan(q);
    else if (found.length === 1) onChoose(found[0]);
    else return;
    setQ('');
  };
  return (
    <div className={cn('flex min-w-0 flex-1 flex-col', className)}>
      <div className="flex gap-2 p-3">
        <SearchField
          id="pos-search"
          label="Search products"
          placeholder="Name, SKU or barcode"
          autoComplete="off"
          className="min-w-0"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') enter();
            if (e.key === 'Escape') setQ('');
          }}
        />
        {camera && (
          <Button variant="outline" size="icon" aria-label="Scan with the camera" onClick={onCamera}>
            <Camera />
          </Button>
        )}
        <Button variant="outline" onClick={onCustom}>
          <Plus />
          <span>
            Custom<span className="max-sm:hidden"> item</span>
          </span>
        </Button>
      </div>
      {collections.length > 0 && !q && (
        <div className="space-y-2 px-3 pb-3">
          {[null, ...path].map((parent, level) => {
            const row = children_(parent);
            if (!row.length) return null;
            return (
              <div key={parent ?? 'all'} role="group" aria-label={parent ? 'Collections inside it' : 'Collections'} className="flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {[{ id: parent ?? '', name: 'All' }, ...row].map((c) => {
                  const on = c.id === (parent ?? '') ? path.length === level : path[level] === c.id;
                  return (
                    <Button key={c.id || 'all'} variant={on ? 'default' : 'outline'} aria-pressed={on} onClick={() => setCollection(c.id)}>
                      {c.name}
                    </Button>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {!found.length ? (
          <EmptyState
            icon={products.length ? SearchX : Package}
            title={products.length ? 'No products match' : 'No products yet'}
            text={products.length ? 'Try other words, or sell it as a custom item.' : 'Add products in the dashboard, or sell custom items.'}
          >
            <Button onClick={onCustom}>
              <Plus /> Custom item
            </Button>
          </EmptyState>
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-3">
            {found.slice(0, limit).map((p) => (
              <Tile key={p.id} product={p} count={cart.lines.reduce((n, l) => n + (p.variants.some((v) => v.sku === l.key) ? l.qty : 0), 0)} onClick={() => onChoose(p)} />
            ))}
          </ul>
        )}
        {found.length > limit && (
          <Button variant="outline" className="mt-4 w-full" onClick={() => setLimit(limit + PAGE)}>
            Show more
          </Button>
        )}
      </div>
      {children}
    </div>
  );
}

function Tile({ product: p, count, onClick }: { product: PosProduct; count: number; onClick: () => void }) {
  const prices = p.variants.map((v) => v.price_cents);
  const low = Math.min(...prices);
  const single = p.variants.length === 1;
  const all = {
    stock: p.variants.some((v) => v.stock === null) ? null : p.variants.reduce((n, v) => n + v.stock!, 0),
    elsewhere: p.variants.reduce((n, v) => n + v.elsewhere, 0),
  };
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        aria-label={single ? `Add ${variantTitle(p, p.variants[0])}, ${money(low)}` : `Choose ${p.title}, ${p.variants.length} options`}
        className="group relative flex h-full w-full flex-col overflow-hidden rounded-lg border bg-card text-left outline-none hover:border-foreground/40 focus-visible:ring-[3px] focus-visible:ring-ring/50 active:bg-accent"
      >
        {p.image ? (
          <img src={p.image} alt="" loading="lazy" className="aspect-square w-full bg-muted object-cover" />
        ) : (
          <span aria-hidden className="flex aspect-square w-full items-center justify-center bg-muted text-3xl font-semibold text-muted-foreground">
            {p.title.slice(0, 1).toUpperCase()}
          </span>
        )}
        {count > 0 && (
          <span className="absolute top-2 right-2 min-w-6 rounded-full bg-primary px-1.5 text-center text-sm leading-6 font-medium text-primary-foreground tabular-nums">
            {count}
          </span>
        )}
        <span className="flex flex-1 flex-col gap-0.5 p-2.5 text-sm">
          <span className="line-clamp-2 leading-snug font-medium">{p.title}</span>
          <span className="mt-auto tabular-nums">
            {!single && low !== Math.max(...prices) && 'From '}
            {money(low)}
          </span>
          {!single && <span className="text-xs text-muted-foreground">{p.variants.length} options</span>}
          <Stock variant={all} />
        </span>
      </button>
    </li>
  );
}
