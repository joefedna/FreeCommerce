'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { cn } from 'cn';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { api, type Samples } from '@/lib/admin/api';
import { useSession } from '@/lib/admin/use-session';
import { ask } from './ask';
import { Notice } from './ui';

const NONE: Samples = { products: [], collections: [], pages: [], home: false };

/** The samples that are left. `list` is the key of the list they are in, so they are asked for again when it changes. */
export function useSamples(list: 'products' | 'categories' | 'pages'): Samples {
  const { role } = useSession();
  return useQuery({ queryKey: [list, 'samples'], queryFn: api.getChecklist, enabled: role === 'admin' }).data?.samples ?? NONE;
}

export const SampleBadge = () => (
  <Badge variant="outline" className="text-muted-foreground">
    Sample
  </Badge>
);

export function useRemoveSamples(kind: keyof Samples) {
  const client = useQueryClient();
  return useMutation({ mutationFn: () => api.removeSamples(kind), onSuccess: () => client.invalidateQueries() });
}

const KINDS = {
  products: {
    one: 'sample product is',
    many: 'sample products are',
    hint: 'Customers can order them until you remove them.',
    text: 'Products that you changed stay, and those that were ordered move to the archive. The sample collections go too, unless your own products are in them.',
  },
  collections: {
    one: 'sample collection is',
    many: 'sample collections are',
    hint: 'Rename one to keep it, or remove them all.',
    text: 'The products in them stay in your store. Links and parts of your home page that show these collections change with them.',
  },
  pages: {
    one: 'sample page is',
    many: 'sample pages are',
    hint: 'Change one to make it yours, or remove them all.',
    text: 'Your store then has no such pages until you write them. Payment gateways usually check for pages about shipping, refunds, privacy and terms.',
  },
};

/** Says how many samples of a kind are left, and takes them away. Nothing once they are gone. */
export function RemoveSamples({ kind, count, className }: { kind: keyof typeof KINDS; count: number; className?: string }) {
  const remove = useRemoveSamples(kind);
  if (!count) return null;
  const { one, many, hint, text } = KINDS[kind];
  return (
    <div className={cn('rounded-lg bg-muted/60 p-4 text-sm', className)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 flex-1 basis-60">
          {count} {count === 1 ? one : many} in your store. {hint}
        </p>
        <Button
          type="button"
          variant="outline"
          disabled={remove.isPending}
          onClick={async () => {
            if (await ask({ title: `Remove the sample ${kind}?`, text, action: 'Remove', danger: true })) remove.mutate();
          }}
        >
          {remove.isPending ? 'Removing' : `Remove sample ${kind}`}
        </Button>
      </div>
      {remove.error && <Notice tone="error">{remove.error.message}</Notice>}
    </div>
  );
}
