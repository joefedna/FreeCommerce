import { ImagePlus } from 'lucide-react';
import { cn } from 'cn';
import { look } from '@/lib/look';
import { inPreview } from '@/lib/store';
import type { Look } from '@/src/lib/sections';

/** A photo of a section. On the design page an empty place shows where it goes. */
export function Photo({ src, first, own, className, alt = '' }: { src: string; first?: boolean; own?: Look; className?: string; alt?: string }) {
  const loading = first ? { fetchPriority: 'high' as const } : { loading: 'lazy' as const };
  if (src) return <img src={src} alt={alt} decoding="async" {...loading} data-el={inPreview() ? 'image' : undefined} {...look(own)} className={cn('photo w-full', className)} />;
  if (!inPreview()) return null;
  return (
    <span data-el="image" className={cn('photo grid w-full place-items-center border border-dashed border-current/30 text-sm', className)}>
      <span className="grid justify-items-center gap-2 p-4 text-center opacity-70">
        <ImagePlus aria-hidden className="size-6" /> Choose a photo
      </span>
    </span>
  );
}
