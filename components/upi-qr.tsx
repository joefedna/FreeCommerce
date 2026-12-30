import { useMemo } from 'react';
import { encode } from 'uqr';
import { cn } from 'cn';

/** A QR code, drawn here so that no other service sees the payment. Always dark on white, because scanners need that. */
export function UpiQr({ uri, label, className }: { uri: string; label: string; className?: string }) {
  const { size, path } = useMemo(() => {
    const { size, data } = encode(uri, { ecc: 'M', border: 4 });
    const path = data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join('');
    return { size, path };
  }, [uri]);
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" className={cn('rounded-lg border bg-white', className)}>
      <path d={path} fill="#000" />
    </svg>
  );
}
