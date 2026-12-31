'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Ellipsis, FileText, Palette, Plus } from 'lucide-react';
import { Link } from '@/components/link';
import { api, type Design, type StorePage, type Storefront } from '@/lib/admin/api';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { date } from '@/lib/format';
import { useSession } from '@/lib/admin/use-session';
import { TEMPLATES, TEMPLATE_IDS, type Template } from '@/src/lib/layouts';
import { toFillIn } from '@/src/lib/markdown';
import { ask } from './ask';
import { DataTable } from './data-table';
import { editorOf } from './editor-address';
import { MarkdownEditor } from './markdown-editor';
import { Panel } from './panel';
import { RemoveSamples, SampleBadge, useRemoveSamples, useSamples } from './remove-samples';
import { Check, Notice, TextField } from './ui';
import { WriteWithAi } from './write-with-ai';

/** Payment gateways check that a store has these before they approve it. */
const SUGGESTED = ['Contact us', 'Privacy policy', 'Refunds and cancellations', 'Shipping policy', 'Terms and conditions'];

export const toSlug = (title: string) =>
  title.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}\p{M}]+/gu, '-').replace(/^-+|-+$/g, '');

/** A page of the store. One that every store has cannot be deleted, and has no page of its own to edit. */
type Row = { id: string; title: string; address: string; status: string; updated?: string; editor: string; view?: string; own?: StorePage };

const ADDRESSES: Record<Template, string> = {
  product: '/product/...', collection: '/collections/...', products: '/products', collections: '/collections', cart: '/cart', confirmed: '/order-confirmed', account: '/account', track: '/track', wishlist: '/wishlist',
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** What of the look belongs to the home page only. */
const homeOf = (look: Storefront) => Object.entries(look).filter(([key]) => key.startsWith('hero_') || key === 'home_sections').sort(([a], [b]) => a.localeCompare(b));

function systemPages({ storefront, live }: Design): Row[] {
  const status = (published: boolean) => (published ? 'Published' : 'Unpublished changes');
  return [
    { id: 'home', title: 'Home page', address: '/', status: status(same(homeOf(storefront), homeOf(live))), editor: editorOf({}), view: '/' },
    ...TEMPLATE_IDS.map((id) => ({
      id: `system ${id}`,
      title: TEMPLATES[id].name,
      address: ADDRESSES[id],
      status: status(same(storefront.templates[id], live.templates[id])),
      editor: editorOf({ template: id }),
      // A product, a collection and an order have no address that is the same in every store.
      view: ['product', 'collection', 'confirmed'].includes(id) ? undefined : ADDRESSES[id],
    })),
  ];
}

/** Every page there is: the home page, those that someone added, and those that every store has. */
export function Pages({ items, design, editing, onEdit: setEditing }: { items: StorePage[]; /** Only for those who may use the editor */ design?: Design; editing: Partial<StorePage> | null; onEdit: (page: Partial<StorePage> | null) => void }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const missing = SUGGESTED.filter((title) => !items.some((p) => p.slug === toSlug(title)));
  const remove = useMutation({ mutationFn: (slug: string) => api.deletePage(slug), onSuccess: () => queryClient.invalidateQueries({ queryKey: ['pages'] }) });
  const samples = useSamples('pages');
  const clearHome = useRemoveSamples('home');
  const isSample = (r: Row) => (r.own ? samples.pages.includes(r.own.slug) : r.id === 'home' && samples.home);
  const own: Row[] = items.map((p) => ({
    id: `own ${p.slug}`,
    title: p.title,
    address: `/pages/${p.slug}`,
    status: p.published ? 'Published' : 'Not published',
    updated: p.updated_at,
    editor: editorOf({ page: p.slug }),
    view: p.published ? `/pages/${encodeURIComponent(p.slug)}` : undefined,
    own: p,
  }));
  const [home, ...system] = design ? systemPages(design) : [];
  const rows = [...(home ? [home] : []), ...own, ...system];

  return (
    <section>
      <h2 className="mb-3 font-semibold">Pages</h2>
      {(remove.error || clearHome.error) && <Notice tone="error">{(remove.error ?? clearHome.error)!.message}</Notice>}
      <RemoveSamples kind="pages" count={samples.pages.length} className="mb-4" />
      {rows.length === 0 ? (
        <EmptyState icon={FileText} title="No pages yet" text="Add one about your store, your policies or an offer.">
          <Button type="button" onClick={() => setEditing({})}>
            <Plus /> New page
          </Button>
        </EmptyState>
      ) : (
        <DataTable
          rows={rows}
          id={(r) => r.id}
          // A page that is only text opens as text. Everything else opens in the editor.
          onOpen={(r) => (r.own && (!design || (r.own.published && !r.own.designed)) ? setEditing(r.own) : router.push(r.editor))}
          columns={[
            {
              label: 'Page',
              cell: (r) => (
                <>
                  {r.title}
                  {!r.own && <span className="font-normal text-muted-foreground"> (System)</span>} {isSample(r) && <SampleBadge />}
                </>
              ),
            },
            { label: 'Address', cell: (r) => <span className="break-all">{r.address}</span> },
            { label: 'Status', cell: (r) => r.status },
            { label: 'Updated', phone: 'hide', cell: (r) => <span className="whitespace-nowrap">{r.updated ? date(r.updated) : ''}</span> },
          ]}
          actions={(r) => (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`Actions for ${r.title}`}>
                  <Ellipsis />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {design && (
                  <DropdownMenuItem asChild>
                    <Link href={r.editor}>Open in the editor</Link>
                  </DropdownMenuItem>
                )}
                {r.own && <DropdownMenuItem onSelect={() => setEditing(r.own!)}>{r.own.published && !r.own.designed ? 'Edit title and text' : 'Edit title'}</DropdownMenuItem>}
                {r.view && (
                  <DropdownMenuItem asChild>
                    <a href={r.view} target="_blank" rel="noopener">
                      View in the store
                    </a>
                  </DropdownMenuItem>
                )}
                {!r.own && isSample(r) && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      disabled={clearHome.isPending}
                      onSelect={async () => {
                        if (await ask({ title: 'Remove the sample home page?', text: 'Its sample photos and words go from your store right away. Parts that you added or changed stay.', action: 'Remove', danger: true })) clearHome.mutate();
                      }}
                    >
                      Remove sample content
                    </DropdownMenuItem>
                  </>
                )}
                {r.own && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      onSelect={async () => {
                        if (await ask({ title: `Delete ${r.title}?`, text: 'Links to it stop working.', action: 'Delete', danger: true })) remove.mutate(r.own!.slug);
                      }}
                    >
                      Delete
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        />
      )}
      {missing.length > 0 && (
        <div className="mt-4 text-sm">
          <h3 className="font-medium">Still to write</h3>
          <p className="mt-0.5 mb-3 text-muted-foreground">Payment gateways usually check for these before approving a live account.</p>
          <div className="flex flex-wrap gap-2">
            {missing.map((title) => (
              <Button type="button" variant="outline" size="sm" key={title} onClick={() => setEditing({ title })}>
                <Plus /> {title}
              </Button>
            ))}
          </div>
        </div>
      )}
      <Panel open={editing !== null} onClose={() => setEditing(null)} title={editing?.slug ? 'Edit page' : 'Add page'} size="lg">
        {editing && <PageForm page={editing} taken={items} onDone={() => setEditing(null)} />}
      </Panel>
    </section>
  );
}

function PageForm({
  page,
  taken,
  onDone,
}: {
  page: Partial<StorePage>;
  taken: StorePage[];
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(page.title ?? '');
  const [body, setBody] = useState(page.body ?? '');
  const [inFooter, setInFooter] = useState(page.in_footer ?? true);
  const { role } = useSession();
  /** The assistant is writing, and what it writes takes the place of the text. */
  const [writing, setWriting] = useState(false);
  // What a designed page says is written on the page itself.
  const designed = page.designed || page.published === false;
  const open = toFillIn(body);
  const done = () => {
    queryClient.invalidateQueries({ queryKey: ['pages'] });
    onDone();
  };
  const save = useMutation({
    mutationFn: async () => {
      const slug = page.slug ?? toSlug(title);
      if (!page.slug && taken.some((p) => p.slug === slug)) {
        throw new Error('A page with this title already exists');
      }
      return api.savePage(slug, { title, body, in_footer: inFooter });
    },
    onSuccess: done,
  });
  const remove = useMutation({ mutationFn: () => api.deletePage(page.slug!), onSuccess: done });

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!designed && open.length && !(await ask({ title: 'Save with parts to fill in?', text: `Shoppers would see ${open.map((o) => `[${o}]`).join(', ')}.`, action: 'Save anyway' }))) return;
        save.mutate();
      }}
    >
      <TextField label="Title" required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
      {page.slug && role === 'admin' && (
        <Button asChild variant="outline">
          <Link href={`/admin/build/editor?page=${encodeURIComponent(page.slug)}`}>
            <Palette /> Design this page
          </Link>
        </Button>
      )}
      {!designed && role === 'admin' && <WriteWithAi title={title} text={body} onWritten={setBody} onBusy={setWriting} />}
      {!designed && <MarkdownEditor label="Text" value={body} disabled={writing} onChange={setBody} />}
      {!designed && open.length > 0 && (
        <p role="status" className="rounded-md bg-muted px-3 py-2">
          {`Still to fill in: ${open.map((o) => `[${o}]`).join(', ')}`}
        </p>
      )}
      <Check label="Link to it at the bottom of the store" hint="If you made your own footer menus, add the link there." checked={inFooter} onChange={setInFooter} />
      {(save.error || remove.error) && <Notice tone="error">{(save.error ?? remove.error)!.message}</Notice>}
      <div className="flex justify-between">
        {page.slug ? (
          <Button type="button" variant="destructive" onClick={async () => {
              if (await ask({ title: `Delete ${page.title}?`, text: 'Links to it stop working.', action: 'Delete', danger: true })) remove.mutate();
            }}
         >
            Delete
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" disabled={save.isPending || writing || (!designed && !body.trim())}>
          {save.isPending ? 'Saving...' : 'Save'}
        </Button>
      </div>
    </form>
  );
}
