import { orderTaxLines, PAYMENT_LABELS, placeOfSupply } from './invoices';
import type { FullOrder } from './orders';
import type { PosSettings } from './pos';
import { formatInr, type Settings } from './settings';
import { escapeHtml as e } from './text';

type Seller = Settings['business'] & { store_name: string };
type Options = { gift: boolean; refund?: FullOrder['refunds'][number]; print: boolean };

const time = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(iso));

const METHODS: Record<string, string> = { ...PAYMENT_LABELS, gift_card: 'Gift card', credit: 'Store credit', original: 'To the online payment' };

/** A bill on a paper roll. Everything is black, because these printers have no grey. */
export function renderReceipt(order: any, items: any[], full: FullOrder, settings: Settings, pos: PosSettings, { gift, refund, print }: Options): string {
  // An invoice keeps the seller as they were when it was made.
  const seller: Seller = order.invoice_seller
    ? JSON.parse(order.invoice_seller)
    : { ...settings.business, store_name: settings.store_name };
  const taxed = Boolean(seller.gstin) && order.tax_cents > 0;
  const place = placeOfSupply(order, seller);
  const local = !place || !seller.state || place === seller.state;
  const row = (label: string, value: string, cls = '') => `<tr class="${cls}"><td>${label}</td><td class="n">${value}</td></tr>`;
  const amount = (cents: number) => formatInr(cents);
  const { till } = full;
  const phone = settings.storefront.contact_phone;
  const title = refund ? 'Refund' : gift ? 'Gift receipt' : !order.invoice_number ? 'Receipt' : taxed ? 'Tax invoice' : seller.gstin ? 'Bill of supply' : 'Bill';

  const saved = items.reduce((sum, i) => sum + (i.full_price_cents ? Math.max(i.full_price_cents - i.unit_price_cents, 0) * i.qty : 0), 0) + (order.discount_amount_cents || 0);
  const paid = (till?.payments ?? []).filter((p) => p.amount_cents > 0);
  const change = paid.reduce((sum, p) => sum + (p.received_cents ? p.received_cents - p.amount_cents : 0), 0);
  const back = refund && till?.payments.find((p) => p.refund_id === refund.id);

  const lines = items
    .map((i) => {
      const cut = i.full_price_cents && i.full_price_cents > i.unit_price_cents ? ` <s>${amount(i.full_price_cents)}</s>` : '';
      const detail = [`${i.qty} x ${amount(i.unit_price_cents)}${cut}`, taxed && i.hsn_code ? `HSN ${e(i.hsn_code)}` : '', taxed && i.kind !== 'gift_card' ? `GST ${i.gst_rate_percent ?? 0}%` : '']
        .filter(Boolean)
        .join(', ');
      return `<tr><td>${e(i.title)}<br><small>${gift ? `Quantity ${i.qty}` : detail}</small>${i.note ? `<br><small>${e(i.note)}</small>` : ''}</td>
<td class="n">${gift ? '' : amount(i.unit_price_cents * i.qty)}</td></tr>`;
    })
    .join('');

  const taxes = taxed
    ? orderTaxLines(order)
        .filter((l) => !l.gift_card && l.tax_cents)
        .flatMap((l) => {
          if (!local) return [row(`IGST ${l.rate}% on ${amount(l.gross_cents - l.tax_cents)}`, amount(l.tax_cents))];
          const half = Math.floor(l.tax_cents / 2);
          return [
            row(`CGST ${l.rate / 2}% on ${amount(l.gross_cents - l.tax_cents)}`, amount(half)),
            row(`SGST ${l.rate / 2}%`, amount(l.tax_cents - half)),
          ];
        })
        .join('')
    : '';

  const cards = refund || gift ? [] : full.gift_cards;
  const body = refund
    ? `<table>${row('<b>Money returned</b>', `<b>${amount(refund.amount_cents)}</b>`)}
${back ? row('How', e(METHODS[back.method] ?? back.method)) : ''}${refund.credit_note ? row('Credit note', e(refund.credit_note.number)) : ''}</table>`
    : `<table>${lines}</table>
${
  gift
    ? ''
    : `<hr><table>${row('Subtotal', amount(order.subtotal_cents))}
${order.discount_amount_cents ? row(e(order.discount_code || 'Discount'), `-${amount(order.discount_amount_cents)}`) : ''}
${order.shipping_cents ? row('Shipping', amount(order.shipping_cents)) : ''}
${row('Total', amount(order.total_cents), 'sum')}</table>
${taxes ? `<table class="small"><tr><td colspan="2">The total includes</td></tr>${taxes}</table>` : ''}
${
  paid.length
    ? `<hr><table>${paid.map((p) => row(e(METHODS[p.method] ?? p.method) + (p.reference ? ` <small>${e(p.reference)}</small>` : ''), amount(p.received_cents ?? p.amount_cents))).join('')}
${change ? row('Change', amount(change)) : ''}</table>`
    : ''
}
${saved ? `<p class="c"><b>You saved ${amount(saved)}</b></p>` : ''}`
}
${cards.map((g) => `<div class="card">Gift card worth ${amount(g.amount_cents)}<br><b>${e(g.code)}</b></div>`).join('')}`;

  const buyer = [order.buyer_company || order.shipping_name, order.shipping_phone, order.buyer_gstin && `GSTIN ${order.buyer_gstin}`].filter(Boolean);
  return `<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>${e(title)} ${e(order.invoice_number || order.number)}</title><style>
@page{size:${pos.paper_mm}mm auto;margin:0}*{box-sizing:border-box}
body{width:${pos.paper_mm}mm;margin:0 auto;padding:4mm ${pos.paper_mm === 58 ? 2 : 4}mm 8mm;background:#fff;color:#000;font:${pos.paper_mm === 58 ? 11 : 12.5}px/1.4 system-ui,'Noto Sans',sans-serif;overflow-wrap:anywhere}
h1{font-size:1.35em;margin:0}h2{font-size:1em;margin:2mm 0 0}p{margin:2mm 0}.c{text-align:center}.pre{white-space:pre-line}
table{width:100%;border-collapse:collapse}td{padding:.6mm 0;vertical-align:top}.n{text-align:right;white-space:nowrap;padding-left:2mm;font-variant-numeric:tabular-nums}
.sum td{font-size:1.3em;font-weight:700}small,.small{font-size:.88em}hr{border:0;border-top:1px dashed #000;margin:2mm 0}
.card{border:1px solid #000;padding:2mm;margin-top:2mm;text-align:center}.card b{font-size:1.15em}
button{display:block;margin:6mm auto 0;font:inherit;padding:2mm 4mm;border:1px solid #000;border-radius:2mm;background:#fff;color:#000}
@media print{button{display:none}}</style></head><body>
<div class="c"><h1>${e(seller.store_name)}</h1>
${seller.legal_name && seller.legal_name !== seller.store_name ? `<div>${e(seller.legal_name)}</div>` : ''}
${pos.header ? `<div class="pre">${e(pos.header)}</div>` : ''}
<div class="pre">${e(seller.address)}</div>
${phone ? `<div>${e(phone)}</div>` : ''}${seller.gstin ? `<div>GSTIN ${e(seller.gstin)}</div>` : ''}
<h2>${title}</h2></div><hr>
<table>${order.invoice_number && !gift ? row('Bill number', e(order.invoice_number)) : ''}${row('Order', e(order.number))}
${row('Date', time(refund?.created_at ?? order.created_at))}
${till?.staff ? row('Served by', e(till.staff)) : ''}${till?.location ? row('At', e(till.location)) : ''}</table>
${buyer.length && !gift ? `<p>${buyer.map((b) => e(String(b))).join('<br>')}</p>` : ''}
<hr>${body}
${pos.footer && !refund ? `<hr><p class="c pre">${e(pos.footer)}</p>` : ''}
<button onclick="print()">Print</button>${print ? '<script>addEventListener("load",()=>print())</script>' : ''}</body></html>`;
}
