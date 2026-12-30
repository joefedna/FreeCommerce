// One Worker is the whole store: the storefront, checkout and dashboard (Next.js, in app/),
// the API (Hono, in src/), the database (a Durable Object) and the scheduled work.
import api, { MerchantDO } from '../src/index';
import { fromProxy } from './proxy';
import { serveStore } from './store';
import type { Env } from '../src/types';

export { MerchantDO };
export default {
  fetch: (request: Request, env: Env, ctx: ExecutionContext) => serveStore(fromProxy(request, env), env, ctx),
  scheduled: api.scheduled,
};
