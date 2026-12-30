import { Check } from 'lucide-react';
import { cn } from 'cn';
import { asksForNumber } from '@/src/couriers/list';
import { money } from '@/lib/format';
import type { TrackedOrder } from '@/lib/shop-types';
import { Line } from './lines';

const STEPS = ['Ordered', 'Shipped', 'Delivered'];
const REACHED: Record<string, number | undefined> = { pending: 0, paid: 0, processing: 0, shipped: 1, delivered: 2 };

function Progress({ at }: { at: number }) {
  return (
    <ol className="grid grid-cols-3 gap-2 text-sm">
      {STEPS.map((step, i) => (
        <li
          key={step}
          aria-current={i === at ? 'step' : undefined}
          className={cn('flex items-center gap-1.5 border-t-2 pt-2', i <= at ? 'border-foreground' : 'text-muted-foreground')}
        >
          {i <= at && <Check aria-hidden className="size-4 max-[359px]:hidden" />}
          {step}
          {i > at && <span className="sr-only"> (not yet)</span>}
        </li>
      ))}
    </ol>
  );
}

/** Progress, items and totals of one order. */
export function OrderDetails({ order }: { order: Omit<TrackedOrder, 'payment'> & { payment: { gateway: string; paid: boolean } | null } }) {
  const at = REACHED[order.status];
  const physical = order.items.some((item) => item.kind === 'physical');
  const { courier, number, url } = order.tracking;
  const link = /^https?:\/\//i.test(url ?? '') ? url : null;
  return (
    <div className="space-y-5">
      {at === undefined ? (
        <p className="font-medium">{order.status === 'refunded' ? 'Refunded' : 'Canceled'}</p>
      ) : physical ? (
        <Progress at={at} />
      ) : (
        <p>{at === 2 ? 'Sent by email' : 'Waiting for payment'}</p>
      )}
      {(number || courier) && (
        <div className="space-y-1 text-sm break-words">
          {courier && <p>Courier: {courier}</p>}
          {number && (
            <p>
              Tracking number: <span className="select-all">{number}</span>
            </p>
          )}
          {number && link && (
            <p>
              <a href={link} target="_blank" rel="noopener" className="underline underline-offset-4">
                Track parcel
              </a>
              {asksForNumber(courier, link) && '. The page asks for this number.'}
            </p>
          )}
        </div>
      )}
      <dl className="space-y-2 text-sm">
        {order.items.map((item) => (
          <Line key={item.sku} label={`${item.title} x ${item.qty}`} value={money(item.unit_price_cents * item.qty)} />
        ))}
        {order.amounts.discount_cents > 0 && <Line label="Discount" value={`-${money(order.amounts.discount_cents)}`} />}
        {physical && <Line label="Shipping" value={order.amounts.shipping_cents ? money(order.amounts.shipping_cents) : 'Free'} />}
        {order.amounts.cod_fee_cents > 0 && <Line label="Cash on delivery fee" value={money(order.amounts.cod_fee_cents)} />}
        <Line strong label="Total" value={money(order.amounts.total_cents)} className="border-t pt-3" />
        {order.amounts.gift_card_cents > 0 && <Line label="Paid by gift card" value={`-${money(order.amounts.gift_card_cents)}`} />}
      </dl>
      {order.payment?.gateway === 'cod' && !order.payment.paid && at !== undefined && <p className="text-sm">To pay in cash on delivery.</p>}
    </div>
  );
}
