'use client';

import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Boxes, ChartColumn, ChevronRight, Package } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { ChartContainer, ChartTooltip, type ChartConfig } from '@/components/ui/chart';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { api, type Analytics } from '@/lib/admin/api';
import { Link } from '@/components/link';
import { money } from '@/lib/format';
import { StoreChecklist } from './checklist';
import { UpdatesAlert } from './updates';
import { Filter, Loading, More, Notice, OpenStore, PageButton, PageHeader, Section } from './ui';

const whole = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});
const compact = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  notation: 'compact',
  maximumFractionDigits: 1,
});
const dayLabel = (day: string) =>
  new Date(`${day}T00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

export function Dashboard() {
  const [days, setDays] = useState(30);
  const { data, error } = useQuery({
    queryKey: ['analytics', days],
    queryFn: () => api.getAnalytics(days),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
  if (error) return <Notice tone="error">{error.message}</Notice>;
  if (!data) return <Loading />;

  const { checkouts, todo } = data;
  const tasks = [
    todo.payments_to_check && {
      page: 'orders?show=waiting',
      text: `${todo.payments_to_check} UPI ${todo.payments_to_check === 1 ? 'payment' : 'payments'} to check`,
    },
    todo.orders_to_ship && {
      page: 'orders?show=send',
      text: `${todo.orders_to_ship} ${todo.orders_to_ship === 1 ? 'order' : 'orders'} to ship`,
    },
    todo.cod_to_collect_cents && {
      page: 'orders',
      text: `${money(todo.cod_to_collect_cents)} in cash on delivery to collect`,
    },
    todo.returns_to_answer && {
      page: 'returns',
      text: `${todo.returns_to_answer} ${todo.returns_to_answer === 1 ? 'return' : 'returns'} to answer`,
    },
    todo.reviews_to_check && {
      page: 'reviews',
      text: `${todo.reviews_to_check} ${todo.reviews_to_check === 1 ? 'review' : 'reviews'} to check`,
    },
  ].filter((t): t is { page: string; text: string } => Boolean(t));

  return (
    <div className="space-y-5">
      <PageHeader title="Dashboard">
        <Filter label="Period" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
        </Filter>
      </PageHeader>

      <UpdatesAlert />
      <StoreChecklist />

      {tasks.length > 0 && (
        <Section title="To do">
          <ul className="-my-2 divide-y">
            {tasks.map((t) => (
              <li key={t.text}>
                <Link href={`/admin/${t.page}`} className="flex items-center justify-between gap-3 py-2.5 hover:underline">
                  {t.text}
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat
          label="Sales"
          value={whole.format(data.sales_cents / 100)}
          note={change(data.sales_cents, data.previous.sales_cents, days)}
        />
        <Stat
          label="Orders"
          value={String(data.orders)}
          note={change(data.orders, data.previous.orders, days)}
        />
        <Stat label="Average order" value={whole.format(data.average_order_cents / 100)} />
        <Stat
          label="Checkouts completed"
          value={checkouts.started ? `${Math.round((checkouts.completed / checkouts.started) * 100)}%` : '-'}
          note={`${checkouts.completed} of ${checkouts.started} started`}
        />
      </div>

      <Section title="Sales by day">
        {data.daily.some((d) => d.orders || d.sales_cents) ? (
          <>
            <SalesChart daily={data.daily} />
            <p className="mt-3 text-xs text-muted-foreground">
              Indian time. Refunds are taken off the day of the order, and canceled orders are left out.
            </p>
          </>
        ) : (
          <EmptyState inside icon={ChartColumn} title={`No sales in the last ${days} days`} text="Each day with an order shows here as a bar.">
            {days < 90 && (
              <Button type="button" variant="outline" onClick={() => setDays(90)}>
                See the last 90 days
              </Button>
            )}
            <OpenStore />
          </EmptyState>
        )}
      </Section>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Section title="Top products">
          {data.top_products.length === 0 ? (
            <EmptyState inside icon={Package} title="No sales in this period" text="The products that sell the most are listed here." />
          ) : (
            <ul className="space-y-2">
              {data.top_products.map((p) => (
                <li key={p.id ?? p.title} className="flex justify-between gap-3">
                  <span className="min-w-0 truncate">{p.title}</span>
                  <span className="whitespace-nowrap text-muted-foreground">
                    {p.sold} sold, {money(p.sales_cents)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="Low stock">
          {data.low_stock.length === 0 ? (
            <EmptyState inside icon={Boxes} title="Nothing is running low" text="Items with 5 or fewer left are listed here."><PageButton to="inventory">Go to inventory</PageButton></EmptyState>
          ) : (
            <ul className="space-y-2">
              {data.low_stock.map((v) => (
                <li key={v.sku} className="flex justify-between gap-3">
                  <Link href="/admin/inventory" className="min-w-0 truncate underline">
                    {v.product}, {v.variant}
                  </Link>
                  <span className="whitespace-nowrap">{v.available > 0 ? `${v.available} left` : 'Sold out'}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}

function change(current: number, previous: number, days: number) {
  if (!previous) return `None in the ${days} days before`;
  const percent = Math.round(((current - previous) / previous) * 100);
  if (percent === 0) return `Same as the ${days} days before`;
  return `${percent > 0 ? 'Up' : 'Down'} ${Math.abs(percent)}% on the ${days} days before`;
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Section>
      <p className="text-muted-foreground">{label}</p>
      <p className="mt-1 font-heading text-xl font-semibold tabular-nums sm:text-2xl">{value}</p>
      {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
    </Section>
  );
}

const chart = { sales: { label: 'Sales', color: 'var(--chart-1)' } } satisfies ChartConfig;

function SalesChart({ daily }: { daily: Analytics['daily'] }) {
  return (
    <div>
      <ChartContainer config={chart} className="aspect-auto h-56 w-full">
        <BarChart accessibilityLayer data={daily} margin={{ left: 0, right: 0, top: 8 }}>
          <CartesianGrid vertical={false} />
          <YAxis
            width={52}
            tickLine={false}
            axisLine={false}
            tickCount={4}
            tickFormatter={(paise: number) => compact.format(paise / 100)}
          />
          <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} minTickGap={36} tickFormatter={dayLabel} />
          <ChartTooltip
            content={({ active, payload }) => {
              const day = payload?.[0]?.payload as Analytics['daily'][number] | undefined;
              if (!active || !day) return null;
              return (
                <div className="rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
                  <b className="block text-sm tabular-nums">{money(day.sales_cents)}</b>
                  {dayLabel(day.day)}, {day.orders} {day.orders === 1 ? 'order' : 'orders'}
                </div>
              );
            }}
          />
          <Bar dataKey="sales_cents" fill="var(--color-sales)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
        </BarChart>
      </ChartContainer>
      <div className="mt-3">
        <More title="Show as a table">
          <div className="max-h-60 max-w-md overflow-y-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Day</TableHead>
                  <TableHead className="text-right">Orders</TableHead>
                  <TableHead className="text-right">Sales</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...daily].reverse().map((d) => (
                  <TableRow key={d.day}>
                    <TableCell>{dayLabel(d.day)}</TableCell>
                    <TableCell className="text-right tabular-nums">{d.orders}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(d.sales_cents)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </More>
      </div>
    </div>
  );
}
