'use client';

import { useId, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ellipsis, Plus, X } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import { Link } from '@/components/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { api, type Category, type Facets, type Product, type ProductKind, type ProductStatus } from '@/lib/admin/api';
import { problem, readProduct, writeProduct, type ProductForm, type Row } from '@/lib/admin/product-form';
import { ask } from './ask';
import { categoryTree } from './collections';
import { useLeaveGuard } from './leave-guard';
import { Panel } from './panel';
import { Photos } from './photos';
import { ProductFiles } from './product-files';
import { RichEditor } from './rich-editor';
import { SaveBar } from './save-bar';
import { Options, PriceFields, StockFields, VariantTable, WeightField, confirmRemoved } from './variants';
import { Check, CheckList, Field, Loading, Notice, PageHeader, SearchPreview, Section, SelectField, Suggested, TextArea, TextField } from './ui';

const STATUS_HINTS: Record<ProductStatus, string> = {
  active: 'Shoppers can find and buy it.',
  draft: 'Only staff can see it.',
  unlisted: 'People with the link can buy it. It is not in lists or search.',
  archived: 'Out of the store and out of your way. Its orders stay as they are.',
};
const NO_FACETS: Facets = { vendors: [], types: [], tags: [], options: [], gst_rate_percent: 0 };

export function ProductPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error } = useQuery({
    queryKey: ['products', 'one', id],
    queryFn: () => api.getProduct(id),
    enabled: id !== 'new',
    // Loading it again in the background would not change the form, so it only costs time.
    refetchOnWindowFocus: false,
    staleTime: 0,
    gcTime: 0,
  });
  if (error) return <Notice tone="error">{error.message}</Notice>;
  if (id !== 'new' && !data) return <Loading />;
  return <Editor key={id} product={data ?? null} />;
}

function Editor({ product: first }: { product: Product | null }) {
  const router = useRouter();
  const client = useQueryClient();
  const [product, setProduct] = useState(first);
  const [form, setForm] = useState(() => readProduct(first));
  const [clean, setClean] = useState(form);
  const [wrong, setWrong] = useState('');
  const [copying, setCopying] = useState(false);
  const foot = useRef<HTMLDivElement>(null);
  const facets = useQuery({ queryKey: ['products', 'facets'], queryFn: api.getFacets }).data ?? NO_FACETS;
  const categories = useQuery({ queryKey: ['categories'], queryFn: () => api.getCategories() }).data?.items ?? [];
  const places = useQuery({ queryKey: ['locations'], queryFn: api.getLocations }).data?.items ?? [];
  const storeRate = facets.gst_rate_percent;

  const dirty = form !== clean;
  const edit = (changes: Partial<ProductForm> | ((form: ProductForm) => Partial<ProductForm>)) => {
    setWrong('');
    save.reset();
    setForm((f) => ({ ...f, ...(typeof changes === 'function' ? changes(f) : changes) }));
  };
  const refresh = () => {
    client.invalidateQueries({ queryKey: ['products'], predicate: (q) => q.queryKey[1] !== 'one' });
    client.invalidateQueries({ queryKey: ['categories'] });
    client.invalidateQueries({ queryKey: ['inventory'] });
  };
  const leaving = useLeaveGuard(dirty);

  const save = useMutation({
    mutationFn: () => api.saveProduct(product?.id ?? null, writeProduct(form)),
    onSuccess: (saved) => {
      refresh();
      leaving.current = true;
      if (!product) return router.replace(`/admin/products/${saved.id}`);
      const next = readProduct(saved);
      setProduct(saved);
      setForm(next);
      setClean(next);
    },
  });
  const submit = async () => {
    const found = problem(form);
    setWrong(found ?? '');
    if (found) return foot.current?.scrollIntoView({ block: 'nearest' });
    if (await confirmRemoved(clean.rows, form)) save.mutate();
  };
  const remove = useMutation({
    mutationFn: () => api.deleteProduct(product!.id),
    onSuccess: () => {
      refresh();
      leaving.current = true;
      router.replace('/admin/products');
    },
  });

  const several = form.options.length > 0;
  const [row] = form.rows;
  const setRow = (changes: Partial<Row>) => edit((f) => ({ rows: f.rows.map((r, i) => (i ? r : { ...r, ...changes })) }));
  const physical = form.kind === 'physical';
  const taxRate = form.kind === 'gift_card' || !form.taxed ? 0 : form.gst.trim() ? Number(form.gst) || 0 : storeRate;
  const error = wrong || save.error?.message || remove.error?.message;

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <PageHeader title={product?.title ?? 'Add product'}>
        {product && (
          <>
            {(product.status === 'active' || product.status === 'unlisted') && (
              <Button asChild variant="outline">
                <a href={`/product/${encodeURIComponent(product.slug)}`} target="_blank" rel="noreferrer">
                  View in store
                </a>
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline" size="icon" aria-label="More actions">
                  <Ellipsis />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem disabled={dirty} onSelect={() => setCopying(true)}>
                  Duplicate
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={async () => {
                    if (await ask({ title: `Delete ${product.title}?`, text: 'This cannot be undone.', action: 'Delete', danger: true })) remove.mutate();
                  }}
                >
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
      </PageHeader>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="min-w-0 space-y-5">
          <Section>
            <div className="space-y-5">
              <TextField label="Title" maxLength={200} placeholder="Cotton kurta" value={form.title} onChange={(e) => edit({ title: e.target.value })} />
              <RichEditor label="Description" value={form.html} onChange={(html) => edit({ html })} />
            </div>
          </Section>
          <Section title="Photos">
            <Photos images={form.images} onChange={(change) => edit((f) => ({ images: change(f.images) }))} />
          </Section>
          {!several && (
            <Section title="Price">
              <PriceFields row={row} set={setRow} taxRate={taxRate} />
            </Section>
          )}
          {!several && (
            <Section title="Inventory">
              <StockFields row={row} set={setRow} places={places} physical={physical} />
            </Section>
          )}
          <Section title="Variants" text={form.kind === 'gift_card' ? 'One for each amount. The price is what the card is worth.' : undefined}>
            <div className="space-y-6">
              <Options form={form} edit={edit} known={facets.options} />
              {several && <VariantTable form={form} edit={edit} places={places} taxRate={taxRate} />}
            </div>
          </Section>
          <Section title="Delivery">
            <div className="space-y-4">
              <SelectField
                label="What you sell"
                hint={
                  form.kind === 'digital'
                    ? 'Customers get your files by email as soon as they pay. No delivery address is asked for.'
                    : form.kind === 'gift_card'
                      ? 'Customers get a code by email that they can spend in your store.'
                      : undefined
                }
                value={form.kind}
                onChange={(e) => edit({ kind: e.target.value as ProductKind })}
              >
                <option value="physical">Item to deliver</option>
                <option value="digital">Digital download</option>
                <option value="gift_card">Gift card</option>
              </SelectField>
              {physical && (
                <div className="grid gap-4 sm:grid-cols-2">
                  {!several && <WeightField row={row} set={setRow} />}
                  <TextField
                    label="Country of origin"
                    hint="Online stores in India must show it."
                    placeholder="India"
                    maxLength={60}
                    value={form.country}
                    onChange={(e) => edit({ country: e.target.value })}
                  />
                </div>
              )}
              {form.kind === 'digital' && (product?.kind === 'digital' ? <ProductFiles productId={product.id} /> : <p className="text-muted-foreground">Save the product, then add its files here.</p>)}
            </div>
          </Section>
          {form.kind !== 'gift_card' && (
            <Section title="GST">
              <div className="space-y-4">
                <Check label="Charge GST on this product" hint="Prices include it." checked={form.taxed} onChange={(taxed) => edit({ taxed })} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField label="HSN code" inputMode="numeric" hint="Printed on GST invoices." maxLength={8} value={form.hsn} onChange={(e) => edit({ hsn: e.target.value.trim() })} />
                  {form.taxed && (
                    <TextField
                      label="GST rate (%)"
                      type="number"
                      min={0}
                      max={100}
                      step="any"
                      placeholder={String(storeRate)}
                      hint="Leave empty to use the rate of the store."
                      value={form.gst}
                      onChange={(e) => edit({ gst: e.target.value })}
                    />
                  )}
                </div>
              </div>
            </Section>
          )}
          <Section title="Details" text="A table on the product page, for example fabric, size or care.">
            <Details form={form} edit={edit} />
          </Section>
          <Section title="Search engines">
            <div className="space-y-4">
              <SearchPreview
                title={form.seo_title || form.title || 'Title of the product'}
                path={`/product/${form.slug || 'made-from-the-title'}`}
                text={form.seo_description || form.html.replace(/<[^>]+>/g, ' ').replace(/&\w+;/g, ' ').trim().slice(0, 160) || 'The start of the description.'}
              />
              <TextField label="Title for search engines" hint={`${form.seo_title.length} of 70 letters are shown`} maxLength={120} placeholder={form.title} value={form.seo_title} onChange={(e) => edit({ seo_title: e.target.value })} />
              <TextArea label="Description for search engines" hint={`${form.seo_description.length} of 160 letters are shown`} rows={2} maxLength={320} value={form.seo_description} onChange={(e) => edit({ seo_description: e.target.value })} />
              <TextField label="Web address" placeholder="Made from the title" hint={product ? 'Changing it breaks links that people have saved.' : undefined} value={form.slug} onChange={(e) => edit({ slug: e.target.value })} />
            </div>
          </Section>
        </div>

        <div className="min-w-0 space-y-5">
          <Section title="Status">
            <div className="space-y-4">
              <SelectField label="Who can see it" hint={STATUS_HINTS[form.status]} value={form.status} onChange={(e) => edit({ status: e.target.value as ProductStatus, publishAt: '' })}>
                <option value="active">Active</option>
                <option value="draft">Draft</option>
                <option value="unlisted">Unlisted</option>
                <option value="archived">Archived</option>
              </SelectField>
              {form.status === 'draft' && (
                <TextField label="Publish on" type="datetime-local" hint="Leave empty to publish it yourself." value={form.publishAt} onChange={(e) => edit({ publishAt: e.target.value })} />
              )}
            </div>
          </Section>
          <Section title="Organisation">
            <div className="space-y-4">
              <Suggested label="Type" placeholder="Kurta" options={facets.types} value={form.product_type} onChange={(product_type) => edit({ product_type })} />
              <Suggested label="Vendor" placeholder="The brand or maker" options={facets.vendors} value={form.vendor} onChange={(vendor) => edit({ vendor })} />
              <CollectionPicker all={categories} chosen={form.category_ids} saved={product?.categories ?? []} onChange={(category_ids) => edit({ category_ids })} />
              <Tags tags={form.tags} known={facets.tags} onChange={(tags) => edit({ tags })} />
            </div>
          </Section>
        </div>
      </div>

      <SaveBar
        ref={foot}
        error={error}
        dirty={dirty}
        saving={save.isPending}
        saved={save.isSuccess}
        onDiscard={() => {
          setForm(clean);
          setWrong('');
        }}
      />
      {product && (
        <Panel open={copying} onClose={() => setCopying(false)} title="Duplicate product">
          <Duplicate
            product={product}
            onDone={(copy) => {
              refresh();
              router.push(`/admin/products/${copy.id}`);
            }}
          />
        </Panel>
      )}
    </form>
  );
}

function CollectionPicker({ all, chosen, saved, onChange }: { all: Category[]; chosen: string[]; saved: Product['categories']; onChange: (ids: string[]) => void }) {
  const own = categoryTree(all).filter(({ category }) => !category.rules);
  const automatic = saved.filter((c) => all.find((x) => x.id === c.id)?.rules);
  return (
    <div className="space-y-2">
      {own.length ? (
        <CheckList label="Collections" options={own.map(({ category: c, depth }) => ({ value: c.id, label: c.name, depth }))} chosen={chosen} onChange={onChange} />
      ) : (
        <p className="text-muted-foreground">
          No collections to choose from yet.{' '}
          <Link href="/admin/collections/new" className="underline underline-offset-4">
            Add a collection
          </Link>
        </p>
      )}
      {automatic.length > 0 && <p className="text-xs text-muted-foreground">By their rules, it is also in {automatic.map((c) => c.name).join(', ')}.</p>}
    </div>
  );
}

function Tags({ tags, known, onChange }: { tags: string[]; known: string[]; onChange: (tags: string[]) => void }) {
  const id = useId();
  const [text, setText] = useState('');
  const add = (typed = text) => {
    const next = [...tags];
    for (const t of typed.split(',').map((t) => t.trim().slice(0, 60)).filter(Boolean)) {
      if (!next.some((own) => own.toLowerCase() === t.toLowerCase())) next.push(t);
    }
    if (next.length > tags.length) onChange(next.slice(0, 250));
    setText('');
  };
  return (
    <Field label="Tags" hint="Shoppers can search by them. Separate with commas.">
      {(field) => (
        <div className="space-y-2">
          <Input
            {...field}
            list={id}
            value={text}
            onChange={(e) => (e.target.value.includes(',') ? add(e.target.value) : setText(e.target.value))}
            onBlur={() => add()}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              add();
            }}
          />
          <datalist id={id}>
            {known.filter((t) => !tags.includes(t)).map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
          {tags.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {tags.map((t) => (
                <li key={t} className="max-w-full">
                  <Badge variant="secondary" className="max-w-full gap-1 pr-1">
                    <span className="truncate">{t}</span>
                    <button type="button" aria-label={`Remove ${t}`} className="rounded-full p-0.5 hover:bg-foreground/10" onClick={() => onChange(tags.filter((own) => own !== t))}>
                      <X className="size-3" />
                    </button>
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Field>
  );
}

function Details({ form, edit }: { form: ProductForm; edit: (changes: Partial<ProductForm>) => void }) {
  const set = (at: number, changes: Partial<{ name: string; value: string }>) =>
    edit({ details: form.details.map((d, i) => (i === at ? { ...d, ...changes } : d)) });
  return (
    <div className="space-y-3">
      {form.details.map((d, i) => (
        <div key={i} className="flex gap-2">
          <Input aria-label={`Name of detail ${i + 1}`} placeholder="Fabric" maxLength={60} className="w-2/5" value={d.name} onChange={(e) => set(i, { name: e.target.value })} />
          <Input aria-label={`Value of detail ${i + 1}`} placeholder="100% cotton" maxLength={1000} value={d.value} onChange={(e) => set(i, { value: e.target.value })} />
          <Button type="button" variant="ghost" size="icon" aria-label={`Remove detail ${i + 1}`} onClick={() => edit({ details: form.details.filter((_, n) => n !== i) })}>
            <X />
          </Button>
        </div>
      ))}
      {form.details.length < 50 && (
        <Button type="button" variant="outline" onClick={() => edit({ details: [...form.details, { name: '', value: '' }] })}>
          <Plus /> Add detail
        </Button>
      )}
    </div>
  );
}

function Duplicate({ product, onDone }: { product: Product; onDone: (copy: Product) => void }) {
  const [title, setTitle] = useState(`Copy of ${product.title}`.slice(0, 200));
  const [images, setImages] = useState(true);
  const copy = useMutation({ mutationFn: () => api.duplicateProduct(product.id, { title: title.trim(), images }), onSuccess: onDone });
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        copy.mutate();
      }}
    >
      <TextField label="Title of the copy" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
      <Check label="Copy the photos" checked={images} onChange={setImages} />
      <p className="text-muted-foreground">The copy is a draft with no stock. It gets new SKUs and no barcodes.</p>
      {copy.error && <Notice tone="error">{copy.error.message}</Notice>}
      <Button type="submit" disabled={copy.isPending}>
        {copy.isPending ? 'Copying...' : 'Duplicate'}
      </Button>
    </form>
  );
}
