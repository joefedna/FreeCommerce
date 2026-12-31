import { createRoute, z } from '@hono/zod-openapi';
import { getDb } from '../db';
import { ASSISTANT_KEY, CHOICES, SERVICES, SERVICE_IDS, hostedOffer, keyProblem, ownOffer, savedKeys, thinker, type AssistantKeys, type Said } from '../lib/assistant';
import { GUIDE, perform, readAnswer, situation, type Known, type Place, type Work } from '../lib/assistant-steps';
import { TEXT_GUIDE, readText, storeFacts } from '../lib/assistant-text';
import { TEMPLATE_IDS } from '../lib/layouts';
import { storeAddress } from '../lib/address';
import { createRouter, jsonBody, jsonOk, secured } from '../lib/router';
import { PageDesign } from '../lib/sections';
import { Storefront, getSettings, writeConfig } from '../lib/settings';
import { listThemes, saveTheme, stockOf } from '../lib/theme-store';
import { adminOnly, authMiddleware } from '../middleware/auth';
import { ApiError, now } from '../types';
import { listCategories } from './categories';

const assistant = createRouter();
assistant.use('*', authMiddleware, adminOnly);
const meta = { tags: ['Design assistant'], security: secured };

async function saveKeys(db: ReturnType<typeof getDb>, keys: AssistantKeys) {
  if (Object.keys(keys).length) await writeConfig(db, ASSISTANT_KEY, JSON.stringify(keys));
  else await db.run(`DELETE FROM config WHERE key = ?`, [ASSISTANT_KEY]);
}

const status = async (db: ReturnType<typeof getDb>) => {
  const [hosted, keys] = await Promise.all([db.assistant(), savedKeys(db)]);
  const models = hosted?.included && hosted.used < 100 ? hostedOffer(hosted) : ownOffer(keys);
  return {
    /** Set when whoever hosts the store has an assistant for it. It is used before the owner's own keys. */
    hosted,
    keys: Object.fromEntries(Object.entries(keys).map(([service, { api_key, model = '' }]) => [service, { key_hint: `...${api_key.slice(-4)}`, model }])),
    ready: models.length > 0,
    /** Who can answer the next request. The first one is used until the owner chooses. */
    models,
    services: SERVICES,
  };
};

assistant.openapi(createRoute({ ...meta, method: 'get', path: '/', summary: 'Get the setup of the design assistant', responses: jsonOk('Setup') }), async (c) =>
  c.json(await status(getDb(c.var.db)), 200)
);

assistant.openapi(
  createRoute({
    ...meta,
    method: 'put',
    path: '/',
    summary: 'Save the key of one service',
    description: 'OpenRouter gives every model. OpenAI and Anthropic give their own, and TypeSafe picks between them for each request. The key is checked first. Leave out api_key to keep the saved one.',
    request: {
      body: jsonBody(
        z.object({
          service: z.enum(SERVICE_IDS),
          api_key: z.string().trim().regex(/^[\x21-\x7e]{10,500}$/, 'Paste the whole key').optional(),
          model: z.string().trim().regex(/^[\w.:/~-]{0,100}$/, 'Enter the name of a model, such as openai/gpt-6.2-sol').default('').openapi({ description: 'One more model to choose from, by its name at this service' }),
        })
      ),
    },
    responses: jsonOk('Setup'),
  }),
  async (c) => {
    const db = getDb(c.var.db);
    const { service, api_key, model } = c.req.valid('json');
    const keys = await savedKeys(db);
    const key = api_key ?? keys[service]?.api_key;
    if (!key) throw ApiError.invalidRequest('Enter the key', { field: 'api_key' });
    const entered = service === 'typesafe' ? undefined : model || undefined;
    const wrong = await keyProblem({ service, api_key: key }, entered);
    if (wrong) throw ApiError.invalidRequest(wrong, { field: 'api_key' });
    await saveKeys(db, { ...keys, [service]: { api_key: key, model: entered } });
    return c.json(await status(db), 200);
  }
);

assistant.openapi(
  createRoute({ ...meta, method: 'delete', path: '/{service}', summary: 'Forget the key of one service', request: { params: z.object({ service: z.enum(SERVICE_IDS) }) }, responses: jsonOk('Setup') }),
  async (c) => {
    const db = getDb(c.var.db);
    const { [c.req.valid('param').service]: _, ...rest } = await savedKeys(db);
    await saveKeys(db, rest);
    return c.json(await status(db), 200);
  }
);

assistant.openapi(
  createRoute({
    ...meta,
    method: 'post',
    path: '/text',
    summary: 'Write the text of a page',
    description: 'Answers with Markdown, and saves nothing. The name, contact details, delivery prices and return days of the store, the titles of its pages, and the text go to the model. Customers and orders do not.',
    request: {
      body: jsonBody(
        z.object({
          title: z.string().trim().min(1).max(120),
          text: z.string().trim().max(50_000).default('').openapi({ description: 'What is there now, to change it' }),
          request: z.string().trim().max(2000).default('').openapi({ description: 'What the owner wants. Without it, the page is written from its title' }),
          model: z.enum(CHOICES).optional(),
        })
      ),
    },
    responses: jsonOk('The text'),
  }),
  async (c) => {
    const db = getDb(c.var.db);
    const { title, text, request, model } = c.req.valid('json');
    const wish = request || (text ? 'Improve this page' : 'Write this page');
    const think = await thinker(db, { request: `${wish}\n(The page is called "${title}")`, earlier_requests: [], pointing_at: '', page: 'a page of text' }, model);
    const [settings, pages] = await Promise.all([getSettings(db, c.env.STORE_NAME), db.query<{ slug: string; title: string }>(`SELECT slug, title FROM pages WHERE published = 1 ORDER BY title LIMIT 40`)]);
    const said: Said[] = [
      { role: 'system', content: TEXT_GUIDE },
      { role: 'user', content: `THE STORE\n${storeFacts(settings, pages, storeAddress(c, settings.storefront.url))}\n\nTHE PAGE\n${JSON.stringify({ title, text })}\n\nTHE OWNER ASKS\n${wish}` },
    ];
    for (let n = 0; n < 2; n++) {
      const answer = await think(said);
      const written = readText(answer.text);
      if (written) return c.json({ text: written, model: answer.model, hosted: await db.assistant() }, 200);
      said.push({ role: 'assistant', content: answer.text }, { role: 'user', content: 'The answer has to be one JSON object with "text". Send it again.' });
    }
    throw new ApiError('assistant_failed', 502, 'The assistant gave an answer that cannot be used. Try again');
  }
);

/** How often the model may correct itself. */
const TRIES = 3;

assistant.openapi(
  createRoute({
    ...meta,
    method: 'post',
    path: '/design',
    summary: 'Ask for a change of a page',
    description:
      'Answers with what to change in the design, and saves nothing of it: send the result to `PUT /v1/settings/design` or to the design of the page. A theme or page that was made is saved, and shoppers do not see it. ' +
      'The design, and the names of products, collections and pages, go to the model. Customers and orders do not.',
    request: {
      body: jsonBody(
        z.object({
          messages: z
            .array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().trim().min(1).max(4000) }))
            .min(1)
            .max(12)
            .refine((m) => m.at(-1)?.role === 'user', 'The last message has to be from the user'),
          design: z.unknown().openapi({ description: 'The draft as it is now' }),
          page: z.string().max(120).optional(),
          template: z.enum(TEMPLATE_IDS as [string, ...string[]]).optional(),
          selected: z.string().max(160).default('').openapi({ description: 'What "this" means, such as "section s2"' }),
          model: z.enum(CHOICES).optional().openapi({ description: 'Who answers, from "models" of the setup. The ones that start with auto_ pick a model for each request, and own_ is the one you entered for that service. Without one that is offered, the first is used' }),
        })
      ),
    },
    responses: jsonOk('The answer in words, and the changes'),
  }),
  async (c) => {
    const db = getDb(c.var.db);
    const { messages, page, template, selected, model, design: given } = c.req.valid('json');
    const place: Place = page !== undefined ? { page } : template ? { template: template as never } : null;
    const read = (page !== undefined ? PageDesign : Storefront).safeParse(given);
    if (!read.success) throw ApiError.invalidRequest('The design is not valid', { field: 'design' });
    const design = read.data as Storefront | PageDesign;
    const asked = messages.flatMap((m) => (m.role === 'user' ? [m.text] : []));
    const wish = { request: asked.at(-1)!, earlier_requests: asked.slice(-3, -1).map((text) => text.slice(0, 500)), pointing_at: selected, page: page !== undefined ? 'a page of text' : (template ?? 'home') };
    const think = await thinker(db, wish, model);

    const settings = await getSettings(db, c.env.STORE_NAME);
    const [collections, products, pages, themes, stock] = await Promise.all([
      listCategories(db) as Promise<Known['collections']>,
      db.query<{ id: string; title: string; slug: string; images: string | null }>(`SELECT id, title, slug, images FROM products WHERE status = 'active' AND archived = 0 ORDER BY created_at DESC LIMIT 40`),
      db.query<Known['pages'][number]>(`SELECT slug, title FROM pages ORDER BY title LIMIT 60`),
      listThemes(db, c.env),
      stockOf(db, 'sections' in design ? settings.storefront : design),
    ]);
    const known: Known = {
      store: settings.store_name,
      collections,
      products: products.map(({ images, ...p }) => ({ ...p, image: (JSON.parse(images || '[]') as string[])[0] ?? '' })),
      pages,
      themes,
      photos: stock.photos,
      words: asked.join('\n'),
    };

    const last = messages.at(-1)!;
    const said: Said[] = [
      // The same for every request, so that the services charge less for reading it again.
      { role: 'system', content: GUIDE },
      ...messages.slice(0, -1).map((m): Said => ({ role: m.role, content: m.role === 'assistant' ? JSON.stringify({ reply: m.text, steps: [] }) : m.text })),
      { role: 'user', content: `${situation(design, place, known, selected)}\n\nTHE OWNER ASKS\n${last.text}` },
    ];
    let reply = '';
    let by = '';
    let work: Work = { design, theme: null, pages: [], problems: [] };
    for (let n = 0; n < TRIES; n++) {
      let text: string;
      try {
        ({ text, model: by } = await think(said));
      } catch (err) {
        // What worked of the answer before is better than nothing.
        if (reply) break;
        throw err;
      }
      const answer = readAnswer(text);
      if (answer) {
        reply = answer.reply;
        work = perform(design, place, known, answer.steps);
        if (!work.problems.length) break;
      } else work.problems = ['The answer has to be one JSON object with "reply" and "steps"'];
      said.push(
        { role: 'assistant', content: text },
        { role: 'user', content: `Nothing was changed yet, because of these mistakes:\n${work.problems.join('\n')}\nSend the whole answer again with all steps, and write "reply" as if it was the first time.` }
      );
    }
    if (!reply) throw new ApiError('assistant_failed', 502, 'The assistant gave an answer that cannot be used. Try again, or ask for a smaller change');

    if (work.theme) await saveTheme(db, work.theme);
    for (const p of work.pages) {
      await db.run(`INSERT OR IGNORE INTO pages (slug, title, body, updated_at, draft, published, in_footer) VALUES (?, ?, '', ?, ?, 0, 1)`, [p.slug, p.title, now(), JSON.stringify(p.design)]);
    }
    const before = design as Record<string, unknown>;
    const changes = Object.fromEntries(Object.entries(work.design).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key])));
    return c.json(
      {
        reply,
        /** The model that answered. */
        model: by,
        changes,
        theme: work.theme && { id: work.theme.id, name: work.theme.name },
        pages: work.pages.map(({ slug, title }) => ({ slug, title })),
        /** How many of its steps could not be done, even after it corrected itself. */
        left_out: work.problems.length,
        hosted: await db.assistant(),
      },
      200
    );
  }
);

export { assistant };
