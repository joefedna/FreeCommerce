import { createContext, useContext } from 'react';
import type { Role } from '../admin/api';
import type { Session } from '../admin/use-session';
import type { Boot, PosProduct } from './api';
import type { Cart, Customer, Totals } from './cart';
import type { Shown, Till, Waiting } from './device';

/** What someone may do at the till. The server checks it again. */
export const rightsOf = (role: Role) => ({
  /** Takes items back, and changes the bills. */
  manages: role === 'admin' || role === 'manager' || role === 'store_manager',
  /** Changes prices, gives discounts, and sees what others sold. */
  prices: role !== 'store_staff',
  dashboard: role !== 'store_staff' && role !== 'store_manager',
});

export type View = 'sell' | 'orders' | 'register' | 'settings';
export type Pos = {
  boot: Boot;
  rights: ReturnType<typeof rightsOf>;
  session: Session & { id: string | null; pos_only: boolean };
  products: PosProduct[];
  till: Till;
  setTill: (till: Till) => void;
  view: View;
  setView: (view: View) => void;
  cart: Cart;
  change: (changes: Partial<Cart>) => void;
  totals: Totals;
  /** The discount is still being worked out. */
  pricing: boolean;
  /** Why a discount code does not work with this cart. */
  problem: string;
  online: boolean;
  waiting: Waiting[];
  setWaiting: (all: Waiting[]) => void;
  /** Reads the store, its stock and the drawer again. */
  refresh: () => void;
  show: (shown: Shown) => void;
  lock: () => void;
  signOut: () => void;
  startExchange: (credit: { code: string; balance_cents: number }, customer: Customer | null) => void;
};
export const PosContext = createContext<Pos | null>(null);
export const usePos = () => useContext(PosContext)!;
