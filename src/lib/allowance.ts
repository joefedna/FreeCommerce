import type { Database } from '../db';
import { ApiError } from '../types';

/** Whoever hosts a store can limit how many orders it takes in a month. A store of your own has no limit. */
export type Allowance = { used: number; max: number };

/** Before something new is sold. A checkout that has already started is never stopped. */
export async function checkAllowance(db: Database, buyer: 'customer' | 'staff'): Promise<void> {
  const allowance = await db.allowance();
  if (!allowance || allowance.used < allowance.max) return;
  throw new ApiError(
    'order_limit',
    402,
    buyer === 'customer'
      ? 'This store is not taking more orders right now. Please contact the store.'
      : `This store has taken all ${allowance.max} orders of its plan this month. Upgrade the plan, or continue next month.`
  );
}
