'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { api, type Location } from '@/lib/admin/api';
import { Button } from '@/components/ui/button';
import { ask } from './ask';
import { DataTable } from './data-table';
import { Panel } from './panel';
import { Loading, Notice, PageHeader, TextField } from './ui';

export function Locations() {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Location | 'new' | null>(null);
  const { data, error } = useQuery({ queryKey: ['locations'], queryFn: api.getLocations });
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['locations'] });
    queryClient.invalidateQueries({ queryKey: ['inventory'] });
  };
  const remove = useMutation({ mutationFn: api.deleteLocation, onSuccess: refresh });
  const failed = error ?? remove.error;

  return (
    <div>
      <PageHeader title="Inventory">
        <Button type="button" onClick={() => setEditing('new')}>
          <Plus /> Add location
        </Button>
      </PageHeader>
      {failed && <Notice tone="error">{failed.message}</Notice>}
      {!data && !error && <Loading />}
      {data && (
        <DataTable
          rows={[null, ...data.items]}
          id={(l) => l?.id ?? 'main'}
          columns={[
            { label: 'Name', cell: (l) => l?.name ?? 'Main location' },
            { label: 'Address', cell: (l) => l?.address || '-' },
            { label: 'Items held', cell: (l) => l?.units ?? 'Everything not held elsewhere' },
          ]}
          actions={(l) =>
            l && (
              <>
                <Button type="button" variant="outline" size="sm" onClick={() => setEditing(l)}>
                  Edit
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    const text = `Its ${l.units} items will count at your main location.`;
                    if (await ask({ title: `Remove ${l.name}?`, text, action: 'Remove', danger: true })) remove.mutate(l.id);
                  }}
                >
                  Remove
                </Button>
              </>
            )
          }
        />
      )}
      <Panel open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add location' : 'Edit location'}>
        {editing && (
          <LocationForm
            location={editing === 'new' ? null : editing}
            onDone={() => {
              setEditing(null);
              refresh();
            }}
          />
        )}
      </Panel>
    </div>
  );
}

function LocationForm({ location, onDone }: { location: Location | null; onDone: () => void }) {
  const [form, setForm] = useState({
    name: location?.name ?? '',
    address: location?.address ?? '',
    position: String(location?.position ?? 0),
  });
  const save = useMutation({
    mutationFn: () => api.saveLocation(location?.id ?? null, { ...form, position: Number(form.position) }),
    onSuccess: onDone,
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <TextField label="Name" required maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      <TextField label="Address (optional)" maxLength={300} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
      <TextField
        label="Order"
        type="number"
        min={0}
        max={1000}
        step={1}
        hint="When the main location has too few, locations with a lower number are used first."
        value={form.position}
        onChange={(e) => setForm({ ...form, position: e.target.value })}
      />
      {save.error && <Notice tone="error">{save.error.message}</Notice>}
      <Button type="submit" disabled={save.isPending}>
        Save
      </Button>
    </form>
  );
}
