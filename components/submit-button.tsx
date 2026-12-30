import type { ComponentProps } from 'react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';

/** A button that cannot be pressed twice while its work is going on. */
export function SubmitButton({ busy, disabled, children, ...props }: ComponentProps<typeof Button> & { busy: boolean }) {
  return (
    <Button type="submit" disabled={busy || disabled} aria-busy={busy} {...props}>
      {busy && <Spinner />}
      {children}
    </Button>
  );
}
