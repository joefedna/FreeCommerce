import { useCallback, useEffect, useRef, useState } from 'react';

const TOGETHER = 700;

/** Something that is being worked on, and what shoppers see of it. It is saved as you go, and every step can be undone. */
export function useDraft<T extends object, Shown>({ first, save, publish: makeLive, onSaved }: {
  first: { now: T; live: T | null };
  save: (draft: T) => Promise<T>;
  publish: () => Promise<T | null>;
  /** With what the last change wants to show, when it moved things around. */
  onSaved: (show?: Shown) => void;
}) {
  const [{ past, now, future }, setSteps] = useState({ past: [] as T[], now: first.now, future: [] as T[] });
  const [saved, setSaved] = useState(first.now);
  const [live, setLive] = useState(first.live);
  const [error, setError] = useState('');
  const [publishing, setPublishing] = useState(false);
  const last = useRef({ what: '', at: 0 });
  const soon = useRef(false);
  const show = useRef<{ it: Shown } | null>(null);
  const stored = useRef(first.now);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const calls = useRef({ save, makeLive, onSaved });
  calls.current = { save, makeLive, onSaved };

  /** Changes of the same thing shortly after each other, such as typing, are one step. */
  const change = useCallback((changes: Partial<T>, what = Object.keys(changes).join(), then?: Shown) => {
    const at = Date.now();
    const same = last.current.what === what && at - last.current.at < TOGETHER;
    last.current = { what, at };
    soon.current = !same;
    if (then !== undefined) show.current = { it: then };
    setSteps((s) => ({ past: same ? s.past : [...s.past.slice(-99), s.now], now: { ...s.now, ...changes }, future: [] }));
  }, []);
  const step = useCallback((then: Shown, go: (s: { past: T[]; now: T; future: T[] }) => { past: T[]; now: T; future: T[] }) => {
    last.current.what = '';
    soon.current = true;
    show.current = { it: then };
    setSteps(go);
  }, []);
  const undo = useCallback((then: Shown) => step(then, (s) => (s.past.length ? { past: s.past.slice(0, -1), now: s.past.at(-1)!, future: [s.now, ...s.future] } : s)), [step]);
  const redo = useCallback((then: Shown) => step(then, (s) => (s.future.length ? { past: [...s.past, s.now], now: s.future[0], future: s.future.slice(1) } : s)), [step]);

  /** One at a time, so that an older version never overwrites a newer one. */
  const store = useCallback((draft: T) => {
    const run = queue.current.then(async () => {
      if (stored.current === draft) return;
      const answer = await calls.current.save(draft);
      stored.current = draft;
      setSaved(answer);
      setError('');
      const wanted = show.current;
      show.current = null;
      calls.current.onSaved(wanted?.it);
    });
    queue.current = run.catch(() => {});
    return run;
  }, []);

  const newest = useRef(now);
  newest.current = now;
  useEffect(() => {
    if (stored.current === now) return;
    const timer = setTimeout(() => store(now).catch((err) => setError(err.message)), soon.current ? 0 : 400);
    return () => clearTimeout(timer);
  }, [now, store]);
  // Someone who leaves right after typing keeps what they typed.
  useEffect(() => () => void store(newest.current).catch(() => {}), [store]);

  const publish = async () => {
    setPublishing(true);
    try {
      await store(newest.current);
      setLive(await calls.current.makeLive());
      setError('');
    } catch (err) {
      setError((err as Error).message);
    }
    setPublishing(false);
  };

  return {
    design: now,
    change,
    undo: past.length ? undo : null,
    redo: future.length ? redo : null,
    publish,
    publishing,
    error,
    saving: stored.current !== now,
    changed: JSON.stringify(saved) !== JSON.stringify(live),
    live,
  };
}
