import type { AnyGateway } from './types';
import { razorpay } from './razorpay';
import { cashfree } from './cashfree';
import { phonepe } from './phonepe';
import { paytm } from './paytm';
import { upi } from './upi';

/** To add a gateway: write its module, then list it here. */
const gateways: AnyGateway[] = [razorpay, cashfree, phonepe, paytm, upi];

export function listGateways(): AnyGateway[] {
  return gateways;
}

export function findGateway(id: string): AnyGateway | undefined {
  return gateways.find((g) => g.id === id);
}
