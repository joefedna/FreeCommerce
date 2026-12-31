'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, ImageIcon, Package, Plus, Upload } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { api, type Product } from '@/lib/admin/api';
import { useSession } from '@/lib/admin/use-session';
import { categoryTree } from './collections';
import { Link } from '@/components/link';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { money } from '@/lib/format';
import { ask, tell } from './ask';
import { DataTable } from './data-table';
import { RemoveSamples, SampleBadge, useSamples } from './remove-samples';
import { Filter, Loading, NoMatch, Notice, PageButton, PageHeader, SearchField, StatusBadge, Toolbar, Views } from './ui';

const useCategories = () =>
  useQuery({ queryKey: ['categories'], queryFn: () => api.getCategories() }).data?.items ?? [];

const TABS = { '': 'All', active: 'Active', draft: 'Draft', unlisted: 'Unlisted', archived: 'Archived' };
const SORTS = { newest: 'Newest first', oldest: 'Oldest first', title: 'Name, A to Z', title_desc: 'Name, Z to A', best_selling: 'Best selling' };

/** What each tab says when it is empty. */
const EMPTY: Record<string, [title: string, text: string]> = {
  '': ['No products yet', 'Add your first one, or import a CSV file exported from Shopify.'],
  active: ['No active products', 'Active products are the ones that shoppers see and buy.'],
  draft: ['No drafts', 'A draft is hidden from shoppers until you make it active.'],
  unlisted: ['No unlisted products', 'People with the link can buy an unlisted product. It is not in lists or search.'],
  archived: ['No archived products', 'Archive what you no longer sell. It leaves the store, and its orders stay as they are.'],
};

export function Products() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [vendor, setVendor] = useState('');
  const [type, setType] = useState('');
  const [sort, setSort] = useState('newest');
  const [chosen, setChosen] = useState<string[]>([]);
  const file = useRef<HTMLInputElement>(null);
  const categories = useCategories();
  const { role } = useSession();
  const samples = useSamples('products').products;
  const facets = useQuery({ queryKey: ['products', 'facets'], queryFn: api.getFacets }).data;

  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);

  const list = useInfiniteQuery({
    queryKey: ['products', 'list', q, status, category, vendor, type, sort],
    queryFn: ({ pageParam }) => api.getProducts({ limit: 50, q, status, category, vendor, type, sort, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.pagination.next_cursor ?? undefined,
    placeholderData: keepPreviousData,
  });
  const products = list.data?.pages.flatMap((p) => p.items) ?? [];
  const total = list.data?.pages[0].total ?? 0;
  // Only what can be seen, so that nothing hidden is changed.
  const picked = products.map((p) => p.id).filter((id) => chosen.includes(id));

  const importCsv = useMutation({
    mutationFn: async (f: File) => api.importProducts(await f.text()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['categories'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
  });
  const exportCsv = useMutation({
    mutationFn: api.exportProducts,
  });
  const failed = list.error ?? importCsv.error ?? exportCsv.error;

  return (
    <div>
      <PageHeader title="Products">
        <Button type="button" variant="outline" onClick={() => exportCsv.mutate()} disabled={exportCsv.isPending}>
          <Download /> Export
        </Button>
        <Button type="button" variant="outline" onClick={() => file.current?.click()} disabled={importCsv.isPending}>
          <Upload /> {importCsv.isPending ? 'Importing...' : 'Import'}
        </Button>
        <input
          ref={file}
          type="file"
          accept=".csv,text/csv"
          hidden
          onChange={async (e) => {
            const [f] = e.target.files ?? [];
            e.target.value = '';
            const text = 'Products with the same handle will be updated.';
            if (f && (await ask({ title: `Import ${f.name}?`, text, action: 'Import' }))) importCsv.mutate(f);
          }}
        />
        <Button asChild>
          <Link href="/admin/products/new">
            <Plus /> Add product
          </Link>
        </Button>
      </PageHeader>

      {failed && <Notice tone="error">{failed.message}</Notice>}
      {importCsv.data && (
        <Notice tone="success">
          Imported: {importCsv.data.created} added, {importCsv.data.updated} updated.
        </Notice>
      )}

      <RemoveSamples kind="products" count={samples.length} className="mb-4" />
      <Toolbar>
        <Views label="Status" value={status} onChange={setStatus} options={TABS} />
        <SearchField
          label="Search products"
          placeholder="Name, SKU, barcode, tag or vendor"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Filter label="Collection" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All collections</option>
          {categoryTree(categories).map(({ category: c, depth }) => (
            <option key={c.id} value={c.id}>
              {'\u00a0\u00a0'.repeat(depth)}
              {c.name}
            </option>
          ))}
        </Filter>
        {[
          { label: 'Type', all: 'All types', value: type, set: setType, options: facets?.types },
          { label: 'Vendor', all: 'All vendors', value: vendor, set: setVendor, options: facets?.vendors },
        ].map(
          (f) =>
            Boolean(f.options?.length) && (
              <Filter key={f.label} label={f.label} value={f.value} onChange={(e) => f.set(e.target.value)}>
                <option value="">{f.all}</option>
                {f.options!.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </Filter>
            )
        )}
        <Filter label="Sort" value={sort} onChange={(e) => setSort(e.target.value)}>
          {Object.entries(SORTS).map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </Filter>
      </Toolbar>
      {picked.length > 0 && <Bulk key={picked.join()} ids={picked} onDone={() => setChosen([])} />}

      {list.isLoading ? (
        <Loading />
      ) : products.length === 0 ? (
        list.error ? null : q || category || vendor || type ? (
          <NoMatch
            what="products"
            onClear={() => {
              setText('');
              setQ('');
              setCategory('');
              setVendor('');
              setType('');
            }}
          />
        ) : (
          <EmptyState icon={Package} title={EMPTY[status][0]} text={EMPTY[status][1]}>
            {status !== 'archived' && (
              <PageButton to="products/new" variant="default">
                <Plus /> Add product
              </PageButton>
            )}
            {status ? (
              <Button type="button" variant="outline" onClick={() => setStatus('')}>
                See all products
              </Button>
            ) : (
              <Button type="button" variant="outline" onClick={() => file.current?.click()} disabled={importCsv.isPending}>
                <Upload /> Import
              </Button>
            )}
          </EmptyState>
        )
      ) : (
        <>
          <DataTable
            rows={products}
            id={(p) => p.id}
            onOpen={(p) => router.push(`/admin/products/${p.id}`)}
            chosen={picked}
            onChoose={setChosen}
            columns={[
              {
                label: 'Product',
                cell: (p) => (
                  <span className="flex items-center gap-3">
                    <Thumb src={p.image_url} />
                    <span className="min-w-0">{p.title}</span>
                    {samples.includes(p.id) && <SampleBadge />}
                  </span>
                ),
              },
              { label: 'Price', end: true, phone: 'top', cell: priceRange },
              { label: 'Stock', cell: stockOf },
              { label: 'Type', phone: 'hide', cell: (p) => p.product_type ?? '-' },
              { label: 'Vendor', phone: 'hide', cell: (p) => p.vendor ?? '-' },
              { label: 'Status', cell: (p) => <StatusBadge status={p.publish_at ? 'scheduled' : p.status} /> },
            ]}
          />
          <div className="flex items-center gap-3 mt-3 text-muted-foreground">
            Showing {products.length} of {total}
            {list.hasNextPage && (
              <Button type="button" variant="outline" onClick={() => list.fetchNextPage()} disabled={list.isFetchingNextPage}>
                Show more
              </Button>
            )}
          </div>
        </>
      )}

    </div>
  );
}

function stockOf({ variants }: Product) {
  const counted = variants.filter((v) => v.tracked);
  if (!counted.length) return variants.length ? 'Not counted' : 'No price yet';
  const left = counted.reduce((sum, v) => sum + v.available, 0);
  return (
    <span className={left <= 0 && !counted.some((v) => v.sell_when_empty) ? 'text-destructive' : undefined}>
      {left}
      {variants.length > 1 && ` in ${variants.length} variants`}
    </span>
  );
}

const ACTIONS = {
  active: 'Set as active', draft: 'Set as draft', unlisted: 'Set as unlisted', archived: 'Archive', add_tags: 'Add tags', remove_tags: 'Remove tags',
  add_category: 'Add to a collection', remove_category: 'Remove from a collection', type: 'Set the type', vendor: 'Set the vendor', delete: 'Delete',
};

/** Changes everything that is ticked. */
function Bulk({ ids, onDone }: { ids: string[]; onDone: () => void }) {
  const client = useQueryClient();
  const list = useId();
  const categories = useCategories();
  const [action, setAction] = useState<keyof typeof ACTIONS>('active');
  const [value, setValue] = useState('');
  const facets = useQuery({ queryKey: ['products', 'facets'], queryFn: api.getFacets }).data;
  const several = `${ids.length} ${ids.length === 1 ? 'product' : 'products'}`;
  const byCategory = action === 'add_category' || action === 'remove_category';
  const byText = { add_tags: facets?.tags, remove_tags: facets?.tags, type: facets?.types, vendor: facets?.vendors }[action as string];
  const save = useMutation({
    mutationFn: () => api.bulkProducts({ ids, action, value }),
    onSuccess: ({ kept }) => {
      client.invalidateQueries({ queryKey: ['products'] });
      client.invalidateQueries({ queryKey: ['categories'] });
      client.invalidateQueries({ queryKey: ['inventory'] });
      if (kept.length) tell(`${kept.length} not deleted`, `These were ordered, so they can only be archived: ${kept.join(', ')}`);
      onDone();
    },
  });
  return (
    <form
      className="mb-4 rounded-lg border bg-muted/40 p-3 text-sm"
      onSubmit={async (e) => {
        e.preventDefault();
        if (action === 'delete' && !(await ask({ title: `Delete ${several}?`, text: 'This cannot be undone.', action: 'Delete', danger: true }))) return;
        save.mutate();
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 font-medium">{several} chosen</span>
        <Filter
          label="What to do"
          value={action}
          onChange={(e) => {
            setAction(e.target.value as keyof typeof ACTIONS);
            setValue('');
          }}
        >
          {Object.entries(ACTIONS).map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </Filter>
        {byCategory && (
          <Filter label="Collection" required value={value} onChange={(e) => setValue(e.target.value)}>
            <option value="">Choose a collection</option>
            {categoryTree(categories).filter(({ category }) => !category.rules).map(({ category: c, depth }) => (
              <option key={c.id} value={c.id}>
                {'\u00a0\u00a0'.repeat(depth)}
                {c.name}
              </option>
            ))}
          </Filter>
        )}
        {byText && (
          <>
            <Input
              aria-label={ACTIONS[action]}
              list={list}
              required={action.endsWith('tags')}
              className="w-56"
              placeholder={action.endsWith('tags') ? 'summer, cotton' : 'Empty removes it'}
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
            <datalist id={list}>
              {byText.map((o) => (
                <option key={o} value={o} />
              ))}
            </datalist>
          </>
        )}
        <Button type="submit" variant={action === 'delete' ? 'destructive' : 'default'} disabled={save.isPending}>
          {save.isPending ? 'Saving...' : 'Apply'}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
      {save.error && <Notice tone="error">{save.error.message}</Notice>}
    </form>
  );
}

function priceRange({ variants }: Product) {
  const prices = variants.map((v) => v.price_cents);
  if (!prices.length) return '-';
  const low = Math.min(...prices);
  return low < Math.max(...prices) ? `From ${money(low)}` : money(low);
}

function Thumb({ src }: { src: string | null }) {
  return src ? (
    <img src={src} alt="" className="w-10 h-10 object-cover rounded flex-shrink-0" />
  ) : (
    <span className="w-10 h-10 rounded flex items-center justify-center flex-shrink-0 border">
      <ImageIcon className="text-muted-foreground" size={16} />
    </span>
  );
}
