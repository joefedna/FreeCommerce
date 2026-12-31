import { createRoute, z } from '@hono/zod-openapi';
import { getDb } from '../db';
import { storeAddress } from '../lib/address';
import { workingMenus } from '../lib/menus';
import { authMiddleware, adminOnly } from '../middleware/auth';
import { getEmailConfig } from '../lib/email';
import { createRouter, jsonBody, jsonOk, pathParam, secured } from '../lib/router';
import { getPageDesign, openPage, previewOf, publishPage, savePageDraft } from '../lib/design';
import { PageDesign } from '../lib/sections';
import { wearing } from '../lib/theme-store';
import { getSettings } from '../lib/settings';
import { slugify } from '../lib/text';
import { ApiError, isLocal, now } from '../types';
import { listCategories } from './categories';

/** Everything a storefront needs to draw its header and footer, in one request. */
const store = createRouter();
store.use('*', authMiddleware);

store.openapi(
  createRoute({
    method: 'get',
    path: '/',
    tags: ['Store'],
    summary: 'Get public store details',
    security: secured,
    request: {
      query: z.object({
        preview: z.string().max(200).optional().openapi({ param: { name: 'preview', in: 'query' }, description: 'The token of a look that is not published' }),
        theme: z.string().max(60).optional().openapi({ param: { name: 'theme', in: 'query' }, description: 'With `preview`: how the store would look in this theme' }),
        palette: z.string().max(60).optional().openapi({ param: { name: 'palette', in: 'query' } }),
      }),
    },
    responses: jsonOk('Name, categories, pages and what the store offers'),
  }),
  async (c) => {
    const db = getDb(c.var.db);
    const { preview, theme, palette } = c.req.valid('query');
    const [settings, categories, pages, email, draft] = await Promise.all([
      getSettings(db, c.env.STORE_NAME),
      listCategories(db),
      db.query<{ slug: string; title: string; in_footer: number }>(`SELECT slug, title, in_footer FROM pages WHERE published = 1 ORDER BY title`),
      getEmailConfig(db, 'customer_code'),
      preview ? previewOf(db, preview) : null,
    ]);
    // Only promise free shipping when it holds for the whole country.
    const free = settings.shipping_rates
      .filter((r) => !r.states.length && !r.pins.length)
      .map((r) => (r.amount_cents === 0 && !r.step_cents ? 0 : r.free_above_cents))
      .filter((v): v is number => v !== null);
    const { blocked_pins, ...cod } = settings.cod;
    const offers = await db.query(
      `SELECT title, min_purchase_cents FROM discounts WHERE automatic = 1 AND status = 'active'
         AND (starts_at IS NULL OR starts_at <= ?) AND (expires_at IS NULL OR expires_at >= ?)
         AND (usage_limit IS NULL OR usage_count < usage_limit) ORDER BY created_at DESC LIMIT 5`,
      [now(), now()]
    );
    return c.json(
      {
        name: settings.store_name,
        categories,
        pages: pages.filter((p) => p.in_footer).map(({ slug, title }) => ({ slug, title })),
        cod,
        offers,
        appearance: {
          ...workingMenus(draft ? (theme ? await wearing(db, c.env, draft, theme, palette) : draft) : settings.storefront, categories as { slug: string }[], pages.map((p) => p.slug)),
          url: storeAddress(c, settings.storefront.url),
        },
        returns: settings.returns,
        pin_check: settings.blocked_pins.length + blocked_pins.length > 0 || settings.shipping_rates.some((r) => r.pins.length > 0),
        free_shipping_above_cents: free.length ? Math.min(...free) : null,
        login_available: Boolean(email) || isLocal(c),
      },
      200
    );
  }
);

store.openapi(
  createRoute({
    method: 'get',
    path: '/reviews',
    tags: ['Store'],
    summary: 'Get the newest good reviews of the store',
    description: 'Approved ones with words and four or five stars, for a section with quotes.',
    security: secured,
    responses: jsonOk('Reviews'),
  }),
  async (c) => {
    const items = await getDb(c.var.db).query(
      `SELECT r.id, r.rating, r.body, r.author, p.title AS product
       FROM reviews r JOIN products p ON p.id = r.product_id
       WHERE r.status = 'approved' AND r.rating >= 4 AND r.body <> '' AND p.status = 'active' AND p.archived = 0
       ORDER BY r.created_at DESC LIMIT 12`
    );
    return c.json({ items }, 200);
  }
);

store.openapi(
  createRoute({
    method: 'get',
    path: '/delivery',
    tags: ['Store'],
    summary: 'Check whether the store delivers to a PIN code',
    security: secured,
    request: {
      query: z.object({
        pin: z.string().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit PIN code').openapi({ param: { name: 'pin', in: 'query' } }),
      }),
    },
    responses: jsonOk('Whether it delivers, and whether cash on delivery works there'),
  }),
  async (c) => {
    const { pin } = c.req.valid('query');
    const s = await getSettings(getDb(c.var.db), c.env.STORE_NAME);
    const starts = (list: string[]) => list.some((p) => pin.startsWith(p));
    const delivers = !starts(s.blocked_pins) && s.shipping_rates.some((r) => !r.pins.length || starts(r.pins));
    return c.json({ delivers, cod: delivers && s.cod.enabled && !starts(s.cod.blocked_pins) }, 200);
  }
);

const pages = createRouter();
pages.use('*', authMiddleware);
const meta = { tags: ['Pages'], security: secured };

pages.openapi(
  createRoute({ ...meta, method: 'get', path: '/', summary: 'List pages', responses: jsonOk('Pages') }),
  async (c) =>
{
    const admin = c.var.auth.role === 'admin';
    const items = await getDb(c.var.db).query<any>(
      `SELECT slug, title, body, updated_at, published, in_footer, design IS NOT NULL AS designed
       FROM pages ${admin ? '' : 'WHERE published = 1'} ORDER BY title`
    );
    return c.json(
      { items: items.map(({ published, in_footer, designed, ...page }) => (admin ? { ...page, published: !!published, in_footer: !!in_footer, designed: !!designed } : page)) },
      200
    );
  }
);

pages.openapi(
  createRoute({
    ...meta,
    method: 'get',
    path: '/{slug}',
    summary: 'Get a page',
    request: {
      params: pathParam('slug'),
      query: z.object({ preview: z.string().max(200).optional().openapi({ param: { name: 'preview', in: 'query' }, description: 'The token of a look that is not published' }) }),
    },
    responses: jsonOk('Page. `design` is null when it is only text'),
  }),
  async (c) => {
    return c.json(await openPage(getDb(c.var.db), c.req.valid('param').slug, c.req.valid('query').preview), 200);
  }
);

pages.openapi(
  createRoute({
    ...meta,
    method: 'put',
    path: '/{slug}',
    summary: 'Create or replace a page',
    description: 'The body is Markdown: headings, bold, lists, quotes and links. Plain text works too, and a blank line starts a new paragraph.',
    middleware: [adminOnly] as const,
    request: {
      params: pathParam('slug'),
      body: jsonBody(
        z.object({
          title: z.string().trim().min(1).max(120),
          body: z.string().trim().max(50_000).optional().openapi({ description: 'Needed unless the page has a design' }),
          in_footer: z.boolean().optional(),
          design: PageDesign.optional().openapi({ description: 'Makes a new page that is not published yet' }),
        })
      ),
    },
    responses: jsonOk('Page'),
  }),
  async (c) => {
    const slug = slugify(c.req.valid('param').slug);
    if (!slug) throw ApiError.invalidRequest('The page needs an address');
    const { title, body = '', in_footer, design } = c.req.valid('json');
    if (!design && c.req.valid('json').body === undefined) throw ApiError.invalidRequest('Write the text of the page', { field: 'body' });
    const updated_at = now();
    const db = getDb(c.var.db);
    if (design) {
      const { changes } = await db.run(
        `INSERT OR IGNORE INTO pages (slug, title, body, updated_at, draft, published, in_footer) VALUES (?, ?, ?, ?, ?, 0, ?)`,
        [slug, title, body, updated_at, JSON.stringify(design), in_footer === false ? 0 : 1]
      );
      if (!changes) throw ApiError.conflict('A page with this title already exists');
    } else {
      await db.run(
        `INSERT INTO pages (slug, title, body, updated_at, in_footer) VALUES (?, ?, ?, ?, COALESCE(?, 1))
         ON CONFLICT(slug) DO UPDATE SET title = excluded.title, body = excluded.body, updated_at = excluded.updated_at, in_footer = COALESCE(?, in_footer)`,
        [slug, title, body, updated_at, ...Array(2).fill(in_footer === undefined ? null : Number(in_footer))]
      );
    }
    return c.json({ slug, title, body, updated_at }, 200);
  }
);

pages.openapi(
  createRoute({
    ...meta,
    method: 'delete',
    path: '/{slug}',
    summary: 'Delete a page',
    middleware: [adminOnly] as const,
    request: { params: pathParam('slug') },
    responses: jsonOk('Deleted'),
  }),
  async (c) => {
    await getDb(c.var.db).run(`DELETE FROM pages WHERE slug = ?`, [c.req.valid('param').slug]);
    return c.json({ deleted: true }, 200);
  }
);

pages.openapi(
  createRoute({
    ...meta,
    middleware: [adminOnly] as const,
    method: 'get',
    path: '/{slug}/design',
    summary: 'Get the design of a page that is being worked on',
    description: 'Open `/pages/{slug}?preview={token}` to see it.',
    request: { params: pathParam('slug') },
    responses: jsonOk('Draft'),
  }),
  async (c) => c.json(await getPageDesign(getDb(c.var.db), c.req.valid('param').slug, c.env.STORE_NAME), 200)
);

pages.openapi(
  createRoute({
    ...meta,
    middleware: [adminOnly] as const,
    method: 'put',
    path: '/{slug}/design',
    summary: 'Save the design of a page without publishing it',
    request: { params: pathParam('slug'), body: jsonBody(PageDesign) },
    responses: jsonOk('Draft'),
  }),
  async (c) => c.json(await savePageDraft(getDb(c.var.db), c.req.valid('param').slug, c.req.valid('json')), 200)
);

pages.openapi(
  createRoute({
    ...meta,
    middleware: [adminOnly] as const,
    method: 'post',
    path: '/{slug}/design/publish',
    summary: 'Show the saved design of a page to shoppers',
    request: { params: pathParam('slug') },
    responses: jsonOk('Draft'),
  }),
  async (c) => c.json(await publishPage(getDb(c.var.db), c.req.valid('param').slug, c.env.STORE_NAME), 200)
);

export { store, pages };
