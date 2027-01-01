import { createRoute, z } from '@hono/zod-openapi';
import { updateStatus } from '../../lib/updates';
import { createRouter, jsonOk, secured } from '../lib/router';
import { adminOnly, authMiddleware } from '../middleware/auth';

const updates = createRouter();
updates.use('*', authMiddleware, adminOnly);

updates.openapi(
  createRoute({
    method: 'get',
    path: '/',
    tags: ['Updates'],
    security: secured,
    summary: 'List the updates that this store is missing',
    description: '`missing` is `null` when the newest list cannot be reached. The list is remembered for an hour, and `again=1` asks for it once more.',
    request: { query: z.object({ again: z.enum(['1']).optional() }) },
    responses: jsonOk('Updates'),
  }),
  async (c) => c.json(await updateStatus(c.env, c.req.valid('query').again === '1'), 200)
);

export { updates };
