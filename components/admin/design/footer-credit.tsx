import { ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Spot } from '@/lib/preview';
import { LockedCredit } from './locked-credit';

/** The line under every page that says who made the software. */
export const FooterCredit = ({ spot }: { spot: Spot | null }) => (
  <LockedCredit spot={spot}>
    <p>Support the open source movement by keeping the credit line, or use our cloud hosted version to remove it.</p>
    <Button asChild variant="outline" size="sm" className="pointer-coarse:h-11">
      <a href="https://freecommerce.in" target="_blank" rel="noopener">
        <ExternalLink /> See the hosted version
      </a>
    </Button>
  </LockedCredit>
);
