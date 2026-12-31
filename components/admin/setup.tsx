'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { api, ApiError, type EmailSetup, type SetupStatus } from '@/lib/admin/api';
import { clearKey, getKey, setKey } from '@/lib/admin/session';
import { INDIAN_STATES } from '@/src/lib/india';
import { SetupCodeHelp } from './setup-code';
import { mailerInfo, type Credentials, type MailerId } from '@/src/lib/mailers';
import { MailerFields, MailerSelect } from './mailer-fields';
import { Check, Loading, Notice, SelectField, TextArea, TextField, toPaise, toRupees } from './ui';

type Step = 'account' | 'store' | 'selling' | 'email';
const TITLES: Record<Step, string> = {
  account: 'Set up your store',
  store: 'How customers reach you',
  selling: 'How you sell',
  email: 'Email to your customers',
};

const EMPTY = {
  setup_code: '',
  name: '',
  email: '',
  password: '',
  store_name: '',
  contact_email: '',
  contact_phone: '',
  on_whatsapp: true,
  address: '',
  state: '',
  registered: false,
  gstin: '',
  gst_rate: '18',
  delivery: '0',
  free_above: '',
  cod: false,
  returns: true,
  returns_days: '7',
  upi_id: '',
  email_from: '',
};
type Form = typeof EMPTY;

/** A number as WhatsApp wants it: digits, with the country code. */
const whatsappNumber = (phone: string) => {
  const digits = phone.replace(/\D/g, '').replace(/^0+/, '');
  return digits.length === 10 ? `91${digits}` : digits;
};

/** What a new store needs to know, asked once. Everything here can be changed in the dashboard later. */
export function Setup() {
  const router = useRouter();
  const [status, setStatus] = useState<SetupStatus | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [mail, setMail] = useState<EmailSetup | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [mailer, setMailer] = useState<MailerId>('gmail');
  const ownAddress = mailerInfo(mailer).ownAddress;
  const [mailerKeys, setMailerKeys] = useState<Credentials>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const set = (changes: Partial<Form>) => setForm((f) => ({ ...f, ...changes }));
  const field = (key: { [K in keyof Form]: Form[K] extends string ? K : never }[keyof Form]) => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => set({ [key]: e.target.value }),
  });

  /** For someone who is signed in: what is known so far, and the first question that is left. */
  const carryOn = async () => {
    const [me, settings, email] = await Promise.all([api.me(), api.getSettings(), api.getEmail()]);
    if (!me.setup_pending) return router.replace('/admin');
    const { business, storefront } = settings;
    const [rate] = settings.shipping_rates;
    setMail(email);
    set({
      store_name: settings.store_name,
      email: me.staff?.email ?? '',
      contact_email: storefront.contact_email || me.staff?.email || '',
      contact_phone: storefront.contact_phone,
      address: business.address,
      state: business.state ?? '',
      registered: Boolean(business.gstin),
      gstin: business.gstin,
      gst_rate: String(settings.gst_rate_percent || 18),
      delivery: toRupees(rate.amount_cents) || '0',
      free_above: rate.free_above_cents === null ? '' : toRupees(rate.free_above_cents),
      cod: settings.cod.enabled,
    });
    setStep('store');
  };

  const look = async () => {
    setError('');
    try {
      const found = await api.getSetup();
      setStatus(found);
      if (found.done) return router.replace('/admin');
      if (!found.ready) return setStep('account');
      if (!getKey()) return router.replace('/admin');
      await carryOn();
    } catch (err) {
      if (err instanceof ApiError && [401, 403].includes(err.status)) {
        clearKey();
        return router.replace('/admin');
      }
      setError(err instanceof TypeError ? 'Could not reach the store' : (err as Error).message);
    }
  };
  useEffect(() => {
    look();
  }, []);

  // Someone who does not see the page has to hear that the questions changed.
  const shown = useRef<Step | null>(null);
  useEffect(() => {
    if (shown.current && step && shown.current !== step) heading.current?.focus();
    shown.current = step;
  }, [step]);

  // Until the owner exists, all that is known is whether this is a server, which cannot use Cloudflare's email.
  const asksEmail = mail ? !mail.hosted && !mail.cloudflare && !mail.configured : Boolean(status?.server);
  const steps: Step[] = [...(status?.account_url ? [] : (['account'] as const)), 'store', 'selling', ...(asksEmail ? (['email'] as const) : [])];
  const at = step ? steps.indexOf(step) : 0;
  const last = at === steps.length - 1 && step !== 'account';

  const finish = async (skip = false) => {
    if (skip) await api.finishSetup({ store_name: form.store_name });
    else {
      if (form.upi_id.trim()) await api.connectGateway('upi_qr', { upi_id: form.upi_id.trim(), payee_name: form.store_name });
      if (asksEmail && (ownAddress ? mailerKeys.url : form.email_from.trim())) {
        await api.saveEmail({ provider: mailer, credentials: mailerKeys, from: ownAddress ? undefined : form.email_from.trim(), owner_email: form.email || null, reply_to: form.contact_email || null });
      }
      await api.finishSetup({
        store_name: form.store_name,
        contact_email: form.contact_email,
        contact_phone: form.contact_phone,
        whatsapp: form.on_whatsapp && form.contact_phone ? whatsappNumber(form.contact_phone) : '',
        address: form.address,
        state: form.state || null,
        gstin: form.registered ? form.gstin : '',
        gst_rate_percent: form.registered ? Number(form.gst_rate) : 0,
        delivery_cents: toPaise(form.delivery) ?? 0,
        free_above_cents: toPaise(form.free_above),
        cod: form.cod,
        returns_days: form.returns ? Number(form.returns_days) : null,
      });
    }
    router.replace('/admin/dashboard');
  };

  const run = async (work: () => Promise<unknown>) => {
    setError('');
    setBusy(true);
    try {
      await work();
    } catch (err) {
      setError(err instanceof TypeError ? 'Could not reach the store' : (err as Error).message);
    }
    setBusy(false);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      if (step === 'account') {
        const { setup_code, name, email, password, store_name } = form;
        setKey((await api.setUp({ setup_code: setup_code || undefined, name, email, password, store_name })).token);
        return carryOn();
      }
      if (last) return finish();
      setStep(steps[at + 1]);
    });
  };

  const noCode = step === 'account' && status?.needs_code && !status.has_code;
  return (
    <main className="mx-auto flex min-h-svh w-full max-w-xl flex-col justify-center gap-5 px-4 py-10">
      <p className="flex items-center gap-2 font-heading font-semibold">
        <Logo className="size-6" /> FreeCommerce
      </p>
      <Card className="block p-6 text-sm sm:p-8">
        {!step ? (
          error ? (
            <>
              <Notice tone="error">{error}</Notice>
              <Button type="button" variant="outline" onClick={look}>
                Try again
              </Button>
            </>
          ) : (
            <Loading />
          )
        ) : noCode ? (
          <>
            <h1 className="mb-4 text-xl font-semibold">{TITLES.account}</h1>
            <SetupCodeHelp server={status!.server} waiting onCheck={look} />
          </>
        ) : (
          <form onSubmit={submit}>
            <p className="mb-1 text-muted-foreground">
              Step {at + 1} of {steps.length}
            </p>
            <h1 ref={heading} tabIndex={-1} className="mb-6 text-xl font-semibold outline-none">
              {TITLES[step]}
            </h1>
            <div className="space-y-5">
              {step === 'account' && (
                <>
                  {status?.needs_code && (
                    <TextField
                      label="Setup code"
                      type="password"
                      autoComplete="off"
                      required
                      hint={status.server ? 'The variable SETUP_CODE of your server. On Railway you can restart the service instead, and then no code is needed.' : 'The SETUP_CODE you chose when you deployed the store.'}
                      {...field('setup_code')}
                    />
                  )}
                  <TextField label="Store name" required maxLength={80} autoComplete="organization" {...field('store_name')} />
                  <TextField label="Your name" required maxLength={100} autoComplete="name" {...field('name')} />
                  <TextField label="Email" type="email" required autoComplete="username" hint="You sign in with it." {...field('email')} />
                  <TextField label="Password" type="password" required minLength={10} autoComplete="new-password" hint="At least 10 characters." {...field('password')} />
                </>
              )}

              {step === 'store' && (
                <>
                  {at === 0 && <TextField label="Store name" required maxLength={80} {...field('store_name')} />}
                  <div className="grid gap-5 sm:grid-cols-2">
                    <TextField label="Email for customers" type="email" autoComplete="email" {...field('contact_email')} />
                    <TextField label="Phone number" type="tel" autoComplete="tel" pattern="\+?[\d \-]{6,20}" placeholder="98765 43210" {...field('contact_phone')} />
                  </div>
                  <Check label="Customers can also write to this number on WhatsApp" checked={form.on_whatsapp} onChange={(on_whatsapp) => set({ on_whatsapp })} />
                  <TextArea label="Business address" rows={3} maxLength={300} autoComplete="street-address" hint="On invoices and at the bottom of your store. Indian rules for online shops ask for it." {...field('address')} />
                  <SelectField label="State" value={form.state} onChange={(e) => set({ state: e.target.value })}>
                    <option value="">Choose a state</option>
                    {INDIAN_STATES.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </SelectField>
                </>
              )}

              {step === 'selling' && (
                <>
                  <Group title="Payment">
                    <TextField label="UPI ID (optional)" autoComplete="off" autoCapitalize="none" placeholder="mystore@okicici" hint="Customers pay you with a QR code, and you confirm each payment. You can connect Razorpay and others later." {...field('upi_id')} />
                    <Check label="Accept cash on delivery" checked={form.cod} onChange={(cod) => set({ cod })} />
                  </Group>
                  <Group title="Delivery">
                    <div className="grid gap-5 sm:grid-cols-2">
                      <TextField label="Delivery charge (₹)" type="number" min={0} step="0.01" inputMode="decimal" required hint="0 for free delivery." {...field('delivery')} />
                      <TextField label="Free above (₹, optional)" type="number" min={0} step="0.01" inputMode="decimal" placeholder="999" {...field('free_above')} />
                    </div>
                    <Check label="Accept returns" checked={form.returns} onChange={(returns) => set({ returns })} />
                    {form.returns && <TextField label="Days to return an order" type="number" min={1} max={365} required {...field('returns_days')} />}
                  </Group>
                  <Group title="GST">
                    <Check label="My business is registered for GST" checked={form.registered} onChange={(registered) => set({ registered })} />
                    {form.registered && (
                      <div className="grid gap-5 sm:grid-cols-2">
                        <TextField label="GSTIN" required maxLength={15} autoCapitalize="characters" value={form.gstin} onChange={(e) => set({ gstin: e.target.value.toUpperCase() })} />
                        <SelectField label="Usual GST rate" hint="Your prices include it. A product can have its own." value={form.gst_rate} onChange={(e) => set({ gst_rate: e.target.value })}>
                          {[...new Set(['0', '3', '5', '18', '40', form.gst_rate])].map((r) => (
                            <option key={r} value={r}>
                              {r}%
                            </option>
                          ))}
                        </SelectField>
                        <SelectField label="State" required value={form.state} onChange={(e) => set({ state: e.target.value })}>
                          <option value="">Choose a state</option>
                          {INDIAN_STATES.map((s) => (
                            <option key={s}>{s}</option>
                          ))}
                        </SelectField>
                      </div>
                    )}
                  </Group>
                </>
              )}

              {step === 'email' && (
                <>
                  <p>Order updates and sign-in codes go out through a service of your choice. You can leave this empty and do it later under Notifications.</p>
                  <MailerSelect
                    value={mailer}
                    cloudflare={false}
                    onChange={(chosen) => {
                      if (chosen !== 'cloudflare') setMailer(chosen);
                      setMailerKeys({});
                    }}
                  />
                  <MailerFields key={mailer} id={mailer} values={mailerKeys} onChange={setMailerKeys} required={!ownAddress && Boolean(form.email_from)} />
                  {!ownAddress && (
                    <TextField label="Send from" placeholder="My Store <orders@mystore.in>" hint="An address on the domain you verified." required={Object.values(mailerKeys).some(Boolean)} {...field('email_from')} />
                  )}
                </>
              )}
            </div>
            {error && <Notice tone="error">{error}</Notice>}
            <div className="mt-7 flex flex-wrap items-center gap-2">
              <Button type="submit" disabled={busy}>
                {busy ? 'Please wait' : step === 'account' ? 'Create my store' : last ? 'Open my dashboard' : 'Continue'}
              </Button>
              {step !== 'account' && steps[at - 1] && steps[at - 1] !== 'account' && (
                <Button type="button" variant="outline" disabled={busy} onClick={() => setStep(steps[at - 1])}>
                  Back
                </Button>
              )}
              {step !== 'account' && (
                <Button type="button" variant="ghost" className="ml-auto" disabled={busy} onClick={() => run(() => finish(true))}>
                  Do this later
                </Button>
              )}
            </div>
          </form>
        )}
      </Card>
    </main>
  );
}

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="space-y-4 border-t pt-5 first:border-t-0 first:pt-0">
    <h2 className="font-medium">{title}</h2>
    {children}
  </section>
);
