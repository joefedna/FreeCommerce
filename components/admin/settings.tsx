'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api, type EmailSetup, type StoreSettings } from '@/lib/admin/api';
import { INDIAN_STATES } from '@/src/lib/india';
import { mailerInfo, type Credentials } from '@/src/lib/mailers';
import { ApiKeysCard } from './api-keys';
import { AssistantCard } from './assistant-setup';
import { CourierForm, Upgrade, WhatsAppForm } from './connections';
import { Button } from '@/components/ui/button';
import { ask } from './ask';
import { MailerFields, MailerSelect } from './mailer-fields';
import { Check, CheckList, Loading, More, Notice, PageHeader, Section, SelectField, TAB_LIST, TextArea, TextField, pinList, toPaise, toRupees } from './ui';

export function Settings() {
  const tab = useSearchParams().get('tab') === 'notifications' ? 'notifications' : 'store';
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api.getSettings() });
  const email = useQuery({ queryKey: ['email'], queryFn: () => api.getEmail() });
  const error = settings.error ?? email.error;
  if (error) return <Notice tone="error">{error.message}</Notice>;
  if (!settings.data || !email.data) return <Loading />;
  return (
    <div>
      <PageHeader title="Settings" />
      {/* Kept open behind the scenes, so that switching tabs does not lose what was typed. */}
      <Tabs defaultValue={tab} className="gap-5 [&_[role=tabpanel][data-state=inactive]]:hidden">
        <TabsList className={TAB_LIST}>
          <TabsTrigger value="store">Store</TabsTrigger>
          <TabsTrigger value="notifications">Notifications</TabsTrigger>
          <TabsTrigger value="couriers">Couriers</TabsTrigger>
          <TabsTrigger value="assistant">Assistant</TabsTrigger>
          <TabsTrigger value="keys">API keys</TabsTrigger>
        </TabsList>
        <TabsContent value="store" forceMount>
          <SettingsForm initial={settings.data} emailReady={email.data.configured} />
        </TabsContent>
        <TabsContent value="notifications" forceMount className="space-y-5">
          <EmailForm key={String(email.data.configured)} initial={email.data} />
          <WhatsAppForm />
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

function SettingsForm({ initial, emailReady }: { initial: StoreSettings; emailReady: boolean }) {
  const queryClient = useQueryClient();
  // Money is edited in rupees as text, so a half-typed number is not rewritten.
  const [form, setForm] = useState({
    name: initial.store_name,
    gst: String(initial.gst_rate_percent),
    blockedPins: initial.blocked_pins.join(', '),
    returns: initial.returns.enabled,
    returnDays: String(initial.returns.days),
    reminders: initial.abandoned_cart_emails,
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
      // The Design and Payments pages may have saved since this one was opened.
      const { storefront, cod } = await api.getSettings();
      return api.saveSettings({
        storefront,
        cod,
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
        abandoned_cart_emails: form.reminders,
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

      <Section title="Abandoned checkouts">
        <Check
          label="Email customers who leave without paying"
          hint={
            emailReady
              ? 'One email, about an hour after they leave. Mention it in your privacy policy.'
              : 'Set up email under Notifications first. One email, about an hour after they leave.'
          }
          disabled={!emailReady && !form.reminders}
          checked={form.reminders}
          onChange={(reminders) => set({ reminders })}
        />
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

const EMAIL_LINK = 'underline underline-offset-4';

function EmailForm({ initial }: { initial: EmailSetup }) {
  const queryClient = useQueryClient();
  const { hosted } = initial;
  const [provider, setProvider] = useState(initial.provider ?? ((hosted ? hosted.included : initial.cloudflare) ? 'cloudflare' : 'gmail'));
  const ownAddress = provider !== 'cloudflare' && mailerInfo(provider).ownAddress;
  const byHost = hosted !== null && provider === 'cloudflare';
  const [values, setValues] = useState<Credentials>({});
  // The address of whoever hosts the store is not the owner's to use elsewhere.
  const [from, setFrom] = useState(hosted && initial.provider === 'cloudflare' ? '' : (initial.from ?? ''));
  const [owner, setOwner] = useState(initial.owner_email ?? '');
  const [replyTo, setReplyTo] = useState(initial.reply_to ?? '');
  const [testTo, setTestTo] = useState(initial.owner_email ?? '');
  const refresh = (data: EmailSetup) => queryClient.setQueryData(['email'], data);

  const save = useMutation({
    mutationFn: () =>
      api.saveEmail({
        provider,
        from: ownAddress || byHost ? undefined : from,
        credentials: provider === 'cloudflare' ? undefined : values,
        owner_email: owner || null,
        reply_to: replyTo || null,
      }),
    onSuccess: (data) => {
      setValues({});
      refresh(data);
    },
  });
  const remove = useMutation({ mutationFn: () => api.removeEmail(), onSuccess: refresh });
  const test = useMutation({ mutationFn: () => api.testEmail(testTo) });
  const failed = save.error ?? remove.error ?? test.error;

  return (
    <Section title="Email notifications">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          test.reset();
          save.mutate();
        }}
      >
        <p className="text-muted-foreground">Sends order updates, and codes for customers to sign in. Without it, you can send a sign-in link from the page of a customer.</p>
        <MailerSelect
          value={provider}
          cloudflare={initial.cloudflare}
          hosted={hosted}
          onChange={(chosen) => {
            setProvider(chosen);
            setValues({});
          }}
        />
        {hosted && !hosted.included && (
          <Upgrade {...hosted}>{`With ${hosted.plan}, ${hosted.name} sends your email and there is nothing to set up. Your own email service is free on every plan.`}</Upgrade>
        )}
        {byHost ? (
          <p className="text-muted-foreground">{`${hosted.name} sends your email, under the name of your store. There is nothing to set up.`}</p>
        ) : provider === 'cloudflare' ? (
          <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
            <li>
              In Cloudflare, open{' '}
              <a href="https://dash.cloudflare.com/?to=/:account/email-service/sending" target="_blank" rel="noopener noreferrer" className={EMAIL_LINK}>
                Email Sending
              </a>
              , choose Onboard Domain and select your domain. Cloudflare adds the DNS records.
            </li>
            <li>
              To email customers, your account needs the{' '}
              <a href="https://developers.cloudflare.com/email-service/platform/pricing/" target="_blank" rel="noopener noreferrer" className={EMAIL_LINK}>
                Workers Paid plan
              </a>
              . The free plan only sends to addresses that you verified.
            </li>
            <li>Enter an address on that domain below, save, and send yourself a test.</li>
          </ol>
        ) : (
          <MailerFields key={provider} id={provider} saved={initial.credentials[provider]} values={values} onChange={setValues} />
        )}
        {!ownAddress && !byHost && (
          <TextField
            label="Send from"
            required
            placeholder="My Store <orders@mystore.in>"
            hint="Must be on the domain you set up."
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        )}
        <div className="grid sm:grid-cols-2 gap-4">
          <TextField
            label="Send replies to (optional)"
            type="email"
            placeholder="help@mystore.in"
            hint="Customers see this address when they reply."
            value={replyTo}
            onChange={(e) => setReplyTo(e.target.value)}
          />
          <TextField
            label="Tell me about new orders (optional)"
            type="email"
            placeholder="you@mystore.in"
            value={owner}
            onChange={(e) => setOwner(e.target.value)}
          />
        </div>
        {failed && <Notice tone="error">{failed.message}</Notice>}
        {save.isSuccess && !test.isSuccess && <Notice tone="success">{initial.configured ? 'Saved. Send yourself a test.' : 'Saved.'}</Notice>}
        {test.isSuccess && (
          <Notice tone="success">
            {test.data.simulated ? 'It works, but was not delivered. On your computer, Cloudflare email is only written to the terminal.' : 'Sent. Check your inbox.'}
          </Notice>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? 'Saving...' : 'Save'}
          </Button>
          {initial.configured && !hosted?.included && (
            <Button type="button" variant="destructive" onClick={async () => {
                if (await ask({ title: 'Stop sending email?', text: 'Customers get no order updates, and need a sign-in link from you to open their account.', action: 'Turn off', danger: true })) remove.mutate();
              }}>
              Turn off
            </Button>
          )}
        </div>
        {initial.configured && (
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <TextField label="Send a test to" type="email" value={testTo} onChange={(e) => setTestTo(e.target.value)} />
            </div>
            <Button type="button" variant="outline" disabled={!testTo || test.isPending} onClick={() => test.mutate()}>
              {test.isPending ? 'Sending...' : 'Send test'}
            </Button>
          </div>
        )}
      </form>
    </Section>
  );
}
