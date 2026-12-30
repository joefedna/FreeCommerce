'use client';

import { useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@/components/link';
import { api, type CourierSetup, type WhatsAppSetup } from '@/lib/admin/api';
import { Button } from '@/components/ui/button';
import { ask } from './ask';
import { Check, CopyField, Loading, More, Notice, Section, SelectField, TextField } from './ui';

const Out = ({ href, children }: { href: string; children: string }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
    {children}
  </a>
);

/** What a higher plan of whoever hosts the store would do here. */
export const Upgrade = ({ plan, upgrade_url, children }: { plan: string; upgrade_url: string; children: ReactNode }) => (
  <p className="rounded-lg bg-muted/60 p-4">
    {children}{' '}
    <Link href={upgrade_url} className="font-medium underline underline-offset-4">
      {`See ${plan}`}
    </Link>
  </p>
);

export function WhatsAppForm() {
  const { data, error } = useQuery({ queryKey: ['whatsapp'], queryFn: api.getWhatsApp });
  return (
    <Section title="WhatsApp">
      {error ? <Notice tone="error">{error.message}</Notice> : data ? <Channels data={data} /> : <Loading />}
    </Section>
  );
}

/** The number of whoever hosts the store, if they have one for it, and the store's own. */
function Channels({ data }: { data: WhatsAppSetup }) {
  const { hosted, configured, enabled } = data;
  const own = <WhatsApp key={String(configured)} initial={data} />;
  if (!hosted) return own;
  return (
    <div className="space-y-5">
      {hosted.included ? (
        <HostedWhatsApp hosted={hosted} replaced={configured && enabled} />
      ) : (
        <Upgrade {...hosted}>{`With ${hosted.plan}, ${hosted.name} sends order updates from its own WhatsApp number and there is nothing to set up. Your own number is free to connect on every plan.`}</Upgrade>
      )}
      {hosted.included ? (
        <More title="Use your own WhatsApp number" open={configured}>
          {own}
        </More>
      ) : (
        own
      )}
    </div>
  );
}

function HostedWhatsApp({ hosted, replaced }: { hosted: NonNullable<WhatsAppSetup['hosted']>; replaced: boolean }) {
  const queryClient = useQueryClient();
  const [to, setTo] = useState('');
  const change = useMutation({
    mutationFn: api.switchHostedWhatsApp,
    onSuccess: (data) => queryClient.setQueryData(['whatsapp'], data),
  });
  const test = useMutation({
    mutationFn: () => api.testWhatsApp(to),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['whatsapp'] }),
  });
  const { name, used, max, enabled } = hosted;
  const failed = change.error ?? test.error;
  if (replaced) return <p className="text-muted-foreground">{`Order updates leave from your own number. Disconnect it to send them from ${name} again.`}</p>;
  return (
    <div className="space-y-4">
      <Check
        label={`Send order updates from ${name}`}
        hint="Goes to customers who agree at checkout, from its WhatsApp number, with the name of your store in the message."
        checked={enabled}
        disabled={change.isPending}
        onChange={(on) => change.mutate(on)}
      />
      <p className="text-muted-foreground tabular-nums">
        {`${used.toLocaleString('en-IN')} of ${max.toLocaleString('en-IN')} messages sent this month.`}
        {used >= max && ' Messages start again next month. To send more now, connect your own number.'}
      </p>
      {enabled && (
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            test.mutate();
          }}
        >
          <div className="flex-1">
            <TextField label="Send a test to" type="tel" required placeholder="98765 43210" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <Button type="submit" variant="outline" disabled={test.isPending}>
            Send test
          </Button>
        </form>
      )}
      {failed && <Notice tone="error">{failed.message}</Notice>}
      {test.isSuccess && <Notice tone="success">Sent. Check WhatsApp on that phone.</Notice>}
    </div>
  );
}

function WhatsApp({ initial }: { initial: WhatsAppSetup }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    phone_number_id: initial.phone_number_id ?? '',
    token: '',
    language: initial.language,
    enabled: initial.configured ? initial.enabled : true,
  });
  const [to, setTo] = useState('');
  const refresh = (data: WhatsAppSetup) => queryClient.setQueryData(['whatsapp'], data);
  const save = useMutation({
    mutationFn: () =>
      api.saveWhatsApp({
        phone_number_id: form.phone_number_id,
        access_token: form.token || undefined,
        language: form.language,
        enabled: form.enabled,
      }),
    onSuccess: (data) => {
      setForm((f) => ({ ...f, token: '' }));
      refresh(data);
    },
  });
  const remove = useMutation({ mutationFn: api.removeWhatsApp, onSuccess: refresh });
  const test = useMutation({ mutationFn: () => api.testWhatsApp(to) });
  const failed = save.error ?? remove.error ?? test.error;

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        test.reset();
        save.mutate();
      }}
    >
      <p className="text-muted-foreground">
        Sends order updates to customers who agree at checkout. You need a WhatsApp Business account with Meta, which charges
        for each message.
      </p>
      <ol className="list-decimal pl-5 space-y-2">
        <li>
          Copy the phone number ID from <Out href="https://business.facebook.com/latest/whatsapp_manager">WhatsApp Manager</Out>,
          under Account tools, Phone numbers.
        </li>
        <li>
          Make a permanent access token in <Out href="https://business.facebook.com/latest/settings">Business settings</Out>, under System
          users. It needs the whatsapp_business_messaging permission.
        </li>
        <li>
          Add these{' '}
          <Out href="https://business.facebook.com/latest/whatsapp_manager/message_templates">message templates</Out> in the Utility
          category, word for word. Meta has to approve them before messages go out.
          <More title={<>Show the {Object.keys(initial.templates).length} templates</>}>
            <div className="space-y-3">
              {Object.values(initial.templates).map((t) => (
                <CopyField key={t.name} label={t.name} value={t.body} />
              ))}
            </div>
          </More>
        </li>
      </ol>
      <div className="grid sm:grid-cols-2 gap-4">
        <TextField
          label="Phone number ID"
          required
          inputMode="numeric"
          hint="Not the phone number itself."
          value={form.phone_number_id}
          onChange={(e) => setForm({ ...form, phone_number_id: e.target.value })}
        />
        <TextField
          label="Template language"
          required
          hint="As chosen in WhatsApp Manager, such as en or en_US."
          value={form.language}
          onChange={(e) => setForm({ ...form, language: e.target.value })}
        />
      </div>
      <TextField
        label="Access token"
        type="password"
        autoComplete="off"
        required={!initial.configured}
        placeholder={initial.access_token_hint ? `Saved: ${initial.access_token_hint}` : ''}
        value={form.token}
        onChange={(e) => setForm({ ...form, token: e.target.value })}
      />
      <Check
        label="Send order updates"
        hint="Leave off until Meta has approved the templates."
        checked={form.enabled}
        onChange={(enabled) => setForm({ ...form, enabled })}
      />
      {failed && <Notice tone="error">{failed.message}</Notice>}
      {save.isSuccess && !test.isSuccess && <Notice tone="success">Saved. Send yourself a test.</Notice>}
      {test.isSuccess && <Notice tone="success">Sent. Check WhatsApp on that phone.</Notice>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={save.isPending}>
          Save WhatsApp
        </Button>
        {initial.configured && (
          <Button type="button" variant="destructive" onClick={async () => {
            if (await ask({ title: 'Disconnect WhatsApp?', action: 'Disconnect', danger: true })) remove.mutate();
          }}>
            Disconnect
          </Button>
        )}
      </div>
      {initial.configured && (
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <TextField label="Send a test to" type="tel" placeholder="98765 43210" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <Button type="button" variant="outline" disabled={!to || test.isPending} onClick={() => test.mutate()}>
            Send test
          </Button>
        </div>
      )}
    </form>
  );
}

export function CourierForm() {
  const { data, error } = useQuery({ queryKey: ['courier'], queryFn: api.getCourier });
  return (
    <Section title="Couriers (Shiprocket)">
      {error ? <Notice tone="error">{error.message}</Notice> : data ? <Courier key={String(data.configured)} initial={data} /> : <Loading />}
    </Section>
  );
}

function Courier({ initial }: { initial: CourierSetup }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    email: initial.email ?? '',
    password: '',
    length: String(initial.length_cm ?? 20),
    breadth: String(initial.breadth_cm ?? 15),
    height: String(initial.height_cm ?? 10),
    pickup: initial.pickup_location ?? '',
  });
  const refresh = (data: CourierSetup) => queryClient.setQueryData(['courier'], data);
  const save = useMutation({
    mutationFn: () =>
      api.saveCourier({
        email: form.email,
        password: form.password || undefined,
        pickup_location: form.pickup || undefined,
        length_cm: Number(form.length),
        breadth_cm: Number(form.breadth),
        height_cm: Number(form.height),
      }),
    onSuccess: refresh,
  });
  const remove = useMutation({ mutationFn: api.removeCourier, onSuccess: refresh });
  const failed = save.error ?? remove.error;
  const places = initial.pickup_locations ?? (initial.pickup_location ? [{ name: initial.pickup_location, pin: initial.pickup_pin ?? '' }] : []);
  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [key]: e.target.value }),
  });

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <p className="text-muted-foreground">
        Compare couriers, book a pickup and print labels from an order. In <Out href="https://app.shiprocket.in/">Shiprocket</Out>, open
        Settings, API and make an API user. Its email must differ from the one you sign in with. Shiprocket charges your wallet for each
        parcel.
      </p>
      <div className="grid sm:grid-cols-2 gap-4">
        <TextField label="API user email" type="email" autoComplete="off" required {...field('email')} />
        <TextField
          label="API user password"
          type="password"
          autoComplete="new-password"
          required={!initial.configured}
          placeholder={initial.configured ? 'Saved' : ''}
          {...field('password')}
        />
      </div>
      {places.length > 0 && (
        <SelectField label="Pickup address" hint="Save again to load new addresses from Shiprocket." {...field('pickup')}>
          {places.map((p) => (
            <option key={p.name} value={p.name}>
              {p.name} {p.pin}
            </option>
          ))}
        </SelectField>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField label="Box length, cm" type="number" required min={0.5} max={300} step="any" {...field('length')} />
        <TextField label="Width, cm" type="number" required min={0.5} max={300} step="any" {...field('breadth')} />
        <TextField label="Height, cm" type="number" required min={0.5} max={300} step="any" {...field('height')} />
      </div>
      {initial.webhook_url && initial.webhook_key && (
        <div className="space-y-3">
          <p>
            To mark orders shipped and delivered right away, add this in Shiprocket under Settings, API, Webhooks. Without it, orders are
            checked now and then.
          </p>
          <CopyField label="Webhook address" value={initial.webhook_url} />
          <CopyField label="Token" value={initial.webhook_key} />
        </div>
      )}
      {failed && <Notice tone="error">{failed.message}</Notice>}
      {save.isSuccess && <Notice tone="success">Connected. Book couriers from an order.</Notice>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? 'Checking...' : initial.configured ? 'Save couriers' : 'Connect'}
        </Button>
        {initial.configured && (
          <Button type="button" variant="destructive" onClick={async () => {
            if (await ask({ title: 'Disconnect Shiprocket?', action: 'Disconnect', danger: true })) remove.mutate();
          }}>
            Disconnect
          </Button>
        )}
      </div>
    </form>
  );
}
