import { cn } from 'cn';

/** A photo, or the first letter of the name where there is none. */
export function Picture({ src, alt, className, eager }: { src: string | null; alt: string; className?: string; eager?: boolean }) {
  if (src) {
    return (
      <img src={src} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" className={cn('size-full object-cover', className)} />
    );
  }
  return (
    <span aria-hidden className="grid size-full place-items-center text-3xl text-muted-foreground">
      {[...alt.trim()][0]}
    </span>
  );
}
