import type { Database, Statement } from '../db';
import { ApiError, now, uuid } from '../types';

// A gift card is a way to pay, not a discount: the order total and its GST stay the same.
// Its balance is held while a checkout is open, so one card cannot pay for two orders at once.

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function giftCardCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const chars = Array.from(bytes, (b) => LETTERS[b % 32]).join('');
  return chars.match(/.{4}/g)!.join('-');
}

export type GiftCard = {
  id: string;
  code: string;
  initial_cents: number;
  balance_cents: number;
  status: 'active' | 'disabled';
  expires_at: string | null;
};

export const createGiftCard = (card: {
  id: string;
  amount: number;
  email?: string | null;
  note?: string | null;
  orderId?: string | null;
  expiresAt?: string | null;
}): Statement => ({
  sql: `INSERT INTO gift_cards (id, code, initial_cents, balance_cents, email, note, order_id, expires_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  params: [
    card.id,
    giftCardCode(),
    card.amount,
    card.amount,
    card.email ?? null,
    card.note ?? null,
    card.orderId ?? null,
    card.expiresAt ?? null,
    now(),
  ],
});

/** Finds a card by its code, however it was typed. `available` includes what this checkout holds. */
export async function findGiftCard(db: Database, text: string, sessionId: string) {
  const plain = text.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const code = plain.match(/.{1,4}/g)?.join('-') ?? '';
  const [card] = await db.query<GiftCard & { held: number }>(
    `SELECT g.*, COALESCE((SELECT amount_cents FROM gift_card_holds
       WHERE session_id = ? AND gift_card_id = g.id), 0) AS held
     FROM gift_cards g WHERE g.code = ? AND g.status = 'active' AND (g.expires_at IS NULL OR g.expires_at > ?)`,
    [sessionId, code, now()]
  );
  const available = card ? card.balance_cents + card.held : 0;
  if (!card || available === 0) {
    throw ApiError.invalidRequest(
      card ? 'This gift card has no balance left' : 'That gift card code is not valid',
      { field: 'gift_card_code' }
    );
  }
  return { ...card, available };
}

/** Makes sure this checkout holds at least `amount` of the card. */
export async function holdGiftCard(db: Database, sessionId: string, card: { id: string; held: number }, amount: number) {
  const more = amount - card.held;
  if (more <= 0) return;
  const { failed } = await db.batch([
    {
      sql: `UPDATE gift_cards SET balance_cents = balance_cents - ? WHERE id = ? AND balance_cents >= ?`,
      params: [more, card.id, more],
      mustChange: true,
    },
    {
      sql: `INSERT INTO gift_card_holds (session_id, gift_card_id, amount_cents) VALUES (?, ?, ?)
            ON CONFLICT DO UPDATE SET amount_cents = amount_cents + ?`,
      params: [sessionId, card.id, more, more],
    },
  ]);
  if (failed !== null) throw ApiError.conflict('The gift card was just used elsewhere. Apply it again.');
}

/** Puts back everything a checkout holds. */
export const releaseHolds = (sessionId: string): Statement[] => [
  {
    sql: `UPDATE gift_cards SET balance_cents = balance_cents +
            (SELECT amount_cents FROM gift_card_holds WHERE session_id = ? AND gift_card_id = gift_cards.id)
          WHERE id IN (SELECT gift_card_id FROM gift_card_holds WHERE session_id = ?)`,
    params: [sessionId, sessionId],
  },
  { sql: `DELETE FROM gift_card_holds WHERE session_id = ?`, params: [sessionId] },
];

/** Moves money on a card and keeps a record of it. Negative amounts are spent. */
export const moveBalance = (cardId: string, orderId: string, amount: number): Statement[] => [
  {
    sql: `UPDATE gift_cards SET balance_cents = MAX(balance_cents + ?, 0) WHERE id = ?`,
    params: [amount, cardId],
  },
  {
    sql: `INSERT INTO gift_card_entries (id, gift_card_id, order_id, amount_cents, created_at) VALUES (?, ?, ?, ?, ?)`,
    params: [uuid(), cardId, orderId, amount, now()],
  },
];
