'use client';

import { useQuery } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { ChevronRight, PencilRuler, Plus } from 'lucide-react';
import { Link } from '@/components/link';
import { Button } from '@/components/ui/button';
import { api, type StorePage } from '@/lib/admin/api';
import { useSession } from '@/lib/admin/use-session';
import { TEMPLATES, TEMPLATE_IDS } from '@/src/lib/layouts';
import { NewPage, editorOf } from './design';
import { Pages } from './pages';
import { Panel } from './panel';
import { Themes } from './themes';
import { Loading, Notice, PageHeader, Section, Views } from './ui';

/** Everything about how the store looks: its pages, and the themes it can wear. */
export function Build() {
  const router = useRouter();
  const { role } = useSession();
  const admin = role === 'admin';
  const show = useSearchParams().get('show') === 'themes' && admin ? 'themes' : '';
  const [making, setMaking] = useState(false);
  const [writing, setWriting] = useState<Partial<StorePage> | null>(null);
  const { data, error } = useQuery({ queryKey: ['pages'], queryFn: () => api.getPages() });
  if (error) return <Notice tone="error">{error.message}</Notice>;
  if (!data) return <Loading />;
  return (
    <div>
      <PageHeader title="Build">
        <Button type="button" variant={admin ? 'outline' : 'default'} onClick={() => (admin ? setMaking(true) : setWriting({}))}>
          <Plus /> New page
        </Button>
        {admin && (
          <Button asChild>
            <Link href={editorOf({})}>
              <PencilRuler /> Open editor
            </Link>
          </Button>
        )}
      </PageHeader>
      {admin && (
        <div className="mb-6">
          <Views label="Build" value={show} onChange={(next) => router.replace(next ? `/admin/build?show=${next}` : '/admin/build')} options={{ '': 'Pages', themes: 'Themes' }} />
        </div>
      )}
      {show === 'themes' ? (
        <Themes pages={data.items} />
      ) : (
        <div className="space-y-6">
          {admin && (
            <Section title="Pages of your store">
              <Ways to={[{ name: 'Home page', href: editorOf({}) }, ...TEMPLATE_IDS.map((id) => ({ name: TEMPLATES[id].name, href: editorOf({ template: id }) }))]} />
            </Section>
          )}
          {admin && (
            <Section title="On every page">
              <Ways to={Object.entries({ menu: 'Menu at the top', footer: 'Footer menus', logo: 'Logo', style: 'Colours and style' }).map(([open, name]) => ({ name, href: `${editorOf({})}?open=${open}` }))} />
            </Section>
          )}
          <Pages items={data.items} editing={writing} onEdit={setWriting} />
        </div>
      )}
      <Panel open={making} onClose={() => setMaking(false)} title="New page">
        {making && <Make pages={data.items} onDone={() => setMaking(false)} />}
      </Panel>
    </div>
  );
}

const Ways = ({ to }: { to: { name: string; href: string }[] }) => (
  <ul className="-mx-2 grid gap-x-6 sm:grid-cols-2">
    {to.map(({ name, href }) => (
      <li key={href}>
        <Link href={href} className="flex min-h-11 items-center justify-between gap-3 rounded-md px-2 hover:bg-muted">
          {name}
          <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
        </Link>
      </li>
    ))}
  </ul>
);

function Make({ pages, onDone }: { pages: StorePage[]; onDone: () => void }) {
  const themes = useQuery({ queryKey: ['themes'], queryFn: () => api.getThemes() });
  const design = useQuery({ queryKey: ['design', 'themes'], queryFn: () => api.getDesign(), staleTime: 0 });
  const collections = useQuery({ queryKey: ['categories'], queryFn: () => api.getCategories() });
  const error = themes.error ?? design.error ?? collections.error;
  if (error) return <Notice tone="error">{error.message}</Notice>;
  if (!themes.data || !design.data || !collections.data) return <Loading />;
  const worn = design.data.storefront.theme_id;
  const all = themes.data.items;
  return <NewPage pages={pages} theme={all.find((t) => t.id === worn) ?? all.find((t) => t.id === 'plain')!} stock={{ collections: collections.data.items, photos: design.data.photos }} onDone={onDone} />;
}
