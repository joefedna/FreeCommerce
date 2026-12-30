import type { Database, Statement } from '../db';
import { generateApiKey, hashKey } from '../middleware/auth';
import { now, uuid } from '../types';
import { readConfig } from './settings';

const KEY = 'storefront.public_key';

/** The public key that the built-in storefront uses. Shoppers can see it, so it is kept as it is. */
export async function newStorefrontKey(): Promise<{ key: string; statements: Statement[] }> {
  const key = generateApiKey('pk');
  return {
    key,
    statements: [
      {
        sql: `INSERT INTO api_keys (id, key_hash, key_prefix, role, created_at) VALUES (?, ?, 'pk_', 'public', ?)`,
        params: [uuid(), await hashKey(key), now()],
      },
      {
        sql: `INSERT INTO config (key, value, updated_at) VALUES (?, ?, ?)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        params: [KEY, key, now()],
      },
    ],
  };
}

/** Null until the store is set up. A store set up by command line gets its key on the first visit. */
export async function getStorefrontKey(db: Database): Promise<string | null> {
  const saved = await readConfig(db, KEY);
  if (saved) return saved;
  if (!(await db.query(`SELECT 1 FROM api_keys LIMIT 1`)).length) return null;
  const { key, statements } = await newStorefrontKey();
  await db.batch(statements);
  return key;
}
