'use client';

import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { History, ReceiptText } from 'lucide-react';
import { EmptyState } from '@/components/empty-state';
import { METHODS } from '@/components/admin/orders';
import { Panel } from '@/components/admin/panel';
import { Loading, Notice, Section, SelectField, TextField } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { dateTime, money } from '@/lib/format';
import { pos, type Shift } from '@/lib/pos/api';
import { printPage } from '@/lib/pos/device';
import { shiftPaper, summaryPaper } from '@/lib/pos/print';
import { usePos } from '@/lib/pos/use-pos';
import { RUPEES, rupees } from './dialogs';
import { Row } from './sell';

export function RegisterView() {
  const { rights } = usePos();
  return (
    <div className="space-y-5">
      <h1 className="sr-only">Register</h1>
      <Drawer />
      {rights.prices && <Summary />}
      {rights.prices && <Past />}
    </div>
  );
}

const problemOf = (error: Error | null) => error && <Notice tone="error">{error instanceof TypeError ? 'Could not reach the store' : error.message}</Notice>;

function Drawer() {
  const { boot, till, refresh } = usePos();
  const { shift } = boot;
  const [cash, setCash] = useState('');
  const [open, setOpen] = useState<'in' | 'out' | 'close' | null>(null);
  const start = useMutation({
    mutationFn: () => pos.openShift({ ...till, opening_cents: rupees(cash) ?? 0 }),
    onSuccess: () => {
      setCash('');
      refresh();
    },
  });
  if (!shift) {
    return (
      <Section title={`${till.register} is closed`} text="Open it to know at the end of the day if the cash is right. You can also sell without it.">
        <form
          className="flex max-w-md items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            start.mutate();
          }}
        >
          <div className="min-w-0 flex-1">
            <TextField label="Cash in the drawer now, in ₹" {...RUPEES} required value={cash} onChange={(e) => setCash(e.target.value)} />
          </div>
          <Button type="submit" disabled={start.isPending}>
            Open
          </Button>
        </form>
        {problemOf(start.error)}
      </Section>
    );
  }
  return (
    <Section title={`${shift.register} is open`} text={`Since ${dateTime(shift.opened_at)}, by ${shift.opened_by}`}>
      <ShiftNumbers shift={shift} />
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={() => setOpen('close')}>Count and close</Button>
        <Button variant="outline" onClick={() => setOpen('in')}>
          Put cash in
        </Button>
        <Button variant="outline" onClick={() => setOpen('out')}>
          Take cash out
        </Button>
        <Button variant="outline" onClick={() => printPage({ html: shiftPaper(shift, boot) })}>
          Print
        </Button>
      </div>
      <Panel open={open === 'in' || open === 'out'} onClose={() => setOpen(null)} title={open === 'in' ? 'Put cash in' : 'Take cash out'}>
        <Move shift={shift} sign={open === 'in' ? 1 : -1} onDone={() => setOpen(null)} />
      </Panel>
      <Panel open={open === 'close'} onClose={() => setOpen(null)} title={`Close ${shift.register}`}>
        <Close shift={shift} onDone={() => setOpen(null)} />
      </Panel>
    </Section>
  );
}

function ShiftNumbers({ shift: s }: { shift: Shift }) {
  return (
    <div className="max-w-md space-y-1.5">
      <Row label={s.sales === 1 ? '1 sale' : `${s.sales} sales`} value={money(s.methods.reduce((sum, m) => sum + m.sales_cents, 0))} />
      {s.methods.map((m) => (
        <Row key={m.method} label={METHODS[m.method] ?? m.method} value={m.refunds_cents ? `${money(m.sales_cents)}, ${money(-m.refunds_cents)} returned` : money(m.sales_cents)} />
      ))}
      <div className="space-y-1.5 border-t pt-2">
        <Row label="Cash at the start" value={money(s.opening_cents)} />
        {s.moves.map((m, i) => (
          <Row key={i} label={`${m.reason}, ${m.staff}`} value={money(m.amount_cents)} />
        ))}
        <Row label={s.closed_at ? 'Cash expected' : 'Cash in the drawer'} value={money(s.expected_cents)} strong />
        {s.counted_cents !== null && (
          <>
            <Row label="Counted" value={money(s.counted_cents)} />
            <Row label="Difference" value={money(s.counted_cents - s.expected_cents)} />
          </>
        )}
        {s.note && <p>{s.note}</p>}
      </div>
    </div>
  );
}

function Move({ shift, sign, onDone }: { shift: Shift; sign: 1 | -1; onDone: () => void }) {
  const { refresh } = usePos();
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const save = useMutation({
    mutationFn: () => pos.moveCash(shift.id, { amount_cents: sign * (rupees(amount) ?? 0), reason: reason.trim() }),
    onSuccess: () => {
      refresh();
      onDone();
    },
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <TextField label="Amount in ₹" {...RUPEES} required value={amount} onChange={(e) => setAmount(e.target.value)} />
      <TextField label="Reason" required maxLength={200} placeholder={sign > 0 ? 'Such as change from the bank' : 'Such as tea, or paid the courier'} value={reason} onChange={(e) => setReason(e.target.value)} />
      {problemOf(save.error)}
      <Button type="submit" disabled={save.isPending || !rupees(amount)}>
        Save
      </Button>
    </form>
  );
}

const NOTES = [500, 200, 100, 50, 20, 10, 5, 2, 1];

function Close({ shift, onDone }: { shift: Shift; onDone: () => void }) {
  const { boot, refresh, waiting } = usePos();
  const [pieces, setPieces] = useState<Record<number, string>>({});
  const [typed, setTyped] = useState('');
  const [note, setNote] = useState('');
  const sum = NOTES.reduce((n, value) => n + value * 100 * (Number(pieces[value]) || 0), 0);
  const counted = typed.trim() ? rupees(typed) : sum || null;
  const close = useMutation({
    mutationFn: () => pos.closeShift(shift.id, { counted_cents: counted ?? 0, note: note.trim() }),
    onSuccess: (closed) => {
      printPage({ html: shiftPaper(closed, boot) });
      refresh();
      onDone();
    },
  });
  const off = counted === null ? 0 : counted - shift.expected_cents;
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        close.mutate();
      }}
    >
      {waiting.length > 0 && <Notice tone="error">Some sales are not sent to the store yet. Send them first, so that they count for this shift.</Notice>}
      <fieldset>
        <legend className="mb-2 font-medium">How many of each?</legend>
        <div className="grid grid-cols-3 gap-3">
          {NOTES.map((value) => (
            <TextField key={value} label={`₹${value}`} type="number" inputMode="numeric" min={0} placeholder="0" value={pieces[value] ?? ''} onChange={(e) => setPieces((p) => ({ ...p, [value]: e.target.value }))} />
          ))}
        </div>
      </fieldset>
      <TextField label="Cash counted, in ₹" {...RUPEES} required value={typed || (sum ? String(sum / 100) : '')} onChange={(e) => setTyped(e.target.value)} />
      <div className="space-y-1">
        <Row label="Should be in the drawer" value={money(shift.expected_cents)} />
        {counted !== null && <Row label={off === 0 ? 'It is right' : off > 0 ? 'Too much' : 'Missing'} value={money(Math.abs(off))} strong />}
      </div>
      <TextField label="Note (optional)" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      {problemOf(close.error)}
      <Button type="submit" disabled={close.isPending || counted === null}>
        Close and print
      </Button>
    </form>
  );
}

const DAY = 86_400_000;
const INDIA = 5.5 * 3_600_000;
const PERIODS: Record<string, { label: string; from: number; to: number }> = {
  today: { label: 'Today', from: 0, to: 1 },
  yesterday: { label: 'Yesterday', from: -1, to: 0 },
  week: { label: 'Last 7 days', from: -6, to: 1 },
  month: { label: 'Last 30 days', from: -29, to: 1 },
};

function Summary() {
  const { boot } = usePos();
  const [period, setPeriod] = useState('today');
  const { from, to, label } = PERIODS[period];
  // Days start at midnight in India, whatever the clock of the device says.
  const midnight = Math.floor((Date.now() + INDIA) / DAY) * DAY - INDIA;
  const range = [from, to].map((days) => new Date(midnight + days * DAY).toISOString()) as [string, string];
  const { data: s, error, isLoading } = useQuery({ queryKey: ['pos', 'summary', ...range], queryFn: () => pos.summary(...range), staleTime: 0 });
  return (
    <Section
      title="Sales of all registers"
      action={
        s && (
          <Button variant="outline" size="sm" onClick={() => printPage({ html: summaryPaper(s, label, boot) })}>
            Print
          </Button>
        )
      }
    >
      <div className="mb-4 max-w-52">
        <SelectField label="When" value={period} onChange={(e) => setPeriod(e.target.value)}>
          {Object.entries(PERIODS).map(([key, p]) => (
            <option key={key} value={key}>
              {p.label}
            </option>
          ))}
        </SelectField>
      </div>
      {isLoading && <Loading />}
      {problemOf(error)}
      {s && !s.sales && !s.refunds_cents && !s.methods.length && <EmptyState inside icon={ReceiptText} title="No sales in this period" text="What all registers sell is added up here." />}
      {s && (s.sales > 0 || s.refunds_cents !== 0 || s.methods.length > 0) && (
        <div className="grid gap-6 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Row label={s.sales === 1 ? '1 sale' : `${s.sales} sales`} value={money(s.total_cents)} strong />
            {s.discount_cents > 0 && <Row label="Discounts in it" value={money(s.discount_cents)} />}
            {boot.gst_registered && <Row label="GST in it" value={money(s.tax_cents)} />}
            <Row label="Refunds" value={money(s.refunds_cents)} />
            <div className="space-y-1.5 border-t pt-2">
              {s.methods.map((m) => (
                <Row key={m.method} label={METHODS[m.method] ?? m.method} value={money(m.sales_cents + m.refunds_cents)} />
              ))}
              {s.staff.map((p) => (
                <Row key={p.staff} label={`${p.staff}, ${p.sales === 1 ? '1 sale' : `${p.sales} sales`}`} value={money(p.total_cents)} />
              ))}
            </div>
          </div>
          {s.items.length > 0 && (
            <div>
              <h3 className="mb-2 font-medium">Sold most</h3>
              <div className="space-y-1.5">
                {s.items.map((i, n) => (
                  <Row key={n} label={`${i.qty} × ${i.title}`} value={money(i.total_cents)} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Section>
  );
}

function Past() {
  const { boot } = usePos();
  const [open, setOpen] = useState<Shift | null>(null);
  const shifts = useQuery({ queryKey: ['pos', 'shifts'], queryFn: pos.shifts, staleTime: 0 });
  const closed = shifts.data?.items.filter((s) => s.closed_at) ?? [];
  if (!shifts.data) return null;
  if (!closed.length) {
    return (
      <Section title="Past shifts">
        <EmptyState inside icon={History} title="No past shifts" text="When someone closes a register, its count is listed here." />
      </Section>
    );
  }
  return (
    <Section title="Past shifts">
      <ul className="-my-2 divide-y">
        {closed.map((s) => {
          const off = (s.counted_cents ?? 0) - s.expected_cents;
          return (
            <li key={s.id}>
              <button type="button" className="flex min-h-14 w-full items-center justify-between gap-3 py-2 text-left hover:underline" onClick={() => setOpen(s)}>
                <span className="min-w-0">
                  <span className="block font-medium">{s.register}</span>
                  <span className="text-muted-foreground">
                    {dateTime(s.closed_at!)}, {s.closed_by}
                  </span>
                </span>
                <span className={off ? 'shrink-0 text-warning' : 'shrink-0 text-muted-foreground'}>{off ? `${money(Math.abs(off))} ${off > 0 ? 'too much' : 'missing'}` : 'Right'}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <Panel open={open !== null} onClose={() => setOpen(null)} title={open?.register ?? ''}>
        {open && (
          <div className="space-y-4">
            <p className="text-muted-foreground">
              {dateTime(open.opened_at)} to {dateTime(open.closed_at!)}
            </p>
            <ShiftNumbers shift={open} />
            <Button variant="outline" onClick={() => printPage({ html: shiftPaper(open, boot) })}>
              Print
            </Button>
          </div>
        )}
      </Panel>
    </Section>
  );
}
