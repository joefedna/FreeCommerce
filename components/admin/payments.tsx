'use client';

import { useId, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle, ExternalLink } from 'lucide-react';
import { cn } from 'cn';
import { NativeSelect } from '@/components/ui/native-select';
import { api, type Gateway, type GuideStep, type StoreSettings } from '@/lib/admin/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { UpiQr } from '@/components/upi-qr';
import { dateTime } from '@/lib/format';
import { ask } from './ask';
import { Switch } from '@/components/ui/switch';
import { CopyButton, CopyField, Field, Loading, Notice, pinList, PageHeader, Section, TextArea, TextField, toPaise, toRupees } from './ui';

const COD = 'cod';

export function Payments() {
  const [selected, setSelected] = useState<string | null>(null);
  const { data, isLoading, error } = useQuery({
    queryKey: ['gateways'],
    queryFn: () => api.getGateways(),
    // Lets "waiting for first webhook" turn green while the merchant is in the gateway's dashboard.
    refetchInterval: 15_000,
  });

  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api.getSettings() });

  if (isLoading || settings.isLoading) return <Loading />;
  const failed = error ?? settings.error;
  if (failed) return <Notice tone="error">{failed.message}</Notice>;

  const { cod } = settings.data!;
  const gateways = data!.items;
  const active = gateways.find((g) => g.active);
  const current = selected === COD ? undefined : (gateways.find((g) => g.id === selected) ?? active);
  const codOpen = selected === COD || (!current && cod.enabled);

  return (
    <div>
      <PageHeader title="Payments" />

      <div className="grid sm:grid-cols-2 gap-3 mb-6">
        {gateways.map((g) => (
          <Method
            key={g.id}
            name={g.name}
            text={g.description}
            status={<GatewayStatus gateway={g} />}
            open={current?.id === g.id}
            onOpen={() => setSelected(g.id)}
          />
        ))}
        <Method
          name="Cash on delivery"
          text="Customers pay when the parcel arrives. Works next to online payment, or without it."
          status={cod.enabled && <InUse>In use</InUse>}
          open={codOpen}
          onOpen={() => setSelected(COD)}
        />
      </div>

      {current && <GatewaySetup key={current.id} gateway={current} />}
      {codOpen && <CashOnDelivery initial={cod} />}
    </div>
  );
}

function Method({ name, text, status, open, onOpen }: { name: string; text: string; status: ReactNode; open: boolean; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-pressed={open}
      className={cn(
        'rounded-xl border bg-card p-4 text-left text-sm transition-colors hover:bg-muted/50',
        open && 'border-foreground ring-1 ring-foreground'
      )}
    >
      <span className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold">{name}</span>
        {status}
      </span>
      <span className="text-muted-foreground">{text}</span>
    </button>
  );
}

const InUse = ({ children }: { children: ReactNode }) => (
  <span className="flex items-center gap-1 text-xs text-muted-foreground">
    <CheckCircle size={14} className="text-success" />
    {children}
  </span>
);

/** The switch saves at once. The rest has a button, because it is typed. */
function CashOnDelivery({ initial }: { initial: StoreSettings['cod'] }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    fee: toRupees(initial.fee_cents),
    max: toRupees(initial.max_order_cents),
    pins: initial.blocked_pins.join(', '),
  });
  const save = useMutation({
    // Everything else stays as it is now, also when another page saved a moment ago.
    mutationFn: async (cod: Partial<StoreSettings['cod']>) => {
      const now = await api.getSettings();
      return api.saveSettings({ ...now, cod: { ...now.cod, ...cod } });
    },
    onSuccess: (settings) => queryClient.setQueryData(['settings'], settings),
  });
  const set = (changes: Partial<typeof form>) => {
    save.reset();
    setForm((f) => ({ ...f, ...changes }));
  };
  const id = useId();
  return (
    <Section title="Cash on delivery">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate({ fee_cents: toPaise(form.fee) ?? 0, max_order_cents: toPaise(form.max), blocked_pins: pinList(form.pins) });
        }}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <Label htmlFor={id}>Accept cash on delivery</Label>
            <p id={`${id}-hint`} className="text-xs text-muted-foreground">
              Offered at checkout. The order counts as paid when you mark it delivered.
            </p>
          </div>
          <Switch
            id={id}
            aria-describedby={`${id}-hint`}
            checked={save.isPending && save.variables.enabled !== undefined ? save.variables.enabled : initial.enabled}
            disabled={save.isPending}
            onCheckedChange={(enabled) => save.mutate({ enabled })}
          />
        </div>
        {initial.enabled && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label="Extra fee in ₹" type="number" min={0} step={0.01} value={form.fee} onChange={(e) => set({ fee: e.target.value })} />
              <TextField
                label="Largest order in ₹"
                type="number"
                min={0}
                step={0.01}
                placeholder="No limit"
                hint="Before shipping and the fee."
                value={form.max}
                onChange={(e) => set({ max: e.target.value })}
              />
            </div>
            <TextArea
              label="PIN codes without cash on delivery"
              rows={2}
              hint="The first digits are enough."
              value={form.pins}
              onChange={(e) => set({ pins: e.target.value })}
            />
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? 'Saving...' : 'Save changes'}
            </Button>
          </>
        )}
        {save.error && <Notice tone="error">{save.error.message}</Notice>}
        {save.isSuccess && (
          <Notice tone="success">
            {save.variables.enabled === undefined ? 'Saved.' : save.variables.enabled ? 'Cash on delivery is on.' : 'Cash on delivery is off.'}
          </Notice>
        )}
      </form>
    </Section>
  );
}

function GatewayStatus({ gateway }: { gateway: Gateway }) {
  if (!gateway.connected) return null;
  const mode = gateway.manual ? '' : gateway.mode === 'live' ? ', live' : ', test mode';
  return (
    <span className="flex items-center gap-1 text-xs text-muted-foreground">
      {gateway.active && <CheckCircle size={14} className="text-success" />}
      {gateway.active ? 'In use' : 'Connected'}
      {mode}
    </span>
  );
}

function GatewaySetup({ gateway }: { gateway: Gateway }) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['gateways'] });
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(gateway.fields.map((f) => [f.key, f.value ?? f.options?.[0].value ?? '']))
  );
  // Generated secrets stay visible after saving, because they still have to be pasted elsewhere.
  const [generated, setGenerated] = useState<string[]>([]);

  const connect = useMutation({
    mutationFn: () => api.connectGateway(gateway.id, values),
    onSuccess: refresh,
  });
  const activate = useMutation({
    mutationFn: () => api.activateGateway(gateway.id),
    onSuccess: refresh,
  });
  const disconnect = useMutation({
    mutationFn: () => api.disconnectGateway(gateway.id),
    onSuccess: () => {
      setValues(Object.fromEntries(gateway.fields.map((f) => [f.key, f.options?.[0].value ?? ''])));
      setGenerated([]);
      refresh();
    },
  });

  const set = (key: string, value: string) => {
    connect.reset();
    setValues((v) => ({ ...v, [key]: value }));
  };
  const generate = (key: string, length: number) => {
    const bytes = crypto.getRandomValues(new Uint8Array(Math.ceil(length / 2)));
    set(key, Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(''));
    setGenerated((g) => [...g, key]);
  };
  const { manual, webhook } = gateway;
  const upiId = manual ? gateway.fields.find((f) => f.key === 'upi_id')?.value : null;
  const failure = connect.error ?? activate.error ?? disconnect.error;

  return (
    <div className="space-y-5">
      <Section title={manual ? '1. How it works' : `1. Get your ${gateway.name} keys`}>
        <Steps steps={gateway.setup_steps} />
      </Section>

      <Section title={manual ? '2. Where customers pay' : '2. Add your keys'}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            connect.mutate();
          }}
        >
          {gateway.fields.map((field) => (
            <Field key={field.key} label={field.label} hint={field.help}>
              {(props) =>
                field.options ? (
                  <NativeSelect
                    {...props}
                    value={values[field.key]}
                    onChange={(e) => set(field.key, e.target.value)}
                    className="py-1 text-base md:text-sm"
                  >
                    {field.options.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </NativeSelect>
                ) : (
                  <div className="flex gap-2">
                    <Input
                      {...props}
                      type={field.secret && !generated.includes(field.key) ? 'password' : 'text'}
                      value={values[field.key]}
                      onChange={(e) => set(field.key, e.target.value)}
                      placeholder={field.secret && field.saved ? 'Saved. Leave empty to keep it.' : field.placeholder}
                      autoComplete="off"
                      spellCheck={false}
                      className="font-mono"
                    />
                    {field.generate && !values[field.key] && (
                      <Button type="button" variant="outline" onClick={() => generate(field.key, field.generate!)}>
                        Generate
                      </Button>
                    )}
                    {field.generate && values[field.key] && <CopyButton text={values[field.key]} />}
                  </div>
                )
              }
            </Field>
          ))}

          {failure && <Notice tone="error">{failure.message}</Notice>}
          {connect.isSuccess && (
            <Notice tone="success">
              {manual ? 'Saved. Customers now pay' : `Keys accepted. ${gateway.name} is now in use`}
              {manual ? ' with a QR code. Scan the one below to check it.' : ' for new orders.'}
              {webhook?.required && ' Finish with the webhook below.'}
            </Notice>
          )}

          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={connect.isPending}>
              {connect.isPending ? (manual ? 'Saving...' : 'Checking keys...') : gateway.connected ? 'Save changes' : manual ? 'Use UPI QR code' : `Connect ${gateway.name}`}
            </Button>
            {gateway.connected && !gateway.active && (
              <Button type="button" variant="outline" disabled={activate.isPending} onClick={() => activate.mutate()}>
                Use for new orders
              </Button>
            )}
            {gateway.connected && (
              <Button
                type="button"
                variant="outline"
                disabled={disconnect.isPending}
                onClick={async () => {
                  const text = manual
                    ? 'New customers can no longer pay with it. You can still approve payments that are waiting.'
                    : 'Orders paid through it cannot be refunded here until you connect it again.';
                  if (await ask({ title: `Remove ${gateway.name}?`, text, action: 'Remove', danger: true })) disconnect.mutate();
                }}
              >
                Remove
              </Button>
            )}
          </div>
        </form>
      </Section>

      {upiId && (
        <Section title="3. Check it">
          <div className="grid items-center gap-5 sm:grid-cols-[10rem_minmax(0,1fr)]">
            <UpiQr uri={`upi://pay?pa=${upiId}&cu=INR`} label={`QR code for ${upiId}`} className="w-40" />
            <p className="text-muted-foreground">
              Scan this with your own UPI app. It must show your name before you pay. Send ₹1 to be sure that it arrives in the right
              account. At checkout, the QR code also has the amount and a note with the order.
            </p>
          </div>
        </Section>
      )}

      {webhook && (
        <Section title={`3. Set up the webhook${webhook.required ? '' : ' (optional)'}`}>
          <p className="mb-3 text-muted-foreground">
            A webhook tells your store about a payment even if the customer closes the page.
            {webhook.required &&
              ' Without it, those orders can take up to 20 minutes to appear.'}
          </p>
          <CopyField label="Webhook address" value={webhook.url} />
          {!webhook.reachable && (
            <Notice tone="error">
              {gateway.name} cannot reach this address. Deploy the store, or open an https tunnel to it
              and connect the dashboard through the tunnel's address. Payments still work without it
              while you test.
            </Notice>
          )}
          <p className="my-3">
            Events:{' '}
            {webhook.events.map((e, i) => (
              <span key={e}>
                {i > 0 && ', '}
                <code className="font-mono break-all">{e}</code>
              </span>
            ))}
          </p>
          <Steps steps={webhook.steps} />
          {gateway.connected && (
            <p className="mt-4 flex items-center gap-2 text-muted-foreground">
              {webhook.last_received_at ? (
                <>
                  <CheckCircle size={14} className="text-success" />
                  Working. Last received {dateTime(webhook.last_received_at)}
                </>
              ) : (
                'No webhook received yet. Make a test payment to check it.'
              )}
            </p>
          )}
        </Section>
      )}
    </div>
  );
}

function Steps({ steps }: { steps: GuideStep[] }) {
  return (
    <ul className="space-y-3">
      {steps.map((step) => (
        <li key={step.title}>
          {step.url ? (
            <a
              href={step.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium underline"
            >
              {step.title}
              <ExternalLink size={12} />
            </a>
          ) : (
            <span className="font-medium">{step.title}</span>
          )}
          <p className="text-muted-foreground">{step.text}</p>
        </li>
      ))}
    </ul>
  );
}
