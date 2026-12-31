'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Download, Monitor, Palette, Smartphone, Sparkles, Trash2, Upload } from 'lucide-react';
import { cn } from 'cn';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { api, saveText, type Design, type StorePage, type StoreTheme } from '@/lib/admin/api';
import { collectionPath } from '@/lib/listing';
import { fill } from '@/src/lib/apply-theme';
import { ask } from './ask';
import { askLater } from './design/assistant';
import { EDITOR } from './editor-address';
import { ScaledFrame } from './design/scaled-frame';
import { Swatches } from './design/swatches';
import { Panel } from './panel';
import { Textarea } from '@/components/ui/textarea';
import { Check, CopyButton, Loading, Notice, SearchField, TextArea, Views } from './ui';

const KINDS: Record<NonNullable<StoreTheme['kind']>, string> = { indian: 'Indian', quiet: 'Quiet', natural: 'Natural', luxury: 'Luxury', bold: 'Bold', playful: 'Playful', vintage: 'Vintage', practical: 'Practical' };
type Shelf = '' | 'own' | keyof typeof KINDS;
/** Every picture is a whole page, so only some are drawn at first. */
const AT_ONCE = 12;

const viewOf = (token: string, theme: string, palette: string, path = '/') => `${path}?${new URLSearchParams({ preview: token, theme, palette })}`;

/** Hands what someone wants to the assistant in the editor. */
function Describe() {
  const router = useRouter();
  const [text, setText] = useState('');
  return (
    <form
      className="mb-6 rounded-xl border p-4 sm:p-5"
      onSubmit={(e) => {
        e.preventDefault();
        askLater(`Make a theme for my store. ${text.trim()}`);
        router.push(EDITOR);
      }}
    >
      <h2 className="mb-3 font-medium">Make your own theme</h2>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <Textarea aria-label="Describe your store" required rows={2} maxLength={1500} className="flex-1" placeholder="A modern furniture store with earthy tones, beige backgrounds and elegant letters" value={text} onChange={(e) => setText(e.target.value)} />
        <Button type="submit">
          <Sparkles /> Make theme
        </Button>
      </div>
    </form>
  );
}

/** Every theme, drawn with the products and photos of this store. */
export function Themes({ pages }: { pages: StorePage[] }) {
  const client = useQueryClient();
  const [open, setOpen] = useState<{ theme: StoreTheme; palette: string } | null>(null);
  const [prompting, setPrompting] = useState(false);
  const [shelf, setShelf] = useState<Shelf>('');
  const [search, setSearch] = useState('');
  const [most, setMost] = useState(AT_ONCE);
  const file = useRef<HTMLInputElement>(null);
  const themes = useQuery({ queryKey: ['themes'], queryFn: () => api.getThemes() });
  const design = useQuery({ queryKey: ['design', 'themes'], queryFn: () => api.getDesign(), staleTime: 0 });
  const refresh = () => client.invalidateQueries({ queryKey: ['themes'] });
  const upload = useMutation({ mutationFn: async (chosen: File) => api.uploadTheme(await chosen.text()), onSuccess: async () => {
    setShelf('');
    setSearch('');
    await refresh();
  } });
  const remove = useMutation({ mutationFn: (id: string) => api.deleteTheme(id), onSuccess: refresh });
  const error = themes.error ?? design.error;
  if (error) return <Notice tone="error">{error.message}</Notice>;
  if (!themes.data || !design.data) return <Loading />;
  const { token, storefront } = design.data;
  const all = themes.data.items;
  const wanted = search.toLowerCase().split(/\s+/).filter(Boolean);
  const found = all.filter((t) => (!shelf || (shelf === 'own' ? t.own : t.kind === shelf)) && wanted.every((w) => `${t.name} ${t.description} ${t.kind ?? ''}`.toLowerCase().includes(w)));
  const narrow = (change: () => void) => {
    change();
    setMost(AT_ONCE);
  };
  const failed = upload.error ?? remove.error;
  return (
    <div>
      <Describe />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-prose text-sm text-muted-foreground">Each picture is your own store in that theme. Shoppers see nothing until you publish.</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => setPrompting(true)}>
            <Bot /> Make with a coding agent
          </Button>
          <Button type="button" variant="outline" disabled={upload.isPending} onClick={() => file.current?.click()}>
            <Upload /> {upload.isPending ? 'Uploading...' : 'Upload theme'}
          </Button>
          <input
            ref={file}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const [chosen] = e.target.files ?? [];
              e.target.value = '';
              if (chosen) upload.mutate(chosen);
            }}
          />
        </div>
      </div>
      {failed && <Notice tone="error">{failed.message}</Notice>}
      {upload.data && !upload.isPending && <Notice tone="success">{upload.data.name} was added.</Notice>}
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center">
        <SearchField label="Search themes" placeholder="Sarees, coffee, toys..." value={search} onChange={(e) => narrow(() => setSearch(e.target.value))} className="lg:max-w-64" />
        <div className="min-w-0 flex-1">
          <Views label="Kind of theme" value={shelf} onChange={(v) => narrow(() => setShelf(v))} options={{ '': `All ${all.length}`, ...(all.some((t) => t.own) && { own: 'Yours' }), ...KINDS }} />
        </div>
      </div>
      {!found.length && (
        <EmptyState icon={Palette} title="No themes match" text="Try another word, or describe what you want to the assistant above.">
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              narrow(() => {
                setSearch('');
                setShelf('');
              })
            }
          >
            See all themes
          </Button>
        </EmptyState>
      )}
      <ul className="grid gap-6 sm:grid-cols-2">
        {found.slice(0, most).map((theme) => (
          <ThemeCard
            key={theme.id}
            theme={theme}
            token={token}
            now={theme.id === storefront.theme_id ? storefront.accent : null}
            onOpen={(palette) => setOpen({ theme, palette })}
            onRemove={async () => {
              if (await ask({ title: `Delete ${theme.name}?`, text: 'A store that wears it keeps its look.', action: 'Delete', danger: true })) remove.mutate(theme.id);
            }}
          />
        ))}
      </ul>
      {found.length > most && (
        <div className="mt-6 text-center">
          <Button type="button" variant="outline" onClick={() => setMost(most + AT_ONCE)}>
            Show more themes
          </Button>
        </div>
      )}
      {open && <ThemeView {...open} design={design.data} pages={pages} onPalette={(palette) => setOpen({ ...open, palette })} onClose={() => setOpen(null)} />}
      <Panel open={prompting} onClose={() => setPrompting(false)} title="Make a theme with a coding agent">
        <AgentPrompt />
      </Panel>
    </div>
  );
}

function ThemeCard({ theme, token, now, onOpen, onRemove }: { theme: StoreTheme; token: string; /** The colour of the store, when it wears this theme */ now: string | null; onOpen: (palette: string) => void; onRemove: () => void }) {
  const [palette, setPalette] = useState((theme.palettes.find((p) => p.accent === now) ?? theme.palettes[0]).id);
  return (
    <li className="overflow-hidden rounded-xl border bg-card">
      <button type="button" onClick={() => onOpen(palette)} aria-label={`Look at ${theme.name}`} className="group block w-full border-b outline-offset-[-3px] focus-visible:outline-3">
        <ScaledFrame still src={viewOf(token, theme.id, palette)} title={`Your store in ${theme.name}`} width={1280} className="aspect-[4/3.6]" />
      </button>
      <div className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-semibold">{theme.name}</h2>
          {now && <Badge variant="secondary">In use</Badge>}
        </div>
        <p className="text-sm text-muted-foreground">{theme.description}</p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Swatches palettes={theme.palettes} chosen={palette} onPick={(p) => setPalette(p.id)} />
          <div className="flex gap-1">
            {theme.own && (
              <Button type="button" variant="ghost" size="icon" title="Delete" aria-label={`Delete ${theme.name}`} onClick={onRemove}>
                <Trash2 />
              </Button>
            )}
            <Button type="button" onClick={() => onOpen(palette)}>
              Look closer
            </Button>
          </div>
        </div>
      </div>
    </li>
  );
}

type Shown = 'home' | 'product' | 'collection' | 'cart';

/** One theme on the whole screen, and the choice of what to take from it. */
function ThemeView({ theme, palette, design, pages, onPalette, onClose }: { theme: StoreTheme; palette: string; design: Design; pages: StorePage[]; onPalette: (palette: string) => void; onClose: () => void }) {
  const router = useRouter();
  const client = useQueryClient();
  const [shown, setShown] = useState<Shown>('home');
  const [phone, setPhone] = useState(false);
  const [whole, setWhole] = useState(true);
  const [withPages, setWithPages] = useState(false);
  const product = useQuery({ queryKey: ['products', 'one-active'], queryFn: () => api.getProducts({ status: 'active', limit: 1 }) });
  const collections = useQuery({ queryKey: ['categories'], queryFn: () => api.getCategories() });
  const collection = collections.data?.items.find((c) => c.product_count > 0);
  const slug = product.data?.items[0]?.slug;
  const paths: Partial<Record<Shown, string>> = {
    home: '/',
    ...(slug && { product: `/product/${encodeURIComponent(slug)}` }),
    ...(collection && { collection: collectionPath(collection) }),
    cart: '/cart',
  };
  const names: Record<Shown, string> = { home: 'Home', product: 'Product', collection: 'Collection', cart: 'Cart' };
  const missing = theme.pages.filter((p) => !pages.some((own) => own.slug === p.slug));
  const use = useMutation({
    mutationFn: async () => {
      if (!withPages) return;
      const stock = { collections: collections.data?.items ?? [], photos: design.photos };
      for (const p of missing) await api.savePage(p.slug, { title: p.title, body: '', in_footer: true, design: { show_title: p.show_title, sections: fill(p.sections, stock) } });
      await client.invalidateQueries({ queryKey: ['pages'] });
    },
    onSuccess: () => router.push(`/admin/build/editor?${new URLSearchParams({ theme: theme.id, palette, ...(!whole && { only: 'look' }) })}`),
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent aria-describedby={undefined} className="flex h-[94dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(96vw,96rem)]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-3 pr-14">
          <DialogTitle className="text-base">{theme.name}</DialogTitle>
          <div className="min-w-0 max-sm:w-full">
            <Views label="Page" value={shown} onChange={setShown} options={Object.fromEntries((Object.keys(paths) as Shown[]).map((id) => [id, names[id]]))} />
          </div>
          <ToggleGroup type="single" variant="outline" aria-label="Size of the preview" className="ml-auto max-lg:hidden" value={phone ? 'phone' : 'computer'} onValueChange={(v) => v && setPhone(v === 'phone')}>
            <ToggleGroupItem value="computer" aria-label="Computer">
              <Monitor />
            </ToggleGroupItem>
            <ToggleGroupItem value="phone" aria-label="Phone">
              <Smartphone />
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
        <div className="flex min-h-0 flex-1 justify-center bg-muted">
          <ScaledFrame key={String(phone)} src={viewOf(design.token, theme.id, palette, paths[shown])} title={`Your store in ${theme.name}`} width={(room) => (phone || room < 600 ? 390 : Math.max(1280, room))} className={cn('h-full w-full', phone && 'max-w-[390px]')} />
        </div>
        <div className="space-y-3 border-t p-4 text-sm">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
            <Swatches palettes={theme.palettes} chosen={palette} onPick={(p) => onPalette(p.id)} />
            <fieldset className="flex flex-wrap gap-x-6 gap-y-2">
              <legend className="sr-only">What to use</legend>
              {[
                { value: true, label: 'Look and pages' },
                { value: false, label: 'Only colours, letters and shapes' },
              ].map((o) => (
                <label key={o.label} className="flex min-h-11 cursor-pointer items-center gap-2">
                  <input type="radio" name="what" checked={whole === o.value} onChange={() => setWhole(o.value)} className="size-4 accent-foreground" /> {o.label}
                </label>
              ))}
            </fieldset>
            {missing.length > 0 && <Check label={`Also add ${missing.map((p) => p.title).join(', ')} as drafts`} checked={withPages} onChange={setWithPages} />}
            <Button type="button" className="ml-auto max-sm:w-full" disabled={use.isPending} onClick={() => use.mutate()}>
              {use.isPending ? 'Getting it ready...' : 'Use this theme'}
            </Button>
          </div>
          <p className="text-muted-foreground">Your own words and photos stay. You can change everything, or undo it, before you publish.</p>
          {use.error && <Notice tone="error">{use.error.message}</Notice>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** The theme guide as a prompt, for an agent outside the dashboard. */
function AgentPrompt() {
  const [wish, setWish] = useState('');
  // Loaded before the click, because browsers only allow copying right after one.
  const prompt = useQuery({ queryKey: ['theme-prompt'], queryFn: async () => ({ write: (await import('@/lib/admin/theme-prompt')).themePrompt }), staleTime: Infinity });
  if (prompt.error) return <Notice tone="error">The guide could not be loaded. Reload the page and try again.</Notice>;
  if (!prompt.data) return <Loading />;
  const text = prompt.data.write(wish);
  return (
    <div className="space-y-4 text-sm">
      <TextArea label="What should it look like?" rows={3} maxLength={1500} placeholder="A handloom saree store. Quiet, warm, lots of space, serif headings" value={wish} onChange={(e) => setWish(e.target.value)} hint="If you leave this empty, your agent asks you." />
      <ol className="list-decimal space-y-1.5 pl-5">
        <li>Copy the prompt. It has the whole theme guide and an example in it.</li>
        <li>Paste it into Claude Code, Codex, Cursor or another coding agent. It writes one file.</li>
        <li>Come back and press Upload theme.</li>
      </ol>
      <div className="flex flex-wrap gap-2">
        <CopyButton text={text} label="Copy prompt" variant="default" />
        <Button type="button" variant="outline" onClick={() => saveText(text, 'theme-prompt.md')}>
          <Download /> Save as .md file
        </Button>
      </div>
    </div>
  );
}
