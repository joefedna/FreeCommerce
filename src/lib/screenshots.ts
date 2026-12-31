import { getDb } from '../db';
import { ApiError, uuid, type DOStub } from '../types';

// ============================================================
// SCREENSHOTS OF UPI PAYMENTS
// ============================================================
// A customer can add one to the reference number. It can show their name and balance, so it is
// kept apart from the public images, only staff can open it, and it goes once it is not needed.

const MAX_BYTES = 10 * 1024 * 1024;
export const TOO_LARGE = 'The screenshot can be up to 10 MB';

/** What a file really is, whatever its name says. */
function typeOf(bytes: Uint8Array): string | null {
  const starts = (at: number, ...values: number[]) => values.every((v, i) => bytes[at + i] === v);
  if (starts(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (starts(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (starts(0, 0x52, 0x49, 0x46, 0x46) && starts(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  return null;
}

/** Saves a screenshot and says where. */
export async function saveScreenshot(bucket: R2Bucket | undefined, file: File): Promise<string> {
  const refuse = (message: string) => ApiError.invalidRequest(message, { field: 'screenshot' });
  if (!bucket) throw refuse('This store cannot take screenshots. Send the reference number without one.');
  if (file.size > MAX_BYTES) throw refuse(TOO_LARGE);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const contentType = typeOf(bytes);
  if (!contentType) throw refuse('The screenshot has to be a JPEG, PNG or WebP image');
  const key = `screenshots/${uuid()}`;
  await bucket.put(key, bytes, { httpMetadata: { contentType } });
  return key;
}

/** Deletes screenshots of payments that were approved, paid in another way, or rejected over 30 days ago. */
export async function sweepScreenshots(stub: DOStub, bucket: R2Bucket | undefined): Promise<void> {
  if (!bucket) return;
  const db = getDb(stub);
  const old = await db.query<{ id: string; screenshot: string }>(
    `SELECT id, screenshot FROM payment_attempts
     WHERE screenshot IS NOT NULL AND (status != 'created' OR rejected_at < ?) LIMIT 100`,
    [new Date(Date.now() - 30 * 86_400_000).toISOString()]
  );
  if (!old.length) return;
  await bucket.delete(old.map((a) => a.screenshot));
  await db.run(`UPDATE payment_attempts SET screenshot = NULL WHERE id IN (SELECT value FROM json_each(?))`, [JSON.stringify(old.map((a) => a.id))]);
}
