'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleArrowUp, CircleCheck, RefreshCw } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { EmptyState } from '@/components/empty-state';
import { Link } from '@/components/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SidebarMenuBadge } from '@/components/ui/sidebar';
import { api } from '@/lib/admin/api';
import { SELF_HOSTED } from '@/lib/admin/self-hosted';
import { useSession } from '@/lib/admin/use-session';
import { date, dateTime } from '@/lib/format';
import type { Update, UpdateStatus } from '@/lib/updates';
import { CopyField, Loading, More, Notice, PageHeader, Section, Views } from './ui';

const useUpdates = (enabled = true) => useQuery({ enabled, queryKey: ['updates'], queryFn: () => api.getUpdates(), staleTime: 60 * 60_000, retry: false });

/** How many updates the store is behind, next to the menu entry. */
export function UpdatesLeft() {
  const count = useUpdates().data?.missing?.length;
  if (!count) return null;
  return (
    <SidebarMenuBadge className="bg-primary text-primary-foreground peer-hover/menu-button:text-primary-foreground peer-data-[active=true]/menu-button:text-primary-foreground">
      <span aria-hidden>{count}</span>
      <span className="sr-only">{count} to install</span>
    </SidebarMenuBadge>
  );
}

const behind = (count: number) => `Your store is ${count} ${count === 1 ? 'update' : 'updates'} behind`;

/** On the Dashboard page, for whoever can update the store. */
export function UpdatesAlert() {
  const mine = useSession().role === 'admin' && SELF_HOSTED;
  const missing = useUpdates(mine).data?.missing;
  if (!mine || !missing?.length) return null;
  const urgent = missing.some((u) => u.security);
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4 text-sm">
      <CircleArrowUp aria-hidden className={urgent ? 'size-5 shrink-0 text-destructive' : 'size-5 shrink-0 text-muted-foreground'} />
      <div className="min-w-0 flex-1 basis-52">
        <p className="font-medium">{behind(missing.length)}</p>
        <p className="text-muted-foreground">{urgent ? 'At least one closes a security hole. Update soon.' : `Newest: ${missing[0].title}`}</p>
      </div>
      <Button asChild variant="outline">
        <Link href="/admin/updates">See updates</Link>
      </Button>
    </div>
  );
}

const PLACES = { cloudflare: 'Cloudflare', railway: 'Railway', server: 'Your own server' };
type Place = keyof typeof PLACES;

export function Updates() {
  const client = useQueryClient();
  const { data, error } = useUpdates();
  const check = useMutation({ mutationFn: () => api.getUpdates(true), onSuccess: (now) => client.setQueryData(['updates'], now) });
  if (error) return <Notice tone="error">{error.message}</Notice>;
  if (!data) return <Loading />;
  const { missing, installed, checked_at } = data;
  return (
    <div className="space-y-5">
      <PageHeader title="Updates">
        <Button type="button" variant="outline" disabled={check.isPending} onClick={() => check.mutate()}>
          <RefreshCw className={check.isPending ? 'animate-spin motion-reduce:animate-none' : undefined} /> Check again
        </Button>
      </PageHeader>
      {check.error && <Notice tone="error">{check.error.message}</Notice>}
      {!missing && <Notice tone="error">The list of new updates cannot be reached right now. Try again in a moment. Your store is not affected.</Notice>}
      {missing?.length === 0 && <EmptyState icon={CircleCheck} title="Your store is up to date" text={checked_at && `Checked ${dateTime(checked_at)}`} />}
      {missing && missing.length > 0 && (
        <>
          <Section title={behind(missing.length)} text={checked_at && `Checked ${dateTime(checked_at)}`}>
            <List updates={missing} />
          </Section>
          <HowTo runsOn={data.runs_on} />
        </>
      )}
      <More title={`Already in your store (${installed.length})`} open={!missing?.length}>
        <Section>
          <List updates={installed} />
        </Section>
      </More>
    </div>
  );
}

const List = ({ updates }: { updates: Update[] }) => (
  <ul className="divide-y">
    {updates.map((u) => (
      <li key={u.id} className="py-4 first:pt-0 last:pb-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className="font-medium">{u.title}</h3>
          {u.security && <Badge variant="destructive">Security</Badge>}
          <time dateTime={u.date} className="text-muted-foreground sm:ml-auto">
            {date(u.date)}
          </time>
        </div>
        <p className="mt-1 max-w-prose text-muted-foreground">{u.text}</p>
      </li>
    ))}
  </ul>
);

const PULL = 'git pull --no-rebase --allow-unrelated-histories -X theirs https://github.com/joefedna/FreeCommerce main';
const Steps = ({ children }: { children: ReactNode }) => <ol className="list-decimal space-y-3 pl-5">{children}</ol>;
const Out = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className="font-medium underline underline-offset-4">
    {children}
  </a>
);

function HowTo({ runsOn }: { runsOn: UpdateStatus['runs_on'] }) {
  const [place, setPlace] = useState<Place>(runsOn);
  return (
    <Section title="How to update" text="One update brings everything above. Your products, orders and settings stay. Make a backup first if you can.">
      <div className="space-y-5">
        <Views label="Where your store runs" value={place} onChange={setPlace} options={PLACES} />
        {place === 'cloudflare' && (
          <Steps>
            <li>
              Open your copy of the project on your computer, and bring in the new version:
              <div className="mt-2">
                <CopyField label="Command" value={PULL} hint="Where you changed the same lines, this takes the new version." />
              </div>
            </li>
            <li>
              In <code>wrangler.jsonc</code>, check that <code>name</code> and <code>bucket_name</code> are still the ones you had. With other names, Cloudflare makes a new, empty store.
            </li>
            <li>
              Push it. Cloudflare then updates your store. If you deploy from your computer instead, run <code>npm install && npm run build && npm run deploy</code>.
            </li>
          </Steps>
        )}
        {place === 'railway' && (
          <Steps>
            <li>Make a backup on the Backups tab of your service.</li>
            <li>
              Open your project on Railway. If you used the Deploy on Railway button, Railway looks for a new version whenever you visit the project. See <Out href="https://docs.railway.com/templates/updates">how Railway updates templates</Out>.
            </li>
            <li>If you deployed your own fork, open it on GitHub and choose Sync fork. Your store is offline for some seconds while it restarts.</li>
          </Steps>
        )}
        {place === 'server' && (
          <Steps>
            <li>
              Stop the container and copy the <code>store-data</code> volume.
            </li>
            <li>
              In the folder of the project, run <code>git pull</code> and <code>docker build -t freecommerce .</code>
            </li>
            <li>
              Remove the old container, and start the new one with the same volume and variables. The full command is in the <Out href="https://github.com/joefedna/FreeCommerce#your-own-server">README</Out>.
            </li>
          </Steps>
        )}
      </div>
    </Section>
  );
}
