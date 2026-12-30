import { AsyncLocalStorage } from 'node:async_hooks';
import type { Env } from '../src/types';

/** `key` is the storefront's public key. Null on pages that are not part of the storefront. */
export type StoreRequest = { env: Env; ctx: ExecutionContext; request: Request; key: string | null };
export const storeRequest = new AsyncLocalStorage<StoreRequest>();
