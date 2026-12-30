'use client';

import { useEffect } from 'react';

/** A theme that is being looked at: links would leave it, and nothing may be put in a cart. */
export function StillPage() {
  useEffect(() => {
    const stop = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
    };
    for (const name of ['click', 'submit']) document.addEventListener(name, stop, true);
    return () => {
      for (const name of ['click', 'submit']) document.removeEventListener(name, stop, true);
    };
  }, []);
  return null;
}
