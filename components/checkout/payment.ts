'use client';

import { money } from '@/lib/format';
import type { UpiPayment } from '@/src/routes/hosted-checkout';

export class CheckoutError extends Error {
  constructor(
    message: string,
    public field?: string
  ) {
    super(message);
  }
}

export async function post<T>(id: string, action: string, body: unknown): Promise<T> {
  const res = await fetch(`/checkout/${id}/${action}`, {
    method: 'POST',
    // The browser names the type of a form itself.
    ...(body instanceof FormData ? { body } : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  }).catch(() => {
    throw new CheckoutError('The store cannot be reached. Check your connection and try again.');
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; details?: { field?: string } } };
  if (!res.ok) throw new CheckoutError(data.error?.message ?? 'Something went wrong. Please try again.', data.error?.details?.field);
  return data;
}

type Payment = { redirect_url?: string; upi?: UpiPayment; attempt_id: string; script_url?: string; launch: string; client: unknown };
type Confirmation = { status: 'paid' | 'pending' | 'unpaid'; redirect_url?: string };
/** "left" means that the browser is on its way to another page. */
export type Outcome = 'left' | 'waiting' | 'unpaid' | 'closed';

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const leave = (url: string): Outcome => {
  location.replace(url);
  return 'left';
};

function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    if (document.querySelector(`script[src="${CSS.escape(src)}"]`)) return resolve();
    const el = Object.assign(document.createElement('script'), { src, onload: () => resolve() });
    el.onerror = () => {
      el.remove();
      reject(new CheckoutError('The payment window could not load. Check your connection or ad blocker, then try again.'));
    };
    document.head.appendChild(el);
  });
}

/** Waits for the server to hear from the gateway. */
export async function confirmPayment(id: string, attempt?: string, payload?: unknown): Promise<Outcome> {
  let status: Confirmation['status'] = 'pending';
  for (let i = 0; i < 20; i++) {
    try {
      const result = await post<Confirmation>(id, 'confirm', { attempt_id: attempt, payload });
      if (result.redirect_url) return leave(result.redirect_url);
      status = result.status;
      // The gateway can take a moment to show a payment it has just reported.
      if (status === 'unpaid' && i >= 2) break;
    } catch {
      status = 'pending';
    }
    await wait(3000);
  }
  return status === 'pending' ? 'waiting' : 'unpaid';
}

export async function pay(id: string, body: unknown, onChecking: () => void): Promise<Outcome | UpiPayment> {
  const payment = await post<Payment>(id, 'pay', body);
  if (payment.redirect_url) return leave(payment.redirect_url);
  if (payment.upi) return payment.upi;
  if (payment.script_url) await loadScript(payment.script_url);
  // The gateway's own function, from src/payments. It comes from this store's server.
  const launch = (0, eval)(`(${payment.launch})`) as (client: unknown) => Promise<unknown>;
  const payload = await launch(payment.client);
  onChecking();
  if (payload) return confirmPayment(id, payment.attempt_id, payload);
  // Closing the window can race with a UPI approval, so ask once.
  const result = await post<Confirmation>(id, 'confirm', { attempt_id: payment.attempt_id });
  if (result.redirect_url) return leave(result.redirect_url);
  if (result.status !== 'pending') return 'closed';
  return confirmPayment(id, payment.attempt_id);
}

export const free = (paise: number) => (paise ? money(paise) : 'Free');
