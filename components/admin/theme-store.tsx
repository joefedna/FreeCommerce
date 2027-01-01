'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Palette, Plus, RotateCw } from 'lucide-react';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { api, type StorePage, type ThemeListing } from '@/lib/admin/api';
import { money } from '@/lib/format';
import { BoughtNotice, BuyTheme, useThemeAccess, useThemePrice } from './buy-theme';
import { Panel } from './panel';
import { AT_ONCE, ShowMore, ThemeCard, ThemeView } from './themes';
import { Filter, Loading, Notice, SearchField, Views } from './ui';

const KINDS: Record<NonNullable<ThemeListing['kind']>, string> = { indian: 'Indian', quiet: 'Quiet', natural: 'Natural', luxury: 'Luxury', bold: 'Bold', playful: 'Playful', vintage: 'Vintage', practical: 'Practical' };
/** Everything that has a price is on one shelf, also when a plan includes it. Its card says what it costs. */
const SHELVES = { free: 'Free', pro: 'Pro' };
type Shelf = keyof typeof SHELVES;
const shelfOf = (theme: ThemeListing): Shelf => (theme.tier === 'free' ? 'free' : 'pro');

/** Every theme that this store can add to its own, drawn with its products and photos. */
export function ThemeStore({ pages }: { pages: StorePage[] }) {
  const client = useQueryClient();
  const bought = useSearchParams().get('bought');
  const [picked, setPicked] = useState<Shelf | null>(null);
  const [kind, setKind] = useState('');
  const [search, setSearch] = useState('');
  const [most, setMost] = useState(AT_ONCE);
  const [open, setOpen] = useState<{ theme: ThemeListing; palette: string } | null>(null);
  const [buying, setBuying] = useState<ThemeListing | null>(null);
  const canAdd = useThemeAccess();
  const priceOf = useThemePrice();
  const store = useQuery({ queryKey: ['theme-store'], queryFn: () => api.getThemeStore(), staleTime: 60_000, retry: false });
  const design = useQuery({ queryKey: ['design', 'themes'], queryFn: () => api.getDesign(), staleTime: 0 });
  const refresh = async () => {
    await Promise.all([client.invalidateQueries({ queryKey: ['themes'] }), client.invalidateQueries({ queryKey: ['theme-store'] })]);
  };
  const add = useMutation({ mutationFn: (id: string) => api.addTheme(id), onSuccess: refresh });

  if (design.error) return <Notice tone="error">{design.error.message}</Notice>;
  if (store.error) {
    return (
      <EmptyState icon={Palette} title="The theme store did not open" text={store.error.message}>
        <Button type="button" variant="outline" disabled={store.isFetching} onClick={() => store.refetch()}>
          <RotateCw /> Try again
        </Button>
      </EmptyState>
    );
  }
  if (!store.data || !design.data) return <Loading />;
  const { token, storefront } = design.data;
  const all = store.data.items;
  const back = all.find((t) => t.id === bought);
  const on = picked ?? (back ? shelfOf(back) : 'free');
  const shelf = all.filter((t) => shelfOf(t) === on);
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const found = shelf.filter((t) => (!kind || t.kind === kind) && words.every((w) => `${t.name} ${t.description} ${t.kind ?? ''}`.toLowerCase().includes(w)));
  // The one that was just bought comes first.
  if (back) found.sort((a, b) => Number(b === back) - Number(a === back));
  const narrow = (change: () => void) => {
    change();
    setMost(AT_ONCE);
  };
  const count = (s: Shelf) => all.filter((theme) => shelfOf(theme) === s).length;
  return (
    <div>
      {back && <BoughtNotice theme={back} />}
      <div className="mb-4">
        <Views label="Price" value={on} onChange={(s) => narrow(() => setPicked(s))} options={{ free: `${SHELVES.free} ${count('free')}`, pro: `${SHELVES.pro} ${count('pro')}` }} />
      </div>
      {shelf.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <SearchField label="Search the theme store" placeholder="Sarees, coffee, toys..." value={search} onChange={(e) => narrow(() => setSearch(e.target.value))} className="sm:max-w-72" />
          <Filter label="Kind of theme" value={kind} onChange={(e) => narrow(() => setKind(e.target.value))}>
            <option value="">All kinds</option>
            {Object.entries(KINDS).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Filter>
        </div>
      )}
      {add.error && <Notice tone="error">{add.error.message}</Notice>}
      {!shelf.length && <EmptyState icon={Palette} title={on === 'free' ? 'No free themes' : 'No Pro themes yet'} text={on === 'free' ? 'Look at the Pro themes.' : 'Every theme is free for now.'} />}
      {shelf.length > 0 && !found.length && (
        <EmptyState icon={Palette} title="No themes match" text="Try another word or kind.">
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              narrow(() => {
                setSearch('');
                setKind('');
              })
            }
          >
            Clear search
          </Button>
        </EmptyState>
      )}
      <ul className="grid gap-6 sm:grid-cols-2">
        {found.slice(0, most).map((theme) => (
          <ThemeCard key={theme.id} theme={theme} token={token} now={theme.id === storefront.theme_id ? storefront.accent : null} badge={theme.tier === 'free' ? 'Free' : priceOf(theme)} onOpen={(palette) => setOpen({ theme, palette })}>
            {theme.added ? (
              <Button type="button" variant="ghost" disabled>
                <Check /> Added
              </Button>
            ) : canAdd(theme) ? (
              <Button type="button" disabled={add.isPending && add.variables === theme.id} aria-label={`Add ${theme.name}`} onClick={() => add.mutate(theme.id)}>
                <Plus /> {add.isPending && add.variables === theme.id ? 'Adding...' : 'Add'}
              </Button>
            ) : (
              <Button type="button" aria-label={`Buy ${theme.name}`} onClick={() => setBuying(theme)}>
                Buy
              </Button>
            )}
          </ThemeCard>
        ))}
      </ul>
      {found.length > most && <ShowMore onClick={() => setMost(most + AT_ONCE)} />}
      {open && (
        <ThemeView
          {...open}
          full={async () => {
            const theme = await api.addTheme(open.theme.id);
            await refresh();
            return theme;
          }}
          buy={
            canAdd(open.theme)
              ? undefined
              : {
                  label: `Buy for ${money(open.theme.price_cents)}`,
                  onBuy: () => {
                    setBuying(open.theme);
                    setOpen(null);
                  },
                }
          }
          design={design.data}
          pages={pages}
          onPalette={(palette) => setOpen({ ...open, palette })}
          onClose={() => setOpen(null)}
        />
      )}
      <Panel open={buying !== null} onClose={() => setBuying(null)} title={buying?.name ?? ''}>
        {buying && (
          <BuyTheme
            theme={buying}
            onAdded={() => {
              setBuying(null);
              refresh();
            }}
          />
        )}
      </Panel>
    </div>
  );
}
