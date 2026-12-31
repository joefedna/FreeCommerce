// Every email that a store can send, and who gets it. The owner turns each on and off on the Notifications page.

type Email = {
  to: 'team' | 'customers' | 'orders' | 'owner';
  name: string;
  text: string;
  /**
   * People cannot get into their account without it. Whoever hosts stores can send these for
   * every store, also when the rest is part of a paid plan.
   */
  basic?: true;
};

export const EMAILS = {
  team_invite: { to: 'team', name: 'Staff invitation', text: 'A link to choose a password, when you invite someone.', basic: true },
  team_reset: { to: 'team', name: 'Staff password reset', text: 'A link to choose a new password, for admins and staff who forgot theirs.', basic: true },
  customer_code: {
    to: 'customers',
    name: 'Sign-in code',
    text: 'Creates an account the first time, and signs the customer in after that. Customers have no password, so there is none to reset.',
    basic: true,
  },
  order_confirmed: { to: 'orders', name: 'Order confirmed', text: 'When an order is paid, or placed with cash on delivery. Has download links and gift card codes.' },
  order_pending: { to: 'orders', name: 'Order placed, payment pending', text: 'When you still have to check a UPI payment, or an order waits to be paid.' },
  payment_rejected: { to: 'orders', name: 'Payment not found', text: 'When you reject a UPI payment.' },
  order_shipped: { to: 'orders', name: 'Order shipped', text: 'With the courier and tracking number.' },
  order_delivered: { to: 'orders', name: 'Order delivered', text: 'When you or the courier mark it delivered.' },
  order_canceled: { to: 'orders', name: 'Order canceled', text: 'When an order is canceled.' },
  order_refunded: { to: 'orders', name: 'Refund', text: 'With the amount that you sent back.' },
  return_answered: { to: 'orders', name: 'Return approved or declined', text: 'With your reply to the customer.' },
  receipt: { to: 'orders', name: 'Bill from the point of sale', text: 'When staff send a bill by email.' },
  gift_card: { to: 'orders', name: 'Gift card', text: 'The code of a gift card that you issue to someone.' },
  cart_reminder: { to: 'orders', name: 'Abandoned checkout', text: 'One email, about an hour after someone leaves without paying. Mention it in your privacy policy.' },
  owner_order: { to: 'owner', name: 'New order', text: 'For every order in your store.' },
  owner_payment: { to: 'owner', name: 'UPI payment to check', text: 'When a customer says that they paid.' },
  owner_return: { to: 'owner', name: 'Return requested', text: 'When a customer asks to send something back.' },
} as const satisfies Record<string, Email>;

export type EmailId = keyof typeof EMAILS;
export const EMAIL_IDS = Object.keys(EMAILS) as [EmailId, ...EmailId[]];
export const isBasic = (id: EmailId): boolean => 'basic' in EMAILS[id];
