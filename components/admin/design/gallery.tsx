import { useEffect, useRef } from 'react';
import { cn } from 'cn';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { KINDS, elementsOf, type Kind } from '@/lib/elements';
import type { FromPreview } from '@/lib/preview';
import { Loading } from '../ui';
import { ScaledFrame } from './scaled-frame';

/** Ready-made elements, or the styles of one section, drawn in the look of the store. Pressing one chooses it. */
export function Gallery({ token, ready, kind, onKind, of, onPick, onClose }: {
  token: string;
  ready: boolean;
  kind?: Kind;
  onKind?: (kind: Kind) => void;
  of?: Record<string, string>;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const pick = useRef(onPick);
  pick.current = onPick;
  useEffect(() => {
    const listen = ({ data, origin, source }: MessageEvent<FromPreview>) => {
      if (origin === window.location.origin && source === frame.current?.contentWindow && data.type === 'pickElement') pick.current(data.id);
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, []);
  const query = new URLSearchParams({ preview: token, ...(kind ? { kind } : of) });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent aria-describedby={undefined} className="flex h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(96vw,100rem)]">
        <DialogTitle className="border-b px-5 py-4 pr-14 text-base">{kind ? 'Add a section' : 'Choose a style'}</DialogTitle>
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {kind && (
            <nav aria-label="Kinds of sections" className="flex shrink-0 gap-1 overflow-x-auto border-b p-2 md:w-56 md:flex-col md:overflow-y-auto md:border-r md:border-b-0">
              {(Object.keys(KINDS) as Kind[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-current={k === kind || undefined}
                  onClick={() => onKind?.(k)}
                  className={cn('flex min-h-11 shrink-0 items-center justify-between gap-3 rounded-md px-3 text-left text-sm hover:bg-muted', k === kind && 'bg-muted font-medium')}
                >
                  {KINDS[k].label}
                  <span className="text-muted-foreground tabular-nums">{elementsOf(k).length}</span>
                </button>
              ))}
            </nav>
          )}
          {ready ? (
            <ScaledFrame key={query.toString()} frame={frame} src={`/elements?${query}`} title={kind ? KINDS[kind].label : 'Styles'} width={(room) => (room > 760 ? 2600 : 1300)} className="min-h-0 flex-1" />
          ) : (
            <div className="flex-1">
              <Loading />
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
