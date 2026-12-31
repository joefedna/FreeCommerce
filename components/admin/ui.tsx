'use client';

import { useEffect, useId, useState, type ComponentProps, type ReactNode, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createPortal } from 'react-dom';
import { AlertCircle, Check as CheckIcon, CheckCircle, Copy, ExternalLink, Search, SearchX, Upload, X } from 'lucide-react';
import { cn } from 'cn';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Spinner } from '@/components/ui/spinner';
import { BreadcrumbItem, BreadcrumbPage, BreadcrumbSeparator } from '@/components/ui/breadcrumb';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Link } from '@/components/link';
import { EmptyState } from '@/components/empty-state';
import { api } from '@/lib/admin/api';
import { pagesFor } from '@/lib/admin/pages';
import { useSession } from '@/lib/admin/use-session';

/** Where the bar at the top of the dashboard takes the name of a page inside a menu entry, and the buttons of the page. */
export const BAR_CRUMBS = 'admin-bar-crumbs';
export const BAR_ACTIONS = 'admin-bar-actions';

/**
 * The title of a page with its buttons. In the dashboard they show in the bar at the top: the title as the last
 * breadcrumb, unless the menu entry already says it, and the buttons at the right.
 * Nothing else goes here: what narrows a list down is in the Toolbar of the page.
 */
export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  const [bar, setBar] = useState<{ crumbs: HTMLElement; actions: HTMLElement } | null | undefined>();
  useEffect(() => {
    const crumbs = document.getElementById(BAR_CRUMBS);
    const actions = document.getElementById(BAR_ACTIONS);
    setBar(crumbs && actions ? { crumbs, actions } : null);
  }, []);
  if (bar === undefined) return null;
  if (bar) {
    return (
      <>
        <h1 className="sr-only">{title}</h1>
        {title !== bar.crumbs.dataset.entry &&
          createPortal(
            <>
              <BreadcrumbSeparator />
              <BreadcrumbItem className="min-w-0">
                <BreadcrumbPage className="truncate font-medium">{title}</BreadcrumbPage>
              </BreadcrumbItem>
            </>,
            bar.crumbs
          )}
        {children && createPortal(children, bar.actions)}
      </>
    );
  }
  // A page outside the dashboard has no bar.
  return (
    <header className="mb-6">
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <div className="flex flex-wrap items-center gap-2">{children}</div>
      </div>
    </header>
  );
}

export function Section({ title, text, action, className, children }: {
  title?: string;
  text?: ReactNode;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Card className={cn('min-w-0 gap-4 py-5', className)}>
      {title && (
        <CardHeader className="flex items-start justify-between gap-3 px-5">
          <div className="min-w-0 space-y-1">
            <CardTitle>
              <h2>{title}</h2>
            </CardTitle>
            {text && <p className="text-sm text-muted-foreground">{text}</p>}
          </div>
          {action}
        </CardHeader>
      )}
      <CardContent className="px-5 text-sm">{children}</CardContent>
    </Card>
  );
}

export const Loading = () => (
  <div className="flex justify-center py-16" role="status" aria-label="Loading">
    <Spinner className="size-5 text-muted-foreground" />
  </div>
);

/** A search or a filter that leaves nothing. */
export const NoMatch = ({ what, onClear, children }: { /** Such as "orders" */ what: string; onClear: () => void; children?: ReactNode }) => (
  <EmptyState icon={SearchX} title={`No ${what} match`} text="Try other words, or clear the search and filters.">
    <Button type="button" variant="outline" onClick={onClear}>
      Clear
    </Button>
    {children}
  </EmptyState>
);

/** A button to another page of the dashboard, for those who may open that page. */
export function PageButton({ to, variant = 'outline', children }: { /** Such as "orders?show=send" */ to: string; variant?: 'default' | 'outline'; children: ReactNode }) {
  const { role } = useSession();
  if (!pagesFor(role).some((p) => p.path === to.split(/[/?]/)[0])) return null;
  return (
    <Button asChild variant={variant}>
      <Link href={`/admin/${to}`}>{children}</Link>
    </Button>
  );
}

export const OpenStore = () => (
  <Button asChild variant="outline">
    <a href="/" target="_blank" rel="noopener">
      <ExternalLink /> Open store
    </a>
  </Button>
);

export function Notice({ tone, children }: { tone: 'error' | 'success'; children: ReactNode }) {
  const Icon = tone === 'error' ? AlertCircle : CheckCircle;
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn('my-2 flex items-start gap-2 text-sm', tone === 'error' ? 'text-destructive' : 'text-success')}
    >
      <Icon className="mt-0.5 size-4 shrink-0" />
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}

const TONES = {
  good: 'border-transparent bg-success/12 text-success',
  waiting: 'border-transparent bg-warning/15 text-warning',
  bad: 'border-transparent bg-destructive/12 text-destructive',
  quiet: 'border-transparent bg-muted text-muted-foreground',
};
const STATUS_TONES: Record<string, keyof typeof TONES> = {
  pending: 'waiting', requested: 'waiting', invited: 'waiting', processing: 'waiting', scheduled: 'waiting', ordered: 'waiting', 'partly received': 'waiting',
  paid: 'good', shipped: 'good', delivered: 'good', active: 'good', approved: 'good', received: 'good', success: 'good',
  canceled: 'bad', rejected: 'bad', failed: 'bad',
};

export const StatusBadge = ({ status }: { status: string }) => (
  <Badge variant="outline" className={TONES[STATUS_TONES[status] ?? 'quiet']}>
    {status[0].toUpperCase() + status.slice(1)}
  </Badge>
);

// Fields. Each has a visible label, and a hint that screen readers read with it.
type Labelled = { label: string; hint?: ReactNode };

export function Field({ label, hint, children }: Labelled & {
  children: (props: { id: string; 'aria-describedby'?: string }) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children({ id, 'aria-describedby': hint ? `${id}-hint` : undefined })}
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}

export const TextField = ({ label, hint, ...props }: Labelled & ComponentProps<'input'>) => (
  <Field label={label} hint={hint}>{(field) => <Input {...field} {...props} />}</Field>
);

export const TextArea = ({ label, hint, className, ...props }: Labelled & ComponentProps<'textarea'>) => (
  <Field label={label} hint={hint}>
    {(field) => <Textarea rows={4} {...field} {...props} className={cn('field-sizing-fixed', className)} />}
  </Field>
);

// The device's own menu, because it is the easiest one to use on a phone.
const selectStyle = 'py-1 text-base md:text-sm';

export const SelectField = ({ label, hint, className, ...props }: Labelled & Omit<ComponentProps<'select'>, 'size'>) => (
  <Field label={label} hint={hint}>
    {(field) => (
      <div className="*:w-full">
        <NativeSelect {...field} {...props} className={cn(selectStyle, className)} />
      </div>
    )}
  </Field>
);

/** The row between the title of a page and its list: views first, then the search, then menus. */
export const Toolbar = ({ children }: { children: ReactNode }) => <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-3">{children}</div>;

const ALL = 'all-of-them';
/** A few views of one list, such as its statuses. An empty value is the view of everything. */
export function Views<T extends string>({ label, value, onChange, options }: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: Record<string, string>;
}) {
  const list = useRef<HTMLDivElement>(null);
  // On a phone the chosen tab can be past the edge.
  useEffect(() => {
    const row = list.current;
    const tab = row?.querySelector<HTMLElement>('[role=tab][aria-selected=true]');
    if (!row || !tab) return;
    const [r, t] = [row.getBoundingClientRect(), tab.getBoundingClientRect()];
    if (t.left < r.left || t.right > r.right) row.scrollLeft += t.left - r.left - (r.width - t.width) / 2;
  }, [value, Object.values(options).join()]);
  return (
    <Tabs value={value || ALL} onValueChange={(v) => onChange((v === ALL ? '' : v) as T)} className="w-full min-w-0">
      <TabsList ref={list} aria-label={label} className={TAB_LIST}>
        {Object.entries(options).map(([key, name]) => (
          <TabsTrigger key={key} value={key || ALL}>
            {name}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
/** The parts of one page as tabs, with the open one in the address. The first has an empty name. */
export function usePageTabs(page: string, label: string, options: Record<string, string>) {
  const router = useRouter();
  const asked = useSearchParams().get('show') ?? '';
  const show = Object.hasOwn(options, asked) ? asked : '';
  const tabs = <Views label={label} value={show} onChange={(next) => router.replace(`/admin/${page}${next && `?show=${next}`}`)} options={options} />;
  return [show, tabs] as const;
}

/** A row of tabs that scrolls sideways on a phone, without a bar under it. */
const TAB_LIST = 'max-w-full justify-start overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden';

/** A menu above a list that narrows it down. */
export const Filter = ({ label, className, ...props }: { label: string } & Omit<ComponentProps<'select'>, 'size'>) => (
  <NativeSelect aria-label={label} {...props} className={cn(selectStyle, 'max-w-full', className)} />
);

export const SearchField = ({ label, className, ...props }: { label: string } & ComponentProps<'input'>) => (
  <InputGroup className={cn('min-w-52 flex-1', className)}>
    <InputGroupAddon>
      <Search />
    </InputGroupAddon>
    <InputGroupInput type="search" aria-label={label} {...props} />
  </InputGroup>
);

/** A text field that suggests what was used before. */
export function Suggested({ label, options, value, onChange, placeholder }: { label: string; options: string[]; value: string; onChange: (value: string) => void; placeholder?: string }) {
  const id = useId();
  return (
    <>
      <TextField label={label} list={id} maxLength={120} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
      <datalist id={id}>
        {options.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
    </>
  );
}

export function Check({ label, hint, checked, onChange, disabled }: Labelled & {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-2.5">
      <Checkbox
        id={id}
        className="mt-0.5"
        checked={checked}
        disabled={disabled}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onCheckedChange={(on) => onChange(on === true)}
      />
      <div className="min-w-0 space-y-1">
        <Label htmlFor={id} className="leading-5">
          {label}
        </Label>
        {hint && (
          <p id={`${id}-hint`} className="text-xs text-muted-foreground">
            {hint}
          </p>
        )}
      </div>
    </div>
  );
}

/** Several of a long list, in a box that scrolls. */
export function CheckList({ label, hint, options, chosen, onChange }: Labelled & {
  options: { value: string; label: string; depth?: number }[];
  chosen: string[];
  onChange: (chosen: string[]) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-sm font-medium">{label}</legend>
      <div className="max-h-44 space-y-2.5 overflow-y-auto rounded-md border border-input p-3">
        {options.map((o) => (
          <div key={o.value} style={{ paddingLeft: (o.depth ?? 0) * 20 }}>
            <Check
              label={o.label}
              checked={chosen.includes(o.value)}
              onChange={(on) => onChange(on ? [...chosen, o.value] : chosen.filter((v) => v !== o.value))}
            />
          </div>
        ))}
      </div>
      {hint && <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p>}
    </fieldset>
  );
}

export function CopyButton({ text, label = 'Copy', variant = 'outline' }: { text: string; label?: string; variant?: 'default' | 'outline' }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant={variant}
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      {copied ? <CheckIcon /> : <Copy />}
      <span aria-live="polite">{copied ? 'Copied' : label}</span>
    </Button>
  );
}

export const CopyField = ({ label, value, hint }: Labelled & { value: string }) => (
  <Field label={label} hint={hint}>
    {(field) => (
      <div className="flex gap-2">
        <Input {...field} readOnly value={value} onFocus={(e) => e.target.select()} className="font-mono" />
        <CopyButton text={value} />
      </div>
    )}
  </Field>
);

/** How a page may look in the results of a search engine. */
export const SearchPreview = ({ title, path, text }: { title: string; path: string; text: string }) => (
  <div className="rounded-lg border p-4">
    <p className="truncate text-base text-chart-1">{title}</p>
    <p className="truncate text-xs text-muted-foreground">{path}</p>
    <p className="mt-1 line-clamp-2 text-muted-foreground">{text}</p>
  </div>
);

/** Something that is rarely needed, folded away. */
export const More = ({ title, open, children }: { title: ReactNode; open?: boolean; children: ReactNode }) => (
  <details open={open}>
    <summary className="w-fit cursor-pointer rounded-sm py-1 text-sm font-medium underline-offset-4 hover:underline">{title}</summary>
    <div className="mt-3">{children}</div>
  </details>
);

/** Uploads files, or takes the address of an image that is already online. */
export function ImagePicker({ label, hint, images, onChange, max = 1, logo }: {
  label: string;
  images: string[];
  onChange: (images: string[]) => void;
  max?: number;
  hint?: string;
  /** Shows all of it instead of the middle, and takes drawings too. */
  logo?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [url, setUrl] = useState('');

  const upload = async (files: FileList | null) => {
    // The list empties itself when the input is cleared, so keep a copy.
    const chosen = Array.from(files ?? []).slice(0, max - images.length);
    if (!chosen.length) return;
    setBusy(true);
    setError('');
    const added: string[] = [];
    try {
      for (const file of chosen) added.push((await api.uploadImage(file)).url);
    } catch (err) {
      setError((err as Error).message);
    }
    onChange([...images, ...added]);
    setBusy(false);
  };
  const addUrl = () => {
    if (!/^https?:\/\/\S+$/i.test(url)) return setError('Enter an address that starts with https://');
    setError('');
    if (!images.includes(url)) onChange([...images, url]);
    setUrl('');
  };

  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-sm font-medium">{label}</legend>
      {images.length > 0 && (
        <ul className="mb-3 flex flex-wrap gap-3">
          {images.map((src, i) => (
            <li key={src} className={cn('relative', !logo && 'w-20')}>
              <img src={src} alt="" className={cn('rounded-md border', logo ? 'h-20 max-w-60 min-w-20 bg-[repeating-conic-gradient(#e7e5e4_0_25%,#a8a29e_0_50%)] bg-size-[16px_16px] object-contain p-2' : 'size-20 object-cover')} />
              <Button
                type="button"
                variant="outline"
                size="icon-xs"
                aria-label={`Remove image ${i + 1}`}
                onClick={() => onChange(images.filter((s) => s !== src))}
                className="absolute -top-2 -right-2 rounded-full bg-background dark:bg-background"
              >
                <X />
              </Button>
              {i > 0 && (
                <Button
                  type="button"
                  variant="link"
                  size="xs"
                  className="w-full px-0"
                  onClick={() => onChange([src, ...images.filter((s) => s !== src)])}
                >
                  Make first
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {images.length < max && (
        <div className="flex flex-wrap gap-2">
          <label
            className={cn(
              buttonVariants({ variant: 'outline' }),
              'cursor-pointer focus-within:ring-[3px] focus-within:ring-ring/50 pointer-coarse:min-h-11'
            )}
          >
            {busy ? <Spinner /> : <Upload />}
            {busy ? 'Uploading' : 'Upload'}
            <input
              type="file"
              className="sr-only"
              accept={`image/jpeg,image/png,image/webp,image/gif${logo ? ',image/svg+xml,.svg' : ''}`}
              multiple={max > 1}
              disabled={busy}
              onChange={(e) => {
                upload(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
          <div className="flex min-w-56 flex-1 gap-2">
            <Input
              aria-label="Image address"
              placeholder="or paste an image address"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                addUrl();
              }}
            />
            <Button type="button" variant="outline" onClick={addUrl} disabled={!url}>
              Add
            </Button>
          </div>
        </div>
      )}
      {hint && <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p>}
      {error && <Notice tone="error">{error}</Notice>}
    </fieldset>
  );
}

export const pinList = (text: string) => text.split(/[\s,]+/).filter(Boolean);
export { toPaise, toRupees } from '@/lib/admin/product-form';
