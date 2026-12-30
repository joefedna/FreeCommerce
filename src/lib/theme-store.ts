import type { Database } from '../db';
import { ApiError, now } from '../types';
import { applyTheme, type Stock } from './apply-theme';
import { getSettings, type Storefront } from './settings';
import { Theme } from './theme-file';
import { THEMES } from './themes';
import type { Kind } from './themes/parts';
import { listCategories } from '../routes/categories';
import { readDraft } from './design';

// The themes a store can choose from: the ones of this project, and the ones that someone uploaded.

const MOST = 50;
type Row = { id: string; data: string; css_hash: string | null; updated_at: string };

const hashOf = async (css: string) => {
  const sum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(css));
  return [...new Uint8Array(sum)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
};
const read = (row: Row): Theme => {
  const { css, ...theme } = Theme.parse({ ...JSON.parse(row.data), css: '' });
  return { ...theme, ...(row.css_hash && { css_hash: row.css_hash }) };
};

export async function listThemes(db: Database): Promise<(Theme & { own: boolean; kind?: Kind })[]> {
  const rows = await db.query<Row>(`SELECT * FROM themes ORDER BY updated_at DESC`);
  const taken = new Set(rows.map((r) => r.id));
  return [...rows.map((r) => ({ ...read(r), own: true })), ...THEMES.filter((t) => !taken.has(t.id)).map((t) => ({ ...t, own: false }))];
}

export async function getTheme(db: Database, id: string): Promise<Theme | null> {
  // The store's own comes first: a later release may bring a theme with the same id.
  const [row] = await db.query<Row>(`SELECT * FROM themes WHERE id = ?`, [id]);
  return row ? read(row) : (THEMES.find((t) => t.id === id) ?? null);
}

/** Adds an uploaded theme, or puts a new release in the place of the old one. Stores that wear it keep their look until it is put on again. */
export async function saveTheme(db: Database, file: ReturnType<typeof Theme.parse>): Promise<Theme> {
  if (THEMES.some((t) => t.id === file.id)) throw ApiError.invalidRequest(`"${file.id}" is the id of a theme that comes with every store. Choose another id`, { field: 'id' });
  const [{ count }] = await db.query<{ count: number }>(`SELECT COUNT(*) AS count FROM themes WHERE id <> ?`, [file.id]);
  if (count >= MOST) throw ApiError.invalidRequest(`A store can have ${MOST} themes of its own. Delete one first`);
  const { css, ...theme } = file;
  const hash = css ? await hashOf(css) : null;
  if (hash) await db.run(`INSERT OR IGNORE INTO theme_styles (hash, css) VALUES (?, ?)`, [hash, css]);
  await db.run(
    `INSERT INTO themes (id, data, css_hash, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET data = excluded.data, css_hash = excluded.css_hash, updated_at = excluded.updated_at`,
    [theme.id, JSON.stringify(theme), hash, now()]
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
export async function wearing(db: Database, look: Storefront, id: string, palette?: string): Promise<Storefront> {
  const theme = await getTheme(db, id);
  if (!theme) return look;
  const before = look.theme_id ? await getTheme(db, look.theme_id) : null;
  return applyTheme(look, theme, await stockOf(db, look), { palette: theme.palettes.find((p) => p.id === palette), before });
}
