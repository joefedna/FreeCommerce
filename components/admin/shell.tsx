'use client';

import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { ChevronsUpDown, LogOut, Moon, Store, Sun } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from '@/components/link';
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from '@/components/ui/breadcrumb';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Separator } from '@/components/ui/separator';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar';
import { api, ApiError } from '@/lib/admin/api';
import { MENU, labelOf, pagesFor } from '@/lib/admin/pages';
import { clearKey, getKey, isDark, setKey, toggleTheme } from '@/lib/admin/session';
import { SessionContext, type Session } from '@/lib/admin/use-session';
import { Logo } from '@/components/logo';
import { Questions } from './ask';
import { Login } from './login';
import { StoreMenu } from './store-menu';
import { UpdatesLeft } from './updates';
import { BAR_ACTIONS, BAR_CRUMBS, Loading } from './ui';

export function Shell({ children }: { children: ReactNode }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } } })
  );
  return (
    <QueryClientProvider client={client}>
      <Gate>{children}</Gate>
      <Questions />
    </QueryClientProvider>
  );
}

/** Addresses from before the dashboard had real pages: "#orders?ORD-1" and "#/join/<code>". */
function newAddress(hash: string) {
  const invitation = hash.match(/^#\/join\/([^/]+)/);
  if (invitation) return `/admin/join#${invitation[1]}`;
  const page = hash.match(/^#([a-z-]+)(?:\?(.*))?$/);
  if (!page || !MENU.some((g) => g.pages.some((p) => p.path === page[1]))) return null;
  return `/admin/${page[1]}${page[2] ? `?q=${page[2]}` : ''}`;
}

/** Shows the page to someone who is signed in, and the sign-in form to everyone else. */
function Gate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const client = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [checking, setChecking] = useState(true);

  const open = useCallback(async () => {
    const { staff, role, plan, setup_pending, pos_only } = await api.me();
    // Someone at the till, who signed in with a PIN. The dashboard asks for the password.
    if (pos_only) return role;
    setSession({ role, name: staff.name, email: staff.email, plan, setup_pending });
    return role;
  }, []);

  useEffect(() => {
    const moved = path === '/admin' && newAddress(location.hash);
    if (moved) router.replace(moved);
    if (!getKey()) return setChecking(false);
    open()
      .catch((err) => {
        // Keep the key when the store is only unreachable for a moment.
        if (err instanceof ApiError && [401, 403].includes(err.status)) clearKey();
      })
      .finally(() => setChecking(false));
    // Only once: later changes of the address do not change who is signed in.
  }, []);

  useEffect(() => {
    const leave = () => {
      clearKey();
      setSession(null);
    };
    const again = () => open().catch(() => {});
    window.addEventListener('signed-out', leave);
    window.addEventListener('plan-changed', again);
    return () => {
      window.removeEventListener('signed-out', leave);
      window.removeEventListener('plan-changed', again);
    };
  }, [open]);

  const allowed = session ? pagesFor(session.role) : [];
  const page = path.split('/')[2];
  const known = allowed.some((p) => p.path === page);
  // An invitation also works for someone who is signed in, for example to choose a new password.
  const joining = path === '/admin/join';

  useEffect(() => {
    if (!session || known || joining || (path === '/admin' && newAddress(location.hash))) return;
    if (session.setup_pending) return router.replace('/setup');
    const [home] = pagesFor(session.role);
    // Store staff only have the point of sale.
    if (!home) return location.replace('/pos');
    router.replace(`/admin/${home.path}`);
  }, [session, known, joining, path, router]);

  const signIn = async (getNewKey: () => Promise<string>) => {
    try {
      setKey(await getNewKey());
      await open();
      if (joining) router.replace('/admin');
    } catch (err) {
      clearKey();
      throw err;
    }
  };
  const signOut = () => {
    // The request reads the key before it is forgotten.
    api.logout().catch(() => {});
    client.clear();
    clearKey();
    setSession(null);
  };

  if (checking) return <Loading />;
  if (!session || joining) return <Login key={String(joining)} onSignIn={signIn} joining={joining} />;
  if (!allowed.length) return <Loading />;
  // Designing needs the whole screen.
  if (path === '/admin/build/editor' && session.role === 'admin') return <SessionContext value={session}>{children}</SessionContext>;
  return (
    <SessionContext value={session}>
      <SidebarProvider>
        <Menu page={page} session={session} onSignOut={signOut} />
        <SidebarInset className="min-w-0">
          <Bar page={page} plan={session.plan} inside={path.split('/').length > 3} />
          <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            <OrdersLeft session={session} />
            {known ? children : <Loading />}
          </div>
        </SidebarInset>
      </SidebarProvider>
    </SessionContext>
  );
}

/** The bar at the top of every page: where you are, and the buttons of the page, which PageHeader puts here. */
function Bar({ page, plan, inside }: { page: string; plan: Session['plan']; inside: boolean }) {
  const group = MENU.find((g) => g.pages.some((p) => p.path === page));
  const entry = group?.pages.find((p) => p.path === page);
  const label = entry && labelOf(entry, plan);
  return (
    <header className="sticky top-0 z-20 flex min-h-14 flex-wrap items-center gap-x-2 gap-y-1 border-b bg-background px-3 py-2 sm:px-4 lg:px-6">
      <SidebarTrigger className="max-md:size-10" />
      <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4" />
      <Breadcrumb className="min-w-0 flex-1">
        <BreadcrumbList id={BAR_CRUMBS} data-entry={label} className="flex-nowrap">
          {group && (
            <>
              <BreadcrumbItem className="max-sm:hidden">{group.title}</BreadcrumbItem>
              <BreadcrumbSeparator className="max-sm:hidden" />
            </>
          )}
          {entry && (
            <BreadcrumbItem className="shrink-0">
              {inside ? (
                <BreadcrumbLink asChild>
                  <Link href={`/admin/${entry.path}`}>{label}</Link>
                </BreadcrumbLink>
              ) : (
                <BreadcrumbPage className="font-medium">{label}</BreadcrumbPage>
              )}
            </BreadcrumbItem>
          )}
        </BreadcrumbList>
      </Breadcrumb>
      <div id={BAR_ACTIONS} className="ml-auto flex flex-wrap items-center justify-end gap-2" />
    </header>
  );
}

/** On a low screen the open page can be further down the menu. */
const intoView = (link: HTMLElement | null) => {
  const menu = link?.closest('[data-sidebar=content]');
  if (!menu) return;
  // Runs at once, and again when the menu gets shorter because the store above it has loaded.
  const watch = new ResizeObserver(() => link!.scrollIntoView({ block: 'nearest' }));
  watch.observe(menu);
  return () => watch.disconnect();
};

function Menu({ page, session, onSignOut }: { page: string; session: Session; onSignOut: () => void }) {
  const { setOpenMobile, isMobile } = useSidebar();
  const [dark, setDark] = useState(isDark);
  const close = () => setOpenMobile(false);
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div className="flex h-10 items-center gap-2 px-2 group-data-[collapsible=icon]:px-0">
          <Logo className="size-6 shrink-0 group-data-[collapsible=icon]:mx-auto" />
          <span className="flex-1 font-heading font-semibold group-data-[collapsible=icon]:hidden">FreeCommerce</span>
        </div>
        <StoreMenu />
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label="Dashboard">
          {MENU.map((group) => {
            const pages = group.pages.filter((p) => p.roles.includes(session.role));
            if (!pages.length) return null;
            return (
              <SidebarGroup key={group.title}>
                <SidebarGroupLabel>{group.title}</SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {pages.map((entry) => {
                      const { path, icon: Icon } = entry;
                      const label = labelOf(entry, session.plan);
                      return (
                        <SidebarMenuItem key={path}>
                          <SidebarMenuButton asChild isActive={path === page} tooltip={label}>
                            <Link ref={path === page ? intoView : undefined} className="scroll-my-2" href={`/admin/${path}`} aria-current={path === page ? 'page' : undefined} onClick={close}>
                              <Icon />
                              <span>{label}</span>
                            </Link>
                          </SidebarMenuButton>
                          {path === 'updates' && <UpdatesLeft />}
                        </SidebarMenuItem>
                      );
                    })}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            );
          })}
        </nav>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          {session.role !== 'catalog' && (
            <SidebarMenuItem>
              <SidebarMenuButton asChild tooltip="Point of sale">
                <a href="/pos">
                  <Store />
                  <span>Point of sale</span>
                </a>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton size="lg" tooltip="Account" className="data-[state=open]:bg-sidebar-accent">
                  <Who session={session} />
                  <ChevronsUpDown className="ml-auto size-4 text-muted-foreground" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent side={isMobile ? 'top' : 'right'} align="end" sideOffset={8} className="min-w-56">
                <DropdownMenuLabel className="flex items-center gap-2 font-normal">
                  <Who session={session} />
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={(e) => {
                    // The menu stays open, so that the change shows behind it.
                    e.preventDefault();
                    setDark(toggleTheme());
                  }}
                >
                  {dark ? <Sun /> : <Moon />}
                  {dark ? 'Light mode' : 'Dark mode'}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={onSignOut}>
                  <LogOut />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

/** Who is signed in: their initials, their name and their email. */
function Who({ session: { name, email } }: { session: Session }) {
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
  return (
    <>
      <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary text-xs font-medium text-sidebar-primary-foreground">
        {initials}
      </span>
      <span className="grid min-w-0 flex-1 text-left text-sm leading-tight">
        <span className="truncate font-medium">{name}</span>
        <span className="truncate text-xs text-muted-foreground">{email}</span>
      </span>
    </>
  );
}

/** Only for a store with a limit, once it comes close. */
function OrdersLeft({ session: { plan, role } }: { session: Session }) {
  if (!plan || plan.used < plan.max * 0.8) return null;
  const full = plan.used >= plan.max;
  return (
    <p role="status" className="mb-6 rounded-lg border bg-muted/50 p-4 text-sm">
      {full
        ? `Your store has taken all ${plan.max} orders of its plan this month, so new checkouts are paused.`
        : `${plan.used} of the ${plan.max} orders of your plan are used this month.`}{' '}
      {role === 'admin' && plan.account_url && (
        <a href={plan.account_url} className="font-medium underline underline-offset-4">
          Get unlimited orders
        </a>
      )}
    </p>
  );
}
