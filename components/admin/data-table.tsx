'use client';

import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, ChevronsUpDown, ChevronUp } from 'lucide-react';
import { cn } from 'cn';
import { Checkbox } from '@/components/ui/checkbox';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useIsMobile } from '@/hooks/use-mobile';

export type Column<T> = {
  label: string;
  cell: (row: T) => ReactNode;
  /** Makes the column sortable by this value. */
  sort?: (row: T) => string | number;
  /** Numbers line up on the right. */
  end?: boolean;
  /** On a phone: next to the title, or left out. */
  phone?: 'top' | 'hide';
};

/**
 * Rows of records: a table on wide screens and a list on phones and tablets, where the first column becomes the title.
 * With onOpen, the whole row can be pressed.
 */
export function DataTable<T>({ rows, columns, id, onOpen, actions, limit, chosen, onChoose }: {
  rows: T[];
  /** How many to show, counted after sorting. */
  limit?: number;
  columns: Column<T>[];
  id: (row: T) => string;
  onOpen?: (row: T) => void;
  actions?: (row: T) => ReactNode;
  /** With both of these, rows can be ticked. */
  chosen?: string[];
  onChoose?: (ids: string[]) => void;
}) {
  // Next to the menu, a tablet has too little room for a table.
  const phone = useIsMobile(1024);
  const [order, setOrder] = useState<{ column: number; down: boolean } | null>(null);
  const by = order && columns[order.column].sort;
  const sorted = (by
    ? [...rows].sort((a, b) => {
        const [x, y] = [by(a), by(b)];
        const result = typeof x === 'string' ? x.localeCompare(String(y), 'en-IN') : x - Number(y);
        return order.down ? -result : result;
      })
    : rows
  ).slice(0, limit);
  const [first, ...others] = columns;
  const ticked = sorted.filter((row) => chosen?.includes(id(row))).length;
  const tick = (row: T) =>
    onChoose && (
      <Checkbox
        aria-label="Choose"
        className="relative z-10"
        checked={chosen!.includes(id(row))}
        onCheckedChange={(on) => onChoose(on === true ? [...chosen!, id(row)] : chosen!.filter((c) => c !== id(row)))}
      />
    );

  if (phone) {
    return (
      <ul className="divide-y overflow-hidden rounded-xl border bg-card text-sm">
        {sorted.map((row) => (
          <li key={id(row)} className={cn('relative p-4', onOpen && 'active:bg-muted/50')}>
            <div className="flex items-start gap-3">
              {tick(row)}
              <div className="min-w-0 flex-1 font-medium break-words">
                {onOpen ? (
                  // The button covers the whole row, so any part of it can be pressed.
                  <button type="button" className="text-left after:absolute after:inset-0" onClick={() => onOpen(row)}>
                    {first.cell(row)}
                  </button>
                ) : (
                  first.cell(row)
                )}
              </div>
              {others.filter((c) => c.phone === 'top').map((c) => (
                <div key={c.label} className="text-right tabular-nums">
                  <span className="sr-only">{c.label}: </span>
                  {c.cell(row)}
                </div>
              ))}
              {onOpen && <ChevronRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
            </div>
            <dl className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5">
              {others.filter((c) => !c.phone).map((c) => (
                <div key={c.label} className="flex min-w-0 items-baseline gap-1.5">
                  <dt className="shrink-0 text-muted-foreground">{c.label}</dt>
                  <dd className="min-w-0 break-words">{c.cell(row)}</dd>
                </div>
              ))}
            </dl>
            {actions && <div className="relative mt-3 flex flex-wrap gap-2">{actions(row)}</div>}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <Table className="[&_:is(td,th)]:px-4 [&_td]:py-3 [&_td]:whitespace-normal">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {onChoose && (
              <TableHead className="w-10">
                <Checkbox
                  aria-label="Choose all"
                  checked={ticked === 0 ? false : ticked === sorted.length ? true : 'indeterminate'}
                  onCheckedChange={(on) => onChoose(on === true ? sorted.map(id) : [])}
                />
              </TableHead>
            )}
            {columns.map((c, i) => {
              const active = order?.column === i;
              const Icon = !active ? ChevronsUpDown : order.down ? ChevronDown : ChevronUp;
              return (
                <TableHead
                  key={c.label}
                  className={cn('text-muted-foreground', c.end && 'text-right')}
                  aria-sort={active ? (order.down ? 'descending' : 'ascending') : undefined}
                >
                  {c.sort ? (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 rounded-sm hover:text-foreground"
                      onClick={() => setOrder({ column: i, down: active ? !order.down : false })}
                    >
                      {c.label}
                      <Icon className={cn('size-3.5', !active && 'opacity-40')} />
                    </button>
                  ) : (
                    c.label
                  )}
                </TableHead>
              );
            })}
            {actions && (
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {sorted.map((row) => (
            <TableRow key={id(row)} className={cn(onOpen && 'cursor-pointer')} onClick={onOpen && (() => onOpen(row))}>
              {onChoose && <TableCell onClick={(e) => e.stopPropagation()}>{tick(row)}</TableCell>}
              <TableCell className="font-medium">
                {/* The click travels up to the row. The button is here for the keyboard. */}
                {onOpen ? (
                  <button type="button" className="rounded-sm text-left">
                    {first.cell(row)}
                  </button>
                ) : (
                  first.cell(row)
                )}
              </TableCell>
              {others.map((c) => (
                <TableCell key={c.label} className={cn(c.end && 'text-right tabular-nums')}>
                  {c.cell(row)}
                </TableCell>
              ))}
              {actions && (
                <TableCell onClick={(e) => e.stopPropagation()}>
                  <div className="flex justify-end gap-2">{actions(row)}</div>
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
