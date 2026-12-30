import { getDb } from '../db';
import type { DOStub } from '../types';
import { sendOrderEmail, type MessageExtra, type OrderMessage } from './email';
import type { FullOrder } from './orders';
import { sendOrderWhatsApp } from './whatsapp';

/** Tells the customer about their order on every channel the store has set up. */
export async function notifyCustomer(
  stub: DOStub,
  kind: OrderMessage,
  order: FullOrder,
  extra: MessageExtra = {}
): Promise<void> {
  const db = getDb(stub);
  await Promise.all([sendOrderEmail(db, kind, order, extra), sendOrderWhatsApp(db, kind, order, extra)]);
}
