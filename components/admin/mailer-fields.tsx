'use client';

import type { ReactNode } from 'react';
import type { EmailSetup } from '@/lib/admin/api';
import { GMAIL_SCRIPT, MAILER_IDS, MAILERS, mailerInfo, type Credentials, type MailerId } from '@/src/lib/mailers';
import { CopyButton, More, SelectField, TextField } from './ui';

const LINK = 'underline underline-offset-4';

/** The choice of who sends the store's email. */
export const MailerSelect = ({ value, onChange, cloudflare, hosted }: {
  value: 'cloudflare' | MailerId;
  onChange: (value: 'cloudflare' | MailerId) => void;
  cloudflare: boolean;
  hosted?: EmailSetup['hosted'];
}) => (
  <SelectField label="Send with" value={value} onChange={(e) => onChange(e.target.value as typeof value)}>
    {hosted ? (
      <option value="cloudflare" disabled={!hosted.included}>
        {hosted.included ? hosted.name : `${hosted.name} (${hosted.plan})`}
      </option>
    ) : (
      (cloudflare || value === 'cloudflare') && <option value="cloudflare">Cloudflare</option>
    )}
    {MAILER_IDS.map((id) => (
      <option key={id} value={id}>
        {MAILERS[id].name}
      </option>
    ))}
  </SelectField>
);

/** A small script in the owner's Google account, because Gmail has no key to copy. */
const GmailSteps = ({ link }: { link: ReactNode }) => (
  <div className="space-y-3">
    <p className="text-muted-foreground">
      Sends from your own Gmail, up to 100 emails a day. It takes about five minutes, once, on a computer.
    </p>
    <ol className="list-decimal space-y-2 pl-5 text-muted-foreground">
      <li>
        <span className="flex flex-wrap items-center gap-2">
          Copy the script. <CopyButton text={GMAIL_SCRIPT} />
        </span>
        <More title="Show it">
          <pre className="max-h-56 overflow-auto rounded-md border p-3 text-xs whitespace-pre-wrap">{GMAIL_SCRIPT}</pre>
        </More>
      </li>
      <li>Open {link} and sign in with the Gmail to send from. Delete what is in the editor, paste the script, and save it.</li>
      <li>Choose Deploy, then New deployment. Press the gear next to Select type and choose Web app.</li>
      <li>Set Execute as to Me, and Who has access to Anyone. Press Deploy.</li>
      <li>Press Authorize access and choose your account. If Google says that it has not verified the app, choose Advanced and go on: the app is the script you just pasted. It can send email as you, and cannot read any.</li>
      <li>Copy the Web app address and paste it here. Save, then send yourself a test.</li>
    </ol>
  </div>
);

/** What one of them needs. Keys that were saved are not shown, and stay when their field is left empty. */
export function MailerFields({ id, saved, values, onChange, required = true }: {
  id: MailerId;
  saved?: EmailSetup['credentials'][MailerId];
  values: Credentials;
  onChange: (values: Credentials) => void;
  required?: boolean;
}) {
  const { name, domains, keys, keysAt, note, fields } = mailerInfo(id);
  const link = (href: string, text: string) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className={LINK}>
      {text}
    </a>
  );
  return (
    <>
      {id === 'gmail' ? (
        <GmailSteps link={link(keys, keysAt)} />
      ) : (
        <p className="text-muted-foreground">
          Verify your domain at {link(domains, name)}, then get your key under {link(keys, keysAt)}.{note && ` ${note}`}
        </p>
      )}
      {fields.map(({ key, label, hint, placeholder, secret, optional, options, pattern }) => {
        const field = {
          label,
          hint,
          value: values[key] ?? (secret ? '' : (saved?.[key] ?? '')),
          onChange: (e: { target: { value: string } }) => onChange({ ...values, [key]: e.target.value }),
        };
        if (options) {
          return (
            <SelectField key={key} {...field}>
              {options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </SelectField>
          );
        }
        const kept = secret && saved?.[key];
        return (
          <TextField
            key={key}
            {...field}
            type={secret ? 'password' : 'text'}
            autoComplete="off"
            spellCheck={false}
            pattern={pattern}
            required={required && !optional && !kept}
            placeholder={kept ? `Saved: ${kept}` : placeholder}
          />
        );
      })}
    </>
  );
}
