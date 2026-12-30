import type { Database } from '../db';
import { ApiError, now } from '../types';
import { getSettings, formatInr, type Settings } from './settings';
import { includedGst, split, type TaxLine } from './tax';
import { escapeHtml as e } from './text';

type Seller = Settings['business'] & { store_name: string };

/** The Indian financial year runs from April to March, in Indian time. "26-27" */
export function financialYear(date = new Date()): string {
  const ist = new Date(date.getTime() + 330 * 60_000);
  const start = ist.getUTCFullYear() - (ist.getUTCMonth() < 3 ? 1 : 0);
  return `${String(start).slice(2)}-${String(start + 1).slice(2)}`;
}

/**
 * Gives the order the next number of the financial year. Numbers have no gaps, and an
 * order keeps its first one. The seller's details are saved with it, so changing the
 * settings later does not change invoices already issued.
 */
export async function issueInvoice(db: Database, orderId: string): Promise<void> {
  const [order] = await db.query<any>(`SELECT status, invoice_number FROM orders WHERE id = ?`, [
    orderId,
  ]);
  if (!order) throw ApiError.notFound('Order not found');
  if (order.invoice_number) return;
  const [taxable] = await db.query(
    `SELECT 1 FROM order_items WHERE order_id = ? AND kind != 'gift_card' LIMIT 1`,
    [orderId]
  );
  // Selling a gift card is not a supply. The invoice comes when it is spent.
  if (!taxable) return;
  if (order.status === 'canceled') throw ApiError.invalidRequest('This order was canceled');

  const { business, store_name } = await getSettings(db);
  const year = financialYear();
  const key = `invoice.counter.${year}`;
  const prefix = [business.invoice_prefix, year, ''].filter((p, i) => p || i === 2).join('/');
  await db.batch([
    { sql: `INSERT OR IGNORE INTO config (key, value) VALUES (?, '0')`, params: [key] },
    {
      sql: `UPDATE orders SET invoice_date = ?, invoice_seller = ?, invoice_number =
              ? || (SELECT printf('%05d', CAST(value AS INTEGER) + 1) FROM config WHERE key = ?)
            WHERE id = ? AND invoice_number IS NULL`,
      params: [now(), JSON.stringify({ ...business, store_name }), prefix, key, orderId],
      mustChange: true,
    },
    {
      sql: `UPDATE config SET value = CAST(CAST(value AS INTEGER) + 1 AS TEXT) WHERE key = ?`,
      params: [key],
    },
  ]);
  await issueCreditNotes(db, orderId);
}

/** Numbers a credit note for every completed refund of an invoiced order. Safe to call again. */
export async function issueCreditNotes(db: Database, orderId: string): Promise<void> {
  const refunds = await db.query<{ id: string }>(
    `SELECT r.id FROM refunds r JOIN orders o ON o.id = r.order_id
     WHERE r.order_id = ? AND r.status = 'succeeded' AND r.credit_note_number IS NULL
       AND o.invoice_number IS NOT NULL ORDER BY r.created_at`,
    [orderId]
  );
  const year = financialYear();
  const key = `credit.counter.${year}`;
  for (const { id } of refunds) {
    await db.batch([
      { sql: `INSERT OR IGNORE INTO config (key, value) VALUES (?, '0')`, params: [key] },
      {
        sql: `UPDATE refunds SET credit_note_date = ?, credit_note_number =
                ? || (SELECT printf('%05d', CAST(value AS INTEGER) + 1) FROM config WHERE key = ?)
              WHERE id = ? AND credit_note_number IS NULL`,
        params: [now(), `CN/${year}/`, key, id],
        mustChange: true,
      },
      {
        sql: `UPDATE config SET value = CAST(CAST(value AS INTEGER) + 1 AS TEXT) WHERE key = ?`,
        params: [key],
      },
    ]);
  }
}

export const orderTaxLines = (order: any): TaxLine[] =>
  order.tax_lines
    ? JSON.parse(order.tax_lines)
    : [{ rate: 0, gross_cents: order.total_cents, tax_cents: order.tax_cents }];

/** A refund is spread over the rates of the order in the same proportion as the payment was. */
export function creditLines(order: any, amount: number): TaxLine[] {
  const lines = orderTaxLines(order);
  if (amount === order.total_cents) return lines;
  const parts = split(
    amount,
    lines.map((l) => l.gross_cents)
  );
  return lines.map((l, i) => ({
    ...l,
    gross_cents: parts[i],
    tax_cents: includedGst(parts[i], l.rate),
  }));
}

/** Goods sent within the seller's state carry CGST and SGST, others IGST. */
export const placeOfSupply = (order: any, seller: { state: string | null }): string | null =>
  (order.ship_to ? JSON.parse(order.ship_to).state : null) || seller.state;

const date = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }).format(
    new Date(iso)
  );
const percent = (rate: number | null) => (rate ? `${rate}%` : '-');

const STYLE = `<style>
*{box-sizing:border-box}body{font:14px/1.5 system-ui,sans-serif;color:#1c1917;background:#fff;max-width:820px;margin:0 auto;padding:32px 20px}
h1{font-size:22px;margin:0}h2{font-size:13px;margin:0 0 4px;color:#57534e;font-weight:600}
header,.two{display:flex;justify-content:space-between;gap:24px;flex-wrap:wrap}header{margin-bottom:28px}.two>*{flex:1 1 240px}
.pre{white-space:pre-line;overflow-wrap:anywhere}table{width:100%;border-collapse:collapse;margin-top:24px}
th,td{padding:8px 6px;border-bottom:1px solid #e7e5e4;text-align:left;vertical-align:top}th{font-size:12px;color:#57534e}
.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}.totals{max-width:320px;margin-left:auto}.totals .sum td{font-weight:700;font-size:16px}
.scroll{overflow-x:auto}.soft{color:#57534e}button{font:inherit;padding:8px 14px;border:1px solid #d6d3d1;border-radius:8px;background:#fff;cursor:pointer}
@media print{button{display:none}body{padding:0}}</style>`;

const totalRow = (label: string, amount: number, cls = '') =>
  `<tr class="${cls}"><td>${label}</td><td class="n">${formatInr(amount)}</td></tr>`;

function head(title: string, number: string) {
  return `<!doctype html><html lang="en-IN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${e(title)} ${e(number)}</title>${STYLE}</head><body>
<header><div><h1>${e(title)}</h1><div class="soft">${e(number)}</div></div>
<button onclick="print()">Print or save as PDF</button></header>`;
}

function parties(order: any, seller: Seller) {
  const address = order.ship_to ? JSON.parse(order.ship_to) : null;
  return `<div><h2>Sold by</h2><b>${e(seller.legal_name || seller.store_name)}</b>
<div class="pre">${e(seller.address)}</div>${seller.state ? `<div>${e(seller.state)}</div>` : ''}
${seller.gstin ? `<div>GSTIN: ${e(seller.gstin)}</div>` : ''}</div>
<div><h2>${address ? 'Billed and shipped to' : 'Billed to'}</h2><b>${e(order.buyer_company || order.shipping_name || order.customer_email || 'Customer')}</b>
${order.buyer_company && order.shipping_name ? `<div>${e(order.shipping_name)}</div>` : ''}
${order.buyer_gstin ? `<div>GSTIN: ${e(order.buyer_gstin)}</div>` : ''}
${address ? `<div class="pre">${[address.line1, address.line2, `${address.city} ${address.postal_code}`, address.state].filter(Boolean).map(e).join('\n')}</div>` : ''}
${order.shipping_phone ? `<div>${e(order.shipping_phone)}</div>` : ''}</div>`;
}

function taxTable(lines: TaxLine[], local: boolean) {
  return `<div class="scroll"><table><thead><tr><th>GST rate</th><th class="n">Taxable value</th>${
    local ? '<th class="n">CGST</th><th class="n">SGST / UTGST</th>' : '<th class="n">IGST</th>'
  }<th class="n">Total</th></tr></thead><tbody>${lines
    .filter((l) => !l.gift_card)
    .map((l) => {
      const half = Math.floor(l.tax_cents / 2);
      const tax = local ? [half, l.tax_cents - half] : [l.tax_cents];
      return `<tr><td>${percent(l.rate)}</td><td class="n">${formatInr(l.gross_cents - l.tax_cents)}</td>${tax
        .map((t) => `<td class="n">${formatInr(t)}</td>`)
        .join('')}<td class="n">${formatInr(l.gross_cents)}</td></tr>`;
    })
    .join('')}</tbody></table></div>`;
}

export function renderCreditNote(order: any, refund: any): string {
  const seller: Seller = JSON.parse(order.invoice_seller);
  const lines = creditLines(order, refund.amount_cents);
  const place = placeOfSupply(order, seller);
  const taxed = Boolean(seller.gstin) && order.tax_cents > 0;
  return `${head('Credit note', refund.credit_note_number)}
<div class="two">${parties(order, seller)}
<div><h2>Details</h2>Credit note date: ${date(refund.credit_note_date)}<br>Against invoice: ${e(order.invoice_number)}
<br>Invoice date: ${date(order.invoice_date)}<br>Order: ${e(order.number)}
${taxed && place ? `<br>Place of supply: ${e(place)}` : ''}</div></div>
${taxed ? taxTable(lines, place === seller.state) : ''}
<table class="totals">${totalRow('Amount credited', refund.amount_cents, 'sum')}</table>
${taxed ? '<p class="soft">The amount credited includes GST at the rates shown.</p>' : ''}</body></html>`;
}

export const PAYMENT_LABELS: Record<string, string> = {
  cod: 'Cash on delivery',
  cash: 'Cash',
  upi: 'UPI',
  card: 'Card',
  bank: 'Bank transfer',
  split: 'Paid in several ways',
  unpaid: 'Not paid yet',
};

export function renderInvoice(order: any, items: any[]): string {
  const seller: Seller = JSON.parse(order.invoice_seller);
  const registered = Boolean(seller.gstin);
  const taxed = registered && order.tax_cents > 0;
  const title = taxed ? 'Tax invoice' : registered ? 'Bill of supply' : 'Invoice';
  const place = placeOfSupply(order, seller);
  const lines = orderTaxLines(order);
  const giftCard = order.gift_card_cents || 0;

  const extra = [
    ['Discount', -(order.discount_amount_cents || 0)],
    ['Shipping', order.shipping_cents],
    ['Cash on delivery fee', order.cod_fee_cents],
  ].filter(([, amount]) => amount) as [string, number][];

  return `${head(title, order.invoice_number)}
<div class="two">${parties(order, seller)}
<div><h2>Details</h2>Invoice date: ${date(order.invoice_date)}<br>Order: ${e(order.number)}<br>Order date: ${date(order.created_at)}
<br>Payment: ${order.paid_at || order.payment_gateway === 'cod' ? (PAYMENT_LABELS[order.payment_gateway] ?? 'Prepaid') : 'Not paid yet'}
${taxed && place ? `<br>Place of supply: ${e(place)}` : ''}</div></div>
<div class="scroll"><table><thead><tr><th>Item</th>${registered ? '<th>HSN</th>' : ''}${taxed ? '<th class="n">GST</th>' : ''}
<th class="n">Qty</th><th class="n">Price</th><th class="n">Amount</th></tr></thead><tbody>
${items
  .map(
    (i) => `<tr><td>${e(i.title)}<div class="soft">${e(i.sku)}</div></td>${registered ? `<td>${e(i.hsn_code || '-')}</td>` : ''}
${taxed ? `<td class="n">${i.kind === 'gift_card' ? 'No GST' : percent(i.gst_rate_percent)}</td>` : ''}<td class="n">${i.qty}</td>
<td class="n">${formatInr(i.unit_price_cents)}</td><td class="n">${formatInr(i.unit_price_cents * i.qty)}</td></tr>`
  )
  .join('')}</tbody></table></div>
<table class="totals">${totalRow('Subtotal', order.subtotal_cents)}${extra.map(([l, a]) => totalRow(l, a)).join('')}
${totalRow('Total', order.total_cents, 'sum')}
${giftCard ? totalRow('Paid with gift card', -giftCard) + totalRow('Left to pay', order.total_cents - giftCard) : ''}</table>
${
  taxed
    ? `${taxTable(lines, !place || !seller.state || place === seller.state)}<p class="soft">Prices include GST. Discount, shipping and fees are spread across the items by value. Tax is not payable on reverse charge.</p>`
    : ''
}</body></html>`;
}
