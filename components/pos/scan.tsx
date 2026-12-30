'use client';

import { useEffect, useRef, useState } from 'react';
import { Panel } from '@/components/admin/panel';
import { Notice } from '@/components/admin/ui';

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
const detector = () => (window as unknown as { BarcodeDetector?: new () => Detector }).BarcodeDetector;
/** Not every browser can read barcodes with the camera. A scanner works in all of them. */
export const canScan = () => typeof window !== 'undefined' && Boolean(detector()) && Boolean(navigator.mediaDevices);

/**
 * A barcode scanner is a keyboard that types very fast and then presses Enter.
 * This hears it when no field is being typed in.
 */
export function useScanner(active: boolean, onCode: (code: string) => void) {
  const handler = useRef(onCode);
  handler.current = onCode;
  useEffect(() => {
    if (!active) return;
    let text = '';
    let last = 0;
    const press = (e: KeyboardEvent) => {
      const at = e.target as HTMLElement;
      if (at.closest('input, textarea, select, [role=dialog], [role=alertdialog]') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.timeStamp - last > 80) text = '';
      last = e.timeStamp;
      if (e.key.length === 1) text += e.key;
      else if (e.key === 'Enter' && text.length >= 3) {
        // Otherwise it would also press the button that has the focus.
        e.preventDefault();
        handler.current(text);
        text = '';
      }
    };
    window.addEventListener('keydown', press, true);
    return () => window.removeEventListener('keydown', press, true);
  }, [active]);
}

export function CameraScanner({ open, onClose, onCode }: { open: boolean; onClose: () => void; onCode: (code: string) => string }) {
  return (
    <Panel open={open} onClose={onClose} title="Scan a barcode">
      <Camera onCode={onCode} />
    </Panel>
  );
}

function Camera({ onCode }: { onCode: (code: string) => string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState('');
  const [said, setSaid] = useState('');
  const handler = useRef(onCode);
  handler.current = onCode;
  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    let last = { code: '', at: 0 };
    const reader = new (detector()!)();
    const look = async () => {
      if (stopped) return;
      const [hit] = await reader.detect(video.current!).catch(() => []);
      // The same barcode stays in the picture for a while.
      if (hit && (hit.rawValue !== last.code || Date.now() - last.at > 2000)) {
        last = { code: hit.rawValue, at: Date.now() };
        setSaid(handler.current(hit.rawValue));
      }
      timer = setTimeout(look, 150);
    };
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' } })
      .then(async (s) => {
        stream = s;
        if (stopped || !video.current) return s.getTracks().forEach((t) => t.stop());
        video.current.srcObject = s;
        await video.current.play();
        void look();
      })
      .catch(() => !stopped && setProblem('The camera could not be opened. Allow it for this page in your browser, then try again.'));
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  if (problem) return <Notice tone="error">{problem}</Notice>;
  return (
    <div className="space-y-3">
      <video ref={video} muted playsInline aria-label="Camera" className="aspect-video w-full rounded-lg bg-black object-cover" />
      <p role="status" className="min-h-5 text-center">
        {said || 'Hold the barcode in front of the camera.'}
      </p>
    </div>
  );
}
