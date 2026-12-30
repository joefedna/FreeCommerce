import { createRoute, z } from '@hono/zod-openapi';
import { getDb } from '../db';
import { authMiddleware, adminOnly } from '../middleware/auth';
import { createRouter, jsonOk, secured } from '../lib/router';

const LOW_STOCK = 5;
const DAY = 86_400_000;
const IST = 330 * 60_000;

const app = createRouter();
app.use('*', authMiddleware, adminOnly);

app.openapi(
  createRoute({
    method: 'get',
    path: '/',
    tags: ['Analytics'],
    summary: 'Sales summary',
    description:
      'Days are Indian time and the last one is today. Sales leave out canceled orders and subtract refunds on the day of the order.',
    security: secured,
    request: {
      query: z.object({
        days: z.coerce.number().int().min(1).max(365).default(30).openapi({ param: { name: 'days', in: 'query' }, type: 'integer' }),
      }),
    },
    responses: jsonOk('Sales, checkout conversion, top products, low stock and work to do'),
  }),
  async (c) => {
    const { days } = c.req.valid('query');
    const db = getDb(c.var.db);
    const today = Math.floor((Date.now() + IST) / DAY) * DAY - IST;
    const from = new Date(today - (days - 1) * DAY).toISOString();
    const before = new Date(today - (2 * days - 1) * DAY).toISOString();
    const net = `o.total_cents - COALESCE((SELECT SUM(r.amount_cents) FROM refunds r
      WHERE r.order_id = o.id AND r.status != 'failed'), 0)`;

    const [daily, [previous], topProducts, [checkouts], lowStock, [todo]] = await Promise.all([
      db.query<{ day: string; orders: number; sales_cents: number }>(
        `SELECT date(o.created_at, '+330 minutes') AS day, COUNT(*) AS orders, SUM(${net}) AS sales_cents
         FROM orders o WHERE o.status != 'canceled' AND o.created_at >= ? GROUP BY day`,
        [from]
      ),
      db.query<{ orders: number; sales_cents: number }>(
        `SELECT COUNT(*) AS orders, COALESCE(SUM(${net}), 0) AS sales_cents
         FROM orders o WHERE o.status != 'canceled' AND o.created_at >= ? AND o.created_at < ?`,
        [before, from]
      ),
      db.query(
        `SELECT p.id, COALESCE(p.title, i.title) AS title, SUM(i.qty) AS sold,
           SUM(i.qty * i.unit_price_cents) AS sales_cents
         FROM order_items i JOIN orders o ON o.id = i.order_id
         LEFT JOIN variants v ON v.sku = i.sku LEFT JOIN products p ON p.id = v.product_id
         WHERE o.status NOT IN ('canceled', 'refunded') AND o.created_at >= ?
         GROUP BY COALESCE(p.id, i.sku) ORDER BY sales_cents DESC LIMIT 5`,
        [from]
      ),
      db.query<{ started: number; completed: number }>(
        `SELECT COUNT(*) AS started, COALESCE(SUM(status = 'paid'), 0) AS completed
         FROM checkout_sessions WHERE created_at >= ?`,
        [from]
      ),
      db.query(
        `SELECT v.sku, p.title AS product, v.title AS variant, i.on_hand - i.reserved AS available
         FROM inventory i JOIN variants v ON v.sku = i.sku JOIN products p ON p.id = v.product_id
         WHERE v.status = 'active' AND p.status = 'active' AND i.sell_when_empty = 0 AND i.on_hand - i.reserved <= ?
         ORDER BY available, p.title LIMIT 10`,
        [LOW_STOCK]
      ),
      db.query<any>(
        `SELECT
           (SELECT COUNT(*) FROM orders WHERE status IN ('paid', 'processing')) AS orders_to_ship,
           (SELECT COUNT(*) FROM reviews WHERE status = 'pending') AS reviews_to_check,
           (SELECT COUNT(*) FROM returns WHERE status = 'requested') AS returns_to_answer,
           (SELECT COUNT(*) FROM payment_attempts WHERE status = 'created' AND claimed_at IS NOT NULL
              AND rejected_at IS NULL) AS payments_to_check,
           (SELECT COALESCE(SUM(total_cents - gift_card_cents), 0) FROM orders WHERE payment_gateway = 'cod'
              AND paid_at IS NULL AND status NOT IN ('canceled', 'refunded')) AS cod_to_collect_cents`
      ),
    ]);

    const byDay = Array.from({ length: days }, (_, i) => {
      const day = new Date(today + IST - (days - 1 - i) * DAY).toISOString().slice(0, 10);
      const found = daily.find((d) => d.day === day);
      return { day, orders: found?.orders ?? 0, sales_cents: found?.sales_cents ?? 0 };
    });
    const orders = byDay.reduce((sum, d) => sum + d.orders, 0);
    const sales = byDay.reduce((sum, d) => sum + d.sales_cents, 0);
    return c.json(
      {
        days,
        sales_cents: sales,
        orders,
        average_order_cents: orders ? Math.round(sales / orders) : 0,
        previous,
        daily: byDay,
        checkouts,
        top_products: topProducts,
        low_stock: lowStock,
        todo,
      },
      200
    );
  }
);

export { app as analytics };
