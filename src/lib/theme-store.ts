import { catalogue, mayAdd, type CatalogueTheme } from '../../lib/theme-catalogue';
import type { Database } from '../db';
import { ApiError, now, type Env } from '../types';
import { applyTheme, type Stock } from './apply-theme';
import { getSettings, readConfig, writeConfig, type Storefront } from './settings';
import { Theme } from './theme-file';
import { THEMES } from './themes';
import type { Kind } from './themes/parts';
import { listCategories } from '../routes/categories';
import { readDraft } from './design';

// The themes of a store: the ones that every store has, the ones it added from the theme store, and
// the ones that someone uploaded. A theme from the theme store is a copy, so it works without it.

const MOST = 100;
type Source = 'store' | 'upload';
type Row = { id: string; data: string; css_hash: string | null; updated_at: string; source: Source; kind: Kind | null };
export type StoreTheme = Theme & { source: Source | 'included'; kind?: Kind };

const hashOf = async (css: string) => {
  const sum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(css));
  return [...new Uint8Array(sum)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
};
const read = (row: Row): Theme => {
  const { css, ...theme } = Theme.parse({ ...JSON.parse(row.data), css: '' });
  return { ...theme, ...(row.css_hash && { css_hash: row.css_hash }) };
};

const known = (row: Row): StoreTheme => ({ ...read(row), source: row.source, ...(row.kind && { kind: row.kind }) });

export async function listThemes(db: Database, env: Env): Promise<StoreTheme[]> {
  await keepWorn(db, env);
  const rows = await db.query<Row>(`SELECT * FROM themes ORDER BY updated_at DESC`);
  const taken = new Set(rows.map((r) => r.id));
  return [...rows.map(known), ...THEMES.filter((t) => !taken.has(t.id)).map((t) => ({ ...t, source: 'included' as const }))];
}

/** One that the store has, or one of the theme store to look at. */
async function getTheme(db: Database, env: Env, id: string): Promise<Theme | null> {
  // The store's own comes first: a later release may bring a theme with the same id.
  const [row] = await db.query<Row>(`SELECT * FROM themes WHERE id = ?`, [id]);
  if (row) return read(row);
  const included = THEMES.find((t) => t.id === id);
  if (included) return included;
  // Without its styles, which only a theme that was added has.
  const { css, ...theme } = (await catalogue(env).catch(() => [])).find((t) => t.theme.id === id)?.theme ?? {};
  return 'id' in theme ? (theme as Theme) : null;
}

const WORN = 'themes.worn_kept';
/** Stores used to have every theme from the start. One that wears a theme of the theme store gets its copy, once. */
async function keepWorn(db: Database, env: Env): Promise<void> {
  if (await readConfig(db, WORN)) return;
  const [settings, draft, rows] = await Promise.all([getSettings(db), readDraft(db), db.query<{ id: string }>(`SELECT id FROM themes`)]);
  const has = new Set([...THEMES, ...rows].map((t) => t.id));
  const worn = new Set([settings.storefront.theme_id, draft?.storefront.theme_id].filter((id): id is string => Boolean(id) && !has.has(id!)));
  if (worn.size) {
    const list = await catalogue(env).catch(() => null);
    if (!list) return;
    for (const { theme, kind } of list) if (worn.has(theme.id)) await putTheme(db, theme, 'store', kind);
  }
  await writeConfig(db, WORN, '1');
}

export type Listing = Pick<Theme, 'id' | 'name' | 'description' | 'palettes'> & Pick<CatalogueTheme, 'kind' | 'tier' | 'price_cents' | 'buy_url'> & { pages: { slug: string; title: string }[]; added: boolean };

/** What the theme store has, without the themes themselves. */
export async function browse(db: Database, env: Env): Promise<Listing[]> {
  const [list, rows] = await Promise.all([catalogue(env), db.query<{ id: string }>(`SELECT id FROM themes WHERE source = 'store'`)]);
  const has = new Set(rows.map((r) => r.id));
  return list.map(({ theme: { id, name, description, palettes, pages }, ...offer }) => ({ id, name, description, palettes, pages: pages.map(({ slug, title }) => ({ slug, title })), ...offer, added: has.has(id) }));
}

export async function addTheme(db: Database, env: Env, id: string, key: string): Promise<StoreTheme> {
  const found = (await catalogue(env)).find((t) => t.theme.id === id);
  if (!found) throw ApiError.notFound('The theme store has no such theme');
  const [row] = await db.query<Row>(`SELECT * FROM themes WHERE id = ?`, [id]);
  if (row?.source === 'upload' || THEMES.some((t) => t.id === id)) throw new ApiError('conflict', 409, `This store already has a theme of its own with the id "${id}". Delete that one first`);
  // Whoever has it already may put in the newest release.
  if (found.tier !== 'free' && !row && !(await mayAdd(env, id, key))) {
    throw new ApiError('theme_not_bought', 402, key ? 'This key does not belong to this theme. Check it, or buy the theme' : 'This theme has to be bought first');
  }
  const theme = await putTheme(db, found.theme, 'store', found.kind);
  return { ...theme, source: 'store', ...(found.kind && { kind: found.kind }) };
}

/** Adds an uploaded theme, or puts a new release in the place of the old one. Stores that wear it keep their look until it is put on again. */
export async function saveTheme(db: Database, file: ReturnType<typeof Theme.parse>): Promise<Theme> {
  if (THEMES.some((t) => t.id === file.id)) throw ApiError.invalidRequest(`"${file.id}" is the id of a theme that comes with every store. Choose another id`, { field: 'id' });
  return putTheme(db, file, 'upload');
}

async function putTheme(db: Database, file: ReturnType<typeof Theme.parse>, source: Source, kind?: Kind): Promise<Theme> {
  const [{ count }] = await db.query<{ count: number }>(`SELECT COUNT(*) AS count FROM themes WHERE id <> ?`, [file.id]);
  if (count >= MOST) throw ApiError.invalidRequest(`A store can have ${MOST} themes. Delete one first`);
  const { css, ...theme } = file;
  const hash = css ? await hashOf(css) : null;
  if (hash) await db.run(`INSERT OR IGNORE INTO theme_styles (hash, css) VALUES (?, ?)`, [hash, css]);
  await db.run(
    `INSERT INTO themes (id, data, css_hash, updated_at, source, kind) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET data = excluded.data, css_hash = excluded.css_hash, updated_at = excluded.updated_at, source = excluded.source, kind = excluded.kind`,
    [theme.id, JSON.stringify(theme), hash, now(), source, kind ?? null]
  );
  await sweep(db);
  return { ...theme, ...(hash && { css_hash: hash }) };
}

export async function deleteTheme(db: Database, id: string): Promise<void> {
  const { changes } = await db.run(`DELETE FROM themes WHERE id = ?`, [id]);
  if (!changes) throw ApiError.notFound('Theme not found');
  await sweep(db);
}

/** Styles stay as long as a theme or the look of the store needs them. */
async function sweep(db: Database): Promise<void> {
  const [settings, draft] = await Promise.all([getSettings(db), readDraft(db)]);
  await db.run(`DELETE FROM theme_styles WHERE hash NOT IN (?, ?) AND hash NOT IN (SELECT css_hash FROM themes WHERE css_hash IS NOT NULL)`, [
    settings.storefront.theme_css,
    draft?.storefront.theme_css ?? '',
  ]);
}

export async function stylesOf(db: Database, hash: string): Promise<string | null> {
  const [row] = await db.query<{ css: string }>(`SELECT css FROM theme_styles WHERE hash = ?`, [hash]);
  return row?.css ?? null;
}

/** The photos and collections of the store, for the empty places of a theme or a ready-made section. */
export async function stockOf(db: Database, look: Storefront): Promise<Stock> {
  const [collections, pages, rows] = await Promise.all([
    listCategories(db),
    db.query<{ slug: string }>(`SELECT slug FROM pages`),
    db.query<{ images: string | null }>(`SELECT images FROM products WHERE status = 'active' AND archived = 0 AND images IS NOT NULL ORDER BY created_at DESC LIMIT 24`),
  ]);
  const stories = look.home_sections.flatMap((s) => ('image_url' in s ? [s.image_url] : []));
  const first = [look.hero_image_url, ...look.hero_slides.map((s) => s.image_url), ...stories];
  const products = rows.flatMap((r) => (JSON.parse(r.images || '[]') as string[]).slice(0, 1));
  return {
    collections: (collections as { id: string; product_count: number }[]).map(({ id, product_count }) => ({ id, product_count })),
    photos: [...new Set([...first, ...products].filter(Boolean))].slice(0, 24),
    pages: pages.map((p) => p.slug),
  };
}

/** How a store would look in a theme, without changing anything. */
export async function wearing(db: Database, env: Env, look: Storefront, id: string, palette?: string): Promise<Storefront> {
  const theme = await getTheme(db, env, id);
  if (!theme) return look;
  const before = look.theme_id ? await getTheme(db, env, look.theme_id) : null;
  return applyTheme(look, theme, await stockOf(db, look), { palette: theme.palettes.find((p) => p.id === palette), before });
}
