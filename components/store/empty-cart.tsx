'use client';

import { useEffect } from 'react';
import { saveCart } from '@/lib/shop-client';

/** What was in the cart has been bought. */
export function EmptyCart() {
  useEffect(() => saveCart([]), []);
  return null;
}
