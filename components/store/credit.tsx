import { inPreview } from '@/lib/store';

/** Who made the software, at the very bottom of every page. */
export const Credit = () => (
  <p data-el={inPreview() ? 'credit' : undefined}>
    Built with{' '}
    <span role="img" aria-label="love">
      ♥︎
    </span>{' '}
    in India by{' '}
    <a href="https://freecommerce.in" className="underline hover:text-foreground">
      FreeCommerce
    </a>
  </p>
);
