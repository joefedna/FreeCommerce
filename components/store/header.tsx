'use client';

import { ChevronDown, Heart, Menu, Search, ShoppingBag, User, X } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useId, useState, type CSSProperties, type FormEvent } from 'react';
import { cn } from 'cn';
import { Link } from '@/components/link';
import { Button } from '@/components/ui/button';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { useCart } from '@/lib/shop-client';
import type { Store } from '@/lib/shop-types';
import { standardMenu } from '@/src/lib/menus';

function SearchForm({ focus }: { focus?: boolean }) {
  const router = useRouter();
  const q = useSearchParams().get('q') ?? '';
  const search = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get('q')).trim();
    router.push(text ? `/products?q=${encodeURIComponent(text)}` : '/products');
  };
  return (
    <form action="/products" role="search" onSubmit={search}>
      <InputGroup>
        <InputGroupInput key={q} type="search" name="q" defaultValue={q} autoFocus={focus} placeholder="Search products" aria-label="Search products" />
        <InputGroupAddon>
          <Search />
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
}

function CartLink() {
  const count = useCart()?.reduce((sum, line) => sum + line.qty, 0) ?? 0;
  return (
    <Button asChild variant="ghost" size="icon" className="relative">
      <Link href="/cart" aria-label={count ? `Cart, ${count} ${count === 1 ? 'item' : 'items'}` : 'Cart'}>
        <ShoppingBag className="size-5" />
        {count > 0 && (
          <span
            aria-hidden
            className="absolute top-0 right-0 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-primary px-1 text-[0.6875rem] font-medium text-primary-foreground tabular-nums"
          >
            {count > 99 ? '99+' : count}
          </span>
        )}
      </Link>
    </Button>
  );
}

type Entry = ReturnType<typeof standardMenu>[number];
/** A link of the menu. The ones under it open when a mouse is on it, or with the button beside it. */
function MenuEntry({ item, className }: { item: Entry; className?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  if (!item.links.length) {
    return (
      <Link href={item.url} className={className}>
        {item.label}
      </Link>
    );
  }
  const arrow = <ChevronDown aria-hidden className={cn('size-3.5 transition-transform motion-reduce:transition-none', open && 'rotate-180')} />;
  const press = { type: 'button', 'aria-expanded': open, 'aria-controls': id, onClick: () => setOpen(!open) } as const;
  return (
    <div
      className="relative flex items-center gap-1"
      onPointerEnter={(e) => e.pointerType === 'mouse' && setOpen(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setOpen(false)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}
      onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
    >
      {item.url ? (
        <>
          <Link href={item.url} className={className}>
            {item.label}
          </Link>
          <button {...press} aria-label={`More under ${item.label}`} className={cn('-m-1.5 grid size-7 place-items-center', className)}>
            {arrow}
          </button>
        </>
      ) : (
        <button {...press} onClick={() => setOpen(true)} className={cn('flex items-center gap-1', className)}>
          {item.label} {arrow}
        </button>
      )}
      <div id={id} hidden={!open} className="absolute top-full left-0 z-50 -ml-4 pt-2">
        <ul className="max-h-[70vh] w-max max-w-72 min-w-44 overflow-y-auto rounded-(--radius) border bg-(--paper) py-2 text-(--ink) shadow-lg">
          {item.links.map((link) => (
            <li key={`${link.url} ${link.label}`}>
              <Link href={link.url} onClick={() => setOpen(false)} className="block px-4 py-2 break-words hover:bg-current/7">
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** `editable` is for the design page, where the announcement can be changed by clicking it. */
export function StoreHeader({ store, editable }: { store: Store; editable?: boolean }) {
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const { announcement, logo_url, logo_size, logo_size_phone, logo_tone, character } = store.appearance;
  const layout = character.header;
  /** The search field is always there, or opens with a button. */
  const field = layout === 'search' || layout === 'brand';
  const center = layout === 'center';
  const links = store.appearance.header_menu ?? standardMenu(store.categories);
  /** One link to all products says nothing that the page does not. */
  const menuShown = store.appearance.header_menu ? links.length > 0 : links.length > 1;
  const nav = (className: string) => (
    <nav aria-label="Main menu" className={cn('flex-wrap gap-x-6 gap-y-1 text-sm', className)}>
      {links.map((link) => (
        <MenuEntry key={`${link.url} ${link.label}`} item={link} className={cn('text-muted-foreground hover:text-foreground', layout === 'brand' && 'font-medium')} />
      ))}
    </nav>
  );
  const name = (
    <Link href="/" className={cn('store-name min-w-0 truncate font-heading text-lg tracking-tight [font-weight:var(--heading-weight,600)] [text-transform:var(--heading-case,none)]', center ? 'justify-self-center text-center sm:text-2xl' : layout === 'inline' ? 'max-lg:mr-auto sm:text-xl' : 'mr-auto', layout === 'brand' && 'sm:text-2xl')}>
      {logo_url ? (
        // Wide logos stop growing at some point, so that the menu keeps its place.
        <img
          src={logo_url}
          alt={store.name}
          style={{ '--logo': `${logo_size}px`, '--logo-phone': `${logo_size_phone}px` } as CSSProperties}
          className={cn('block h-(--logo-phone) max-w-[min(100%,calc(var(--logo-phone)*4.45))] object-contain sm:h-(--logo) sm:max-w-[min(100%,calc(var(--logo)*4.45))]', center ? 'mx-auto object-center' : 'object-left', logo_tone === 'white' && 'brightness-0 invert', logo_tone === 'black' && 'brightness-0')}
        />
      ) : (
        store.name
      )}
    </Link>
  );
  const phoneLink = (link: { url: string; label: string }) => (
    <SheetClose key={`${link.url} ${link.label}`} asChild>
      <Link href={link.url} className="rounded-md px-3 py-3 hover:bg-accent">
        {link.label}
      </Link>
    </SheetClose>
  );
  const menu = (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="-ml-2 lg:hidden" aria-label="Open menu">
          <Menu className="size-5" />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" aria-describedby={undefined}>
        <SheetHeader>
          <SheetTitle>{store.name}</SheetTitle>
        </SheetHeader>
        <nav aria-label="Menu" className="flex flex-col overflow-y-auto px-2 pb-6">
          {[...links, ...[{ url: '/account', label: 'Your account', links: [] }, { url: '/track', label: 'Track an order', links: [] }].filter((l) => !links.some((own) => own.url === l.url))].map((item) =>
            item.links.length ? (
              <details key={`${item.url} ${item.label}`} className="group">
                <summary className="flex cursor-pointer list-none items-center justify-between rounded-md px-3 py-3 hover:bg-accent [&::-webkit-details-marker]:hidden">
                  {item.label}
                  <ChevronDown aria-hidden className="size-4 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" />
                </summary>
                <div className="mb-2 ml-3 flex flex-col border-l pl-2">{[...(item.url ? [{ url: item.url, label: `All of ${item.label}` }] : []), ...item.links].map(phoneLink)}</div>
              </details>
            ) : (
              phoneLink(item)
            )
          )}
        </nav>
      </SheetContent>
    </Sheet>
  );
  const search = !field && (
    <Button type="button" variant="ghost" size="icon" aria-label={searching ? 'Close search' : 'Search'} aria-expanded={searching} onClick={() => setSearching(!searching)}>
      {searching ? <X className="size-5" /> : <Search className="size-5" />}
    </Button>
  );
  const account = (
    <nav aria-label="Your account" className="flex items-center sm:gap-1">
      {!center && search}
      <Button asChild variant="ghost" size="icon" className="max-[359px]:hidden">
        <Link href="/account" aria-label="Your account">
          <User className="size-5" />
        </Link>
      </Button>
      <Button asChild variant="ghost" size="icon" className={cn(center && 'max-sm:hidden')}>
        <Link href="/wishlist" aria-label="Wishlist">
          <Heart className="size-5" />
        </Link>
      </Button>
      <CartLink />
    </nav>
  );
  return (
    <>
      {announcement && <p {...(editable && { 'data-edit': 'announcement', 'data-max': 160, 'data-hint': 'Announcement' })} className={cn('store-announcement px-4 py-2 text-center text-sm', layout === 'brand' ? 'tone-second' : 'bg-primary text-primary-foreground')}>{announcement}</p>}
      <header className={cn('store-header sticky top-0 z-40 border-b-(length:--line,1px) bg-background [--edge:var(--background)]', layout === 'brand' && 'tone-brand border-b-0 [--edge:var(--brand)]')}>
        <div className={cn('page min-h-16 items-center gap-2 py-2 sm:gap-4', center ? 'grid grid-cols-[1fr_auto_1fr] sm:min-h-20' : 'flex')}>
          {center ? (
            <div className="flex items-center">
              {menu}
              {search}
            </div>
          ) : (
            menu
          )}
          {name}
          {layout === 'inline' && nav(cn('mr-auto ml-6 hidden lg:flex', links.every((l) => !l.links.length) && 'max-h-14 overflow-hidden'))}
          {field && (
            <div className="hidden w-72 md:block">
              <SearchForm />
            </div>
          )}
          {center ? <div className="justify-self-end">{account}</div> : account}
        </div>
        {field && (
          <div className="px-4 pb-3 sm:px-6 md:hidden">
            <SearchForm />
          </div>
        )}
        {searching && !field && (
          <div className="page max-w-xl! pb-4">
            <SearchForm focus />
          </div>
        )}
        {menuShown && layout !== 'inline' && nav(cn('page hidden pb-3 lg:flex', center && 'justify-center'))}
        <span aria-hidden className="edge" />
      </header>
    </>
  );
}
