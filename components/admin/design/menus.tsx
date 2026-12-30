import { useContext, useState } from 'react';
import { ChevronDown, Plus, RotateCcw } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import type { Category, Storefront } from '@/lib/admin/api';
import { standardFooter, standardMenu } from '@/src/lib/menus';
import { Sortable, moved } from '../sortable';
import { TextField } from '../ui';
import { LinkField, MENU_TARGETS, StorePages, useTargets } from './link-field';

type Props = { design: Storefront; change: (changes: Partial<Storefront>, what?: string) => void; collections: Category[] };
type Item = NonNullable<Storefront['header_menu']>[number];
type Row = { label: string; url: string; links?: Item['links'] };
type Footer = NonNullable<Storefront['footer_menus']>;

const NEW: Row = { label: '', url: '' };
const Quiet = ({ children }: { children: React.ReactNode }) => <p className="text-xs text-muted-foreground">{children}</p>;

/** Links in order. A row opens to change it, and in the menu at the top it can have links of its own. */
function Links<T extends Row>({ links, most, nested, collections, onChange }: { links: T[]; most: number; nested?: boolean; collections: Category[]; onChange: (links: T[]) => void }) {
  const [open, setOpen] = useState<number | null>(null);
  const targets: Record<string, string> = { ...useTargets(collections), ...MENU_TARGETS };
  const set = (at: number, changes: Partial<Row>) => onChange(links.map((l, i) => (i === at ? { ...l, ...changes } : l)));
  return (
    <div className="space-y-2">
      {links.length > 0 && (
        <Sortable
          items={links}
          id={(_, i) => String(i)}
          name={(l) => l.label || 'link'}
          onMove={(from, to) => {
            setOpen(null);
            onChange(moved(links, from, to));
          }}
          onRemove={(at) => {
            setOpen(null);
            onChange(links.filter((_, i) => i !== at));
          }}
          below={(link, i) =>
              open === i && (
                <div className="basis-full space-y-3 pt-1 pb-1.5">
                  <LinkField
                    label="Opens"
                    url={link.url}
                    none={nested ? 'Nothing, only the links under it' : 'Choose a page'}
                    collections={collections}
                    more={MENU_TARGETS}
                    // A name that came from the page follows it. One that was typed stays.
                    onChange={(url) => set(i, { url, ...((!link.label || link.label === targets[link.url]) && targets[url] && { label: targets[url] }) })}
                  />
                  <TextField label="Name" maxLength={60} value={link.label} onChange={(e) => set(i, { label: e.target.value })} />
                  {nested && (
                    <div className="space-y-2">
                      <h4 className="text-sm font-medium">Links under it</h4>
                      <Links links={(link.links ?? []) as Row[]} most={20} collections={collections} onChange={(under) => set(i, { links: under as Item['links'] })} />
                    </div>
                  )}
                </div>
              )
          }
        >
          {(link, i) => (
              <button type="button" aria-expanded={open === i} className="flex min-h-8 w-full items-center gap-1.5 rounded-sm text-left hover:underline pointer-coarse:min-h-11" onClick={() => setOpen(open === i ? null : i)}>
                <ChevronDown aria-hidden className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open !== i && '-rotate-90')} />
                <span className="min-w-0">
                  <span className={cn('block truncate', !link.label && 'text-muted-foreground')}>{link.label || 'No name yet'}</span>
                  {(link.links?.length ?? 0) > 0 && <span className="block text-xs text-muted-foreground">{link.links!.length === 1 ? '1 link' : `${link.links!.length} links`} under it</span>}
                </span>
              </button>
          )}
        </Sortable>
      )}
      {links.length < most && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            onChange([...links, { ...NEW, ...(nested && { links: [] }) } as T]);
            setOpen(links.length);
          }}
        >
          <Plus /> Add link
        </Button>
      )}
    </div>
  );
}

const Standard = ({ names, text, onEdit }: { names: string[]; text: string; onEdit: () => void }) => (
  <div className="space-y-3">
    <p className="rounded-lg border p-3 text-muted-foreground">{names.join(', ')}</p>
    <Quiet>{text}</Quiet>
    <Button type="button" variant="outline" onClick={onEdit}>
      Make my own
    </Button>
  </div>
);
const Back = ({ onClick }: { onClick: () => void }) => (
  <Button type="button" variant="ghost" size="sm" className="-ml-2" onClick={onClick}>
    <RotateCcw /> Go back to the automatic menu
  </Button>
);

export function TopMenu({ design, change, collections }: Props) {
  const own = design.header_menu;
  return own ? (
    <div className="space-y-3">
      <Links<Item> nested links={own} most={15} collections={collections} onChange={(header_menu) => change({ header_menu })} />
      <Quiet>New collections do not appear here by themselves.</Quiet>
      <Back onClick={() => change({ header_menu: null })} />
    </div>
  ) : (
    <Standard names={standardMenu(collections).map((l) => l.label)} text="Your collections appear here by themselves." onEdit={() => change({ header_menu: standardMenu(collections) })} />
  );
}

export function FooterMenus({ design, change, collections }: Props) {
  const pages = useContext(StorePages).filter((p) => p.in_footer);
  const own = design.footer_menus;
  const save = (footer_menus: Footer | null) => change({ footer_menus });
  if (!own) {
    const standard = standardFooter(collections, pages);
    return <Standard names={standard.flatMap((m) => m.links.map((l) => l.label))} text="Your collections and pages appear here by themselves." onEdit={() => save(standard)} />;
  }
  return (
    <div className="space-y-4">
      {own.map((menu, i) => {
        const set = (changes: Partial<Footer[number]>) => save(own.map((m, at) => (at === i ? { ...m, ...changes } : m)));
        return (
          <fieldset key={i} className="min-w-0 space-y-3 rounded-lg border p-3">
            <legend className="sr-only">{menu.title || `Column ${i + 1}`}</legend>
            <TextField label={`Title of column ${i + 1}`} maxLength={40} value={menu.title} onChange={(e) => set({ title: e.target.value })} />
            <Links<Row> links={menu.links} most={20} collections={collections} onChange={(links) => set({ links })} />
            <div className="flex flex-wrap gap-2 border-t pt-3">
              {i > 0 && (
                <Button type="button" variant="ghost" size="sm" onClick={() => save(moved(own, i, i - 1))}>
                  Move before {own[i - 1].title || `column ${i}`}
                </Button>
              )}
              <Button type="button" variant="ghost" size="sm" onClick={() => save(own.filter((_, at) => at !== i))}>
                Remove column
              </Button>
            </div>
          </fieldset>
        );
      })}
      {own.length < 4 && (
        <Button type="button" variant="outline" onClick={() => save([...own, { title: '', links: [] }])}>
          <Plus /> Add column
        </Button>
      )}
      <Quiet>New collections and pages do not appear here by themselves. Payment gateways want links to your terms, privacy and refund pages.</Quiet>
      <Back onClick={() => save(null)} />
    </div>
  );
}
