'use client';

import { QueryClient, QueryClientProvider, keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardList, CloudOff, Lock, LogOut, LayoutDashboard, Monitor, Moon, Settings, ShoppingCart, Sun, Banknote, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cn } from 'cn';
import { Questions, ask } from '@/components/admin/ask';
import { Login } from '@/components/admin/login';
import { Loading, Notice } from '@/components/admin/ui';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { api, ApiError } from '@/lib/admin/api';
import { clearKey, getKey, isDark, setKey, toggleTheme } from '@/lib/admin/session';
import { pos } from '@/lib/pos/api';
import { EMPTY, isReduced, saleItems, totalsOf, type Cart } from '@/lib/pos/cart';
import { channel, device, type Screen, type Shown, type Till, type Waiting } from '@/lib/pos/device';
import { PosContext, rightsOf, usePos, type Pos, type View } from '@/lib/pos/use-pos';
import { LockScreen } from './lock';
import { PosOrders } from './orders';
import { RegisterView } from './register';
import { Sell } from './sell';
import { PosSettingsView } from './settings';
import { WaitingSales } from './waiting';

export function PosApp() {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } } })
  );
  return (
    <QueryClientProvider client={client}>
      <Gate />
      <Questions />
    </QueryClientProvider>
  );
}

/** The till for someone who may sell, and the sign-in form of the dashboard for everyone else. */
function Gate() {
  const client = useQueryClient();
  const [session, setSession] = useState<Pos['session'] | null>(null);
  const [checking, setChecking] = useState(true);
  const [locked, setLocked] = useState(false);
  const [problem, setProblem] = useState('');

  const open = useCallback(async () => {
    const { staff, role, plan, setup_pending, pos_only } = await api.me();
    if (role === 'catalog') throw new Error('Your account is for products and stock. Ask an admin of the store for a role that can sell.');
    if (setup_pending && role === 'admin') return location.replace('/setup');
    setSession({ id: staff?.id ?? null, role, name: staff?.name ?? null, email: staff?.email ?? null, plan, setup_pending, pos_only });
  }, []);
  const start = useCallback(() => {
    setChecking(true);
    setProblem('');
    open()
      .catch((err) => {
        // Keep the key when the store is only unreachable for a moment.
        if (err instanceof ApiError && [401, 403].includes(err.status)) clearKey();
        else setProblem(err instanceof TypeError ? 'Could not reach the store. Check the network of this device.' : err.message);
      })
      .finally(() => setChecking(false));
  }, [open]);

  useEffect(() => {
    setLocked(device.locked());
    if (getKey()) start();
    else setChecking(false);
    const leave = () => {
      clearKey();
      setSession(null);
    };
    window.addEventListener('signed-out', leave);
    return () => window.removeEventListener('signed-out', leave);
  }, [start]);

  const signIn = async (getNewKey: () => Promise<string>) => {
    try {
      setKey(await getNewKey());
      await open();
      device.setLocked(false);
      setLocked(false);
    } catch (err) {
      clearKey();
      throw err;
    }
  };
  const signOut = async () => {
    const left = device.waiting().length;
    if (left && !(await ask({ title: 'Sign out?', text: 'Some sales of this till are not sent yet. They stay on this device until someone signs in again.', action: 'Sign out' }))) return;
    if (session?.name) api.logout().catch(() => {});
    client.clear();
    clearKey();
    setSession(null);
  };
  const lock = (on: boolean) => {
    device.setLocked(on);
    setLocked(on);
  };

  if (checking) return <Loading />;
  if (problem) {
    return (
      <main className="mx-auto flex min-h-svh max-w-sm flex-col items-center justify-center gap-3 p-4">
        <Notice tone="error">{problem}</Notice>
        <div className="flex gap-2">
          <Button onClick={start}>Try again</Button>
          <Button
            variant="outline"
            onClick={() => {
              clearKey();
              setProblem('');
            }}
          >
            Sign in as someone else
          </Button>
        </div>
      </main>
    );
  }
  if (!session) return <Login onSignIn={signIn} joining={false} />;
  if (locked) {
    return (
      <LockScreen
        onSwitched={async () => {
          await open();
          lock(false);
        }}
        onSignOut={signOut}
      />
    );
  }
  return <Till key={session.id} session={session} onLock={() => lock(true)} onSignOut={signOut} />;
}

function Till({ session, onLock, onSignOut }: { session: Pos['session']; onLock: () => void; onSignOut: () => void }) {
  const client = useQueryClient();
  const [till, setTillState] = useState<Till>(device.till);
  const [view, setView] = useState<View>('sell');
  const [cart, setCart] = useState<Cart>(() => device.cart() ?? EMPTY);
  const [waiting, setWaitingState] = useState<Waiting[]>(device.waiting);
  const [online, setOnline] = useState(true);

  const boot = useQuery({ queryKey: ['pos', 'open', till], queryFn: () => pos.open(till), refetchInterval: 120_000, placeholderData: keepPreviousData });
  const products = useQuery({
    queryKey: ['pos', 'products', till.location_id],
    queryFn: () => pos.products(till.location_id),
    refetchInterval: 120_000,
    placeholderData: keepPreviousData,
  });

  const change = useCallback((changes: Partial<Cart>) => setCart((c) => ({ ...c, ...changes })), []);
  // A reload, or a flat battery, does not lose the sale.
  useEffect(() => {
    device.saveCart(cart);
  }, [cart]);

  const setWaiting = useCallback((all: Waiting[]) => {
    device.saveWaiting(all);
    setWaitingState(all);
  }, []);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  const refresh = useCallback(() => void client.invalidateQueries({ queryKey: ['pos'] }), [client]);

  // Sends what was sold without network, one after the other.
  const sending = useRef(false);
  const send = useCallback(async () => {
    if (sending.current || !device.waiting().length) return;
    sending.current = true;
    let sent = false;
    for (const { sale } of device.waiting()) {
      try {
        await pos.sell(sale);
        setWaiting(device.waiting().filter((w) => w.sale.ref !== sale.ref));
        sent = true;
      } catch (err) {
        // Without network the rest cannot be sent either.
        if (!(err instanceof ApiError) || err.status === 401) break;
        setWaiting(device.waiting().map((w) => (w.sale.ref === sale.ref ? { ...w, error: err.message } : w)));
      }
    }
    sending.current = false;
    if (sent) refresh();
  }, [refresh, setWaiting]);
  useEffect(() => {
    if (!online) return;
    void send();
    const timer = setInterval(send, 30_000);
    return () => clearInterval(timer);
  }, [online, send]);

  // Codes and automatic offers are worked out by the store.
  const code = cart.discount && 'code' in cart.discount ? cart.discount.code : null;
  const asks = cart.lines.length > 0 && (code !== null || (!cart.discount && Boolean(boot.data?.has_offers)));
  const question = { items: saleItems(cart.lines), discount: code ? { code } : null, email: cart.customer?.email ?? '' };
  const quote = useQuery({
    queryKey: ['pos-quote', question],
    queryFn: () => pos.quote(question),
    enabled: asks && online,
    placeholderData: keepPreviousData,
    retry: false,
  });
  const offer = asks && !quote.error ? (quote.data?.discount ?? null) : null;
  const totals = useMemo(() => totalsOf(cart, boot.data?.gst_rate_percent ?? 0, offer), [cart, boot.data, offer]);
  const rights = rightsOf(session.role);
  const problem =
    !rights.prices && isReduced(cart)
      ? 'A manager changed a price or gave a discount in this sale. They need to take the payment.'
      : code && quote.error
        ? quote.error.message
        : code && !online
          ? 'Discount codes need the network.'
          : '';

  const screen = useRef<BroadcastChannel | null>(null);
  const last = useRef<Shown>({ view: 'idle' });
  const tell = useRef(() => {});
  tell.current = () => {
    if (!boot.data || !products.data) return;
    const { store_name: store, brand } = boot.data;
    const photos = products.data.filter((p) => p.image && p.variants.some((v) => v.stock !== 0)).slice(0, 8);
    const message: Screen = { shown: last.current, store, brand, photos: photos.map((p) => p.image!) };
    screen.current?.postMessage(message);
  };
  useEffect(() => {
    const line = (screen.current = channel());
    // A customer screen that opens later asks what to show.
    if (line) line.onmessage = (e) => e.data === 'hello' && tell.current();
    return () => line?.close();
  }, []);
  const show = useCallback((shown: Shown) => {
    last.current = shown;
    tell.current();
  }, []);

  if (!boot.data || !products.data) {
    const error = boot.error ?? products.error;
    return error ? (
      <main className="mx-auto max-w-md p-6">
        <Notice tone="error">{error instanceof TypeError ? 'Could not reach the store' : error.message}</Notice>
        <Button onClick={refresh}>Try again</Button>
      </main>
    ) : (
      <Loading />
    );
  }

  const value: Pos = {
    boot: boot.data,
    session,
    rights,
    products: products.data,
    till,
    setTill: (next) => {
      device.saveTill(next);
      setTillState(next);
    },
    view,
    setView,
    cart,
    change,
    totals,
    pricing: asks && online && (quote.isFetching || quote.isPlaceholderData),
    problem,
    online,
    waiting,
    setWaiting,
    refresh,
    show,
    lock: onLock,
    signOut: onSignOut,
    startExchange: (credit, customer) => {
      setCart({ ...EMPTY, credit, customer });
      setView('sell');
    },
  };
  return (
    <PosContext value={value}>
      <div className="flex h-dvh flex-col bg-background pb-[env(safe-area-inset-bottom)]">
        <Bar />
        <WaitingSales onSend={send} />
        <main className="min-h-0 flex-1">
          {/* Stays, so that a search and a half-paid sale are still there afterwards. */}
          <div className={cn('h-full', view !== 'sell' && 'hidden')}>
            <Sell />
          </div>
          {view !== 'sell' && (
            <div className="relative h-full overflow-y-auto">
              <div className="mx-auto max-w-4xl px-4 py-5">
                {view === 'orders' && <PosOrders onSell={() => setView('sell')} />}
                {view === 'register' && <RegisterView />}
                {view === 'settings' && <PosSettingsView />}
              </div>
            </div>
          )}
        </main>
      </div>
    </PosContext>
  );
}

const VIEWS: { view: View; label: string; icon: LucideIcon }[] = [
  { view: 'sell', label: 'Sell', icon: ShoppingCart },
  { view: 'orders', label: 'Orders', icon: ClipboardList },
  { view: 'register', label: 'Register', icon: Banknote },
];

function Bar() {
  const { boot, session, rights, till, view, setView, online, lock, signOut } = usePos();
  const [dark, setDark] = useState(isDark);
  const place = boot.locations.find((l) => l.id === till.location_id)?.name;
  const name = session.name ?? 'Store key';
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b px-3 sm:px-4">
      <Logo className="size-6 shrink-0" />
      <div className="mr-auto min-w-0 leading-tight max-sm:hidden">
        <p className="truncate text-sm font-semibold">{boot.store_name}</p>
        <p className="truncate text-xs text-muted-foreground">{[place, till.register].filter(Boolean).join(', ')}</p>
      </div>
      {!online && (
        <span role="status" className="flex items-center gap-1.5 text-xs font-medium text-warning">
          <CloudOff className="size-4" />
          <span className="max-sm:sr-only">No network</span>
        </span>
      )}
      <nav aria-label="Point of sale" className="flex gap-1 max-sm:mr-auto">
        {VIEWS.map(({ view: v, label, icon: Icon }) => (
          <Button key={v} variant={v === view ? 'secondary' : 'ghost'} size="lg" className="px-3 sm:px-4" aria-current={v === view ? 'page' : undefined} onClick={() => setView(v)}>
            <Icon className="max-sm:hidden" />
            {label}
          </Button>
        ))}
      </nav>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="lg" className="max-w-40 px-3" aria-label={`Menu of ${name}`}>
            <span className="truncate">{name.split(' ')[0]}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-56 [&_[role=menuitem]]:min-h-10">
          <DropdownMenuLabel>{name}</DropdownMenuLabel>
          <DropdownMenuItem onSelect={lock}>
            <Lock />
            Lock or switch person
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => window.open('/pos/display', 'pos-display', 'width=1024,height=768')}>
            <Monitor />
            Open customer screen
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setView('settings')}>
            <Settings />
            Settings
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={(e) => {
              e.preventDefault();
              setDark(toggleTheme());
            }}
          >
            {dark ? <Sun /> : <Moon />}
            {dark ? 'Light mode' : 'Dark mode'}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {rights.dashboard && (
            <DropdownMenuItem asChild>
              <a href="/admin">
                <LayoutDashboard />
                Dashboard
              </a>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={signOut}>
            <LogOut />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}
