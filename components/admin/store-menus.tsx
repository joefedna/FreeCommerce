'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api, type Category, type Design, type StorePage, type Storefront } from '@/lib/admin/api';
import { standardFooter, standardMenu } from '@/src/lib/menus';
import { ask } from './ask';
import { LogoFields } from './design/fields';
import { StorePages } from './design/link-field';
import { FooterMenus, TopMenu } from './design/menus';
import { Panel } from './panel';
import { Loading, Notice } from './ui';

type Part = 'logo' | 'nav' | 'footer';
const NAMES: Record<Part, string> = { logo: 'Brand logo', nav: 'Nav menu', footer: 'Footer menus' };

/** The logo and the menus, which are on every page. They are saved for shoppers at once, and can be changed in the editor too. */
export function StoreMenus({ design, pages }: { design: Design; pages: StorePage[] }) {
  const collections = useQuery({ queryKey: ['categories'], queryFn: () => api.getCategories() });
  const [open, setOpen] = useState<Part | null>(null);
  const [changes, setChanges] = useState<Partial<Storefront>>({});
  const close = async () => {
    if (Object.keys(changes).length && !(await ask({ title: 'Close without saving?', text: 'What you changed is lost.', action: 'Close', danger: true }))) return;
    setOpen(null);
    setChanges({});
  };
  if (collections.error) return <Notice tone="error">{collections.error.message}</Notice>;
  if (!collections.data) return <Loading />;
  const all = collections.data.items;
  const { storefront } = design;
  const names = (labels: string[]) => labels.filter(Boolean).join(', ') || 'No links yet';
  const now: Record<Part, string> = {
    logo: 'No logo yet. Shoppers see the name of your store.',
    nav: names((storefront.header_menu ?? standardMenu(all)).map((l) => l.label)),
    footer: names((storefront.footer_menus ?? standardFooter(all, pages.filter((p) => p.in_footer))).map((m) => m.title || m.links.map((l) => l.label).join(', '))),
  };
  return (
    <section>
      <h2 className="mb-3 font-semibold">Menus</h2>
      <ul className="divide-y overflow-hidden rounded-xl border bg-card text-sm">
        {(Object.keys(NAMES) as Part[]).map((part) => (
          <li key={part}>
            <button type="button" className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/50 focus-visible:bg-muted/50" onClick={() => setOpen(part)}>
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{NAMES[part]}</span>
                {part === 'logo' && storefront.logo_url ? (
                  <img src={storefront.logo_url} alt="The logo now" className="mt-2 h-8 max-w-40 rounded bg-muted object-contain object-left p-1" />
                ) : (
                  <span className="line-clamp-2 text-muted-foreground">{now[part]}</span>
                )}
              </span>
              <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            </button>
          </li>
        ))}
      </ul>
      <Panel open={open !== null} onClose={close} title={open ? NAMES[open] : ''}>
        {open && (
          <StorePages.Provider value={pages}>
            <Edit
              part={open}
              design={{ ...storefront, ...changes }}
              changes={changes}
              collections={all}
              onChange={(more) => setChanges({ ...changes, ...more })}
              onDone={() => {
                setOpen(null);
                setChanges({});
              }}
            />
          </StorePages.Provider>
        )}
      </Panel>
    </section>
  );
}

function Edit({ part, design, changes, collections, onChange, onDone }: { part: Part; design: Storefront; changes: Partial<Storefront>; collections: Category[]; onChange: (changes: Partial<Storefront>) => void; onDone: () => void }) {
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: () => api.saveMenus(changes),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['design'] });
      onDone();
    },
  });
  const props = { design, change: onChange, collections };
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      {part === 'logo' ? <LogoFields {...props} /> : part === 'nav' ? <TopMenu {...props} /> : <FooterMenus {...props} />}
      {save.error && <Notice tone="error">{save.error.message}</Notice>}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className="text-muted-foreground">Shoppers see it as soon as you save.</p>
        <Button type="submit" disabled={save.isPending || Object.keys(changes).length === 0}>
          {save.isPending ? 'Saving...' : 'Save'}
        </Button>
      </div>
    </form>
  );
}
