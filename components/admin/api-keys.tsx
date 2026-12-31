'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/admin/api';
import { Button } from '@/components/ui/button';
import { date } from '@/lib/format';
import { ask } from './ask';
import { CopyField, Notice, PageHeader, Section, usePageTabs } from './ui';
import { Webhooks } from './webhooks';

/** For people who build their own storefront or connect other software. */
export function Developer() {
  const [show, tabs] = usePageTabs('developer', 'Developer', { '': 'API keys', webhooks: 'Webhooks' });
  return (
    <div className="space-y-5">
      {tabs}
      {show ? <Webhooks /> : <ApiKeys />}
    </div>
  );
}

function ApiKeys() {
  const queryClient = useQueryClient();
  const { data, error } = useQuery({ queryKey: ['api-keys'], queryFn: api.getApiKeys });
  const [made, setMade] = useState<{ role: string; key: string } | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['api-keys'] });
  const make = useMutation({
    mutationFn: api.makeApiKey,
    onSuccess: (key) => {
      setMade(key);
      refresh();
    },
  });
  const remove = useMutation({ mutationFn: api.deleteApiKey, onSuccess: refresh });
  const failed = error ?? make.error ?? remove.error;

  return (
    <div>
      <PageHeader title="Developer" />
      <Section title="API keys">
        <div className="space-y-4">
          <p className="text-muted-foreground">
            For your own storefront or other software, not for signing in. A public key is safe in a browser. An admin key can do everything, so keep it secret.
          </p>
          {failed && <Notice tone="error">{failed.message}</Notice>}
          {made && (
            <CopyField
              label={made.role === 'admin' ? 'New admin key' : 'New public key'}
              value={made.key}
              hint="Copy it now. It is not shown again."
            />
          )}
          <ul className="space-y-2">
            {data?.items.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {k.role === 'admin' ? 'Admin key' : 'Public key'}
                  {k.storefront && ', used by your storefront'}
                  <span className="block text-xs text-muted-foreground">
                    Made on {date(k.created_at)}
                  </span>
                </span>
                {!k.storefront && (
                  <Button type="button" variant="destructive" disabled={remove.isPending}
                    onClick={async () => {
                      if (await ask({ title: 'Delete this key?', text: 'Anything that uses it stops working.', action: 'Delete', danger: true })) remove.mutate(k.id);
                    }}
                 >
                    Delete
                  </Button>
                )}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={make.isPending} onClick={() => make.mutate('public')}>
              Make public key
            </Button>
            <Button type="button" variant="outline" disabled={make.isPending} onClick={() => make.mutate('admin')}>
              Make admin key
            </Button>
          </div>
        </div>
      </Section>
    </div>
  );
}
