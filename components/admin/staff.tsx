'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { History, Plus, UserCog } from 'lucide-react';
import { api, ROLES, type Invited, type Role } from '@/lib/admin/api';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { dateTime } from '@/lib/format';
import { whatsappUrl } from '@/lib/whatsapp';
import { ask } from './ask';
import { DataTable } from './data-table';
import { Panel } from './panel';
import { CopyField, Filter, Loading, Notice, PageHeader, Section, SelectField, StatusBadge, TextField } from './ui';

const VERBS: Record<string, string> = { POST: 'Added or ran', PUT: 'Saved', PATCH: 'Changed', DELETE: 'Deleted' };
/** The code comes after the #, so that it does not end up in the logs of any server. */
const inviteLink = ({ staff, invite }: Invited) => `${location.origin}/admin/join${staff.joined ? '?reset=1' : ''}#${invite}`;

export function Staff() {
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [invited, setInvited] = useState<Invited | null>(null);
  const staff = useQuery({ queryKey: ['staff'], queryFn: api.getStaff });
  const activity = useQuery({ queryKey: ['activity'], queryFn: api.getActivity });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['staff'] });

  const change = useMutation({
    mutationFn: ({ id, role }: { id: string; role: Role }) => api.updateStaff(id, { role }),
    onSettled: refresh,
  });
  const reinvite = useMutation({ mutationFn: api.reinviteStaff, onSuccess: setInvited });
  const remove = useMutation({ mutationFn: api.removeStaff, onSuccess: refresh });
  const failed = staff.error ?? change.error ?? reinvite.error ?? remove.error;

  return (
    <div className="space-y-4">
      <PageHeader title="Staff">
        <Button type="button" onClick={() => setAdding(true)}>
          <Plus /> Invite someone
        </Button>
      </PageHeader>
      {failed && <Notice tone="error">{failed.message}</Notice>}
      {staff.isLoading && <Loading />}
      {staff.data?.items.length === 0 && (
        <EmptyState icon={UserCog} title="No staff yet" text="Only you, with the admin key. Invite people so that each has their own password and access.">
          <Button type="button" onClick={() => setAdding(true)}>
            <Plus /> Invite someone
          </Button>
        </EmptyState>
      )}
      {!!staff.data?.items.length && (
        <DataTable
          rows={staff.data.items}
          id={(p) => p.id}
          columns={[
            {
              label: 'Name',
              cell: (p) => (
                <>
                  {p.name} {!p.joined && <StatusBadge status="invited" />}
                  <span className="block font-normal break-all text-muted-foreground">{p.email}</span>
                </>
              ),
            },
            {
              label: 'Role',
              cell: (p) => (
                <Filter
                  label={`Role of ${p.name}`}
                  value={p.role}
                  onChange={(e) => change.mutate({ id: p.id, role: e.target.value as Role })}
                >
                  {Object.entries(ROLES).map(([id, r]) => (
                    <option key={id} value={id}>
                      {r.name}
                    </option>
                  ))}
                </Filter>
              ),
            },
            { label: 'Last sign-in', cell: (p) => (p.last_login_at ? dateTime(p.last_login_at) : 'Never') },
          ]}
          actions={(p) => (
            <>
              <Button type="button" variant="outline" size="sm" onClick={() => reinvite.mutate(p.id)}>
                {p.joined ? 'Reset password' : 'New invitation'}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={async () => {
                  const text = 'They are signed out at once.';
                  if (await ask({ title: `Remove ${p.name}?`, text, action: 'Remove', danger: true })) remove.mutate(p.id);
                }}
              >
                Remove
              </Button>
            </>
          )}
        />
      )}
      <Section title="What each role can do">
        <dl className="space-y-2">
          {Object.values(ROLES).map((r) => (
            <div key={r.name}>
              <dt className="inline font-medium">{r.name}: </dt>
              <dd className="inline">{r.can}</dd>
            </div>
          ))}
        </dl>
      </Section>
      <Section title="Recent changes">
        {!activity.data?.items.length ? (
          <EmptyState inside icon={History} title="No changes yet" text="Changes that staff make are listed here for 90 days." />
        ) : (
          <ul className="max-h-80 overflow-y-auto space-y-1">
            {activity.data.items.map((a, i) => (
              <li key={i} className="flex flex-wrap gap-x-2">
                <span className="font-medium">{a.actor}</span>
                <span className="break-all">
                  {VERBS[a.method] ?? a.method} {a.path.replace(/^\/v1\//, '')}
                </span>
                <span className="text-muted-foreground">{dateTime(a.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Panel open={adding} onClose={() => setAdding(false)} title="Invite someone">
        <InviteForm
          onDone={(result) => {
            setAdding(false);
            setInvited(result);
            refresh();
          }}
        />
      </Panel>
      <Panel open={!!invited} onClose={() => setInvited(null)} title={invited?.emailed ? 'Link sent' : 'Send this link'}>
        {invited && (
          <div className="space-y-4">
            <p>
              {invited.emailed
                ? `We emailed a link to ${invited.staff.email}. If it does not arrive, send this one yourself: it is the same.`
                : `Send this to ${invited.staff.name} yourself.`}{' '}
              It works once, for 7 days, and is not shown again. Anyone who has it can choose the password.
            </p>
            <CopyField label={invited.staff.joined ? 'Link for a new password' : 'Invitation link'} value={inviteLink(invited)} />
            <Button asChild variant="outline">
              <a href={whatsappUrl(null, `Open this link to choose your password: ${inviteLink(invited)}\n\nAfter that, you sign in with ${invited.staff.email}.`)} target="_blank" rel="noopener noreferrer">
                Send on WhatsApp
              </a>
            </Button>
          </div>
        )}
      </Panel>
    </div>
  );
}

function InviteForm({ onDone }: { onDone: (result: Invited) => void }) {
  const [form, setForm] = useState({ name: '', email: '', role: 'orders' as Role });
  const save = useMutation({ mutationFn: () => api.inviteStaff(form), onSuccess: onDone });
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <TextField label="Name" required maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      <TextField label="Email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
      <SelectField label="Role" hint={`${ROLES[form.role].can}.`} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
        {Object.entries(ROLES).map(([id, r]) => (
          <option key={id} value={id}>
            {r.name}
          </option>
        ))}
      </SelectField>
      {save.error && <Notice tone="error">{save.error.message}</Notice>}
      <Button type="submit" disabled={save.isPending}>
        Make invitation
      </Button>
    </form>
  );
}
