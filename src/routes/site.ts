import { Hono } from 'hono';
import { publicOrigin, type HonoEnv } from '../types';

export const site = new Hono<HonoEnv>();

/** Only reached when the API runs without the pages in app/. */
site.get('/', (c) => c.json({ name: 'freecommerce', version: '0.1.0', ok: true }));

site.get('/robots.txt', (c) =>
  c.text(`User-agent: *
Disallow: /admin
Disallow: /checkout/
Disallow: /cart
Disallow: /pos
Disallow: /account
Disallow: /order-confirmed

Sitemap: ${publicOrigin(c)}/sitemap.xml
`)
);
