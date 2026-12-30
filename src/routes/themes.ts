import { createRoute, z } from '@hono/zod-openapi';
import { getDb } from '../db';
import { adminOnly, authMiddleware } from '../middleware/auth';
import { createRouter, jsonBody, jsonOk, secured } from '../lib/router';
import { MOST_THEME, Theme } from '../lib/theme-file';
import { deleteTheme, listThemes, saveTheme, stylesOf } from '../lib/theme-store';
import { ApiError } from '../types';

const themes = createRouter();
themes.use('*', authMiddleware, adminOnly);
const meta = { tags: ['Themes'], security: secured };
const byId = { params: z.object({ id: z.string().max(60).openapi({ param: { name: 'id', in: 'path' } }) }) };

themes.openapi(
  createRoute({ ...meta, method: 'get', path: '/', summary: 'List the themes to choose from', description: '`own` marks the ones that were uploaded to this store.', responses: jsonOk('Themes') }),
  async (c) => c.json({ items: await listThemes(getDb(c.var.db)) }, 200)
);

themes.use('/', async (c, next) => {
  if (c.req.method === 'POST' && Number(c.req.header('Content-Length') ?? 0) > MOST_THEME) throw ApiError.invalidRequest(`A theme can have up to ${MOST_THEME / 1000} KB`);
  await next();
});
themes.openapi(
  createRoute({
    ...meta,
    method: 'post',
    path: '/',
    summary: 'Upload a theme',
    description: 'A theme with the same id gets replaced. The format is described in docs/themes.md. Nothing in a theme can run code.',
    request: { body: jsonBody(Theme) },
    responses: jsonOk('The theme'),
  }),
  async (c) => c.json(await saveTheme(getDb(c.var.db), c.req.valid('json')), 200)
);

themes.openapi(
  createRoute({ ...meta, method: 'delete', path: '/{id}', summary: 'Delete an uploaded theme', description: 'A store that wears it keeps its look.', request: byId, responses: jsonOk('Deleted') }),
  async (c) => {
    await deleteTheme(getDb(c.var.db), c.req.valid('param').id);
    return c.json({ deleted: true }, 200);
  }
);

/** The styles that came with a theme, for the browsers of shoppers. The name is a hash, so it never changes. */
const themeStyles = createRouter();
themeStyles.get('/:name', async (c) => {
  const hash = c.req.param('name').match(/^([0-9a-f]{32})\.css$/)?.[1];
  const css = hash ? await stylesOf(getDb(c.var.db), hash) : null;
  if (css === null) return c.text('Not found', 404);
  return c.body(css, 200, { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
});

export { themes, themeStyles };
