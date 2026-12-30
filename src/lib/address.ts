import type { Context } from 'hono';
import type { Database } from '../db';
import type { HonoEnv } from '../types';
import { changeLook } from './design';
import { getSettings } from './settings';

// Where the store is. Nobody has to type it: it follows from where the store runs and from where it is opened.

/** A domain of the store's own, and not one that comes with the hosting or belongs to this computer. */
function ownDomain(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const { protocol, hostname } = new URL(address);
  return protocol === 'https:' && !/(^|\.)(workers\.dev|localhost)$|^[\d.]+$|^\[/.test(hostname);
}

/** The address for links that leave the store, such as the sitemap. Without a slash at the end. */
export function storeAddress(c: Context<HonoEnv>, saved: string): string {
  const known = saved.replace(/\/+$/, '');
  // An API without pages cannot know where the storefront is, so there it stays a setting.
  if (!c.env.ASSETS) return known;
  if (c.env.PUBLIC_URL) return new URL(c.env.PUBLIC_URL).origin;
  // A store on its own domain still answers on workers.dev. Links go to the domain either way.
  return ownDomain(known) ? known : new URL(c.req.url).origin;
}

/** Remembers the domain that the dashboard was opened on, so that a new domain needs no setting. */
export async function noteAddress(c: Context<HonoEnv>, db: Database): Promise<void> {
  if (!c.env.ASSETS || c.env.PUBLIC_URL) return;
  const { origin } = new URL(c.req.url);
  if (!ownDomain(origin)) return;
  const { storefront } = await getSettings(db, c.env.STORE_NAME);
  if (storefront.url !== origin) await changeLook(db, (look) => ({ ...look, url: origin }));
}
