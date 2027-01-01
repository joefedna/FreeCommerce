import { OpenAPIHono } from '@hono/zod-openapi';
import { cors } from 'hono/cors';
import { swaggerUI } from '@hono/swagger-ui';
import { checklist, setup } from './routes/setup';
import { catalog } from './routes/catalog';
import { inventory } from './routes/inventory';
import { pos } from './routes/pos';
import { purchaseOrders } from './routes/purchase-orders';
import { checkout } from './routes/checkout';
import { orders } from './routes/orders';
import { customers } from './routes/customers';
import { webhooks } from './routes/webhooks';
import { payments } from './routes/payments';
import { manualPayments } from './routes/manual-payments';
import { settings } from './routes/settings';
import { hostedCheckout } from './routes/hosted-checkout';
import { webhooksRoutes } from './routes/webhooks-outbound';
import { images } from './routes/images';
import { discounts } from './routes/discounts';
import { oauth } from './routes/oauth';
import { ucp } from './routes/ucp';
import { account } from './routes/account';
import { analytics } from './routes/analytics';
import { categories } from './routes/categories';
import { invoices } from './routes/invoices';
import { reviews } from './routes/reviews';
import { pages, store } from './routes/store';
import { themes, themeStyles } from './routes/themes';
import { assistant } from './routes/assistant';
import { downloads, files } from './routes/files';
import { giftCards } from './routes/gift-cards';
import { locations } from './routes/locations';
import { apiKeys } from './routes/api-keys';
import { reports } from './routes/reports';
import { returns } from './routes/returns';
import { seo } from './routes/seo';
import { shipments } from './routes/shipments';
import { site } from './routes/site';
import { staff } from './routes/staff';
import { updates } from './routes/updates';
import { pollShipments } from './lib/shipments';
import { sendCartReminders, sweepPayments } from './lib/checkout';
import { sweepScreenshots } from './lib/screenshots';
import { rateLimitMiddleware } from './middleware/rate-limit';
import { ApiError, type Env, type DOStub } from './types';
import { storeOf } from './lib/store-of';
import { MerchantDO } from './do';

export { MerchantDO };

type Variables = {
  db: DOStub;
};

const app = new OpenAPIHono<{ Bindings: Env; Variables: Variables }>();

app.use('*', cors());

app.use('*', async (c, next) => {
  c.set('db', storeOf(c.env));
  await next();
});

app.use('/v1/*', rateLimitMiddleware());
app.use('/ucp/*', rateLimitMiddleware());
app.use('/checkout/*', rateLimitMiddleware());
app.use('/invoices/*', rateLimitMiddleware());
app.use('/downloads/*', rateLimitMiddleware());
app.use('/feeds/*', rateLimitMiddleware());
app.use('/share/*', rateLimitMiddleware());
app.use('/sitemap.xml', rateLimitMiddleware());

app.onError((err, c) => {
  console.error(err);

  if (err instanceof ApiError) {
    return c.json(
      {
        error: {
          code: err.code,
          message: err.message,
          ...(err.details && { details: err.details }),
        },
      },
      err.statusCode as any
    );
  }

  return c.json({ error: { code: 'internal', message: 'Internal server error' } }, 500);
});

app.route('', site);

app.route('/v1/setup', setup);
app.route('/v1/checklist', checklist);
app.route('/v1/products', catalog);
app.route('/v1/inventory', inventory);
app.route('/v1/purchase-orders', purchaseOrders);
app.route('/v1/carts', checkout);
app.route('/v1/orders', orders);
app.route('/v1/pos', pos);
app.route('/v1/customers', customers);
app.route('/v1/webhooks', webhooks);
app.route('/v1/webhooks', webhooksRoutes);
app.route('/v1/payments', payments);
app.route('/v1/manual-payments', manualPayments);
app.route('/v1/settings', settings);
app.route('/checkout', hostedCheckout);
app.route('/invoices', invoices);
app.route('/v1/store', store);
app.route('/v1/categories', categories);
app.route('/v1/reviews', reviews);
app.route('/v1/pages', pages);
app.route('/v1/themes', themes);
app.route('/v1/assistant', assistant);
app.route('/theme-styles', themeStyles);
app.route('/v1/account', account);
app.route('/v1/analytics', analytics);
app.route('/v1/images', images);
app.route('/v1/discounts', discounts);
app.route('/v1/staff', staff);
app.route('/v1/api-keys', apiKeys);
app.route('/v1/returns', returns);
app.route('/v1/shipments', shipments);
app.route('/v1/gift-cards', giftCards);
app.route('/v1/locations', locations);
app.route('/v1/files', files);
app.route('/v1/reports', reports);
app.route('/v1/updates', updates);
app.route('/downloads', downloads);
app.route('', seo);
app.route('/oauth', oauth);
app.route('', oauth);
app.route('', ucp);

app.doc('/openapi.json', {
  openapi: '3.0.0',
  info: {
    title: 'FreeCommerce API',
    version: '1.0.0',
    description: 'The open-source commerce backend for Cloudflare and Indian payment gateways',
    license: { name: 'AGPL-3.0-only', url: 'https://www.gnu.org/licenses/agpl-3.0.html' },
  },
  servers: [{ url: '/' }],
});

app.get('/docs', swaggerUI({ url: '/openapi.json' }));

export default {
  fetch: app.fetch,
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    const stub = storeOf(env);
    const cleaned = await (stub as unknown as { cleanupExpiredCarts: () => Promise<number> }).cleanupExpiredCarts();
    console.log(`Cron: cleaned ${cleaned} expired carts`);
    const sealed = await stub.sealSecrets();
    if (sealed) console.log(`Cron: encrypted ${sealed} saved keys`);
    await stub.publishDue();
    await sweepPayments(stub, ctx);
    await sweepScreenshots(stub, env.IMAGES);
    await sendCartReminders(stub);
    await pollShipments(stub, ctx);
  },
};
