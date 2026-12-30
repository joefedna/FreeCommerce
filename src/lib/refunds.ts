import { getDb } from '../db';
import { getConnectedGateway, isManual } from '../payments/config';
import { GatewayError } from '../payments/types';
import { ApiError, now, uuid, type DOStub } from '../types';
import { settleRefund } from './checkout';
import { notifyCustomer } from './notify';
import { loadOrder, publicOrder } from './orders';
import { restock } from './stock';
import { dispatchWebhooks } from './webhooks';

type Refund = {
  /** Leave out to return everything that is left. */
  amount_cents?: number;
  /** Put all items back in stock. */
  restock?: boolean;
  /** Staff give the money back themselves, although a gateway took the payment. */
  by_hand?: boolean;
};

/** Gives money of an order back: through its gateway, onto the gift card that paid, or by hand. */
export async function refundOrder(stub: DOStub, ctx: ExecutionContext, orderId: string, { amount_cents, restock: putBack, by_hand }: Refund) {
  const db = getDb(stub);
  const [order] = await db.query<any>(`SELECT * FROM orders WHERE id = ?`, [orderId]);
  if (!order) throw ApiError.notFound('Order not found');
  if (order.status === 'refunded') throw ApiError.conflict('Order already refunded');

  // Cash on delivery that was never collected cannot be returned, but a gift card used with it can.
  const paid = Boolean(order.paid_at || order.payment_id);
  const byGateway = !by_hand && paid && Boolean(order.payment_id) && !isManual(order.payment_gateway);
  const [past] = await db.query<{ total: number; card: number }>(
    `SELECT COALESCE(SUM(amount_cents), 0) AS total, COALESCE(SUM(gift_card_cents), 0) AS card
     FROM refunds WHERE order_id = ? AND status != 'failed'`,
    [orderId]
  );
  const moneyLeft = paid ? order.total_cents - order.gift_card_cents - (past.total - past.card) : 0;
  const left = moneyLeft + order.gift_card_cents - past.card;
  if (left <= 0 && past.total === 0) {
    throw ApiError.invalidRequest(
      paid ? 'Nothing to refund: no payment was taken for this order' : 'This order has not been paid yet'
    );
  }
  const amount = amount_cents ?? left;
  if (amount > left || amount <= 0) {
    throw ApiError.invalidRequest('The refund is more than the amount left on this order', {
      refundable_cents: left,
    });
  }
  const money = Math.min(amount, moneyLeft);
  const method = byGateway && money > 0 ? 'gateway' : 'manual';
  const connected = method === 'gateway' ? await getConnectedGateway(db, order.payment_gateway) : null;

  // Record the refund before asking for it. The condition stops two requests at once
  // from refunding more than was paid. The ID is also the idempotency key.
  const refundId = uuid().replaceAll('-', '');
  const claim = await db.run(
    `INSERT INTO refunds (id, order_id, amount_cents, gift_card_cents, method, status, previous_order_status, created_at)
     SELECT ?, id, ?, ?, ?, 'pending', status, ? FROM orders
     WHERE id = ? AND ? = (
       SELECT COALESCE(SUM(amount_cents), 0) FROM refunds WHERE order_id = ? AND status != 'failed')`,
    [refundId, amount, amount - money, method, now(), orderId, past.total, orderId]
  );
  if (claim.changes === 0) throw ApiError.conflict('Another refund was just made. Check the order and try again.');

  let refund: { gatewayRefundId: string | null; status: 'pending' | 'succeeded' | 'failed' } = {
    gatewayRefundId: null,
    status: 'succeeded',
  };
  const gateway = connected?.gateway;
  if (connected && gateway) {
    try {
      refund = await gateway.refund(connected.credentials, {
        reference: refundId,
        gatewayOrderId: order.gateway_order_id,
        paymentId: order.payment_id,
        amount: money,
      });
    } catch (err) {
      if (!(err instanceof GatewayError)) throw err;
      if (err.rejected) {
        await settleRefund(db, refundId, 'failed');
        throw ApiError.gatewayError(`${gateway.name} refused the refund: ${err.message}`);
      }
      // It may have gone through, so it stays pending and still counts as refunded.
      throw ApiError.gatewayError(
        `${gateway.name} did not confirm the refund. Check its dashboard before trying again.`
      );
    }
  }

  await db.run(`UPDATE refunds SET gateway_refund_id = ? WHERE id = ?`, [
    refund.gatewayRefundId,
    refundId,
  ]);
  if (refund.status !== 'pending') await settleRefund(db, refundId, refund.status);
  if (refund.status === 'failed') {
    throw ApiError.gatewayError(`${gateway?.name} could not process the refund`);
  }

  if (amount === left) {
    await db.run(`UPDATE orders SET status = 'refunded' WHERE id = ?`, [orderId]);
    // Gift cards bought with this order are no longer paid for.
    await db.run(`UPDATE gift_cards SET status = 'disabled' WHERE order_id = ?`, [orderId]);
  }

  if (putBack) await restock(db, orderId);

  const updated = await loadOrder(db, orderId);
  const result = {
    refund_id: refundId,
    gateway_refund_id: refund.gatewayRefundId,
    amount_cents: amount,
    gift_card_cents: amount - money,
    method,
    status: refund.status,
  } as const;
  ctx.waitUntil(notifyCustomer(stub, 'refunded', updated, { refundCents: amount }));
  await dispatchWebhooks(stub, ctx, 'order.refunded', {
    order: publicOrder(updated),
    refund: result,
  });
  return { refund: result, order: updated };
}
