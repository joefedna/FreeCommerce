import next from 'vinext/server/fetch-handler';
import { storeRequest } from '../lib/request';
import { getDb } from '../src/db';
import api from '../src/index';
import { storeOf } from '../src/lib/store-of';
import { getStorefrontKey } from '../src/lib/storefront-key';
import { isPending } from '../src/lib/settings';
import type { Env } from '../src/types';
import { newAddress } from './old-addresses';

const API =
  /^\/(v1|ucp|oauth|invoices|downloads|feeds|share|theme-styles|docs|openapi\.json|sitemap\.xml|robots\.txt|\.well-known)(\/|$)/;
const ADMIN = /^\/admin(\/|$)/;
/** Where a new store asks its owner what it needs to know. */
const SETUP = /^\/setup\/?$/;
/** The point of sale, for staff. */
const POS = /^\/pos(\/|$)/;

/** Checkout has pages people open, and an API that those pages call. */
const isApi = (request: Request, path: string) =>
  API.test(path) || (path.startsWith('/checkout/') && (request.method === 'POST' || path.endsWith('/session')));

/** Answers a request to a store: its API, its pages or its dashboard. */
export async function serveStore(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  if (isApi(request, url.pathname)) return api.fetch(request, env, ctx);
  const moved = newAddress(url);
  if (moved) return Response.redirect(new URL(moved, url).href, 301);

  const setup = SETUP.test(url.pathname);
  const admin = setup || ADMIN.test(url.pathname) || POS.test(url.pathname);
  const db = getDb(storeOf(env));
  // A store has this key from the moment it has an owner.
  const found = await getStorefrontKey(db);
  const to = (path: string) => new Response(null, { status: 302, headers: { Location: new URL(path, url).href, 'Cache-Control': 'no-store' } });
  if (!found && !setup) return to('/setup');
  if (found && setup && !(await isPending(db))) return to('/admin');
  const key = admin ? null : found;

  const page = await storeRequest.run({ env, ctx, request, key }, () => next.fetch(request, env, ctx));
  const response = new Response(page.body, page);
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  // Another site could show these in a frame and trick someone into clicking.
  if (admin || url.pathname.startsWith('/checkout/')) {
    response.headers.set('Content-Security-Policy', "frame-ancestors 'none'");
    response.headers.set('X-Frame-Options', 'DENY');
  }
  return response;
}
