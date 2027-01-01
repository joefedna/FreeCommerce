import { z } from 'zod';
import type { Env } from '../src/types';
import list from './updates.json';

// What is new, newest first, in lib/updates.json. Every version carries the list up to itself, so what is
// only in the newest list is what a store is missing. It is not counted from Git, because the "Deploy to
// Cloudflare" button makes a copy with a history of its own.

const ADDRESS = 'https://freecommerce.in/updates.json';
const MOST_BYTES = 500_000;
const REMEMBER_MS = 60 * 60_000;

const Update = z.object({
  /** Never changes once it is published: stores compare by it. */
  id: z.string().min(1).max(60),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  title: z.string().min(1).max(120),
  text: z.string().max(600),
  /** Whether it closes a security hole. */
  security: z.boolean().optional(),
});
export type Update = z.infer<typeof Update>;
const List = z.object({ version: z.literal(1), updates: z.array(z.unknown()).max(2000) });

/** The updates that this version has. */
export const UPDATES: Update[] = list;

let saved: { at: number; from: string; updates: Update[] } | null = null;

/** The newest list. It says nothing about the store that asks. Null when it cannot be reached. */
async function newest(env: Env, again: boolean): Promise<typeof saved> {
  const from = env.UPDATES_URL || ADDRESS;
  const known = saved?.from === from ? saved : null;
  if (known && !again && Date.now() - known.at < REMEMBER_MS) return known;
  try {
    const res = await fetch(from, { signal: AbortSignal.timeout(6_000) });
    const text = res.ok ? await res.text() : '';
    if (text.length > MOST_BYTES) return null;
    const { updates } = List.parse(JSON.parse(text));
    return (saved = { at: Date.now(), from, updates: updates.flatMap((u) => Update.safeParse(u).data ?? []) });
  } catch {
    return null;
  }
}

export type UpdateStatus = {
  /** What this store does not have yet, newest first. Null when the newest list cannot be reached. */
  missing: Update[] | null;
  installed: Update[];
  checked_at: string | null;
  runs_on: 'cloudflare' | 'railway' | 'server';
};

export async function updateStatus(env: Env, again = false): Promise<UpdateStatus> {
  const found = await newest(env, again);
  const has = new Set(UPDATES.map((u) => u.id));
  return {
    missing: found && found.updates.filter((u) => !has.has(u.id)),
    installed: UPDATES,
    checked_at: found && new Date(found.at).toISOString(),
    // Only the container sets this header. On Railway it has another name: see docker/start.sh.
    runs_on: !env.CLIENT_IP_HEADER ? 'cloudflare' : env.CLIENT_IP_HEADER === 'X-Real-IP' ? 'railway' : 'server',
  };
}
