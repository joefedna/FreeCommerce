// Papers that the till prints by itself. The bill comes from the store.
import { METHODS } from '@/components/admin/orders';
import { dateTime, money } from '../format';
import type { Boot, PosSummary, SalePayment, Shift } from './api';
import type { Cart } from './cart';

const e = (text: string) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const row = (label: string, value: string, bold = false) => `<tr${bold ? ' class="b"' : ''}><td>${e(label)}</td><td class="n">${e(value)}</td></tr>`;
const table = (rows: string[]) => (rows.length ? `<table>${rows.join('')}</table><hr>` : '');

const paper = (boot: Boot, title: string, body: string) => {
  const width = boot.settings.paper_mm;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>${e(title)}</title><style>
@page{size:${width}mm auto;margin:0}
body{width:${width - 8}mm;margin:0 auto;padding:4mm 0;font:${width === 58 ? 11 : 12}px/1.4 system-ui,sans-serif;color:#000;background:#fff}
h1{font-size:16px;text-align:center;margin:0}p{margin:2px 0;text-align:center}hr{border:0;border-top:1px dashed #000;margin:6px 0}
table{width:100%;border-collapse:collapse}td{padding:1px 0;vertical-align:top}.n{text-align:right;white-space:nowrap;padding-left:6px}.b{font-weight:700}
</style><h1>${e(boot.store_name)}</h1><p>${e(title)}</p><hr>${body}</html>`;
};

/** For a sale without network. The bill with its number can be printed later, from the orders. */
export function slipOf(
  { cart, total_cents, discount_cents, change_cents, payments }: { cart: Cart; total_cents: number; discount_cents: number; change_cents: number; payments: SalePayment[] },
  boot: Boot,
  register: string,
  staff: string | null
) {
  return paper(
    boot,
    'Payment slip, not a tax invoice',
    `<p>${e(dateTime(new Date().toISOString()))}</p><p>${e([register, staff].filter(Boolean).join(', '))}</p><hr>` +
      table(cart.lines.map((l) => row(`${l.qty} x ${l.title}`, money(l.price_cents * l.qty)))) +
      table([
        ...(discount_cents ? [row('Discount', `-${money(discount_cents)}`)] : []),
        ...(cart.shipping_cents ? [row('Shipping', money(cart.shipping_cents))] : []),
        row('Total', money(total_cents), true),
        ...payments.map((p) => row(METHODS[p.method], money(p.received_cents ?? p.amount_cents))),
        ...(change_cents ? [row('Change', money(change_cents))] : []),
      ]) +
      `<p>Ask us for the bill with its number later.</p>`
  );
}

export const shiftPaper = (s: Shift, boot: Boot) =>
  paper(
    boot,
    s.closed_at ? 'Shift report' : 'Shift so far',
    table([
      row('Register', s.register),
      row('Opened', dateTime(s.opened_at)),
      row('By', s.opened_by),
      ...(s.closed_at ? [row('Closed', dateTime(s.closed_at)), row('By', s.closed_by ?? '')] : []),
      row('Sales', String(s.sales)),
    ]) +
      table(s.methods.flatMap((m) => [row(METHODS[m.method] ?? m.method, money(m.sales_cents)), ...(m.refunds_cents ? [row('  Refunds', money(m.refunds_cents))] : [])])) +
      table([row('Cash at the start', money(s.opening_cents)), ...s.moves.map((m) => row(m.reason, money(m.amount_cents)))]) +
      table([
        row('Cash expected', money(s.expected_cents), true),
        ...(s.counted_cents !== null ? [row('Cash counted', money(s.counted_cents), true), row('Difference', money(s.counted_cents - s.expected_cents), true)] : []),
      ]) +
      (s.note ? `<p>${e(s.note)}</p>` : '')
  );

export const summaryPaper = (s: PosSummary, title: string, boot: Boot) =>
  paper(
    boot,
    `Sales, ${title.toLowerCase()}`,
    table([
      row('Sales', String(s.sales)),
      row('Total', money(s.total_cents), true),
      row('Discounts in it', money(s.discount_cents)),
      row('GST in it', money(s.tax_cents)),
      row('Refunds', money(s.refunds_cents)),
    ]) +
      table(s.methods.map((m) => row(METHODS[m.method] ?? m.method, money(m.sales_cents + m.refunds_cents)))) +
      table(s.staff.map((p) => row(`${p.staff}, ${p.sales}`, money(p.total_cents)))) +
      table(s.items.map((i) => row(`${i.qty} x ${i.title}`, money(i.total_cents))))
  );
