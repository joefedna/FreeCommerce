'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type StoreSettings } from '@/lib/admin/api';
import { INDIAN_STATES } from '@/src/lib/india';
import { Button } from '@/components/ui/button';
import { CopyField, Loading, Notice, PageHeader, Section, SelectField, TextArea, TextField } from './ui';

export function Settings() {
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api.getSettings() });
  if (settings.error) return <Notice tone="error">{settings.error.message}</Notice>;
  if (!settings.data) return <Loading />;
  return (
    <div>
      <PageHeader title="Settings" />
      <div className="space-y-4">
        <SettingsForm initial={settings.data} />
        <SearchEngines address={settings.data.storefront.url} />
      </div>
    </div>
  );
}

function SettingsForm({ initial }: { initial: StoreSettings }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    name: initial.store_name,
    gst: String(initial.gst_rate_percent),
    ...initial.business,
  });

  const save = useMutation({
    mutationFn: async () => {
      // Other pages may have saved since this one was opened.
      const now = await api.getSettings();
      return api.saveSettings({
        ...now,
        store_name: form.name,
        gst_rate_percent: Number(form.gst),
        business: {
          legal_name: form.legal_name,
          gstin: form.gstin,
          address: form.address,
          state: form.state || null,
          invoice_prefix: form.invoice_prefix,
        },
      });
    },
    onSuccess: (settings) => queryClient.setQueryData(['settings'], settings),
  });
  const set = (changes: Partial<typeof form>) => {
    save.reset();
    setForm((f) => ({ ...f, ...changes }));
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <Section title="Store">
        <TextField
          label="Store name"
          required
          maxLength={80}
          hint="Shown in your store, at checkout and in emails."
          value={form.name}
          onChange={(e) => set({ name: e.target.value })}
        />
      </Section>

      <Section title="GST and invoices">
        <div className="space-y-4">
          <TextField
            label="GST rate (%)"
            type="number"
            required
            min={0}
            max={100}
            step="any"
            hint="Your prices already include this. A product can have its own rate. Use 0 if you are not registered for GST."
            value={form.gst}
            onChange={(e) => set({ gst: e.target.value })}
          />
          <div className="grid sm:grid-cols-2 gap-4">
            <TextField
              label="Registered business name"
              maxLength={120}
              value={form.legal_name}
              onChange={(e) => set({ legal_name: e.target.value })}
            />
            <TextField
              label="GSTIN"
              maxLength={15}
              hint="Leave empty if you are not registered."
              value={form.gstin}
              onChange={(e) => set({ gstin: e.target.value.toUpperCase() })}
            />
            <SelectField
              label="State"
              required={!!form.gstin}
              hint="Decides between CGST with SGST, and IGST."
              value={form.state ?? ''}
              onChange={(e) => set({ state: e.target.value })}
            >
              <option value="">Choose a state</option>
              {INDIAN_STATES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </SelectField>
            <TextField
              label="Invoice prefix"
              maxLength={3}
              hint={`Up to 3 letters. Numbers look like ${form.invoice_prefix ? `${form.invoice_prefix}/` : ''}26-27/00001.`}
              value={form.invoice_prefix}
              onChange={(e) => set({ invoice_prefix: e.target.value.toUpperCase() })}
            />
          </div>
          <TextArea
            label="Business address"
            rows={2}
            maxLength={300}
            value={form.address}
            onChange={(e) => set({ address: e.target.value })}
          />
        </div>
      </Section>

      <div className="sticky bottom-0 -mx-1 flex flex-wrap items-center gap-x-4 border-t bg-background px-1 py-3">
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? 'Saving...' : 'Save settings'}
        </Button>
        {save.error && <Notice tone="error">{save.error.message}</Notice>}
        {save.isSuccess && <Notice tone="success">Settings saved.</Notice>}
      </div>
    </form>
  );
}

/** Addresses to copy. They have nothing to save. */
function SearchEngines({ address }: { address: string }) {
  if (!address) return null;
  return (
    <Section title="Google">
      <div className="space-y-4">
        <CopyField label="Sitemap" hint="Add it in Google Search Console, so that Google finds every product and page." value={`${address}/sitemap.xml`} />
        <CopyField label="Product feed" hint="Add it in Google Merchant Center to show your products on Google Shopping." value={`${address}/feeds/google.xml`} />
      </div>
    </Section>
  );
}
