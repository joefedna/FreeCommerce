import type { Database } from '../db';
import { readConfig, writeConfig } from '../lib/settings';
import { ApiError } from '../types';
import { findGateway } from './registry';
import type { AnyGateway, Credentials, PaymentGateway } from './types';

// Gateway credentials live in the store's own database, encrypted when there is a SECRETS_KEY, and are never returned by the API.

const ACTIVE_KEY = 'payments.active';
const credentialsKey = (gatewayId: string) => `payments.gateway.${gatewayId}`;

export type ConnectedGateway<T extends AnyGateway = AnyGateway> = { gateway: T; credentials: Credentials };

export async function getCredentials(db: Database, gatewayId: string): Promise<Credentials | null> {
  const value = await readConfig(db, credentialsKey(gatewayId));
  return value ? JSON.parse(value) : null;
}

export async function saveCredentials(db: Database, gatewayId: string, credentials: Credentials) {
  await writeConfig(db, credentialsKey(gatewayId), JSON.stringify(credentials));
}

export async function removeCredentials(db: Database, gatewayId: string) {
  await db.run(`DELETE FROM config WHERE key = ?`, [credentialsKey(gatewayId)]);
  await db.run(`DELETE FROM config WHERE key = ? AND value = ?`, [ACTIVE_KEY, gatewayId]);
}

export const getActiveGatewayId = (db: Database) => readConfig(db, ACTIVE_KEY);
export const setActiveGateway = (db: Database, gatewayId: string) =>
  writeConfig(db, ACTIVE_KEY, gatewayId);

/** The gateway that takes new payments, or null when none is set up. */
export async function getActiveGateway(db: Database): Promise<ConnectedGateway | null> {
  const id = await getActiveGatewayId(db);
  const gateway = id ? findGateway(id) : undefined;
  const credentials = gateway && (await getCredentials(db, gateway.id));
  return gateway && credentials ? { gateway, credentials } : null;
}

/** True for payments that staff check themselves. Refunds of these are sent by hand too. */
export const isManual = (gatewayId: string | null) => Boolean(gatewayId && findGateway(gatewayId)?.manual);

/** The gateway an existing payment was made with, which may no longer be the active one. */
export async function getConnectedGateway(db: Database, id: string): Promise<ConnectedGateway<PaymentGateway>> {
  const gateway = findGateway(id);
  if (gateway?.manual) throw new Error(`${gateway.name} has no API to ask`);
  const credentials = gateway && (await getCredentials(db, id));
  if (!gateway || !credentials) {
    throw ApiError.invalidRequest(
      `This payment was made with ${gateway?.name ?? id}, which is not connected. Add its keys under Payments first.`
    );
  }
  return { gateway, credentials };
}
