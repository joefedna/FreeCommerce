'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Mail } from 'lucide-react';
import { Link } from '@/components/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { api, type EmailSetup } from '@/lib/admin/api';
import { EMAIL_IDS, EMAILS, type EmailId } from '@/src/lib/emails';
import { mailerInfo, type Credentials } from '@/src/lib/mailers';
import { ask } from './ask';
import { Upgrade, WhatsAppForm } from './connections';
import { MailerFields, MailerSelect } from './mailer-fields';
import { Loading, Notice, PageHeader, Section, TextField, Views } from './ui';

const TABS = { '': 'Emails', service: 'Email service', whatsapp: 'WhatsApp' };
const SERVICE = '/admin/notifications?show=service';

/** What the store sends, to whom, and through which service. */
export function Notifications() {
  const router = useRouter();
  const asked = useSearchParams().get('show') ?? '';
  const show = asked in TABS ? asked : '';
  const { data, error } = useQuery({ queryKey: ['email'], queryFn: () => api.getEmail() });
  if (error) return <Notice tone="error">{error.message}</Notice>;
  if (!data) return <Loading />;
  return (
    <div className="space-y-5">
      <PageHeader title="Notifications" />
      <Views label="Notifications" value={show} onChange={(next) => router.replace(`/admin/notifications${next && `?show=${next}`}`)} options={TABS} />
      {show === 'service' ? <EmailForm key={String(data.configured)} initial={data} /> : show === 'whatsapp' ? <WhatsAppForm /> : <Emails setup={data} />}
    </div>
  );
}

const GROUPS = [
  { to: 'team', title: 'To your team' },
  { to: 'customers', title: 'To customers, about their account' },
  { to: 'orders', title: 'To customers, about orders' },
  { to: 'owner', title: 'To you' },
] as const;

/** What stops working when one of these is off. */
const WITHOUT: Partial<Record<EmailId, { title: string; text: string }>> = {
  team_invite: { title: 'Stop emailing invitations?', text: 'You copy the link on the Staff page and send it yourself.' },
  team_reset: { title: 'Stop emailing password resets?', text: 'Staff who forget their password need a link from an admin.' },
  customer_code: { title: 'Stop emailing sign-in codes?', text: 'Customers can then only open their account with a link that you send them from their page in the dashboard.' },
};

function Emails({ setup }: { setup: EmailSetup }) {
  const queryClient = useQueryClient();
  const { hosted, basic_only, emails, owner_email } = setup;
  const change = useMutation({
    mutationFn: ({ id, on }: { id: EmailId; on: boolean }) => api.switchEmail(id, on),
    // The switch moves at once, and back if it could not be saved.
    onMutate: ({ id, on }) => {
      queryClient.setQueryData<EmailSetup>(['email'], (old) => old && { ...old, emails: { ...old.emails, [id]: on } });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['email'] });
      queryClient.invalidateQueries({ queryKey: ['settings'] });
    },
  });
  const none = EMAIL_IDS.every((id) => emails[id] === null);

  return (
    <div className="space-y-5">
      {basic_only && hosted ? (
        <Upgrade {...hosted}>
          {`${hosted.name} sends the emails that people need to get into their account, on every plan. The others are part of ${hosted.plan}, or come with your own email service, which you can connect for free.`}
        </Upgrade>
      ) : (
        none && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted/60 p-4 text-sm">
            <p className="min-w-0 flex-1 basis-60">Your store sends no email yet. Everything here stays off until you connect an email service.</p>
            <Button asChild>
              <Link href={SERVICE}>
                <Mail /> Set up email
              </Link>
            </Button>
          </div>
        )
      )}
      {change.error && <Notice tone="error">{change.error.message}</Notice>}
      {GROUPS.map(({ to, title }) => (
        <Section
          key={to}
          title={title}
          text={
            to !== 'owner' ? undefined : owner_email ? (
              `Goes to ${owner_email}.`
            ) : (
              <>
                Add your address under{' '}
                <Link href={SERVICE} className="underline underline-offset-4">
                  Email service
                </Link>{' '}
                to get these.
              </>
            )
          }
        >
          <ul className="-my-3 divide-y">
            {EMAIL_IDS.filter((id) => EMAILS[id].to === to).map((id) => {
              const state = emails[id];
              return (
                <li key={id}>
                  <label className={`flex items-center gap-4 py-3 ${state === null ? '' : 'cursor-pointer'}`}>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2 font-medium">
                        {EMAILS[id].name}
                        {state === null && basic_only && hosted && <Badge variant="outline">{hosted.plan}</Badge>}
                      </span>
                      <span id={`about-${id}`} className="block text-muted-foreground">
                        {EMAILS[id].text}
                      </span>
                    </span>
                    <Switch
                      aria-label={EMAILS[id].name}
                      aria-describedby={`about-${id}`}
                      checked={state === true}
                      disabled={state === null}
                      onCheckedChange={async (on) => {
                        const warning = WITHOUT[id];
                        if (!on && warning && !(await ask({ ...warning, action: 'Turn off' }))) return;
                        change.mutate({ id, on });
                      }}
                    />
                  </label>
                </li>
              );
            })}
          </ul>
        </Section>
      ))}
    </div>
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
    <Section title="Email service">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          test.reset();
          save.mutate();
        }}
      >
        <p className="text-muted-foreground">
          {initial.basic_only
            ? 'Connect your own service to send order updates and the other emails too. It then sends every email of your store.'
            : 'Sends every email of your store. Without it, you can send a sign-in link from the page of a customer.'}
        </p>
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
          <Upgrade {...hosted}>{`With ${hosted.plan}, ${hosted.name} sends all your email and there is nothing to set up. Your own email service is free on every plan.`}</Upgrade>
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
            label="Your address, for news of orders (optional)"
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
                if (await ask({ title: 'Stop sending email?', text: hosted ? 'Customers get no order updates.' : 'Customers get no order updates, and need a sign-in link from you to open their account. Staff who forget their password need a link from you too.', action: 'Turn off', danger: true })) remove.mutate();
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
