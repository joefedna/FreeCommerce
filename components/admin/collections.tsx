'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Link } from '@/components/link';
import { Picture } from '@/components/store/picture';
import { Button } from '@/components/ui/button';
import { api, type Category } from '@/lib/admin/api';
import { DataTable } from './data-table';
import { Loading, Nothing, Notice, PageHeader } from './ui';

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
      {tree.length === 0 ? (
        <Nothing>No collections yet. Choose the products yourself, or let a collection fill itself by tag, price or type.</Nothing>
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
