'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { api, type Review } from '@/lib/admin/api';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { date } from '@/lib/format';
import { ask } from './ask';
import { Loading, Notice, OpenStore, PageHeader, Section, StatusBadge, Toolbar, Views } from './ui';

/** What each tab says when it is empty. */
const EMPTY: Record<Review['status'] | '', [title: string, text: string]> = {
  pending: ['No reviews to check', 'New reviews wait here. They show in your store after you approve them.'],
  approved: ['No approved reviews', 'Reviews that you approve show on the page of the product, and are listed here.'],
  rejected: ['No rejected reviews', 'Reviews that you reject stay hidden from shoppers, and are listed here.'],
  '': ['No reviews yet', 'Customers who bought a product can review it on its page.'],
};

export function Reviews() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<Review['status'] | ''>('pending');
  const { data, error } = useQuery({
    queryKey: ['reviews', status],
    queryFn: () => api.getReviews(status || undefined),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['reviews'] });
  const moderate = useMutation({
    mutationFn: ({ id, status }: { id: string; status: Review['status'] }) => api.updateReview(id, status),
    onSuccess: refresh,
  });
  const remove = useMutation({ mutationFn: (id: string) => api.deleteReview(id), onSuccess: refresh });
  const failed = error ?? moderate.error ?? remove.error;

  return (
    <div>
      <PageHeader title="Reviews" />
      <Toolbar>
        <Views label="Status" value={status} onChange={setStatus} options={{ pending: 'Waiting for you', approved: 'Approved', rejected: 'Rejected', '': 'All' }} />
      </Toolbar>
      {failed && <Notice tone="error">{failed.message}</Notice>}
      {!data && !error && <Loading />}
      {data?.items.length === 0 && (
        <EmptyState icon={Star} title={EMPTY[status][0]} text={EMPTY[status][1]}>
          {status ? (
            <Button type="button" variant="outline" onClick={() => setStatus('')}>
              See all reviews
            </Button>
          ) : (
            <OpenStore />
          )}
        </EmptyState>
      )}
      <div className="space-y-3">
        {data?.items.map((r) => (
          <Section key={r.id}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-semibold">{r.product_title}</span>
              <span>{r.rating} out of 5</span>
              <StatusBadge status={r.status} />
            </div>
            <p className="my-2 whitespace-pre-line break-words">{r.body || 'No comment'}</p>
            <p className="text-xs mb-3 text-muted-foreground">
              {r.author}, {date(r.created_at)}
            </p>
            <div className="flex flex-wrap gap-2">
              {r.status !== 'approved' && (
                <Button type="button" onClick={() => moderate.mutate({ id: r.id, status: 'approved' })}>
                  Approve
                </Button>
              )}
              {r.status !== 'rejected' && (
                <Button type="button" variant="outline" onClick={() => moderate.mutate({ id: r.id, status: 'rejected' })}>Reject</Button>
              )}
              <Button type="button" variant="destructive" onClick={async () => {
                  if (await ask({ title: 'Delete this review?', text: 'This cannot be undone.', action: 'Delete', danger: true })) remove.mutate(r.id);
                }}
             >
                Delete
              </Button>
            </div>
          </Section>
        ))}
      </div>
    </div>
  );
}
