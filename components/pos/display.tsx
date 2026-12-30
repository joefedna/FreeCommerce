'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Maximize } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { UpiQr } from '@/components/upi-qr';
import { money } from '@/lib/format';
import { channel, type Screen, type Shown } from '@/lib/pos/device';
import { storeTheme } from '@/lib/theme';

type InCart = Extract<Shown, { view: 'cart' }>;

/** For a second screen that faces the customer, in the look of the store. It only shows what the till in the other window tells it. */
export function Display() {
  const [screen, setScreen] = useState<Screen | null>(null);
  useEffect(() => {
    const line = channel();
    if (!line) return;
    line.onmessage = (e) => {
      if (e.data !== 'hello') setScreen(e.data);
    };
    line.postMessage('hello');
    return () => line.close();
  }, []);

  if (!screen) {
    return (
      <main className="flex h-svh flex-col items-center justify-center gap-3 p-8 text-center">
        <h1 className="text-3xl font-semibold">Customer screen</h1>
        <p className="max-w-md text-lg text-balance text-muted-foreground">Open the point of sale in another window of this device, and it shows up here.</p>
      </main>
    );
  }
  const { shown } = screen;
  const { className, style } = storeTheme(screen.brand);
  return (
    <div className={className} style={style}>
      <main className="h-svh overflow-hidden bg-background text-foreground">
        {shown.view === 'idle' && <Welcome screen={screen} />}
        {shown.view === 'cart' && <InProgress screen={screen} cart={shown} />}
        {shown.view === 'done' && <Thanks shown={shown} />}
      </main>
    </div>
  );
}

const StoreName = ({ screen: { store, brand }, className }: { screen: Screen; className: string }) =>
  brand.logo_url ? <img src={brand.logo_url} alt={store} className="max-h-[1.6em] max-w-[70%] object-contain object-left" /> : <span className={className}>{store}</span>;

// ------------------------------------------------------------
// Nobody is paying: a welcome, with photos from the store. No names or prices, which would look like a bill
// ------------------------------------------------------------

function Welcome({ screen }: { screen: Screen }) {
  // One or two would look like something that was picked for the customer.
  const photos = screen.photos.length < 3 ? [] : screen.photos;
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (photos.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => setAt((n) => n + 1), 7000);
    return () => clearInterval(timer);
  }, [photos.length]);
  const now = photos.length ? at % photos.length : -1;
  return (
    <div className={cn('grid h-full', !photos.length ? 'bg-primary text-primary-foreground' : 'landscape:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] portrait:grid-rows-[auto_minmax(0,1fr)]')}>
      <div className="flex flex-col justify-between gap-10 p-[clamp(1.5rem,4vw,4.5rem)]">
        <h1 className="font-heading text-[clamp(2.5rem,5.2vw,6rem)] leading-[1.05] font-semibold tracking-tight text-balance">
          <StoreName screen={screen} className="" />
        </h1>
        <p className="text-[clamp(1.5rem,2.6vw,3rem)] leading-snug opacity-70">Welcome</p>
        <FullScreen />
      </div>
      {photos.length > 0 && (
        <div className="relative overflow-hidden bg-muted">
          {photos.map((photo, i) => (
            <img
              key={photo}
              src={photo}
              alt=""
              className={cn('absolute inset-0 size-full object-cover motion-safe:transition-opacity motion-safe:duration-1000', i === now ? 'opacity-100' : 'opacity-0')}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** Browsers only fill the screen when someone asks for it. */
function FullScreen() {
  const [can, setCan] = useState(false);
  useEffect(() => {
    const look = () => setCan(document.fullscreenEnabled && !document.fullscreenElement);
    look();
    document.addEventListener('fullscreenchange', look);
    return () => document.removeEventListener('fullscreenchange', look);
  }, []);
  if (!can) return null;
  return (
    <Button variant="ghost" className="fixed bottom-3 left-3 opacity-60 hover:bg-transparent hover:text-current hover:opacity-100 dark:hover:bg-transparent" onClick={() => void document.documentElement.requestFullscreen().catch(() => {})}>
      <Maximize />
      Fill the screen
    </Button>
  );
}

// ------------------------------------------------------------
// The cart, and what there is to pay
// ------------------------------------------------------------

/** A long amount gets smaller letters, so that it stays on one line. */
const Big = ({ cents }: { cents: number }) => {
  const text = money(cents);
  return (
    <p className={cn('font-heading leading-none font-semibold tracking-tight tabular-nums', text.length > 9 ? 'text-[clamp(2.25rem,5vw,5.5rem)]' : 'text-[clamp(3rem,7vw,8rem)]')}>{text}</p>
  );
};

function InProgress({ screen, cart }: { screen: Screen; cart: InCart }) {
  const { lines, pay, discount, shipping_cents, total_cents } = cart;
  const list = useRef<HTMLUListElement>(null);
  const before = useRef(new Map<string, number>());
  const [latest, setLatest] = useState('');
  // Shows the line that was just added or changed.
  useEffect(() => {
    const changed = lines.filter((l) => before.current.get(l.key) !== l.qty).at(-1);
    before.current = new Map(lines.map((l) => [l.key, l.qty]));
    if (!changed) return;
    setLatest(changed.key);
    list.current?.children[lines.indexOf(changed)]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [lines]);
  const count = lines.reduce((n, l) => n + l.qty, 0);
  const saved = (discount?.amount_cents ?? 0) + lines.reduce((sum, l) => sum + Math.max(l.full_price_cents - l.price_cents, 0) * l.qty, 0);

  return (
    <div className="grid h-full landscape:grid-cols-[minmax(0,11fr)_minmax(0,9fr)] portrait:grid-rows-[minmax(0,1fr)_auto]">
      <div className="flex min-h-0 flex-col">
        <h1 className="flex items-center px-[clamp(1.25rem,3vw,3.5rem)] pt-[clamp(1.25rem,2.6vw,3rem)] pb-4 font-heading text-[clamp(1.5rem,2.4vw,2.75rem)] font-semibold tracking-tight">
          <StoreName screen={screen} className="truncate" />
        </h1>
        <ul ref={list} className="min-h-0 flex-1 overflow-y-auto px-[clamp(1.25rem,3vw,3.5rem)] pb-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {lines.map((l) => (
            <li
              key={l.key}
              className={cn(
                'flex items-center gap-[clamp(0.75rem,1.4vw,1.5rem)] border-b py-[clamp(0.75rem,1.3vw,1.25rem)] text-[clamp(1.05rem,1.55vw,1.75rem)] leading-snug last:border-0 motion-safe:animate-in motion-safe:duration-300 motion-safe:fade-in motion-safe:slide-in-from-bottom-2',
                latest === l.key && 'font-medium'
              )}
            >
              {l.image ? (
                <img src={l.image} alt="" className="size-[clamp(3.5rem,5.4vw,6rem)] shrink-0 rounded-lg object-cover" />
              ) : (
                <span aria-hidden className="flex size-[clamp(3.5rem,5.4vw,6rem)] shrink-0 items-center justify-center rounded-lg bg-muted font-heading text-[1.3em] text-muted-foreground">
                  {l.title.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 break-words">{l.title}</span>
                {l.qty > 1 && <span className="block text-[0.8em] font-normal text-muted-foreground tabular-nums">{`${l.qty} × ${money(l.price_cents)}`}</span>}
              </span>
              <span className="shrink-0 text-right tabular-nums">
                {money(l.price_cents * l.qty)}
                {l.full_price_cents > l.price_cents && <s className="block text-[0.8em] font-normal text-muted-foreground">{money(l.full_price_cents * l.qty)}</s>}
              </span>
            </li>
          ))}
        </ul>
      </div>

      {/* The colour of the store is for the one number that matters. */}
      <div className="flex min-h-0 flex-col justify-between gap-6 bg-primary p-[clamp(1.25rem,3vw,3.5rem)] text-primary-foreground portrait:gap-4">
        {pay ? (
          <>
            <div>
              <p className="mb-2 text-[clamp(1.1rem,1.6vw,1.75rem)]">Scan to pay</p>
              <Big cents={pay.amount_cents} />
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center">
              <UpiQr uri={pay.uri} label={`QR code to pay ${money(pay.amount_cents)}`} className="aspect-square max-h-full w-full max-w-[min(26rem,48svh)] rounded-2xl border-0 p-1" />
            </div>
            <div className="text-[clamp(1rem,1.4vw,1.5rem)] leading-snug">
              <p className="font-medium break-words">{pay.payee}</p>
              <p className="break-all opacity-80">{pay.upi_id}</p>
            </div>
          </>
        ) : (
          <>
            <Notes>
              {discount && <Note label={discount.label} value={`-${money(discount.amount_cents)}`} />}
              {shipping_cents > 0 && <Note label="Shipping" value={money(shipping_cents)} />}
            </Notes>
            <div>
              <p className="mb-3 text-[clamp(1.1rem,1.6vw,1.75rem)]">{count === 1 ? '1 item' : `${count} items`}</p>
              <Big cents={total_cents} />
              {saved > 0 && <p className="mt-4 text-[clamp(1.1rem,1.6vw,1.75rem)] font-medium">You save {money(saved)}</p>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const Notes = ({ children }: { children: ReactNode }) => <dl className="space-y-2 text-[clamp(1rem,1.4vw,1.5rem)]">{children}</dl>;
const Note = ({ label, value }: { label: string; value: string }) => (
  <div className="flex justify-between gap-4">
    <dt className="min-w-0 break-words">{label}</dt>
    <dd className="shrink-0 tabular-nums">{value}</dd>
  </div>
);

// ------------------------------------------------------------

function Thanks({ shown: { total_cents, change_cents } }: { shown: Extract<Shown, { view: 'done' }> }) {
  return (
    <div className="flex h-full flex-col justify-between gap-8 bg-primary p-[clamp(1.5rem,5vw,6rem)] text-primary-foreground motion-safe:animate-in motion-safe:duration-500 motion-safe:fade-in">
      <p className="flex items-center gap-3 text-[clamp(1.25rem,2vw,2.25rem)] tabular-nums">
        <Check className="size-[1.4em]" />
        {money(total_cents)} paid
      </p>
      <div>
        {change_cents > 0 && (
          <div className="mb-[clamp(1.5rem,4vw,4rem)]">
            <p className="mb-2 text-[clamp(1.25rem,2vw,2.25rem)]">Your change</p>
            <Big cents={change_cents} />
          </div>
        )}
        <h1 className="font-heading text-[clamp(3rem,9vw,10rem)] leading-[0.95] font-semibold tracking-tight">Thank you</h1>
      </div>
    </div>
  );
}
