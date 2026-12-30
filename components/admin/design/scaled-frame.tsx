import { useEffect, useRef, useState, type RefObject } from 'react';
import { cn } from 'cn';

/** A page as wide as on a computer, made smaller until it fits. */
export function ScaledFrame({ src, title, width, frame, still, className }: {
  src: string;
  title: string;
  /** Of the page. A function gets the room there is. */
  width: number | ((room: number) => number);
  frame?: RefObject<HTMLIFrameElement | null>;
  /** Only a picture: it cannot be pressed or rolled. */
  still?: boolean;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  const [loaded, setLoaded] = useState('');
  useEffect(() => {
    const e = box.current;
    if (!e) return;
    const measure = new ResizeObserver(() => setRoom({ w: e.clientWidth, h: e.clientHeight }));
    measure.observe(e);
    return () => measure.disconnect();
  }, []);
  const wide = typeof width === 'number' ? width : width(room.w);
  const scale = room.w / wide;
  return (
    <div ref={box} className={cn('relative overflow-hidden bg-muted', className)}>
      {loaded !== src && <span aria-hidden className="absolute inset-0 animate-pulse bg-muted" />}
      {room.w > 0 && (
        <iframe
          ref={frame}
          src={src}
          title={title}
          loading="lazy"
          onLoad={() => setLoaded(src)}
          {...(still && { tabIndex: -1, 'aria-hidden': true, scrolling: 'no' })}
          className={cn('absolute top-0 left-0 max-w-none origin-top-left border-0 transition-opacity duration-300 motion-reduce:transition-none', still && 'pointer-events-none', loaded === src ? 'opacity-100' : 'opacity-0')}
          style={{ width: wide, height: room.h / scale, transform: `scale(${scale})` }}
        />
      )}
    </div>
  );
}
