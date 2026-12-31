import type { Database } from '../db';
import { toCsv } from './csv';
import { creditLines, orderTaxLines, placeOfSupply } from './invoices';
import { split, type TaxLine } from './tax';

// Builds the tables of GSTR-1 as the CSV files that the GST portal's offline tool imports.
// https://www.gst.gov.in/download/returns

/** Inter-state sales to consumers above this are listed one by one (Rs 1 lakh since August 2024). */
const LARGE_INVOICE = 1_00_000_00;

const STATE_CODES: Record<string, string> = {
  'Jammu and Kashmir': '01-Jammu & Kashmir',
  'Himachal Pradesh': '02-Himachal Pradesh',
  Punjab: '03-Punjab',
  Chandigarh: '04-Chandigarh',
  Uttarakhand: '05-Uttarakhand',
  Haryana: '06-Haryana',
  Delhi: '07-Delhi',
  Rajasthan: '08-Rajasthan',
  'Uttar Pradesh': '09-Uttar Pradesh',
  Bihar: '10-Bihar',
  Sikkim: '11-Sikkim',
  'Arunachal Pradesh': '12-Arunachal Pradesh',
  Nagaland: '13-Nagaland',
  Manipur: '14-Manipur',
  Mizoram: '15-Mizoram',
  Tripura: '16-Tripura',
  Meghalaya: '17-Meghalaya',
  Assam: '18-Assam',
  'West Bengal': '19-West Bengal',
  Jharkhand: '20-Jharkhand',
  Odisha: '21-Odisha',
  Chhattisgarh: '22-Chhattisgarh',
  'Madhya Pradesh': '23-Madhya Pradesh',
  Gujarat: '24-Gujarat',
  'Dadra and Nagar Haveli and Daman and Diu': '26-Dadra & Nagar Haveli & Daman & Diu',
  Maharashtra: '27-Maharashtra',
  Karnataka: '29-Karnataka',
  Goa: '30-Goa',
  // The offline tool spells it this way.
  Lakshadweep: '31-Lakshdweep',
  Kerala: '32-Kerala',
  'Tamil Nadu': '33-Tamil Nadu',
  Puducherry: '34-Puducherry',
  'Andaman and Nicobar Islands': '35-Andaman & Nicobar Islands',
  Telangana: '36-Telangana',
  'Andhra Pradesh': '37-Andhra Pradesh',
  Ladakh: '38-Ladakh',
};

const HEADERS = {
  b2b: ['GSTIN/UIN of Recipient', 'Receiver Name', 'Invoice Number', 'Invoice date', 'Invoice Value', 'Place Of Supply', 'Reverse Charge', 'Applicable % of Tax Rate', 'Invoice Type', 'E-Commerce GSTIN', 'Rate', 'Taxable Value', 'Cess Amount'],
  b2cl: ['Invoice Number', 'Invoice date', 'Invoice Value', 'Place Of Supply', 'Applicable % of Tax Rate', 'Rate', 'Taxable Value', 'Cess Amount', 'E-Commerce GSTIN'],
  b2cs: ['Type', 'Place Of Supply', 'Rate', 'Applicable % of Tax Rate', 'Taxable Value', 'Cess Amount', 'E-Commerce GSTIN'],
  cdnr: ['GSTIN/UIN of Recipient', 'Receiver Name', 'Note Number', 'Note Date', 'Note Type', 'Place Of Supply', 'Reverse Charge', 'Note Supply Type', 'Note Value', 'Applicable % of Tax Rate', 'Rate', 'Taxable Value', 'Cess Amount'],
  cdnur: ['UR Type', 'Note Number', 'Note Date', 'Note Type', 'Place Of Supply', 'Note Value', 'Applicable % of Tax Rate', 'Rate', 'Taxable Value', 'Cess Amount'],
  hsn_b2b: ['HSN', 'Description', 'UQC', 'Total Quantity', 'Total Value', 'Taxable Value', 'Integrated Tax Amount', 'Central Tax Amount', 'State/UT Tax Amount', 'Cess Amount', 'Rate'],
  hsn_b2c: ['HSN', 'Description', 'UQC', 'Total Quantity', 'Total Value', 'Taxable Value', 'Integrated Tax Amount', 'Central Tax Amount', 'State/UT Tax Amount', 'Cess Amount', 'Rate'],
  docs: ['Nature of Document', 'Sr. No. From', 'Sr. No. To', 'Total Number', 'Cancelled'],
} as const;
export const SECTIONS = Object.keys(HEADERS) as [keyof typeof HEADERS, ...(keyof typeof HEADERS)[]];
export type Section = keyof typeof HEADERS;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const IST = 330 * 60_000;
const day = (iso: string) => {
  const d = new Date(Date.parse(iso) + IST);
  return `${String(d.getUTCDate()).padStart(2, '0')}-${MONTHS[d.getUTCMonth()]}-${d.getUTCFullYear()}`;
};
const rupees = (paise: number) => (paise / 100).toFixed(2);

/** The start and end of a month in Indian time, "2026-08". */
export function monthRange(month: string): [string, string] {
  const [y, m] = month.split('-').map(Number);
  return [Date.UTC(y, m - 1, 1), Date.UTC(y, m, 1)].map((t) => new Date(t - IST).toISOString()) as [string, string];
}

type HsnRow = { hsn: string; rate: number; qty: number; gross: number; igst: number; half: number };

export async function gstReport(db: Database, month: string) {
  const [from, to] = monthRange(month);
  const invoices = await db.query<any>(
    `SELECT * FROM orders WHERE invoice_number IS NOT NULL AND invoice_date >= ? AND invoice_date < ? ORDER BY invoice_date, invoice_number`,
    [from, to]
  );
  const notes = await db.query<any>(
    `SELECT o.*, r.amount_cents AS note_cents, r.credit_note_number, r.credit_note_date
     FROM refunds r JOIN orders o ON o.id = r.order_id
     WHERE r.credit_note_number IS NOT NULL AND r.status = 'succeeded' AND r.credit_note_date >= ? AND r.credit_note_date < ?
     ORDER BY r.credit_note_date, r.credit_note_number`,
    [from, to]
  );
  const items = await db.query<any>(
    `SELECT * FROM order_items WHERE kind != 'gift_card' AND order_id IN (SELECT value FROM json_each(?))`,
    [JSON.stringify([...new Set([...invoices, ...notes].map((o) => o.id))])]
  );

  const rows: Record<Section, unknown[][]> = {
    b2b: [], b2cl: [], b2cs: [], cdnr: [], cdnur: [], hsn_b2b: [], hsn_b2c: [], docs: [],
  };
  const small = new Map<string, { place: string; rate: number; taxable: number }>();
  const hsn = { hsn_b2b: new Map<string, HsnRow>(), hsn_b2c: new Map<string, HsnRow>() };
  const totals = { invoices: 0, credit_notes: 0, sales_cents: 0, taxable_cents: 0, igst_cents: 0, cgst_cents: 0, sgst_cents: 0, zero_rated_cents: 0 };
  const byRate = new Map<number, { rate: number; taxable_cents: number; tax_cents: number }>();
  const problems = new Set<string>();

  /** Adds one invoice, or takes away one credit note, from every running total. */
  function count(order: any, lines: TaxLine[], sign: 1 | -1) {
    const seller = JSON.parse(order.invoice_seller);
    const state = placeOfSupply(order, seller);
    const local = !state || !seller.state || state === seller.state;
    const own = items.filter((i) => i.order_id === order.id);
    const defaultRate = lines[0]?.rate ?? 0;
    for (const line of lines) {
      const taxable = line.gross_cents - line.tax_cents;
      const half = Math.floor(line.tax_cents / 2);
      totals.sales_cents += sign * line.gross_cents;
      if (line.rate === 0) totals.zero_rated_cents += sign * line.gross_cents;
      else {
        totals.taxable_cents += sign * taxable;
        if (local) {
          totals.cgst_cents += sign * half;
          totals.sgst_cents += sign * (line.tax_cents - half);
        } else totals.igst_cents += sign * line.tax_cents;
        const r = byRate.get(line.rate) ?? { rate: line.rate, taxable_cents: 0, tax_cents: 0 };
        r.taxable_cents += sign * taxable;
        r.tax_cents += sign * line.tax_cents;
        byRate.set(line.rate, r);
      }

      const sold = own.filter((i) => (i.gst_rate_percent ?? defaultRate) === line.rate);
      const weights = sold.map((i) => i.qty * i.unit_price_cents);
      const gross = split(line.gross_cents, weights);
      const tax = split(line.tax_cents, weights);
      const table = hsn[order.buyer_gstin ? 'hsn_b2b' : 'hsn_b2c'];
      sold.forEach((item, i) => {
        if (!item.hsn_code) problems.add(item.title);
        const key = `${item.hsn_code ?? ''}|${line.rate}`;
        const row = table.get(key) ?? { hsn: item.hsn_code ?? '', rate: line.rate, qty: 0, gross: 0, igst: 0, half: 0 };
        // A partial refund changes the value, not how many were sold.
        row.qty += sign === 1 ? item.qty : order.note_cents === order.total_cents ? -item.qty : 0;
        row.gross += sign * gross[i];
        if (local) row.half += (sign * tax[i]) / 2;
        else row.igst += sign * tax[i];
        table.set(key, row);
      });
    }
  }

  const goods = (lines: TaxLine[]) => lines.filter((l) => !l.gift_card);
  const value = (lines: TaxLine[]) => goods(lines).reduce((sum, l) => sum + l.gross_cents, 0);
  const isLarge = (order: any) => {
    const seller = JSON.parse(order.invoice_seller);
    const state = placeOfSupply(order, seller);
    return Boolean(state && seller.state && state !== seller.state) && value(orderTaxLines(order)) > LARGE_INVOICE;
  };
  const placeOf = (order: any) => {
    const state = placeOfSupply(order, JSON.parse(order.invoice_seller));
    if (!state) problems.add('Set your state on the Settings page, under GST and invoices');
    return state ? STATE_CODES[state] : '';
  };
  const addSmall = (place: string, line: TaxLine, sign: 1 | -1) => {
    const key = `${place}|${line.rate}`;
    const row = small.get(key) ?? { place, rate: line.rate, taxable: 0 };
    row.taxable += sign * (line.gross_cents - line.tax_cents);
    small.set(key, row);
  };

  for (const order of invoices) {
    // An invoice for an order that was canceled only appears in the list of documents.
    if (order.status === 'canceled') continue;
    const lines = goods(orderTaxLines(order));
    const place = placeOf(order);
    const total = rupees(value(lines));
    totals.invoices++;
    count(order, lines, 1);
    for (const line of lines.filter((l) => l.rate > 0)) {
      const taxable = rupees(line.gross_cents - line.tax_cents);
      if (order.buyer_gstin) {
        rows.b2b.push([order.buyer_gstin, order.buyer_company || order.shipping_name, order.invoice_number, day(order.invoice_date), total, place, 'N', '', 'Regular B2B', '', line.rate, taxable, '']);
      } else if (isLarge(order)) {
        rows.b2cl.push([order.invoice_number, day(order.invoice_date), total, place, '', line.rate, taxable, '', '']);
      } else addSmall(place, line, 1);
    }
  }

  for (const note of notes) {
    if (note.status === 'canceled') continue;
    const lines = goods(creditLines(note, note.note_cents));
    const place = placeOf(note);
    const total = rupees(value(lines));
    totals.credit_notes++;
    count(note, lines, -1);
    for (const line of lines.filter((l) => l.rate > 0)) {
      const taxable = rupees(line.gross_cents - line.tax_cents);
      if (note.buyer_gstin) {
        rows.cdnr.push([note.buyer_gstin, note.buyer_company || note.shipping_name, note.credit_note_number, day(note.credit_note_date), 'C', place, 'N', 'Regular B2B', total, '', line.rate, taxable, '']);
      } else if (isLarge(note)) {
        rows.cdnur.push(['B2CL', note.credit_note_number, day(note.credit_note_date), 'C', place, total, '', line.rate, taxable, '']);
      } else addSmall(place, line, -1);
    }
  }

  // Refunds of small consumer sales are not listed. They lower the sales of the same state and rate.
  rows.b2cs = [...small.values()]
    .filter((r) => r.taxable !== 0)
    .sort((a, b) => a.place.localeCompare(b.place) || a.rate - b.rate)
    .map((r) => ['OE', r.place, r.rate, '', rupees(r.taxable), '', '']);
  for (const key of ['hsn_b2b', 'hsn_b2c'] as const) {
    rows[key] = [...hsn[key].values()]
      .sort((a, b) => a.hsn.localeCompare(b.hsn) || a.rate - b.rate)
      .map((r) => [r.hsn, '', 'NOS-NUMBERS', r.qty.toFixed(2), rupees(r.gross), rupees(r.gross - r.igst - 2 * r.half), rupees(r.igst), rupees(r.half), rupees(r.half), '', r.rate]);
  }
  const series = (label: string, numbers: string[], canceled: number) => {
    const groups = new Map<string, string[]>();
    for (const n of numbers) {
      const prefix = n.slice(0, n.lastIndexOf('/') + 1);
      groups.set(prefix, [...(groups.get(prefix) ?? []), n]);
    }
    let left = canceled;
    for (const list of groups.values()) {
      list.sort((a, b) => a.length - b.length || a.localeCompare(b));
      const here = Math.min(left, list.length);
      left -= here;
      rows.docs.push([label, list[0], list[list.length - 1], list.length, here]);
    }
  };
  series('Invoices for outward supply', invoices.map((o) => o.invoice_number), invoices.filter((o) => o.status === 'canceled').length);
  series('Credit Note', notes.map((o) => o.credit_note_number), 0);

  const missing = [...problems];
  return {
    month,
    totals,
    by_rate: [...byRate.values()].sort((a, b) => a.rate - b.rate),
    sections: Object.fromEntries(SECTIONS.map((s) => [s, rows[s].length])) as Record<Section, number>,
    /** Things to fix before filing, such as products without an HSN code. */
    problems: missing.slice(0, 20),
    rows,
  };
}

export const sectionCsv = (report: Awaited<ReturnType<typeof gstReport>>, section: Section) =>
  toCsv([...HEADERS[section]], report.rows[section]);
