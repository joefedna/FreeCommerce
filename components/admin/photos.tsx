'use client';

import { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ImagePlus, X } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { api } from '@/lib/admin/api';
import { More, Notice } from './ui';

const TYPES = 'image/jpeg,image/png,image/webp,image/gif';
const MAX = 250;

/** The photos of a product. The first is the main one, and they move by dragging or with the arrows. */
export function Photos({ images, onChange }: { images: string[]; onChange: (change: (images: string[]) => string[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  const [dragged, setDragged] = useState<number | null>(null);
  const [over, setOver] = useState(false);
  const [url, setUrl] = useState('');

  const upload = async (files: File[]) => {
    const chosen = files.filter((f) => TYPES.includes(f.type)).slice(0, MAX - images.length);
    const failed = files.length > chosen.length ? ['Use JPG, PNG, WebP or GIF images.'] : [];
    setBusy((n) => n + chosen.length);
    for (const file of chosen) {
      try {
        const { url } = await api.uploadImage(file);
        onChange((all) => [...all, url]);
      } catch (err) {
        failed.push(`${file.name}: ${(err as Error).message}`);
      }
      setBusy((n) => n - 1);
    }
    setErrors(failed);
  };
  const move = (from: number, to: number) =>
    onChange((all) => {
      const next = [...all];
      next.splice(to, 0, ...next.splice(from, 1));
      return next;
    });
  const addUrl = () => {
    if (!/^https?:\/\/\S+$/i.test(url)) return setErrors(['Enter an address that starts with https://']);
    setErrors([]);
    onChange((all) => (all.includes(url) ? all : [...all, url]));
    setUrl('');
  };

  return (
    <div
      className={cn('rounded-lg', over && 'outline-2 outline-offset-4 outline-ring outline-dashed')}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        upload([...e.dataTransfer.files]);
      }}
    >
      <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5">
        {images.map((src, i) => (
          <li
            key={src}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = 'move';
              setDragged(i);
            }}
            onDragEnd={() => setDragged(null)}
            onDragOver={(e) => dragged !== null && e.preventDefault()}
            onDragEnter={() => {
              if (dragged === null || dragged === i) return;
              move(dragged, i);
              setDragged(i);
            }}
            className={cn('group relative aspect-square cursor-grab', i === 0 && 'col-span-2 row-span-2', dragged === i && 'opacity-40')}
          >
            <img src={src} alt={`Photo ${i + 1}`} draggable={false} className="size-full rounded-lg border bg-muted object-cover" />
            <span className="absolute inset-x-1 bottom-1 flex justify-between opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
              <Button type="button" variant="secondary" size="icon-xs" aria-label={`Move photo ${i + 1} forward`} disabled={i === 0} onClick={() => move(i, i - 1)}>
                <ArrowLeft />
              </Button>
              <Button type="button" variant="secondary" size="icon-xs" aria-label={`Move photo ${i + 1} back`} disabled={i === images.length - 1} onClick={() => move(i, i + 1)}>
                <ArrowRight />
              </Button>
            </span>
            <Button
              type="button"
              variant="secondary"
              size="icon-xs"
              aria-label={`Remove photo ${i + 1}`}
              onClick={() => onChange((all) => all.filter((s) => s !== src))}
              className="absolute top-1 right-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100"
            >
              <X />
            </Button>
          </li>
        ))}
        {images.length < MAX && (
          <li className={cn(images.length === 0 && 'col-span-full')}>
            <button
              type="button"
              onClick={() => input.current?.click()}
              className={cn(
                'flex w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-2 text-center text-muted-foreground hover:bg-muted/50',
                images.length ? 'aspect-square' : 'py-10'
              )}
            >
              {busy ? <Spinner className="size-5" /> : <ImagePlus className="size-5" />}
              <span role="status">{busy ? `Uploading ${busy}` : images.length ? 'Add' : 'Add photos, or drop them here'}</span>
            </button>
          </li>
        )}
      </ul>
      <input
        ref={input}
        type="file"
        hidden
        multiple
        accept={TYPES}
        aria-label="Photos"
        onChange={(e) => {
          // The list empties itself when the input is cleared, so keep a copy.
          upload([...(e.target.files ?? [])]);
          e.target.value = '';
        }}
      />
      <div className="mt-3">
        <More title="Add from a web address">
          <div className="flex gap-2">
            <Input
              aria-label="Image address"
              placeholder="https://"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                addUrl();
              }}
            />
            <Button type="button" variant="outline" onClick={addUrl} disabled={!url}>
              Add
            </Button>
          </div>
        </More>
      </div>
      {errors.map((e) => (
        <Notice key={e} tone="error">
          {e}
        </Notice>
      ))}
    </div>
  );
}
