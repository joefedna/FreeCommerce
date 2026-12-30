'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Palette, Plus } from 'lucide-react';
import { Link } from '@/components/link';
import { api, type StorePage } from '@/lib/admin/api';
import { Button } from '@/components/ui/button';
import { date } from '@/lib/format';
import { useSession } from '@/lib/admin/use-session';
import { ask } from './ask';
import { DataTable } from './data-table';
import { Panel } from './panel';
import { Check, Nothing, Notice, Section, TextArea, TextField } from './ui';

/** Payment gateways check that a store has these before they approve it. */
const SUGGESTED = ['Contact us', 'Privacy policy', 'Refunds and cancellations', 'Shipping policy', 'Terms and conditions'];

export const toSlug = (title: string) =>
  title.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}\p{M}]+/gu, '-').replace(/^-+|-+$/g, '');

/** The pages that someone added, such as "About us". */
export function Pages({ items, editing, onEdit: setEditing }: { items: StorePage[]; editing: Partial<StorePage> | null; onEdit: (page: Partial<StorePage> | null) => void }) {
  const missing = SUGGESTED.filter((title) => !items.some((p) => p.slug === toSlug(title)));

  return (
    <div>
      <h2 className="mb-3 font-semibold">Your own pages</h2>
      {items.length === 0 ? (
        <Nothing>No pages yet. Add one about your store, your policies or an offer.</Nothing>
      ) : (
        <DataTable
          rows={items}
          id={(p) => p.slug}
          onOpen={setEditing}
          columns={[
            { label: 'Title', cell: (p) => p.title },
            { label: 'Address', cell: (p) => `/pages/${p.slug}` },
            { label: 'Shoppers see', cell: (p) => (!p.published ? 'Nothing yet' : p.designed ? 'A designed page' : 'Text') },
            { label: 'Updated', cell: (p) => date(p.updated_at) },
          ]}
        />
      )}
      {missing.length > 0 && (
        <Section
          className="mt-6"
          title="Still to write"
          text="Payment gateways usually check for these before approving a live account."
        >
          <div className="flex flex-wrap gap-2">
            {missing.map((title) => (
              <Button type="button" variant="outline" key={title} onClick={() => setEditing({ title })}>
                <Plus /> {title}
              </Button>
            ))}
          </div>
        </Section>
      )}
      <Panel
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.slug ? 'Edit page' : 'Add page'}
        size="lg"
      >
        {editing && <PageForm page={editing} taken={items} onDone={() => setEditing(null)} />}
      </Panel>
    </div>
  );
}

function PageForm({
  page,
  taken,
  onDone,
}: {
  page: Partial<StorePage>;
  taken: StorePage[];
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(page.title ?? '');
  const [body, setBody] = useState(page.body ?? '');
  const [inFooter, setInFooter] = useState(page.in_footer ?? true);
  const { role } = useSession();
  // What a designed page says is written on the page itself.
  const designed = page.designed || page.published === false;
  const done = () => {
    queryClient.invalidateQueries({ queryKey: ['pages'] });
    onDone();
  };
  const save = useMutation({
    mutationFn: async () => {
      const slug = page.slug ?? toSlug(title);
      if (!page.slug && taken.some((p) => p.slug === slug)) {
        throw new Error('A page with this title already exists');
      }
      return api.savePage(slug, { title, body, in_footer: inFooter });
    },
    onSuccess: done,
  });
  const remove = useMutation({ mutationFn: () => api.deletePage(page.slug!), onSuccess: done });

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <TextField label="Title" required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
      {page.slug && role === 'admin' && (
        <Button asChild variant="outline">
          <Link href={`/admin/build/editor?page=${encodeURIComponent(page.slug)}`}>
            <Palette /> Design this page
          </Link>
        </Button>
      )}
      {!designed && <TextArea
        label="Text"
        hint="Plain text. Leave a blank line between paragraphs."
        rows={14}
        required
        maxLength={50000}
        value={body}
        onChange={(e) => setBody(e.target.value)}
      />}
      <Check label="Link to it at the bottom of the store" hint="If you made your own footer menus, add the link there." checked={inFooter} onChange={setInFooter} />
      {(save.error || remove.error) && <Notice tone="error">{(save.error ?? remove.error)!.message}</Notice>}
      <div className="flex justify-between">
        {page.slug ? (
          <Button type="button" variant="destructive" onClick={async () => {
              if (await ask({ title: `Delete ${page.title}?`, text: 'Links to it stop working.', action: 'Delete', danger: true })) remove.mutate();
            }}
         >
            Delete
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? 'Saving...' : 'Save'}
        </Button>
      </div>
    </form>
  );
}
