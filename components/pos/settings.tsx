'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Check, Notice, Section, SelectField, TextArea, TextField } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { pos } from '@/lib/pos/api';
import { usePos } from '@/lib/pos/use-pos';

export function PosSettingsView() {
  const { session, rights } = usePos();
  return (
    <div className="space-y-5">
      <h1 className="sr-only">Settings</h1>
      <ThisTill />
      {session.id && !session.pos_only && <Pin />}
      {rights.manages && <Bills />}
      <Keys />
    </div>
  );
}

function ThisTill() {
  const { boot, till, setTill } = usePos();
  const [form, setForm] = useState(till);
  const [saved, setSaved] = useState(false);
  const set = (changes: Partial<typeof form>) => {
    setForm((f) => ({ ...f, ...changes }));
    setSaved(false);
  };
  return (
    <Section title="This till">
      <form
        className="max-w-md space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          setTill({ ...form, register: form.register.trim() });
          setSaved(true);
        }}
      >
        <TextField label="Name of the register" required maxLength={40} hint="Give each device its own, such as Counter 2. Each has its own cash drawer." value={form.register} onChange={(e) => set({ register: e.target.value })} />
        {boot.locations.length > 0 && (
          <SelectField label="Location" hint="What you sell here is taken from the stock of this place." value={form.location_id ?? ''} onChange={(e) => set({ location_id: e.target.value || null })}>
            <option value="">Main location</option>
            {boot.locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </SelectField>
        )}
        <Button type="submit">Save</Button>
        {saved && <Notice tone="success">Saved on this device.</Notice>}
      </form>
    </Section>
  );
}

function Pin() {
  const { boot, refresh } = usePos();
  const [pin, setPin] = useState('');
  const save = useMutation({
    mutationFn: (value: string | null) => pos.setPin(value),
    onSuccess: () => {
      setPin('');
      refresh();
    },
  });
  return (
    <Section title="Your PIN" text="Lock the till and open it again with 4 to 6 digits. Everyone who sells here can have one. It does not open the dashboard.">
      <form
        className="max-w-md space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(pin);
        }}
      >
        <TextField label={boot.has_pin ? 'New PIN' : 'PIN'} type="password" inputMode="numeric" autoComplete="new-password" required pattern="\d{4,6}" title="4 to 6 digits" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value)} />
        <div className="flex gap-2">
          <Button type="submit" disabled={save.isPending}>
            {boot.has_pin ? 'Change PIN' : 'Save PIN'}
          </Button>
          {boot.has_pin && (
            <Button type="button" variant="ghost" disabled={save.isPending} onClick={() => save.mutate(null)}>
              Remove PIN
            </Button>
          )}
        </div>
        {save.isSuccess && <Notice tone="success">{save.data.has_pin ? 'Saved.' : 'Removed.'}</Notice>}
        {save.error && <Notice tone="error">{save.error.message}</Notice>}
      </form>
    </Section>
  );
}

function Bills() {
  const { boot, refresh } = usePos();
  const [form, setForm] = useState(boot.settings);
  const save = useMutation({ mutationFn: () => pos.saveSettings(form), onSuccess: refresh });
  const set = (changes: Partial<typeof form>) => {
    setForm((f) => ({ ...f, ...changes }));
    save.reset();
  };
  return (
    <Section title="Bills" text="For all registers. Your address and GSTIN come from the settings of your store.">
      <form
        className="max-w-md space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <SelectField label="Paper in the printer" value={form.paper_mm} onChange={(e) => set({ paper_mm: Number(e.target.value) as 58 | 80 })}>
          <option value={80}>80 mm (3 inches)</option>
          <option value={58}>58 mm (2 inches)</option>
        </SelectField>
        <TextArea label="Under the name of your store (optional)" rows={2} maxLength={200} placeholder="Such as your opening hours" value={form.header} onChange={(e) => set({ header: e.target.value })} />
        <TextArea label="At the end (optional)" rows={2} maxLength={300} value={form.footer} onChange={(e) => set({ footer: e.target.value })} />
        <Check label="Print after every sale" hint="Your browser asks before it prints, unless it is set to print by itself." checked={form.auto_print} onChange={(auto_print) => set({ auto_print })} />
        <Button type="submit" disabled={save.isPending}>
          Save
        </Button>
        {save.isSuccess && <Notice tone="success">Saved.</Notice>}
        {save.error && <Notice tone="error">{save.error.message}</Notice>}
      </form>
    </Section>
  );
}

const KEYS = [
  ['/', 'Search'],
  ['Ctrl or ⌘ + Enter', 'Pay'],
  ['Alt + C', 'Custom item'],
  ['Alt + D', 'Discount'],
  ['Alt + U', 'Customer'],
  ['Alt + H', 'Set aside or pick up'],
];

const Keys = () => (
  <Section title="On a keyboard" text="A barcode scanner works too, by USB or Bluetooth. Just scan while you sell.">
    <dl className="grid max-w-md grid-cols-[auto_1fr] gap-x-6 gap-y-1.5">
      {KEYS.map(([key, what]) => (
        <div key={key} className="contents">
          <dt className="font-medium">{key}</dt>
          <dd className="text-muted-foreground">{what}</dd>
        </div>
      ))}
    </dl>
  </Section>
);
