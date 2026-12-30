'use client';

import type { FromPreview } from '@/lib/preview';

/** Lies over an example, and tells the design page which one was chosen. */
export const ElementButton = ({ id, name }: { id: string; name: string }) => (
  <button
    type="button"
    aria-label={`Use "${name}"`}
    onClick={() => window.parent.postMessage({ type: 'pickElement', id } satisfies FromPreview, window.location.origin)}
    className="absolute inset-0 z-10 cursor-pointer rounded-[1.5rem] outline-offset-8 hover:outline-[6px] hover:outline-chart-1 focus-visible:outline-[6px] focus-visible:outline-chart-1"
  />
);
