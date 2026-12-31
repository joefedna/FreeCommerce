'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api, type StoreSettings } from '@/lib/admin/api';
import { INDIAN_STATES } from '@/src/lib/india';
import { ApiKeysCard } from './api-keys';
import { AssistantCard } from './assistant-setup';
import { CourierForm } from './connections';
import { Button } from '@/components/ui/button';
import { Check, CheckList, Loading, More, Notice, PageHeader, Section, SelectField, TAB_LIST, TextArea, TextField, pinList, toPaise, toRupees } from './ui';

const TABS = { store: 'Store', couriers: 'Couriers', assistant: 'Assistant', keys: 'API keys' };

export function Settings() {
  const asked = useSearchParams().get('tab') ?? '';
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api.getSettings() });
  if (settings.error) return <Notice tone="error">{settings.error.message}</Notice>;
  if (!settings.data) return <Loading />;
  return (
    <div>
      <PageHeader title="Settings" />
      {/* Kept open behind the scenes, so that switching tabs does not lose what was typed. */}
      <Tabs defaultValue={asked in TABS ? asked : 'store'} className="gap-5 [&_[role=tabpanel][data-state=inactive]]:hidden">
        <TabsList className={TAB_LIST}>
          {Object.entries(TABS).map(([id, name]) => (
            <TabsTrigger key={id} value={id}>
              {name}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="store" forceMount>
          <SettingsForm initial={settings.data} />
        </TabsContent>
        <TabsContent value="couriers" forceMount>
          <CourierForm />
        </TabsContent>
        <TabsContent value="assistant" forceMount>
          <AssistantCard />
        </TabsContent>
        <TabsContent value="keys" forceMount>
          <ApiKeysCard />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function SettingsForm({ initial }: { initial: StoreSettings }) {
  const queryClient = useQueryClient();
  // Money is edited in rupees as text, so a half-typed number is not rewritten.
  const [form, setForm] = useState({
    name: initial.store_name,
    gst: String(initial.gst_rate_percent),
    blockedPins: initial.blocked_pins.join(', '),
    returns: initial.returns.enabled,
    returnDays: String(initial.returns.days),
    ...initial.business,
  });
  const [rates, setRates] = useState(() =>
    initial.shipping_rates.map((r) => ({
      ...r,
      rupees: toRupees(r.amount_cents),
      freeAbove: toRupees(r.free_above_cents),
      stepRupees: toRupees(r.step_cents),
      pinText: r.pins.join(', '),
    }))
  );

  const save = useMutation({
    mutationFn: async () => {
      // The Design, Payments and Notifications pages may have saved since this one was opened.
      const { storefront, cod, abandoned_cart_emails } = await api.getSettings();
      return api.saveSettings({
        storefront,
        cod,
        abandoned_cart_emails,
        store_name: form.name,
        gst_rate_percent: Number(form.gst),
        shipping_rates: rates.map(({ rupees, freeAbove, stepRupees, pinText, ...r }) => ({
          ...r,
          step_cents: toPaise(stepRupees) ?? 0,
          pins: pinList(pinText),
          amount_cents: toPaise(rupees) ?? 0,
          free_above_cents: toPaise(freeAbove),
        })),
        blocked_pins: pinList(form.blockedPins),
        returns: { enabled: form.returns, days: Number(form.returnDays) || 7 },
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
  const updateRate = (id: string, changes: Partial<(typeof rates)[number]>) => {
    save.reset();
    setRates((all) => all.map((r) => (r.id === id ? { ...r, ...changes } : r)));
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

      <Section title="Shipping">
        <div className="space-y-4">
          {rates.map((rate) => (
            <div key={rate.id} className="space-y-2 border-b pb-4">
            <div className="flex items-end gap-2">
              <div className="grid min-w-0 flex-1 grid-cols-2 gap-3 lg:grid-cols-4">
                <TextField label="Name" required maxLength={60} value={rate.name} onChange={(e) => updateRate(rate.id, { name: e.target.value })} />
                <TextField label="Delivery time" maxLength={120} value={rate.description} onChange={(e) => updateRate(rate.id, { description: e.target.value })} />
                <TextField label="Price in ₹" type="number" required min={0} step={0.01} value={rate.rupees} onChange={(e) => updateRate(rate.id, { rupees: e.target.value })} />
                <TextField label="Free above ₹" type="number" min={0} step={0.01} placeholder="Never" value={rate.freeAbove} onChange={(e) => updateRate(rate.id, { freeAbove: e.target.value })} />
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove ${rate.name || 'rate'}`}
                disabled={rates.length === 1}
                onClick={() => {
                  save.reset();
                  setRates((all) => all.filter((r) => r.id !== rate.id));
                }}
                >
                <Trash2 />
              </Button>
            </div>
            <More
              open={initial.shipping_rates.some((r) => r.id === rate.id && (r.states.length || r.pins.length || r.weight_step_g))}
              title={<>
                {rate.states.length || pinList(rate.pinText).length ? 'Only for some places' : 'Everywhere in India'}
                {rate.weight_step_g ? ', price goes up with weight' : ''}
              </>}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField
                  label="Price covers, in grams"
                  type="number"
                  min={1}
                  step={1}
                  placeholder="Any weight"
                  value={rate.weight_step_g ?? ''}
                  onChange={(e) => updateRate(rate.id, { weight_step_g: Number(e.target.value) || null })}
                />
                <TextField
                  label="Each further step costs, in ₹"
                  type="number"
                  min={0}
                  step={0.01}
                  disabled={!rate.weight_step_g}
                  hint="Uses the weights you set on products."
                  value={rate.stepRupees}
                  onChange={(e) => updateRate(rate.id, { stepRupees: e.target.value })}
                />
                <CheckList
                  label="States"
                  hint="None ticked means all of them."
                  options={INDIAN_STATES.map((s) => ({ value: s, label: s }))}
                  chosen={rate.states}
                  onChange={(states) => updateRate(rate.id, { states })}
                />
                <TextArea
                  label="PIN codes"
                  rows={5}
                  placeholder="682, 683001"
                  hint="The first digits are enough: 682 is every PIN code that starts with it. Empty means all."
                  value={rate.pinText}
                  onChange={(e) => updateRate(rate.id, { pinText: e.target.value })}
                />
              </div>
            </More>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">
            Customers choose one that fits their address at checkout. The first is preselected.
          </p>
          {rates.length < 10 && (
            <Button type="button" variant="outline" onClick={() =>
                setRates((all) => [
                  ...all,
                  {
                    id: crypto.randomUUID().slice(0, 8),
                    name: '',
                    description: '',
                    amount_cents: 0,
                    free_above_cents: null,
                    weight_step_g: null,
                    step_cents: 0,
                    states: [],
                    pins: [],
                    rupees: '0',
                    freeAbove: '',
                    stepRupees: '',
                    pinText: '',
                  },
                ])
              }
           >
              <Plus /> Add rate
            </Button>
          )}
          <TextArea
            label="PIN codes you do not deliver to"
            rows={2}
            placeholder="744, 682559"
            hint="The first digits are enough."
            value={form.blockedPins}
            onChange={(e) => set({ blockedPins: e.target.value })}
          />
        </div>
      </Section>

      <Section title="Returns">
        <div className="space-y-4">
          <Check
            label="Let customers ask to return items"
            hint="From their account in your store. You approve or reject each one."
            checked={form.returns}
            onChange={(returns) => set({ returns })}
          />
          {form.returns && (
            <TextField label="Days after delivery" type="number" required min={1} max={365} step={1} value={form.returnDays} onChange={(e) => set({ returnDays: e.target.value })} />
          )}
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
