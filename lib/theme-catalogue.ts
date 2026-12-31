import { z } from 'zod';
import { ApiError, type Env } from '../src/types';
import { Theme } from '../src/lib/theme-file';
import { KINDS, type Kind } from '../src/lib/themes/parts';

// The theme store: a list of themes that is hosted for every FreeCommerce store. A store asks for it only
// when someone opens the theme store in the dashboard, and says nothing about itself. What it answers is
// checked like a theme that someone uploads: nothing in it can run code or load anything.

const ADDRESS = 'https://freecommerce.in/theme-store.json';
const MOST_BYTES = 8_000_000;
const REMEMBER_MS = 10 * 60_000;

export const TIERS = ['free', 'paid', 'pro'] as const;
export type Tier = (typeof TIERS)[number];
export type CatalogueTheme = {
  theme: z.infer<typeof Theme>;
  kind?: Kind;
  tier: Tier;
  /** In paise, for the ones that are bought. */
  price_cents: number;
  /** Where to buy it. */
  buy_url: string | null;
};

const Entry = z.object({
  theme: Theme,
  kind: z.enum(KINDS).optional().catch(undefined),
  tier: z.enum(TIERS),
  price_cents: z.number().int().min(0),
  buy_url: z.string().url().startsWith('http').nullable(),
});
const List = z.object({ version: z.literal(1), themes: z.array(z.unknown()).max(1000) });

const address = (env: Env) => env.THEME_STORE_URL || ADDRESS;
const ask = async (url: string, init?: RequestInit) => {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(8_000) });
  } catch {
    return null;
  }
};
const unreachable = () => new ApiError('theme_store_unreachable', 502, 'The theme store cannot be reached right now. Try again in a moment. Your own themes still work');

let saved: { at: number; from: string; themes: CatalogueTheme[] } | null = null;

export async function catalogue(env: Env): Promise<CatalogueTheme[]> {
  const from = address(env);
  const known = saved?.from === from ? saved : null;
  if (known && Date.now() - known.at < REMEMBER_MS) return known.themes;
  const res = await ask(from);
  const text = res?.ok && Number(res.headers.get('Content-Length') ?? 0) <= MOST_BYTES ? await res.text().catch(() => '') : '';
  let list;
  try {
    list = List.safeParse(text.length <= MOST_BYTES && JSON.parse(text)).data;
  } catch {}
  if (!list) {
    if (known) return known.themes;
    throw unreachable();
  }
  // One that this version does not understand, because it is newer, is left out.
  const themes = list.themes.flatMap((t) => Entry.safeParse(t).data ?? []);
  saved = { at: Date.now(), from, themes };
  return themes;
}

/** Whether this store may add a theme that is sold. The key comes with the purchase. */
export async function mayAdd(env: Env, id: string, key: string): Promise<boolean> {
  if (!key) return false;
  const res = await ask(`${address(env).replace(/\.json$/, '')}/${encodeURIComponent(id)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key }),
  });
  if (!res || res.status >= 500 || res.status === 429) throw unreachable();
  return res.ok;
}
