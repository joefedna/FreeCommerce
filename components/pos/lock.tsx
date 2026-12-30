'use client';

import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Delete } from 'lucide-react';
import { Loading, Notice } from '@/components/admin/ui';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { setKey } from '@/lib/admin/session';
import { pos } from '@/lib/pos/api';
import { device } from '@/lib/pos/device';

/** Who is at the till now? They tap their name and enter their PIN. */
export function LockScreen({ onSwitched, onSignOut }: { onSwitched: () => Promise<void>; onSignOut: () => void }) {
  const [who, setWho] = useState<{ id: string; name: string } | null>(null);
  const [pin, setPin] = useState('');
  const boot = useQuery({ queryKey: ['pos', 'open', device.till()], queryFn: () => pos.open(device.till()) });
  const enter = useMutation({
    mutationFn: async () => {
      setKey((await pos.switchTo(who!.id, pin)).token);
      await onSwitched();
    },
    onError: () => setPin(''),
  });
  const type = (digit: string) => {
    enter.reset();
    setPin((p) => (p + digit).slice(0, 6));
  };
  const back = () => {
    setWho(null);
    setPin('');
    enter.reset();
  };

  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-8 p-4">
      <div className="flex items-center gap-2.5 text-muted-foreground">
        <Logo className="size-6" />
        <span className="font-medium">{boot.data?.store_name}</span>
      </div>
      {who ? (
        <form
          className="w-full max-w-64 space-y-4 text-center"
          onSubmit={(e) => {
            e.preventDefault();
            enter.mutate();
          }}
        >
          <h1 className="text-xl font-semibold">{who.name}</h1>
          <input
            type="password"
            inputMode="none"
            autoComplete="off"
            aria-label="PIN"
            autoFocus
            value={pin}
            onChange={(e) => {
              enter.reset();
              setPin(e.target.value.replace(/\D/g, '').slice(0, 6));
            }}
            className="h-12 w-full rounded-md border border-input bg-transparent text-center text-2xl tracking-[0.4em] outline-none focus-visible:border-ring"
          />
          {enter.error && <Notice tone="error">{enter.error.message}</Notice>}
          <div className="grid grid-cols-3 gap-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
              <Button key={d} type="button" variant="outline" className="h-14 text-lg" onClick={() => type(d)}>
                {d}
              </Button>
            ))}
            <Button type="button" variant="ghost" className="h-14" onClick={back}>
              Back
            </Button>
            <Button type="button" variant="outline" className="h-14 text-lg" onClick={() => type('0')}>
              0
            </Button>
            <Button type="button" variant="ghost" className="h-14" aria-label="Delete the last digit" onClick={() => setPin((p) => p.slice(0, -1))}>
              <Delete className="size-5" />
            </Button>
          </div>
          <Button type="submit" className="h-12 w-full" disabled={pin.length < 4 || enter.isPending}>
            {enter.isPending ? 'Checking...' : 'Open'}
          </Button>
        </form>
      ) : (
        <div className="w-full max-w-sm space-y-4">
          <h1 className="text-center text-xl font-semibold">Who is at the till?</h1>
          {boot.isLoading && <Loading />}
          {boot.error && <Notice tone="error">{boot.error instanceof TypeError ? 'Could not reach the store' : boot.error.message}</Notice>}
          {boot.data && !boot.data.people.length && (
            <p className="text-center text-sm text-balance text-muted-foreground">Nobody has a PIN yet. Sign in with your password, then choose a PIN in the settings of the till.</p>
          )}
          <ul className="grid gap-2">
            {boot.data?.people.map((p) => (
              <li key={p.id}>
                <Button variant="outline" className="h-14 w-full text-base" onClick={() => setWho(p)}>
                  {p.name}
                </Button>
              </li>
            ))}
          </ul>
          <Button variant="link" className="w-full" onClick={onSignOut}>
            Sign in with a password
          </Button>
        </div>
      )}
    </main>
  );
}
