'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus, Tags } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Link } from '@/components/link';
import { Picture } from '@/components/store/picture';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { api, type Category } from '@/lib/admin/api';
import { DataTable } from './data-table';
import { RemoveSamples, SampleBadge, useSamples } from './remove-samples';
import { Loading, Notice, PageButton, PageHeader } from './ui';

/** Parents followed by their children, each with its depth. */
export function categoryTree(all: Category[], parent: string | null = null, depth = 0) {
  return all
    .filter((c) => c.parent_id === parent)
    .flatMap((c): { category: Category; depth: number }[] => [
      { category: c, depth },
      ...categoryTree(all, c.id, depth + 1),
    ]);
}

export function Collections() {
  const router = useRouter();
  const { data, error } = useQuery({ queryKey: ['categories'], queryFn: () => api.getCategories() });
  const samples = useSamples('categories').collections;
  if (error) return <Notice tone="error">{error.message}</Notice>;
  if (!data) return <Loading />;
  const tree = categoryTree(data.items);
  return (
    <div>
      <PageHeader title="Collections">
        <Button asChild>
          <Link href="/admin/collections/new">
            <Plus /> Add collection
          </Link>
        </Button>
      </PageHeader>
      <RemoveSamples kind="collections" count={samples.length} className="mb-4" />
      {tree.length === 0 ? (
        <EmptyState icon={Tags} title="No collections yet" text="Group products for shoppers. Choose them yourself, or let a collection fill itself by tag, price or type.">
          <PageButton to="collections/new" variant="default">
            <Plus /> Add collection
          </PageButton>
        </EmptyState>
      ) : (
        <DataTable
          rows={tree}
          id={({ category }) => category.id}
          onOpen={({ category }) => router.push(`/admin/collections/${category.id}`)}
          columns={[
            {
              label: 'Name',
              cell: ({ category, depth }) => (
                <span className="flex items-center gap-3" style={{ paddingLeft: depth * 20 }}>
                  <span className="size-10 shrink-0 overflow-hidden rounded-md bg-muted *:text-sm">
                    <Picture src={category.cover_url} alt={category.name} />
                  </span>
                  {category.name}
                  {samples.includes(category.id) && <SampleBadge />}
                </span>
              ),
            },
            { label: 'Link', cell: ({ category }) => `/collections/${category.slug}` },
            { label: 'Products chosen', cell: ({ category }) => (category.rules ? 'By rules' : 'By hand') },
            { label: 'In menu', phone: 'hide', cell: ({ category }) => (category.in_menu && !category.parent_id ? 'Yes' : 'No') },
            { label: 'Active products', end: true, cell: ({ category }) => category.product_count },
          ]}
        />
      )}
    </div>
  );
}
