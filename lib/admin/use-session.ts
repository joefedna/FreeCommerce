import { createContext, useContext } from 'react';
import type { Role } from './api';

/** How many orders the store can take each month, when whoever hosts it sets a limit. */
export type Plan = { used: number; max: number; account_url: string | null };
export type Session = { role: Role; name: string | null; email: string | null; plan: Plan | null; setup_pending: boolean };

export const SessionContext = createContext<Session | null>(null);
/** Who is signed in. Pages are only shown to someone who is. */
export const useSession = () => useContext(SessionContext)!;
