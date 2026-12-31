'use client';

import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Download, Receipt } from 'lucide-react';
import { api } from '@/lib/admin/api';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { money } from '@/lib/format';
import { DataTable } from './data-table';
import { Loading, Notice, PageButton, PageHeader, Section } from './ui';

const SECTIONS: Record<string, string> = {
  b2b: 'Sales to businesses with a GSTIN (b2b)',
  b2cl: 'Large sales to consumers in other states (b2cl)',
  b2cs: 'Other sales to consumers (b2cs)',
  cdnr: 'Credit notes to businesses (cdnr)',
  cdnur: 'Credit notes for large consumer sales (cdnur)',
  hsn_b2b: 'HSN summary, businesses (hsn)',
  hsn_b2c: 'HSN summary, consumers (hsn)',
  docs: 'Invoice and credit note numbers used (docs)',
};
/** The month that is due for filing, in local time. */
const lastMonth = () => {
  const d = new Date();
  d.setDate(0);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const before = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
};

export function Reports() {
  const [month, setMonth] = useState(lastMonth);
  const { data, error } = useQuery({
    queryKey: ['gst', month],
    queryFn: () => api.getGst(month),
    enabled: /^20\d\d-\d\d$/.test(month),
  });
  const save = useMutation({
    mutationFn: (section: string) => (section === 'orders' ? api.downloadOrders(month) : api.downloadGst(month, section)),
  });
  const failed = error ?? save.error;
  const t = data?.totals;

  return (
    <div className="space-y-4">
      <PageHeader title="Reports">
        <Input type="month" aria-label="Month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="w-auto" />
        <Button type="button" variant="outline" onClick={() => save.mutate('orders')} disabled={save.isPending}>
          <Download /> All orders
        </Button>
      </PageHeader>
      {failed && <Notice tone="error">{failed.message}</Notice>}
      {!data && !error && <Loading />}
      {data && t && (
        <>
          <Section title="GST for the month">
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {(
                [
                  ['Invoices', String(t.invoices)],
                  ['Credit notes', String(t.credit_notes)],
                  ['Sales, including GST', money(t.sales_cents)],
                  ['Taxable value', money(t.taxable_cents)],
                  ['IGST', money(t.igst_cents)],
                  ['CGST', money(t.cgst_cents)],
                  ['SGST', money(t.sgst_cents)],
                  ['Sales at 0%', money(t.zero_rated_cents)],
                ] as const
              ).map(([label, value]) => (
                <div key={label}>
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="text-lg font-semibold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-xs text-muted-foreground">
              Refunds are already taken off. Only invoiced orders count, by the date of the invoice.
            </p>
          </Section>
          {data.problems.length > 0 && (
            <Section title="Fix before you file">
              <p>These need an HSN code or another detail:</p>
              <ul className="list-disc pl-5 mt-1">
                {data.problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </Section>
          )}
          {data.by_rate.length > 0 && (
            <DataTable
              rows={data.by_rate}
              id={(r) => String(r.rate)}
              columns={[
                { label: 'GST rate', cell: (r) => `${r.rate}%` },
                { label: 'Taxable value', end: true, cell: (r) => money(r.taxable_cents) },
                { label: 'GST', end: true, cell: (r) => money(r.tax_cents) },
              ]}
            />
          )}
          <Section title="Files for GSTR-1">
            <p className="mb-3 text-muted-foreground">
              Import these into the{' '}
              <a className="underline underline-offset-4" href="https://www.gst.gov.in/download/returns" target="_blank" rel="noopener noreferrer">
                Returns Offline Tool
              </a>{' '}
              of the GST portal. Check them with your accountant before you file.
              {t.zero_rated_cents !== 0 && ' Type your sales at 0% into table 8 yourself: they are not in these files.'}
            </p>
            {Object.values(data.sections).every((n) => !n) ? (
              <EmptyState inside icon={Receipt} title="No invoices in this month" text="The files appear here once orders of the month have an invoice.">
                <Button type="button" variant="outline" onClick={() => setMonth(before(month))}>
                  See the month before
                </Button>
                <PageButton to="orders">Go to orders</PageButton>
              </EmptyState>
            ) : (
              <ul className="space-y-2">
                {Object.entries(SECTIONS)
                  .filter(([id]) => data.sections[id])
                  .map(([id, label]) => (
                    <li key={id} className="flex items-center justify-between gap-3">
                      <span>
                        {label}, {data.sections[id]} {data.sections[id] === 1 ? 'row' : 'rows'}
                      </span>
                      <Button type="button" variant="outline" onClick={() => save.mutate(id)} disabled={save.isPending}>
                        <Download /> CSV
                      </Button>
                    </li>
                  ))}
              </ul>
            )}
          </Section>
        </>
      )}
    </div>
  );
}
