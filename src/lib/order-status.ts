import { courierLink, knownCourier } from '../couriers/list';
import { getDb } from '../db';
import { ApiError, now, type DOStub } from '../types';
import { issueInvoice } from './invoices';
import { notifyCustomer } from './notify';
import { loadOrder, publicOrder, type FullOrder } from './orders';
import { restock } from './stock';
import { dispatchWebhooks } from './webhooks';

/**
 * Moves an order to a new status with everything that follows from it: dates, cash collected
 * on delivery, stock, the invoice, messages and webhooks. Staff and couriers both use this.
 */
export async function changeOrder(
  stub: DOStub,
  ctx: ExecutionContext,
  orderId: string,
  change: {
    status?: FullOrder['status'];
    tracking_courier?: string | null;
    tracking_number?: string | null;
    tracking_url?: string | null;
    paid_with?: string;
    note?: string | null;
  }
): Promise<FullOrder> {
  const db = getDb(stub);
  const [order] = await db.query<any>(`SELECT * FROM orders WHERE id = ?`, [orderId]);
  if (!order) throw ApiError.notFound('Order not found');
  const { status, paid_with } = change;
  const time = now();

  if (order.status === 'canceled' && status !== undefined && status !== 'canceled') {
    throw ApiError.invalidRequest('A canceled order cannot be reopened. Its stock was released.');
  }

  const set: Record<string, unknown> = {};
  if (status !== undefined) {
    set.status = status;
    if (status === 'shipped' && !order.shipped_at) set.shipped_at = time;
    if (status === 'delivered' && !order.delivered_at) set.delivered_at = time;
    // The courier hands over cash on delivery.
    if (status === 'delivered' && !order.paid_at && order.payment_gateway === 'cod') set.paid_at = time;
  }
  if (paid_with) {
    if (order.paid_at) throw ApiError.conflict('This order is already paid');
    if (order.status === 'canceled') throw ApiError.invalidRequest('This order was canceled');
    set.payment_gateway = paid_with;
    set.paid_at = time;
    if (order.status === 'pending' && status === undefined) set.status = 'paid';
  }
  for (const key of ['tracking_courier', 'tracking_number', 'tracking_url', 'note'] as const) {
    if (change[key] !== undefined) set[key] = change[key] || null;
  }
  // The link follows from the courier and the number, unless someone gave another one.
  if (change.tracking_url === undefined && (change.tracking_courier !== undefined || change.tracking_number !== undefined)) {
    const courier = 'tracking_courier' in set ? set.tracking_courier : order.tracking_courier;
    const number = 'tracking_number' in set ? set.tracking_number : order.tracking_number;
    const known = knownCourier(courier as string | null);
    if (known) {
      set.tracking_url = courierLink(known.name, number as string | null);
      if (set.tracking_courier) set.tracking_courier = known.name;
    } else if (knownCourier(order.tracking_courier)) {
      // It was made for the courier before this one.
      set.tracking_url = null;
    }
  }
  const names = Object.keys(set);
  if (names.length === 0) throw ApiError.invalidRequest('No fields to update');
  await db.run(`UPDATE orders SET ${names.map((n) => `${n} = ?`).join(', ')} WHERE id = ?`, [
    ...Object.values(set),
    orderId,
  ]);

  if (status === 'canceled' && !order.shipped_at) await restock(db, orderId);
  if (status === 'shipped' || status === 'delivered') await issueInvoice(db, orderId);
  const updated = await loadOrder(db, orderId);

  if (status !== undefined && status !== order.status) {
    if (status === 'shipped' || status === 'delivered' || status === 'canceled') {
      ctx.waitUntil(notifyCustomer(stub, status, updated));
    }
    await dispatchWebhooks(stub, ctx, status === 'shipped' ? 'order.shipped' : 'order.updated', {
      order: publicOrder(updated),
      previous_status: order.status,
    });
  }
  return updated;
}
