import type { Database, Statement } from '../db';
import { ApiError, now, uuid } from '../types';

// inventory.on_hand is the total everywhere, and decides what can be sold.
// location_stock says how much of that is at each extra location. Whatever is left over
// is at the main location, so a store with one location needs no rows there at all.

type Line = { sku: string; qty: number; kind: string };

/** How the stock of these SKUs is spread over the locations. The main one is first, with a null ID. */
export async function places(db: Database, levels: { sku: string; on_hand: number }[]) {
  const [locations, stock] = await Promise.all([
    db.query<{ id: string; name: string }>(`SELECT id, name FROM locations ORDER BY position, name`),
    db.query<{ location_id: string; sku: string; on_hand: number }>(`SELECT * FROM location_stock WHERE sku IN (SELECT value FROM json_each(?))`, [
      JSON.stringify(levels.map((l) => l.sku)),
    ]),
  ]);
  const at = new Map(stock.map((s) => [`${s.location_id} ${s.sku}`, s.on_hand]));
  return (level: { sku: string; on_hand: number }) => {
    const own = locations.map((l) => ({ id: l.id as string | null, name: l.name, on_hand: at.get(`${l.id} ${level.sku}`) ?? 0 }));
    const elsewhere = own.reduce((sum, l) => sum + l.on_hand, 0);
    return [{ id: null, name: 'Main location', on_hand: Math.max(level.on_hand - elsewhere, 0) }, ...own];
  };
}

/** Takes stock from a place, and fails the batch when there is not enough. */
export const takeFrom = (locationId: string | null, sku: string, qty: number): Statement =>
  locationId
    ? {
        sql: `UPDATE location_stock SET on_hand = on_hand - ? WHERE location_id = ? AND sku = ? AND on_hand >= ?`,
        params: [qty, locationId, sku, qty],
        mustChange: true,
      }
    : {
        sql: `UPDATE inventory SET sku = sku WHERE sku = ? AND on_hand - ? >=
                (SELECT COALESCE(SUM(on_hand), 0) FROM location_stock WHERE sku = ?)`,
        params: [sku, qty, sku],
        mustChange: true,
      };

type LogReason = 'restock' | 'correction' | 'damaged' | 'return';
export type LogEntry = {
  sku: string;
  change: number;
  reason: LogReason;
  locationId?: string | null;
  /** What happened, when the reason does not say enough. See HISTORY in routes/inventory.ts. */
  detail?: string;
  note?: string;
  actor?: string;
};
export const logStock = ({ sku, change, reason, locationId, detail, note, actor }: LogEntry): Statement => ({
  sql: `INSERT INTO inventory_logs (id, sku, delta, reason, location_id, detail, note, actor, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  params: [uuid(), sku, change, reason, locationId ?? null, detail ?? null, note || null, actor ?? null, now()],
});

/** Adds stock at a place or takes it away there. Fails the batch when there is not enough. */
export function changeStock(entry: LogEntry): Statement[] {
  const { sku, change, locationId = null } = entry;
  const statements: Statement[] = [
    { sql: `UPDATE inventory SET on_hand = on_hand + ?, updated_at = ? WHERE sku = ?`, params: [change, now(), sku], mustChange: true },
    logStock(entry),
  ];
  if (change < 0) statements.unshift(takeFrom(locationId, sku, -change));
  else if (locationId) statements.push(addToLocation(locationId, sku, change));
  return statements;
}

/** Chooses where each item leaves from. Null is the main location. */
export async function allocate(
  db: Database,
  items: Line[],
  preferred?: string | null,
  /** Do not stop when there is not enough. */
  force = false
): Promise<Map<string, string | null>> {
  const places = new Map<string, string | null>();
  const rows = await db.query<{
    sku: string;
    total: number;
    sell_when_empty: number;
    location_id: string | null;
    on_hand: number;
  }>(
    `SELECT i.sku, i.on_hand AS total, i.sell_when_empty, s.location_id, COALESCE(s.on_hand, 0) AS on_hand
     FROM inventory i LEFT JOIN location_stock s ON s.sku = i.sku LEFT JOIN locations l ON l.id = s.location_id
     WHERE i.sku IN (SELECT value FROM json_each(?)) ORDER BY l.position, l.name`,
    [JSON.stringify(items.map((i) => i.sku))]
  );
  for (const item of items) {
    const own = rows.filter((r) => r.sku === item.sku && r.location_id);
    const stock = rows.find((r) => r.sku === item.sku);
    const main = (stock?.total ?? 0) - own.reduce((sum, r) => sum + r.on_hand, 0);
    if (preferred !== undefined) {
      const there = preferred ? (own.find((r) => r.location_id === preferred)?.on_hand ?? 0) : main;
      if (there < item.qty && !stock?.sell_when_empty && !force) throw ApiError.insufficientInventory(item.sku);
      places.set(item.sku, preferred);
      continue;
    }
    // No single place has enough: empty the fullest one, and the rest comes from the main location.
    const fullest = [...own].sort((a, b) => b.on_hand - a.on_hand)[0];
    const place = own.find((r) => r.on_hand >= item.qty) ?? (fullest?.on_hand ? fullest : null);
    places.set(item.sku, main >= item.qty ? null : (place?.location_id ?? null));
  }
  return places;
}

/** Takes sold items off the shelf. */
export const takeStock = (item: Line, locationId: string | null, reserved: boolean, note?: string): Statement[] => {
  const statements: Statement[] = [
    {
      sql: `UPDATE inventory SET reserved = MAX(reserved - ?, 0), on_hand = MAX(on_hand - ?, 0), updated_at = ? WHERE sku = ?`,
      params: [reserved ? item.qty : 0, item.qty, now(), item.sku],
    },
    {
      sql: `INSERT INTO inventory_logs (id, sku, delta, reason, location_id, note, created_at) VALUES (?, ?, ?, 'sale', ?, ?, ?)`,
      params: [uuid(), item.sku, -item.qty, locationId, note ?? null, now()],
    },
  ];
  if (locationId) {
    statements.push({
      sql: `UPDATE location_stock SET on_hand = MAX(on_hand - ?, 0) WHERE location_id = ? AND sku = ?`,
      params: [item.qty, locationId, item.sku],
    });
  }
  return statements;
};

/**
 * Puts items of an order back on the shelf. Without `only`, everything that has not come
 * back yet, once. Returns false when there was nothing to put back.
 */
export async function restock(
  db: Database,
  orderId: string,
  only?: { sku: string; qty: number }[]
): Promise<boolean> {
  const rows = await db.query<any>(
    `SELECT i.*, o.restocked_at, o.number, l.id AS place FROM order_items i JOIN orders o ON o.id = i.order_id
     LEFT JOIN locations l ON l.id = i.location_id WHERE i.order_id = ? AND i.kind = 'physical'`,
    [orderId]
  );
  if (rows.length === 0 || rows[0].restocked_at) return false;
  const time = now();
  const statements: Statement[] = [];
  if (!only) {
    statements.push({
      sql: `UPDATE orders SET restocked_at = ? WHERE id = ? AND restocked_at IS NULL`,
      params: [time, orderId],
      mustChange: true,
    });
  }
  for (const row of rows) {
    const qty = only ? (only.find((i) => i.sku === row.sku)?.qty ?? 0) : row.qty - row.returned_qty;
    if (qty <= 0) continue;
    statements.push(
      {
        sql: `UPDATE order_items SET returned_qty = returned_qty + ? WHERE id = ? AND returned_qty + ? <= qty`,
        params: [qty, row.id, qty],
        mustChange: true,
      },
      { sql: `UPDATE inventory SET on_hand = on_hand + ?, updated_at = ? WHERE sku = ?`, params: [qty, time, row.sku] },
      {
        sql: `INSERT INTO inventory_logs (id, sku, delta, reason, location_id, note, created_at) VALUES (?, ?, ?, 'return', ?, ?, ?)`,
        params: [uuid(), row.sku, qty, row.place, row.number, time],
      }
    );
    if (row.place) statements.push(addToLocation(row.place, row.sku, qty));
  }
  const { failed } = await db.batch(statements);
  if (failed !== null && only) throw ApiError.conflict('More items than were ordered');
  return failed === null;
}

export const addToLocation = (locationId: string, sku: string, qty: number): Statement => ({
  sql: `INSERT INTO location_stock (location_id, sku, on_hand) VALUES (?, ?, ?)
        ON CONFLICT DO UPDATE SET on_hand = on_hand + excluded.on_hand`,
  params: [locationId, sku, qty],
});
