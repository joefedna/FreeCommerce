/**
 * A service that whoever hosts the store runs for it, as part of a plan. A store of your own has none.
 * The owner can always connect their own account with an email or WhatsApp company instead.
 */
export type Included = {
  /** Who runs it. */
  name: string;
  /** Whether the store's plan has it now. */
  included: boolean;
  /** The plan that has it, and where to get it. */
  plan: string;
  upgrade_url: string;
};
