import { Hono } from 'hono';
import { getDb } from '../db';
import { renderMessagePage } from '../lib/message-page';
import { renderReceipt } from '../lib/receipt';
import { loadOrder } from '../lib/orders';
import { getPosSettings } from '../lib/pos';
import { getSettings } from '../lib/settings';
import { renderCreditNote, renderInvoice } from '../lib/invoices';
import type { HonoEnv } from '../types';

// Public, so customers can open it from an email: the unguessable order ID is the credential.
export const invoices = new Hono<HonoEnv>();

invoices.get('/credit-notes/:refundId', async (c) => {
  const db = getDb(c.var.db);
  c.header('Cache-Control', 'no-store');
  const [refund] = await db.query<any>(
    `SELECT * FROM refunds WHERE id = ? AND credit_note_number IS NOT NULL`,
    [c.req.param('refundId')]
  );
  if (!refund) return c.html(renderMessagePage('Credit note not found', 'Check the link.'), 404);
  const [order] = await db.query<any>(`SELECT * FROM orders WHERE id = ?`, [refund.order_id]);
  return c.html(renderCreditNote(order, refund));
});

/** The same bill for a receipt printer. `gift` leaves out the prices, `refund` is about money that went back. */
invoices.get('/:id/receipt', async (c) => {
  const db = getDb(c.var.db);
  c.header('Cache-Control', 'no-store');
  const id = c.req.param('id');
  const [order] = await db.query<any>(`SELECT * FROM orders WHERE id = ?`, [id]);
  if (!order) return c.html(renderMessagePage('Bill not found', 'Check the link.'), 404);
  const items = await db.query<any>(`SELECT * FROM order_items WHERE order_id = ? ORDER BY rowid`, [id]);
  const [full, settings, till] = await Promise.all([loadOrder(db, id), getSettings(db), getPosSettings(db)]);
  const refund = c.req.query('refund');
  return c.html(
    renderReceipt(order, items, full, settings, till, {
      gift: c.req.query('gift') === '1',
      refund: refund ? full.refunds.find((r) => r.id === refund) : undefined,
      print: c.req.query('print') === '1',
    })
  );
});

invoices.get('/:id', async (c) => {
  const db = getDb(c.var.db);
  c.header('Cache-Control', 'no-store');
  const [order] = await db.query<any>(
    `SELECT * FROM orders WHERE id = ? AND invoice_number IS NOT NULL`,
    [c.req.param('id')]
  );
  if (!order) {
    return c.html(
      renderMessagePage('Invoice not found', 'It is issued when the order is shipped.'),
      404
    );
  }
  const items = await db.query<any>(`SELECT * FROM order_items WHERE order_id = ?`, [order.id]);
  return c.html(renderInvoice(order, items));
});
