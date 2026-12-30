'use client';

import { Heart } from 'lucide-react';
import type { ComponentProps } from 'react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { toggleWishlist, useWishlist } from '@/lib/shop-client';

export function WishButton({ id, title, ...props }: { id: string; title: string } & ComponentProps<typeof Button>) {
  const saved = useWishlist()?.includes(id) ?? false;
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      aria-pressed={saved}
      aria-label={`Save ${title} to your wishlist`}
      onClick={() => toggleWishlist(id)}
      {...props}
    >
      <Heart className={cn(saved && 'fill-current')} />
    </Button>
  );
}
