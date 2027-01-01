'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import { SubmitButton } from '@/components/submit-button';
import { Button } from '@/components/ui/button';
import { api, type ThemeListing } from '@/lib/admin/api';
import { money } from '@/lib/format';
import { Notice, TextField } from './ui';

/** Whether a theme can be added without a key. */
export function useThemeAccess(): (theme: ThemeListing) => boolean {
  return (theme) => theme.added || theme.tier === 'free';
}

/** What the card of a theme that is sold says about its price. */
export function useThemePrice(): (theme: ThemeListing) => string {
  return (theme) => money(theme.price_cents);
}

/** For someone who comes back from paying, which happens on another page here. */
export function BoughtNotice(_: { theme: ThemeListing }) {
  return null;
}

/** Where to buy a theme, and the key that comes with it. */
export function BuyTheme({ theme, onAdded }: { theme: ThemeListing; onAdded: () => void }) {
  const [key, setKey] = useState('');
  const add = useMutation({ mutationFn: () => api.addTheme(theme.id, key.trim()), onSuccess: onAdded });
  return (
    <div className="space-y-6 text-sm">
      <div className="space-y-4">
        <p className="text-2xl font-medium tabular-nums">{money(theme.price_cents)}</p>
        <p>Paid once. You get a key that works in every store of yours.</p>
        {theme.buy_url && (
          <Button asChild className="w-full">
            <a href={theme.buy_url} target="_blank" rel="noreferrer">
              Buy {theme.name} <ExternalLink />
            </a>
          </Button>
        )}
      </div>
      <form
        className="space-y-4 border-t pt-6"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate();
        }}
      >
        <TextField label="Theme key" required maxLength={100} autoComplete="off" placeholder="fct_..." value={key} onChange={(e) => setKey(e.target.value)} />
        {add.error && <Notice tone="error">{add.error.message}</Notice>}
        <SubmitButton busy={add.isPending} variant="outline" className="w-full">
          Add with key
        </SubmitButton>
      </form>
    </div>
  );
}
