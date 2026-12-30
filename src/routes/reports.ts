import { createRoute, z } from '@hono/zod-openapi';
import { getDb } from '../db';
import { authMiddleware, adminOnly } from '../middleware/auth';
import { toCsv } from '../lib/csv';
import { gstReport, monthRange, sectionCsv, SECTIONS } from '../lib/gst-report';
import { createRouter, jsonOk, secured } from '../lib/router';

const app = createRouter();
app.use('*', authMiddleware, adminOnly);
const meta = { tags: ['Reports'], security: secured };
const Month = z
  .string()
  .regex(/^20\d\d-(0[1-9]|1[0-2])$/, 'Use a month such as 2026-08')
  .openapi({ param: { name: 'month', in: 'query' }, example: '2026-08' });

const csvFile = (name: string, text: string) =>
  new Response(text, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${name}"`,
    },
  });
const csvOk = { 200: { content: { 'text/csv': { schema: z.string() } }, description: 'CSV file' } };

app.openapi(
  createRoute({
    ...meta,
    method: 'get',
    path: '/gst',
    summary: 'GST collected in a month',
    description: 'Counts invoices and credit notes by their own date, in Indian time.',
    request: { query: z.object({ month: Month }) },
    responses: jsonOk('Totals, and how many rows each GSTR-1 table has'),
  }),
  async (c) => {
    const { rows, ...report } = await gstReport(getDb(c.var.db), c.req.valid('query').month);
    return c.json(report, 200);
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'get',
    path: '/gst.csv',
    summary: 'One GSTR-1 table, ready for the offline tool',
    request: {
      query: z.object({
        month: Month,
        section: z.enum(SECTIONS).openapi({ param: { name: 'section', in: 'query' } }),
      }),
    },
    responses: csvOk,
  }),
  async (c) => {
    const { month, section } = c.req.valid('query');
    const report = await gstReport(getDb(c.var.db), month);
    return csvFile(`gstr1-${section}-${month}.csv`, sectionCsv(report, section));
  }
);

app.openapi(
  createRoute({
    ...meta,
    method: 'get',
    path: '/orders.csv',
    summary: 'Every order of a month, for your accountant',
    request: { query: z.object({ month: Month }) },
    responses: csvOk,
  }),
  async (c) => {
    const { month } = c.req.valid('query');
    const rows = await getDb(c.var.db).query<any>(
      `SELECT o.*, COALESCE((SELECT SUM(amount_cents) FROM refunds r WHERE r.order_id = o.id AND r.status != 'failed'), 0) AS refunded
       FROM orders o WHERE o.created_at >= ? AND o.created_at < ? ORDER BY o.created_at`,
      monthRange(month)
    );
    const rupees = (paise: number) => ((paise || 0) / 100).toFixed(2);
    // A name such as "=1+1" must not run as a formula in a spreadsheet.
    const text = (v: unknown) => String(v ?? '').replace(/^(?=[=+\-@\t\r])/, "'");
    const header = [
      'Order', 'Date', 'Status', 'Channel', 'Customer', 'Email', 'State', 'GSTIN', 'Items', 'Discount', 'Shipping',
      'Cash on delivery fee', 'Total', 'GST included', 'Gift card', 'Refunded', 'Paid with', 'Payment ID', 'Paid at', 'Invoice',
    ];
    const ist = (iso: string | null) =>
      iso ? new Date(Date.parse(iso) + 330 * 60_000).toISOString().slice(0, 16).replace('T', ' ') : '';
    return csvFile(
      `orders-${month}.csv`,
      toCsv(
        header,
        rows.map((o) => [
          o.number,
          ist(o.created_at),
          o.status,
          o.channel,
          text(o.shipping_name),
          text(o.customer_email),
          o.ship_to ? JSON.parse(o.ship_to).state : '',
          o.buyer_gstin,
          rupees(o.subtotal_cents),
          rupees(o.discount_amount_cents),
          rupees(o.shipping_cents),
          rupees(o.cod_fee_cents),
          rupees(o.total_cents),
          rupees(o.tax_cents),
          rupees(o.gift_card_cents),
          rupees(o.refunded),
          o.payment_gateway,
          o.payment_id,
          ist(o.paid_at),
          o.invoice_number,
        ])
      )
    );
  }
);

export { app as reports };
