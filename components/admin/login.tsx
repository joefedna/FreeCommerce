'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, type SetupStatus } from '@/lib/admin/api';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { SetupCodeHelp } from './setup-code';
import { Loading, Notice, TextField } from './ui';

type LoginProps = {
  onSignIn: (getKey: () => Promise<string>) => Promise<void>;
  /** Opened from an invitation link, which has the code after the #. */
  joining: boolean;
};

type Mode = 'email' | 'key' | 'join' | 'reset' | 'forgot' | 'recover';

const TEXT: Record<Mode, { title: string; text: string; button: string }> = {
  email: { title: 'Sign in to your store', text: 'Use your email address and password.', button: 'Sign in' },
  key: { title: 'Sign in to your store', text: 'Use an admin key of the store.', button: 'Sign in' },
  join: { title: 'Join the store', text: 'Choose a password. You will sign in with it and your email address.', button: 'Join' },
  reset: { title: 'Choose a new password', text: 'You will be signed out everywhere else.', button: 'Save and sign in' },
  forgot: { title: 'Forgot your password?', text: 'Enter the email address that you sign in with, and we send a link to choose a new one.', button: 'Send link' },
  recover: {
    title: 'Choose a new password',
    text: 'If this is your store, use its setup code. If you work here, ask an admin for a new invitation instead.',
    button: 'Save and sign in',
  },
};

export function Login({ onSignIn, joining }: LoginProps) {
  const reset = useSearchParams().has('reset');
  const [mode, setMode] = useState<Mode>(joining ? (reset ? 'reset' : 'join') : 'email');
  const [status, setStatus] = useState<SetupStatus | null>(null);
  const [checking, setChecking] = useState(!joining);
  const [form, setForm] = useState({
    email: '',
    password: '',
    key: '',
    setup_code: '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  /** Where a link for a new password went, if someone there works here. */
  const [sentTo, setSentTo] = useState('');
  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value })),
  });

  const check = async () => {
    try {
      setStatus(await api.getSetup());
    } catch {
      // Signing in will show what is wrong.
    }
    setChecking(false);
  };
  useEffect(() => {
    if (checking) check();
  }, []);

  const change = (next: Mode) => {
    setMode(next);
    setSentTo('');
    setError('');
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    const { email, password, setup_code } = form;
    try {
      if (mode === 'forgot') {
        await api.forgot(email);
        setSentTo(email);
        return setLoading(false);
      }
      await onSignIn(async () => {
        if (mode === 'key') return form.key.trim();
        if (mode === 'join' || mode === 'reset') return (await api.join(location.hash.slice(1), password)).token;
        if (mode === 'recover') return (await api.recover({ setup_code, email, password })).token;
        return (await api.login(email, password)).token;
      });
    } catch (err) {
      setError(err instanceof TypeError ? 'Could not reach the store' : (err as Error).message);
      setLoading(false);
    }
  };

  const choosing = mode === 'join' || mode === 'reset' || mode === 'recover';
  const askCode = mode === 'recover';
  const blocked = askCode && status && !status.has_code;
  const { title, text, button } = TEXT[mode];

  return (
    <main className="flex min-h-svh items-center justify-center p-4">
      <Card className="block w-full max-w-sm p-6 text-sm sm:p-8">
        {checking ? (
          <Loading />
        ) : (
          <>
            <h1 className="mb-1.5 text-xl font-semibold">{title}</h1>
            {sentTo ? (
              <p role="status" className="text-muted-foreground">
                {`If ${sentTo} belongs to someone who works here, a link is on its way. It works for an hour. Look in the spam folder too.`}
              </p>
            ) : blocked ? (
              <SetupCodeHelp server={status.server} onCheck={check} />
            ) : (
              <>
                <p className="mb-5 text-muted-foreground">
                  {text}
                </p>
                <form onSubmit={submit} className="space-y-4">
                  {askCode && (
                    <TextField
                      label="Setup code"
                      type="password"
                      autoComplete="off"
                      required
                      hint={status?.server ? 'The variable SETUP_CODE of your server.' : 'The SETUP_CODE you chose when you deployed the store.'}
                      {...field('setup_code')}
                    />
                  )}
                  {mode !== 'key' && mode !== 'join' && mode !== 'reset' && (
                    <TextField label="Email" type="email" autoComplete="username" required {...field('email')} />
                  )}
                  {mode === 'key' ? (
                    <TextField label="Admin key" type="password" autoComplete="off" placeholder="sk_..." required {...field('key')} />
                  ) : mode === 'forgot' ? null : (
                    <TextField
                      label={mode === 'recover' || mode === 'reset' ? 'New password' : 'Password'}
                      type="password"
                      autoComplete={choosing ? 'new-password' : 'current-password'}
                      minLength={choosing ? 10 : undefined}
                      hint={choosing ? 'At least 10 characters.' : undefined}
                      required
                      {...field('password')}
                    />
                  )}
                  {error && <Notice tone="error">{error}</Notice>}
                  <Button type="submit" className="w-full" disabled={loading}>
                    {loading ? 'Please wait...' : button}
                  </Button>
                </form>
              </>
            )}
            {mode !== 'join' && mode !== 'reset' && (
              <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2">
                {mode === 'email' ? (
                  <>
                    {status?.account_url && (
                      <a className="font-medium underline-offset-4 hover:underline" href={status.account_url}>
                        Store owner sign in
                      </a>
                    )}
                    {(status?.reset_by_email || !status?.account_url) && (
                      <Button type="button" variant="link" className="h-auto p-0" onClick={() => change(status?.reset_by_email ? 'forgot' : 'recover')}>
                        Forgot password
                      </Button>
                    )}
                    <Button type="button" variant="link" className="h-auto p-0" onClick={() => change('key')}>
                      Use an admin key
                    </Button>
                  </>
                ) : (
                  <>
                    <Button type="button" variant="link" className="h-auto p-0" onClick={() => change('email')}>
                      Sign in with email
                    </Button>
                    {mode === 'forgot' && !status?.account_url && (
                      <Button type="button" variant="link" className="h-auto p-0" onClick={() => change('recover')}>
                        Use the setup code
                      </Button>
                    )}
                  </>
                )}
              </div>
            )}
          </>
        )}
      </Card>
    </main>
  );
}
