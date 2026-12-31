'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileDown } from 'lucide-react';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/admin/api';
import { ask } from './ask';
import { Notice } from './ui';

const fileSize = (bytes: number) => (bytes < 1e6 ? `${Math.ceil(bytes / 1000)} KB` : `${(bytes / 1e6).toFixed(1)} MB`);

/** What people who bought a digital product can download. */
export function ProductFiles({ productId }: { productId: string }) {
  const queryClient = useQueryClient();
  const { data, error } = useQuery({ queryKey: ['files', productId], queryFn: () => api.getFiles(productId) });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['files', productId] });
  const upload = useMutation({
    mutationFn: (file: File) => {
      if (file.size > 100 * 1024 * 1024) throw new Error('Files can be up to 100 MB');
      return api.uploadFile(productId, file);
    },
    onSuccess: refresh,
  });
  const remove = useMutation({ mutationFn: api.deleteFile, onSuccess: refresh });
  const failed = error ?? upload.error ?? remove.error;
  return (
    <section>
      <h3 className="font-semibold mb-2">Files customers download</h3>
      {data?.items.length === 0 && <EmptyState inside className="mb-3 border" icon={FileDown} title="No files yet" text="Add at least one before you sell this. Up to 100 MB each." />}
      <ul className="space-y-1 mb-2">
        {data?.items.map((f) => (
          <li key={f.id} className="flex items-center justify-between gap-3">
            <span className="break-all">
              {f.name} ({fileSize(f.size)})
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={async () => {
                const text = 'People who bought it can no longer download it.';
                if (await ask({ title: `Delete ${f.name}?`, text, action: 'Delete', danger: true })) remove.mutate(f.id);
              }}
            >
              Delete
            </Button>
          </li>
        ))}
      </ul>
      {failed && <Notice tone="error">{failed.message}</Notice>}
      <Input
        type="file"
        aria-label="Add a file"
        disabled={upload.isPending}
        onChange={(e) => {
          const [file] = e.target.files ?? [];
          e.target.value = '';
          if (file) upload.mutate(file);
        }}
      />
      {upload.isPending && <p role="status" className="mt-2 text-muted-foreground">Uploading...</p>}
    </section>
  );
}
