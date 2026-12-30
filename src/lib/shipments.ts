import { getCourier, readStatus, trackingStatus, type ShipmentStatus } from '../couriers/shiprocket';
import { getDb } from '../db';
import { now, type DOStub } from '../types';
import { changeOrder } from './order-status';

const FINAL: ShipmentStatus[] = ['delivered', 'returned', 'lost', 'canceled'];

/** Records what the courier says about a parcel, and moves the order along with it. */
export async function updateShipment(
  stub: DOStub,
  ctx: ExecutionContext,
  shipment: { id: string; order_id: string; status: string },
  code: number
): Promise<void> {
  const db = getDb(stub);
  const status = readStatus(code);
  if (!status || status === shipment.status || FINAL.includes(shipment.status as ShipmentStatus)) return;
  const { changes } = await db.run(`UPDATE shipments SET status = ? WHERE id = ? AND status = ?`, [
    status,
    shipment.id,
    shipment.status,
  ]);
  if (!changes) return;

  const [order] = await db.query<{ status: string }>(`SELECT status FROM orders WHERE id = ?`, [
    shipment.order_id,
  ]);
  const waiting = ['pending', 'paid', 'processing'].includes(order.status);
  if (status === 'delivered' && (waiting || order.status === 'shipped')) {
    await changeOrder(stub, ctx, shipment.order_id, { status: 'delivered' });
  } else if (waiting && status !== 'canceled' && status !== 'lost') {
    await changeOrder(stub, ctx, shipment.order_id, { status: 'shipped' });
  }
}

/** Runs from cron, for stores that did not set up the courier's webhook. */
export async function pollShipments(stub: DOStub, ctx: ExecutionContext): Promise<void> {
  const db = getDb(stub);
  const config = await getCourier(db);
  if (!config) return;
  const shipments = await db.query<{ id: string; order_id: string; status: string; awb: string }>(
    `SELECT id, order_id, status, awb FROM shipments
     WHERE awb IS NOT NULL AND status NOT IN ('delivered', 'returned', 'lost', 'canceled')
       AND created_at > ? AND COALESCE(last_checked_at, '') < ? ORDER BY last_checked_at LIMIT 20`,
    [
      new Date(Date.now() - 60 * 86_400_000).toISOString(),
      new Date(Date.now() - 3 * 3_600_000).toISOString(),
    ]
  );
  for (const shipment of shipments) {
    await db.run(`UPDATE shipments SET last_checked_at = ? WHERE id = ?`, [now(), shipment.id]);
    try {
      const code = await trackingStatus(db, config, shipment.awb);
      if (code !== null) await updateShipment(stub, ctx, shipment, code);
    } catch (err) {
      console.error(`Could not track ${shipment.awb}: ${(err as Error).message}`);
    }
  }
}
