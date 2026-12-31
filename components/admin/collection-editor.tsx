'use client';

import { useId, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Package, Plus, X } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import { Link } from '@/components/link';
import { Picture } from '@/components/store/picture';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, type Category, type CollectionProduct, type Facets, type Rules } from '@/lib/admin/api';
import { collectionPath } from '@/lib/listing';
import { ask } from './ask';
import { categoryTree } from './collections';
import { useLeaveGuard } from './leave-guard';
import { SaveBar } from './save-bar';
import { Sortable, moved } from './sortable';
import { Check, CopyField, Filter, ImagePicker, Loading, Notice, PageHeader, SearchField, SearchPreview, Section, SelectField, StatusBadge, TextArea, TextField, toPaise, toRupees } from './ui';

const SORTS: Record<Category['sort'], string> = {
  newest: 'Newest first',
  oldest: 'Oldest first',
  best_selling: 'Best selling',
  rating: 'Top rated',
  price_asc: 'Price, low to high',
  price_desc: 'Price, high to low',
  title: 'Name, A to Z',
  title_desc: 'Name, Z to A',
  manual: 'In the order I choose',
};

type Condition = Rules['conditions'][number];
const WORDS: Partial<Record<Condition['op'], string>> = { is: 'is', is_not: 'is not', contains: 'contains', not_contains: 'does not contain' };
const FIELDS: Record<Condition['field'], { label: string; ops: Partial<Record<Condition['op'], string>>; known?: 'tags' | 'types' | 'vendors' }> = {
  tag: { label: 'Tag', ops: { is: 'is', is_not: 'is not' }, known: 'tags' },
  type: { label: 'Type', ops: WORDS, known: 'types' },
  vendor: { label: 'Vendor', ops: WORDS, known: 'vendors' },
  title: { label: 'Title', ops: { contains: 'contains', not_contains: 'does not contain', is: 'is', is_not: 'is not' } },
  price: { label: 'Price in ₹', ops: { less_than: 'is less than', more_than: 'is more than', is: 'is' } },
  on_sale: { label: 'On sale', ops: { is: 'is' } },
  in_stock: { label: 'In stock', ops: { is: 'is' } },
};
const keysOf = <T extends object>(value: T) => Object.keys(value) as (keyof T)[];
const isSwitch = (field: Condition['field']) => field === 'on_sale' || field === 'in_stock';
const NEW_CONDITION: Condition = { field: 'tag', op: 'is', value: '' };

const read = (c: Category | null, count: number, products: CollectionProduct[]) => ({
  name: c?.name ?? '',
  slug: c?.slug ?? '',
  description: c?.description ?? '',
  parent_id: c?.parent_id ?? '',
  position: String(c?.position ?? count + 1),
  image_url: c?.image_url ?? null,
  in_menu: c?.in_menu ?? true,
  sort: c?.sort ?? ('newest' as Category['sort']),
  seo_title: c?.seo_title ?? '',
  seo_description: c?.seo_description ?? '',
  automatic: Boolean(c?.rules),
  match: c?.rules?.match ?? ('all' as Rules['match']),
  // Prices are edited in rupees as text, so a half-typed number is not rewritten.
  conditions: (c?.rules?.conditions ?? [NEW_CONDITION]).map((r) => (r.field === 'price' ? { ...r, value: toRupees(Number(r.value)) } : r)),
  products,
});
type Form = ReturnType<typeof read>;

export function CollectionPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = id === 'new';
  const list = useQuery({ queryKey: ['categories'], queryFn: () => api.getCategories() });
  const products = useQuery({
    queryKey: ['categories', 'products', id],
    queryFn: () => api.getCollectionProducts(id),
    enabled: !isNew,
    // Loading it again in the background would not change the form, so it only costs time.
    refetchOnWindowFocus: false,
    staleTime: 0,
    gcTime: 0,
  });
  const error = list.error ?? products.error;
  if (error) return <Notice tone="error">{error.message}</Notice>;
  if (!list.data || (!isNew && !products.data)) return <Loading />;
  const collection = list.data.items.find((c) => c.id === id) ?? null;
  if (!isNew && !collection) return <Notice tone="error">Collection not found</Notice>;
  return <Editor key={id} collection={collection} all={list.data.items} products={products.data?.items ?? []} />;
}

function Editor({ collection: first, all, products }: { collection: Category | null; all: Category[]; products: CollectionProduct[] }) {
  const router = useRouter();
  const client = useQueryClient();
  const [collection, setCollection] = useState(first);
  const [form, setForm] = useState(() => read(first, all.length, products));
  const [clean, setClean] = useState(form);
  // Kept when only the second half of a save fails, so that trying again does not add it twice.
  const savedId = useRef(first?.id ?? null);
  const facets = useQuery({ queryKey: ['products', 'facets'], queryFn: api.getFacets }).data;
  const address = useQuery({ queryKey: ['settings'], queryFn: () => api.getSettings() }).data?.storefront.url;

  const dirty = form !== clean;
  const leaving = useLeaveGuard(dirty);
  const set = (changes: Partial<Form>) => {
    save.reset();
    setForm((f) => ({ ...f, ...changes }));
  };
  const refresh = () => {
    client.invalidateQueries({ queryKey: ['categories'], exact: true });
    client.invalidateQueries({ queryKey: ['products'], predicate: (q) => q.queryKey[1] !== 'one' });
  };
  const save = useMutation({
    mutationFn: async () => {
      const { automatic, match, conditions, products, ...rest } = form;
      const saved = await api.saveCategory(savedId.current, {
        ...rest,
        slug: form.slug.trim() || undefined,
        parent_id: form.parent_id || null,
        position: Math.round(Number(form.position)) || 0,
        rules: automatic
          ? { match, conditions: conditions.map((c) => (c.field === 'price' ? { ...c, value: String(toPaise(c.value) ?? '') } : c)) }
          : null,
      });
      savedId.current = saved.id;
      if (products !== clean.products || (form.sort === 'manual' && clean.sort !== 'manual')) {
        await api.setCollectionProducts(saved.id, products.map((p) => p.id));
      }
      return { saved, products: (await api.getCollectionProducts(saved.id)).items };
    },
    onSuccess: ({ saved, products }) => {
      refresh();
      leaving.current = true;
      if (!collection) return router.replace(`/admin/collections/${saved.id}`);
      const next = read(saved, all.length, products);
      setCollection(saved);
      setForm(next);
      setClean(next);
    },
  });
  const remove = useMutation({
    mutationFn: () => api.deleteCategory(collection!.id),
    onSuccess: () => {
      refresh();
      leaving.current = true;
      router.replace('/admin/collections');
    },
  });
  const inside = new Set(collection ? [collection.id, ...categoryTree(all, collection.id).map((c) => c.category.id)] : []);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <PageHeader title={collection?.name ?? 'Add collection'}>
        {collection && (
          <>
            <Button asChild variant="outline">
              <a href={collectionPath(collection)} target="_blank" rel="noreferrer">
                View in store
              </a>
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={remove.isPending}
              onClick={async () => {
                if (await ask({ title: `Delete ${collection.name}?`, text: 'Its products are kept. Links to it stop working.', action: 'Delete', danger: true })) remove.mutate();
              }}
            >
              Delete
            </Button>
          </>
        )}
      </PageHeader>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="min-w-0 space-y-5">
          <Section>
            <div className="space-y-4">
              <TextField label="Name" required maxLength={80} placeholder="Festive sarees" value={form.name} onChange={(e) => set({ name: e.target.value })} />
              <TextArea label="Description" rows={3} maxLength={1000} value={form.description} onChange={(e) => set({ description: e.target.value })} />
            </div>
          </Section>
          <Section title="Products">
            <div className="space-y-5">
              <SelectField
                label="How products get in"
                hint={form.automatic ? 'New products join by themselves when they fit, and leave when they no longer do.' : undefined}
                value={form.automatic ? 'rules' : 'hand'}
                onChange={(e) => set({ automatic: e.target.value === 'rules' })}
              >
                <option value="hand">I choose them</option>
                <option value="rules">By rules</option>
              </SelectField>
              {form.automatic && <RulesEditor form={form} set={set} facets={facets} />}
              <SelectField label="Order in the store" value={form.sort} onChange={(e) => set({ sort: e.target.value as Category['sort'] })}>
                {keysOf(SORTS).map((sort) => (
                  <option key={sort} value={sort}>
                    {SORTS[sort]}
                  </option>
                ))}
              </SelectField>
              <Members form={form} changed={form.automatic && (form.conditions !== clean.conditions || form.match !== clean.match || !clean.automatic)} set={set} />
            </div>
          </Section>
          <Section title="Search engines">
            <div className="space-y-4">
              <SearchPreview title={form.seo_title || form.name || 'Name of the collection'} path={`/collections/${form.slug || 'made-from-the-name'}`} text={form.seo_description || form.description || 'The start of the description.'} />
              <TextField label="Title for search engines" hint={`${form.seo_title.length} of 70 letters are shown`} maxLength={120} placeholder={form.name} value={form.seo_title} onChange={(e) => set({ seo_title: e.target.value })} />
              <TextArea label="Description for search engines" hint={`${form.seo_description.length} of 160 letters are shown`} rows={2} maxLength={320} value={form.seo_description} onChange={(e) => set({ seo_description: e.target.value })} />
              <TextField label="Web address" maxLength={80} placeholder="Made from the name" hint={collection ? 'Changing it breaks links that people have saved.' : undefined} value={form.slug} onChange={(e) => set({ slug: e.target.value })} />
            </div>
          </Section>
        </div>

        <div className="min-w-0 space-y-5">
          {collection && (
            <Section title="Link">
              <CopyField label="Share this collection" value={`${(address || window.location.origin).replace(/\/+$/, '')}${collectionPath(collection)}`} />
            </Section>
          )}
          <Section title="Image">
            <ImagePicker label="Shown above the products and on tiles" images={form.image_url ? [form.image_url] : []} onChange={([image]) => set({ image_url: image ?? null })} />
            <p className="mt-2 text-xs text-muted-foreground">Without one, tiles show the photo of the first product.</p>
          </Section>
          <Section title="Menu">
            <div className="space-y-4">
              <Check
                label="Show in the store menu"
                hint={form.parent_id ? 'The menu shows top level collections only. This one is linked from the page of the collection it is inside.' : undefined}
                checked={form.in_menu}
                onChange={(in_menu) => set({ in_menu })}
              />
              <SelectField label="Inside" value={form.parent_id} onChange={(e) => set({ parent_id: e.target.value })}>
                <option value="">None (top level)</option>
                {categoryTree(all)
                  .filter((c) => !inside.has(c.category.id))
                  .map(({ category: c, depth }) => (
                    <option key={c.id} value={c.id}>
                      {'\u00a0\u00a0'.repeat(depth)}
                      {c.name}
                    </option>
                  ))}
              </SelectField>
              <TextField label="Position" type="number" step={1} hint="Lower numbers come first." value={form.position} onChange={(e) => set({ position: e.target.value })} />
            </div>
          </Section>
        </div>
      </div>

      <SaveBar error={save.error?.message ?? remove.error?.message} dirty={dirty} saving={save.isPending} saved={save.isSuccess} onDiscard={() => setForm(clean)} />
    </form>
  );
}

function RulesEditor({ form, set, facets }: { form: Form; set: (changes: Partial<Form>) => void; facets?: Facets }) {
  const change = (at: number, changes: Partial<Condition>) => set({ conditions: form.conditions.map((c, i) => (i === at ? { ...c, ...changes } : c)) });
  return (
    <div className="space-y-3">
      {form.conditions.length > 1 && (
        <SelectField label="Products must fit" value={form.match} onChange={(e) => set({ match: e.target.value as Rules['match'] })}>
          <option value="all">All conditions</option>
          <option value="any">Any condition</option>
        </SelectField>
      )}
      <ul className="space-y-3">
        {form.conditions.map((c, i) => {
          const { ops, known } = FIELDS[c.field];
          const n = i + 1;
          return (
            <li key={i} className="flex items-start gap-2">
              <div className="grid min-w-0 flex-1 gap-2 *:w-full sm:grid-cols-3">
                <Filter
                  label={`Condition ${n}, what to look at`}
                  value={c.field}
                  onChange={(e) => {
                    const field = e.target.value as Condition['field'];
                    change(i, { field, op: keysOf(FIELDS[field].ops)[0], value: isSwitch(field) ? 'true' : '' });
                  }}
                >
                  {keysOf(FIELDS).map((field) => (
                    <option key={field} value={field}>
                      {FIELDS[field].label}
                    </option>
                  ))}
                </Filter>
                {isSwitch(c.field) ? (
                  <Filter label={`Condition ${n}, value`} value={c.value} onChange={(e) => change(i, { value: e.target.value })}>
                    <option value="true">Yes</option>
                    <option value="false">No</option>
                  </Filter>
                ) : (
                  <>
                    <Filter label={`Condition ${n}, how to compare`} value={c.op} onChange={(e) => change(i, { op: e.target.value as Condition['op'] })}>
                      {keysOf(ops).map((op) => (
                        <option key={op} value={op}>
                          {ops[op]}
                        </option>
                      ))}
                    </Filter>
                    <RuleValue label={`Condition ${n}, value`} condition={c} options={known && facets?.[known]} onChange={(value) => change(i, { value })} />
                  </>
                )}
              </div>
              <Button type="button" variant="ghost" size="icon" aria-label={`Remove condition ${n}`} disabled={form.conditions.length === 1} onClick={() => set({ conditions: form.conditions.filter((_, at) => at !== i) })}>
                <X />
              </Button>
            </li>
          );
        })}
      </ul>
      {form.conditions.length < 30 && (
        <Button type="button" variant="outline" onClick={() => set({ conditions: [...form.conditions, NEW_CONDITION] })}>
          <Plus /> Add condition
        </Button>
      )}
    </div>
  );
}

function RuleValue({ label, condition, options = [], onChange }: { label: string; condition: Condition; options?: string[]; onChange: (value: string) => void }) {
  const id = useId();
  const price = condition.field === 'price';
  return (
    <>
      <Input
        aria-label={label}
        required
        maxLength={200}
        list={price ? undefined : id}
        {...(price && { type: 'number', min: 0, step: 0.01 })}
        value={condition.value}
        onChange={(e) => onChange(e.target.value)}
      />
      <datalist id={id}>
        {options.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
    </>
  );
}

const SHOWN = 100;

/** The products inside. They can be moved when the collection is in the order of the owner. */
function Members({ form, changed, set }: { form: Form; changed: boolean; set: (changes: Partial<Form>) => void }) {
  const [everything, setEverything] = useState(false);
  const { products, automatic } = form;
  if (changed) return <p className="text-muted-foreground">Save to see the products that fit.</p>;
  return (
    <div className="space-y-3">
      {!automatic && <Pick chosen={products} onAdd={(product) => set({ products: [...products, product] })} />}
      {products.length === 0 ? (
        <EmptyState
          inside
          icon={Package}
          title={automatic ? 'No product fits yet' : 'No products yet'}
          text={automatic ? 'Products that fit the rules are added by themselves.' : 'Search above to add the first one.'}
        />
      ) : (
        <Sortable
          items={everything ? products : products.slice(0, SHOWN)}
          id={(p) => p.id}
          name={(p) => p.title}
          onMove={form.sort === 'manual' ? (from, to) => set({ products: moved(products, from, to) }) : undefined}
          onRemove={automatic ? undefined : (at) => set({ products: products.filter((_, i) => i !== at) })}
        >
          {(p) => (
            <div className="flex min-h-8 items-center gap-3">
              <span className="size-8 shrink-0 overflow-hidden rounded-md bg-muted *:text-sm">
                <Picture src={p.image_url} alt={p.title} />
              </span>
              <Link href={`/admin/products/${p.id}`} className="min-w-0 break-words underline-offset-4 hover:underline">
                {p.title}
              </Link>
              {p.status !== 'active' && <StatusBadge status={p.status} />}
            </div>
          )}
        </Sortable>
      )}
      {!everything && products.length > SHOWN && (
        <Button type="button" variant="outline" onClick={() => setEverything(true)}>
          Show all {products.length}
        </Button>
      )}
    </div>
  );
}

function Pick({ chosen, onAdd }: { chosen: CollectionProduct[]; onAdd: (product: CollectionProduct) => void }) {
  const [q, setQ] = useState('');
  const words = q.trim();
  const { data, isFetching } = useQuery({
    queryKey: ['products', 'pick-any', words],
    queryFn: () => api.getProducts({ q: words, limit: 10 }),
    enabled: words.length > 1,
  });
  const found = data?.items ?? [];
  return (
    <div>
      <SearchField label="Add products" placeholder="Search products to add" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()} />
      {words.length > 1 && (
        <ul className="mt-1 max-h-72 overflow-y-auto rounded-md border">
          {found.map((p) => {
            const added = chosen.some((c) => c.id === p.id);
            return (
              <li key={p.id}>
                <button
                  type="button"
                  disabled={added}
                  className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-muted disabled:text-muted-foreground"
                  onClick={() => onAdd({ id: p.id, title: p.title, image_url: p.images[0] ?? null, status: p.status })}
                >
                  <span className="min-w-0 break-words">{p.title}</span>
                  <span className="shrink-0 text-muted-foreground">{added ? 'Added' : 'Add'}</span>
                </button>
              </li>
            );
          })}
          {!isFetching && found.length === 0 && <li className="px-3 py-2">No products match.</li>}
        </ul>
      )}
    </div>
  );
}
