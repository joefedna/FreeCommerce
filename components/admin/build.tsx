'use client';

import { useQuery } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { PencilRuler, Plus } from 'lucide-react';
import { Link } from '@/components/link';
import { Button } from '@/components/ui/button';
import { api, type StorePage } from '@/lib/admin/api';
import { useSession } from '@/lib/admin/use-session';
import { NewPage } from './design';
import { editorOf } from './editor-address';
import { Pages } from './pages';
import { Panel } from './panel';
import { StoreMenus } from './store-menus';
import { ThemeStore } from './theme-store';
import { Themes } from './themes';
import { Loading, Notice, PageHeader, Views } from './ui';

/** Everything about how the store looks: its pages, its menus, and the themes it can wear. */
export function Build() {
  const router = useRouter();
  const { role } = useSession();
  const admin = role === 'admin';
  const asked = useSearchParams().get('show');
  const show = admin && (asked === 'themes' || asked === 'store') ? asked : '';
  const go = (next: string) => router.replace(next ? `/admin/build?show=${next}` : '/admin/build');
  const [making, setMaking] = useState(false);
  const [writing, setWriting] = useState<Partial<StorePage> | null>(null);
  const { data, error } = useQuery({ queryKey: ['pages'], queryFn: () => api.getPages() });
  const design = useQuery({ queryKey: ['design', 'themes'], queryFn: () => api.getDesign(), staleTime: 0, enabled: admin });
  const failed = error ?? design.error;
  if (failed) return <Notice tone="error">{failed.message}</Notice>;
  if (!data || (admin && !design.data)) return <Loading />;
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
          <Views label="Build" value={show} onChange={go} options={{ '': 'Pages', themes: 'Themes', store: 'Theme store' }} />
        </div>
      )}
      {show === 'themes' ? (
        <Themes pages={data.items} onBrowse={() => go('store')} />
      ) : show === 'store' ? (
        <ThemeStore pages={data.items} />
      ) : (
        <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_17rem] xl:items-start">
          <Pages items={data.items} design={design.data} editing={writing} onEdit={setWriting} />
          {design.data && <StoreMenus design={design.data} pages={data.items} />}
        </div>
      )}
      <Panel open={making} onClose={() => setMaking(false)} title="New page">
        {making && (
          <Make
            pages={data.items}
            onText={(title) => {
              setMaking(false);
              setWriting({ title });
            }}
            onDone={() => setMaking(false)}
          />
        )}
      </Panel>
    </div>
  );
}

function Make({ pages, onText, onDone }: { pages: StorePage[]; onText: (title: string) => void; onDone: () => void }) {
  const themes = useQuery({ queryKey: ['themes'], queryFn: () => api.getThemes() });
  const design = useQuery({ queryKey: ['design', 'themes'], queryFn: () => api.getDesign(), staleTime: 0 });
  const collections = useQuery({ queryKey: ['categories'], queryFn: () => api.getCategories() });
  const error = themes.error ?? design.error ?? collections.error;
  if (error) return <Notice tone="error">{error.message}</Notice>;
  if (!themes.data || !design.data || !collections.data) return <Loading />;
  const worn = design.data.storefront.theme_id;
  const all = themes.data.items;
  return <NewPage pages={pages} onText={onText} theme={all.find((t) => t.id === worn) ?? all.find((t) => t.id === 'plain')!} stock={{ collections: collections.data.items, photos: design.data.photos }} onDone={onDone} />;
}
