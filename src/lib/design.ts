import { generateSecret } from '../middleware/auth';
import type { Database } from '../db';
import { ApiError, now } from '../types';
import { markdownBlocks } from './markdown';
import { PageDesign } from './sections';
import { Storefront, getSettings, readConfig, saveSettings, writeConfig } from './settings';

// The look of the store that someone is still working on. Only a page that knows the token
// shows it. Publishing copies it to the settings.

const KEY = 'store.design';
type Draft = { storefront: Storefront; token: string };

export async function readDraft(db: Database): Promise<Draft | null> {
  const saved = await readConfig(db, KEY);
  if (!saved) return null;
  const { storefront, token } = JSON.parse(saved);
  return { storefront: Storefront.parse(storefront), token };
}

export async function saveDraft(db: Database, storefront: Storefront): Promise<Draft> {
  const draft = { storefront, token: (await readDraft(db))?.token ?? generateSecret() };
  await writeConfig(db, KEY, JSON.stringify(draft));
  return draft;
}

/** What is being worked on, or the published look when nobody has started. */
export async function getDesign(db: Database, storeName?: string) {
  const { storefront: live } = await getSettings(db, storeName);
  const draft = (await readDraft(db)) ?? (await saveDraft(db, live));
  // Where the store is does not wait for someone to publish.
  return { ...draft, storefront: { ...draft.storefront, url: live.url }, live };
}

/** Pages that show a preview send its token along when they read the store. */
export const PREVIEW_HEADER = 'X-Store-Preview';

/** Whether a token opens previews of this store. */
export const isPreview = async (db: Database, token: string) => (await previewOf(db, token)) !== null;

export async function publishDraft(db: Database, storeName?: string) {
  const [settings, draft] = await Promise.all([getSettings(db, storeName), readDraft(db)]);
  if (draft) await saveSettings(db, { ...settings, storefront: { ...draft.storefront, url: settings.storefront.url } });
  return getDesign(db, storeName);
}

/** Changes what shoppers see, and the same thing in the look that someone is still working on. */
export async function changeLook(db: Database, change: (look: Storefront) => Storefront): Promise<void> {
  const [settings, draft] = await Promise.all([getSettings(db), readDraft(db)]);
  await saveSettings(db, { ...settings, storefront: change(settings.storefront) });
  if (draft) await saveDraft(db, change(draft.storefront));
}

export async function previewOf(db: Database, token: string): Promise<Storefront | null> {
  const draft = await readDraft(db);
  return draft && draft.token === token ? draft.storefront : null;
}

// Pages other than the home page keep their draft next to them.

type PageRow = { slug: string; title: string; body: string; design: string | null; draft: string | null; published: number };

const findPage = async (db: Database, slug: string) => {
  const [page] = await db.query<PageRow>(`SELECT * FROM pages WHERE slug = ?`, [slug]);
  if (!page) throw ApiError.notFound('Page not found');
  return page;
};
const parse = (saved: string | null) => (saved ? PageDesign.parse(JSON.parse(saved)) : null);

/** The text of a page that was not designed yet is where its design starts. */
const fromText = (body: string): PageDesign => {
  const blocks = markdownBlocks(body);
  const rows = Array.from({ length: Math.min(30, Math.ceil(blocks.length / 20)) }, (_, i) => blocks.slice(i * 20, i * 20 + 20));
  return PageDesign.parse({ sections: rows.map((blocks) => ({ type: 'free', columns: [{ blocks }] })) });
};

export async function getPageDesign(db: Database, slug: string, storeName?: string) {
  const [page, { token }] = await Promise.all([findPage(db, slug), getDesign(db, storeName)]);
  const live = page.published ? parse(page.design) : null;
  return { slug: page.slug, title: page.title, design: parse(page.draft) ?? live ?? fromText(page.body), live, token };
}

export async function savePageDraft(db: Database, slug: string, design: PageDesign) {
  const { changes } = await db.run(`UPDATE pages SET draft = ? WHERE slug = ?`, [JSON.stringify(design), slug]);
  if (!changes) throw ApiError.notFound('Page not found');
  return { design };
}

export async function publishPage(db: Database, slug: string, storeName?: string) {
  const { design } = await getPageDesign(db, slug, storeName);
  await db.run(`UPDATE pages SET design = ?, published = 1, updated_at = ? WHERE slug = ?`, [JSON.stringify(design), now(), slug]);
  return getPageDesign(db, slug, storeName);
}

/** A page as shoppers see it, or as it will be for someone with the token of a preview. */
export async function openPage(db: Database, slug: string, token?: string) {
  const [page, preview] = await Promise.all([findPage(db, slug), token ? previewOf(db, token) : null]);
  if (!page.published && !preview) throw ApiError.notFound('Page not found');
  const { draft, design, published, ...rest } = page;
  return { ...rest, design: preview ? (parse(draft) ?? parse(design) ?? fromText(page.body)) : parse(design) };
}
