import {
  Bell, Boxes, CircleArrowUp, ClipboardList, Code, CreditCard, Gift, LayoutDashboard, Package, PackageCheck, PanelsTopLeft, Receipt, Settings,
  Sparkles, Star, Tags, TicketPercent, Truck, Undo2, UserCog, Users, type LucideIcon,
} from 'lucide-react';
import type { Role } from './api';
import { MORE_PAGES } from './more-pages';
import { SELF_HOSTED } from './self-hosted';
import type { Plan } from './use-session';

export type AdminPage = {
  path: string;
  label: string;
  /** Another label for a store with a limit on its orders */
  limited?: string;
  icon: LucideIcon;
  roles: Role[];
};
export type MenuGroup = { title: string; pages: AdminPage[] };

const sellers: Role[] = ['admin', 'manager', 'orders'];
const stockers: Role[] = ['admin', 'manager', 'catalog'];
const managers: Role[] = ['admin', 'manager'];
const admins: Role[] = ['admin'];

/** The server enforces the roles too. Hiding pages only keeps the menu short. */
export const MENU: MenuGroup[] = [
  {
    title: 'Sell',
    pages: [
      { path: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: managers },
      { path: 'orders', label: 'Orders', icon: ClipboardList, roles: sellers },
      { path: 'returns', label: 'Returns', icon: Undo2, roles: sellers },
      { path: 'customers', label: 'Customers', icon: Users, roles: sellers },
      { path: 'reports', label: 'Reports', icon: Receipt, roles: managers },
    ],
  },
  {
    title: 'Catalogue',
    pages: [
      { path: 'products', label: 'Products', icon: Package, roles: stockers },
      { path: 'collections', label: 'Collections', icon: Tags, roles: stockers },
      { path: 'inventory', label: 'Inventory', icon: Boxes, roles: stockers },
      { path: 'purchase-orders', label: 'Supplier orders', icon: Truck, roles: stockers },
    ],
  },
  {
    title: 'Marketing',
    pages: [
      { path: 'discounts', label: 'Discounts', icon: TicketPercent, roles: managers },
      { path: 'gift-cards', label: 'Gift cards', icon: Gift, roles: managers },
      { path: 'reviews', label: 'Reviews', icon: Star, roles: managers },
    ],
  },
  {
    title: 'Store',
    pages: [
      { path: 'build', label: 'Build', icon: PanelsTopLeft, roles: managers },
      { path: 'assistant', label: 'Assistant', icon: Sparkles, roles: admins },
      { path: 'payments', label: 'Payments', icon: CreditCard, roles: admins },
      { path: 'shipping', label: 'Shipping', icon: PackageCheck, roles: admins },
      { path: 'notifications', label: 'Notifications', icon: Bell, roles: admins },
      { path: 'staff', label: 'Staff', icon: UserCog, roles: admins },
      { path: 'developer', label: 'Developer', icon: Code, roles: admins },
      { path: 'settings', label: 'Settings', icon: Settings, roles: admins },
      ...(SELF_HOSTED ? [{ path: 'updates', label: 'Updates', icon: CircleArrowUp, roles: admins }] : []),
    ],
  },
  ...MORE_PAGES,
];

export const labelOf = ({ label, limited }: AdminPage, plan: Plan | null) => (plan && limited) || label;

export const pagesFor = (role: Role) => MENU.flatMap((g) => g.pages).filter((p) => p.roles.includes(role));
