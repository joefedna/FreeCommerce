import { getDb, type Database } from '../db';
import { isManual } from '../payments/config';
import { listGateways } from '../payments/registry';
import type { ManualPayment } from '../payments/types';
import { ApiError, now, type DOStub } from '../types';
import { completeAttempt, getSession, isWaiting, releaseSession, type Attempt, type CheckoutSession, type Totals } from './checkout';
import { sendPaymentClaim } from './email';
import { saveScreenshot } from './screenshots';

// ============================================================
// PAYMENTS THAT STAFF APPROVE
// ============================================================
// The customer pays by QR code and enters the bank's reference number (UTR). That number
// proves nothing by itself, so no order exists until staff have seen the money and approve.
//
// claimed    the items stay reserved until staff decide, even after the checkout expires
// rejected   the items are released. The customer can correct the number and send it again,
//            and staff can still approve if the money turns up after all

const manualIds = () => JSON.stringify(listGateways().filter((g) => g.manual).map((g) => g.id));

/** What the checkout page shows about a QR code payment, if there is one. */
export async function describeManualPayment(db: Database, sessionId: string, over: boolean, activeGateway?: string) {
  const [attempt] = await db.query<Attempt>(
    `SELECT * FROM payment_attempts WHERE session_id = ? AND status = 'created'
       AND gateway IN (SELECT value FROM json_each(?))
     ORDER BY claimed_at IS NULL, created_at DESC LIMIT 1`,
    [sessionId, manualIds()]
  );
  // The store changed to another gateway before this customer paid.
  if (!attempt || (!attempt.claimed_at && !over && attempt.gateway !== activeGateway)) return null;
  const totals: Totals = JSON.parse(attempt.details);
  return {
    ...(JSON.parse(attempt.client) as ManualPayment),
    attempt_id: attempt.id,
    amount_cents: attempt.amount_cents,
    totals: { shipping_cents: totals.shipping_cents, tax_cents: totals.tax_cents, total_cents: totals.total_cents },
    status: isWaiting(attempt) ? ('waiting' as const) : attempt.rejected_at ? ('rejected' as const) : ('unpaid' as const),
    utr: attempt.utr,
    note: attempt.reject_note,
    /** The customer sent a screenshot with it. */
    screenshot: Boolean(attempt.screenshot),
    /** Too late to start paying, but not to report a payment. */
    over,
  };
}

export async function claimPayment(
  stub: DOStub,
  ctx: ExecutionContext,
  session: CheckoutSession,
  attemptId: string,
  utr: string,
  screenshot: File | null,
  bucket: R2Bucket | undefined
): Promise<void> {
  const db = getDb(stub);
  if (session.status === 'paid') throw ApiError.conflict('This order is already paid');
  const open = `id = ? AND session_id = ? AND status = 'created' AND (claimed_at IS NULL OR rejected_at IS NOT NULL)
       AND gateway IN (SELECT value FROM json_each(?))
       AND NOT EXISTS (SELECT 1 FROM payment_attempts o WHERE o.session_id = ? AND o.status = 'created'
         AND o.claimed_at IS NOT NULL AND o.rejected_at IS NULL)`;
  const which = [attemptId, session.id, manualIds(), session.id];
  const taken = () => ApiError.conflict('The store already has your payment details. Reload the page to see the latest.');
  // Asked before too, so that nobody can fill the storage of a store.
  const [before] = await db.query<Attempt>(`SELECT * FROM payment_attempts WHERE ${open}`, which);
  if (!before) throw taken();
  const saved = screenshot && (await saveScreenshot(bucket, screenshot));
  const { changes } = await db.run(
    `UPDATE payment_attempts SET utr = ?, claimed_at = ?, rejected_at = NULL, reject_note = NULL, screenshot = COALESCE(?, screenshot)
     WHERE ${open}`,
    [utr, now(), saved, ...which]
  );
  const unused = changes ? saved && before.screenshot : saved;
  if (unused) ctx.waitUntil(bucket!.delete(unused));
  if (!changes) throw taken();
  const [attempt] = await db.query<Attempt>(`SELECT * FROM payment_attempts WHERE id = ?`, [attemptId]);
  ctx.waitUntil(sendPaymentClaim(db, 'received', about(attempt)));
}

const about = (attempt: Attempt) => {
  const { email, name } = JSON.parse(attempt.details);
  return {
    id: attempt.id,
    email: email as string,
    name: name as string,
    amount_cents: attempt.amount_cents,
    utr: attempt.utr!,
    reference: attempt.gateway_order_id,
    note: attempt.reject_note ?? undefined,
  };
};

/** Payments waiting for a decision, oldest first, and then the ones rejected in the last 30 days. */
export async function listClaims(db: Database) {
  const monthAgo = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const attempts = await db.query<Attempt & { order_number: string | null; claims: number }>(
    `SELECT a.*,
       (SELECT number FROM orders o WHERE o.payment_gateway = a.gateway AND o.payment_id = a.utr LIMIT 1) AS order_number,
       (SELECT COUNT(*) FROM payment_attempts b WHERE b.utr = a.utr AND b.id != a.id) AS claims
     FROM payment_attempts a
     WHERE a.status = 'created' AND a.claimed_at IS NOT NULL AND (a.rejected_at IS NULL OR a.rejected_at > ?)
     ORDER BY a.rejected_at IS NOT NULL, a.rejected_at DESC, a.claimed_at LIMIT 200`,
    [monthAgo]
  );
  return attempts.map((a) => {
    const details = JSON.parse(a.details);
    return {
      ...about(a),
      note: a.reject_note,
      phone: details.phone as string,
      upi_id: (JSON.parse(a.client) as ManualPayment).upi_id,
      status: a.rejected_at ? ('rejected' as const) : ('waiting' as const),
      items: (details.items as { title: string; qty: number }[]).map(({ title, qty }) => ({ title, qty })),
      claimed_at: a.claimed_at!,
      screenshot: Boolean(a.screenshot),
      /** The order that this reference number already paid for. */
      used_by_order: a.order_number,
      /** Someone else entered the same reference number. */
      shared: a.claims > 0,
    };
  });
}

async function getClaim(db: Database, id: string): Promise<Attempt> {
  const [attempt] = await db.query<Attempt>(`SELECT * FROM payment_attempts WHERE id = ? AND claimed_at IS NOT NULL`, [id]);
  if (!attempt || !isManual(attempt.gateway)) throw ApiError.notFound('Payment not found');
  if (attempt.status !== 'created') throw ApiError.conflict('This payment is already approved');
  return attempt;
}

/** The screenshot that a customer sent, for staff. */
export async function claimScreenshot(db: Database, bucket: R2Bucket | undefined, id: string): Promise<R2ObjectBody> {
  const { screenshot } = await getClaim(db, id);
  const object = screenshot && (await bucket?.get(screenshot));
  if (!object) throw ApiError.notFound('There is no screenshot of this payment');
  return object;
}

/** Places the order. "duplicate" means that its checkout was paid in another way too, so this money has to go back. */
export async function approveClaim(stub: DOStub, ctx: ExecutionContext, id: string) {
  const db = getDb(stub);
  const attempt = await getClaim(db, id);
  const [used] = await db.query<{ number: string }>(
    `SELECT number FROM orders WHERE payment_gateway = ? AND payment_id = ?`,
    [attempt.gateway, attempt.utr]
  );
  if (used) throw ApiError.conflict(`This reference number already paid for order ${used.number}. One payment cannot pay for two orders.`);

  await completeAttempt(stub, ctx, attempt, attempt.utr);
  const session = await getSession(db, attempt.session_id);
  const [{ status }] = await db.query<Attempt>(`SELECT status FROM payment_attempts WHERE id = ?`, [id]);
  const [order] = await db.query<{ id: string; number: string }>(`SELECT id, number FROM orders WHERE id = ?`, [session.order_id]);
  return { status: status === 'duplicate' ? ('duplicate' as const) : ('approved' as const), order };
}

export async function rejectClaim(stub: DOStub, ctx: ExecutionContext, id: string, note: string): Promise<void> {
  const db = getDb(stub);
  const attempt = await getClaim(db, id);
  const { changes } = await db.run(
    `UPDATE payment_attempts SET rejected_at = ?, reject_note = ?
     WHERE id = ? AND status = 'created' AND rejected_at IS NULL`,
    [now(), note || null, id]
  );
  if (!changes) throw ApiError.conflict('This payment was already decided');
  await releaseSession(db, await getSession(db, attempt.session_id), 'canceled');
  ctx.waitUntil(sendPaymentClaim(db, 'rejected', { ...about(attempt), note }));
}
