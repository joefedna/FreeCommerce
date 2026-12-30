import type { DOStub, Env } from '../types';

/** Everything one store knows is in one Durable Object. */
export const storeOf = (env: Env) =>
  env.MERCHANT.get(env.MERCHANT.idFromName(env.STORE_ID ?? 'default')) as unknown as DOStub;
