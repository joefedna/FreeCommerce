'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api, type StoreSettings } from '@/lib/admin/api';
import { INDIAN_STATES } from '@/src/lib/india';
import { CourierForm } from './connections';
import { CheckList, Loading, More, Notice, PageHeader, Section, TextArea, TextField, pinList, toPaise, toRupees, usePageTabs } from './ui';

const TABS = { '': 'Shipping settings', couriers: 'Courier settings' };

/** What customers pay for delivery, and who brings the parcels. */
export function Shipping() {
  const [show, tabs] = usePageTabs('shipping', 'Shipping', TABS);
  const couriers = show === 'couriers';
  const { data, error } = useQuery({ queryKey: ['settings'], queryFn: () => api.getSettings() });
  if (error) return <Notice tone="error">{error.message}</Notice>;
  if (!data) return <Loading />;
  return (
    <div className="space-y-5">
      <PageHeader title="Shipping" />
      {tabs}
      {/* Both stay open behind the scenes, so that switching does not lose what was typed. */}
      <div hidden={couriers}>
        <Rates initial={data} />
      </div>
      <div hidden={!couriers}>
        <CourierForm />
      </div>
    </div>
  );
}

function Rates({ initial }: { initial: StoreSettings }) {
  const queryClient = useQueryClient();
  const [blockedPins, setBlockedPins] = useState(initial.blocked_pins.join(', '));
  // Money is edited in rupees as text, so a half-typed number is not rewritten.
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
      // Other pages may have saved since this one was opened.
      const now = await api.getSettings();
      return api.saveSettings({
        ...now,
        shipping_rates: rates.map(({ rupees, freeAbove, stepRupees, pinText, ...r }) => ({
          ...r,
          step_cents: toPaise(stepRupees) ?? 0,
          pins: pinList(pinText),
          amount_cents: toPaise(rupees) ?? 0,
          free_above_cents: toPaise(freeAbove),
        })),
        blocked_pins: pinList(blockedPins),
      });
    },
    onSuccess: (settings) => queryClient.setQueryData(['settings'], settings),
  });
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
      <Section title="Shipping rates">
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
            value={blockedPins}
            onChange={(e) => {
              save.reset();
              setBlockedPins(e.target.value);
            }}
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
