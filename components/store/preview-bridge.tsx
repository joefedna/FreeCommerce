'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type PointerEvent as Press, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Copy, GripVertical, LayoutTemplate, Plus, SlidersHorizontal, Sparkles, SquareDashedMousePointer, Trash2 } from 'lucide-react';
import { cn } from 'cn';
import { DRAG, blockOf, sectionOf, type Action, type FromPreview, type Place, type Spot, type ToPreview } from '@/lib/preview';

type Box = { x: number; y: number; w: number; h: number };
type Line = { x: number; y: number; w: number };
type Drop = { line: Line; index: number; section?: number; column?: number };

const tell = (message: FromPreview) => window.parent.postMessage(message, window.location.origin);
const partOf = (part: string) => document.querySelector<HTMLElement>(`[data-part="${CSS.escape(part)}"]`);
const sections = () => [...document.querySelectorAll<HTMLElement>('[data-part^="section-"]')];

function find(spot: Spot | null): HTMLElement | null {
  if (!spot) return null;
  const part = partOf(spot.part);
  if (!part) return null;
  const text = spot.at && part.querySelector<HTMLElement>(`[data-edit="${CSS.escape(spot.at)}"]`);
  if (text) return text.closest<HTMLElement>('[data-el]') ?? text;
  return spot.el ? part.querySelector<HTMLElement>(`[data-el="${CSS.escape(spot.el)}"]`) : part;
}

function boxOf(e: HTMLElement | null): Box | null {
  if (!e) return null;
  // The header has no box of its own, only what is in it.
  const rects = (e.getClientRects().length ? [e] : [...e.children]).map((c) => c.getBoundingClientRect()).filter((r) => r.width || r.height);
  if (!rects.length) return null;
  const x = Math.min(...rects.map((r) => r.left));
  const y = Math.min(...rects.map((r) => r.top));
  return { x, y, w: Math.max(...rects.map((r) => r.right)) - x, h: Math.max(...rects.map((r) => r.bottom)) - y };
}

/** Between which sections a point is. */
function sectionDrop(y: number): Drop {
  const boxes = sections().map((s) => boxOf(s)!);
  const main = document.querySelector('main')!.getBoundingClientRect();
  const before = boxes.findIndex((b) => y < b.y + b.h / 2);
  const index = before < 0 ? boxes.length : before;
  const above = boxes[index - 1] ?? boxOf(partOf('hero') ?? partOf('title'));
  const below = boxes[index];
  const at = above && below ? (above.y + above.h + below.y) / 2 : above ? above.y + above.h + 20 : below ? below.y - 12 : main.top + 20;
  return { line: { x: main.left + 8, y: at, w: main.width - 16 }, index };
}

/** Between which blocks of which column a point is. */
function blockDrop(x: number, y: number, inside?: Element | null): Drop | null {
  const away = (r: DOMRect) => Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
  const [column] = [...(inside ?? document).querySelectorAll<HTMLElement>('[data-col]')].sort((a, b) => away(a.getBoundingClientRect()) - away(b.getBoundingClientRect()));
  const part = column?.closest('[data-part]')?.getAttribute('data-part');
  if (!column || !part) return null;
  const blocks = [...column.children].filter((e) => e.hasAttribute('data-el')).map((e) => e.getBoundingClientRect());
  const before = blocks.findIndex((b) => y < b.top + b.height / 2);
  const index = before < 0 ? blocks.length : before;
  const own = column.getBoundingClientRect();
  const at = blocks[index] ? blocks[index].top - 6 : blocks.length ? blocks[index - 1].bottom + 6 : own.top + 4;
  return { line: { x: own.left, y: at, w: own.width }, index, section: sectionOf(part), column: Number(column.dataset.col) };
}

/** Rolls the page when something is dragged to the top or bottom of it. */
const roll = (y: number) => {
  const edge = 70;
  if (y < edge) window.scrollBy(0, (y - edge) / 4);
  if (y > innerHeight - edge) window.scrollBy(0, (y - innerHeight + edge) / 4);
};

/** Inside the design page: text is typed where it stands, and sections and blocks get buttons to move, copy and remove them.
    It only says what should change. The design page changes the draft, and the store is drawn again. */
export function PreviewBridge({ drawn }: { drawn: string }) {
  const router = useRouter();
  const [chosen, setChosen] = useState<Spot | null>(null);
  const [hovered, setHovered] = useState<Spot | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const [boxes, setBoxes] = useState<{ chosen: Box | null; hovered: Box | null; add: { at: Line; index: number }[]; count: number; blocks: number; height: number }>();
  const editing = useRef<HTMLElement | null>(null);
  const waiting = useRef(false);
  /** Shown when the page has been drawn again, because it is somewhere else until then. */
  const next = useRef<{ spot: Spot | null } | null>(null);
  const now = useRef({ chosen, hovered });
  now.current = { chosen, hovered };

  const reveal = (spot: Spot | null) => {
    const e = find(spot);
    const box = boxOf(e);
    if (!e || !box || (box.y >= 60 && box.y + Math.min(box.h, 200) <= innerHeight)) return;
    window.scrollTo({ top: scrollY + box.y - Math.max(80, (innerHeight - box.h) / 2), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };

  useEffect(() => {
    if (!next.current) return;
    setChosen(next.current.spot);
    reveal(next.current.spot);
    next.current = null;
  }, [drawn]);

  // Photos load, text wraps and the page rolls, so the frames follow what they are around.
  useEffect(() => {
    let last = '';
    let frame = 0;
    const follow = () => {
      const { chosen, hovered } = now.current;
      const active = hovered ?? chosen;
      const at = sectionOf(active?.part);
      const count = sections().length;
      const add: { at: Line; index: number }[] = [];
      const own = boxOf(at >= 0 || active?.part === 'hero' || active?.part === 'title' ? partOf(active!.part) : null);
      if (own) {
        const middle = (index: number) => {
          const above = boxOf(index ? partOf(`section-${index - 1}`) : (partOf('hero') ?? partOf('title')));
          const below = boxOf(partOf(`section-${index}`));
          const y = above && below ? (above.y + above.h + below.y) / 2 : above ? above.y + above.h + 24 : below ? below.y - 20 : 0;
          add.push({ at: { x: innerWidth / 2, y, w: 0 }, index });
        };
        if (at >= 0) middle(at);
        middle(at + 1);
      }
      const block = blockOf(chosen?.el);
      const column = block && partOf(chosen!.part)?.querySelector(`[data-col="${block.column}"]`);
      const state = {
        chosen: boxOf(find(chosen)),
        hovered: boxOf(find(hovered)),
        add,
        count,
        blocks: column ? [...column.children].filter((e) => e.hasAttribute('data-el')).length : 0,
        height: innerHeight,
      };
      const text = JSON.stringify(state);
      if (text !== last) {
        last = text;
        setBoxes(state);
      }
      frame = requestAnimationFrame(follow);
    };
    frame = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (window.parent === window) return;
    const refresh = () => {
      waiting.current = false;
      router.refresh();
    };
    const finish = () => {
      const e = editing.current;
      if (!e) return;
      editing.current = null;
      e.removeAttribute('contenteditable');
      if (!e.innerText.trim()) e.textContent = e.dataset.instead ?? '';
      window.getSelection()?.removeAllRanges();
      if (waiting.current) refresh();
    };
    const edit = (e: HTMLElement, x: number, y: number) => {
      finish();
      editing.current = e;
      e.setAttribute('contenteditable', 'plaintext-only');
      e.focus({ preventScroll: true });
      const selection = window.getSelection();
      // Words that nobody wrote are replaced by what is typed.
      if (e.dataset.instead && e.textContent === e.dataset.instead) selection?.selectAllChildren(e);
      else {
        const spot = document.caretRangeFromPoint?.(x, y);
        if (spot && e.contains(spot.startContainer)) selection?.collapse(spot.startContainer, spot.startOffset);
        else {
          selection?.selectAllChildren(e);
          selection?.collapseToEnd();
        }
      }
    };

    const listen = ({ data, origin, source }: MessageEvent<ToPreview>) => {
      if (origin !== window.location.origin || source !== window.parent) return;
      if (data.type === 'refresh') {
        if (data.show !== undefined) {
          next.current = { spot: data.show };
          setChosen(null);
          setHovered(null);
        }
        // Drawing the text again while someone types in it would move the cursor.
        if (editing.current && data.typing) waiting.current = true;
        else {
          waiting.current = false;
          finish();
          refresh();
        }
      }
      if (data.type === 'show') {
        setChosen(data.spot);
        if (data.scroll) reveal(data.spot);
      }
    };
    const spotAt = (target: Element): Spot | null => {
      const part = target.closest('[data-part]')?.getAttribute('data-part');
      if (!part) return null;
      const text = target.closest('[data-edit]') ?? (target.closest('[data-el]')?.querySelector('[data-edit]') || null);
      return { part, el: target.closest('[data-el]')?.getAttribute('data-el') ?? undefined, at: text?.getAttribute('data-edit') ?? undefined };
    };
    const isTool = (target: EventTarget | null) => target instanceof Element && target.closest('[data-tool]') !== null;

    // Links and buttons would leave the page that is being designed.
    const click = (event: MouseEvent) => {
      if (isTool(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      const target = event.target as HTMLElement;
      if (editing.current?.contains(target)) return;
      const add = target.closest('[data-add]')?.getAttribute('data-add');
      finish();
      if (add === 'section') return tell({ type: 'pickSection', index: 0 });
      const spot = spotAt(target);
      setChosen(spot);
      setHovered(null);
      if (add) return tell({ type: 'pickBlock', to: { section: sectionOf(spot?.part), column: Number(add), index: 0 } });
      tell({ type: 'chose', spot });
      const text = spot?.at && partOf(spot.part)?.querySelector<HTMLElement>(`[data-edit="${CSS.escape(spot.at)}"]`);
      // The header and footer belong to the store, and are not in the draft of a page that someone added.
      const elsewhere = location.pathname.startsWith('/pages/') && (spot!.part === 'header' || spot!.part === 'footer');
      if (text && !elsewhere) edit(text, event.clientX, event.clientY);
    };
    const input = (event: Event) => {
      const e = editing.current;
      if (!e || event.target !== e) return;
      const max = Number(e.dataset.max);
      const lines = 'lines' in e.dataset;
      let value = e.innerText.replace(/\n$/, '');
      if (!lines) value = value.replace(/\s*\n\s*/g, ' ');
      if (value.length > max) {
        value = value.slice(0, max);
        e.textContent = value;
        window.getSelection()?.selectAllChildren(e);
        window.getSelection()?.collapseToEnd();
      }
      // An empty line that a browser leaves behind would hide the hint.
      if (!value.trim() && e.childNodes.length) e.textContent = '';
      tell({ type: 'typed', part: e.closest('[data-part]')!.getAttribute('data-part')!, at: e.dataset.edit!, value: value.trim() });
    };
    const key = (event: KeyboardEvent) => {
      const command = event.metaKey || event.ctrlKey;
      if (editing.current) {
        if (event.key === 'Escape' || (event.key === 'Enter' && !('lines' in editing.current.dataset))) {
          event.preventDefault();
          editing.current.blur();
        }
        return;
      }
      if ((event.target as Element).closest('input, textarea, select')) return;
      const { chosen } = now.current;
      if (command && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        tell({ type: event.shiftKey ? 'redo' : 'undo' });
      } else if ((event.key === 'Delete' || event.key === 'Backspace') && chosen && (blockOf(chosen.el) || (!chosen.el && sectionOf(chosen.part) >= 0)) && !isTool(event.target)) {
        event.preventDefault();
        tell({ type: 'do', action: 'remove', spot: chosen });
      } else if (event.key === 'Escape' && chosen) {
        const up = chosen.el ? { part: chosen.part } : null;
        setChosen(up);
        tell({ type: 'chose', spot: up });
      }
    };
    const hover = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || isTool(event.target) || editing.current) return;
      const spot = spotAt(event.target as Element);
      // Between two sections, the button of the last one stays within reach.
      if (!spot) return;
      const old = now.current.hovered;
      if (old?.part !== spot.part || old?.el !== spot.el || old?.at !== spot.at) setHovered(spot);
    };
    const leave = () => setHovered(null);
    const blur = (event: FocusEvent) => event.target === editing.current && finish();
    const stay = (event: Event) => event.preventDefault();
    const drag = (event: DragEvent) => !isTool(event.target) && event.preventDefault();

    // Things that are dragged here from the panel.
    const over = (event: DragEvent) => {
      const types = event.dataTransfer?.types ?? [];
      const block = types.includes(DRAG.block);
      if (!block && !types.includes(DRAG.section)) return null;
      event.preventDefault();
      const free = block ? (event.target as Element).closest('[data-part]')?.querySelector('[data-col]')?.closest('[data-part]') : null;
      const found = (free && blockDrop(event.clientX, event.clientY, free)) || sectionDrop(event.clientY);
      setDrop(found);
      return found;
    };
    const dragOver = (event: DragEvent) => {
      if (over(event)) roll(event.clientY);
    };
    const dragOut = (event: DragEvent) => event.relatedTarget === null && setDrop(null);
    const dropped = (event: DragEvent) => {
      const found = over(event);
      setDrop(null);
      if (!found) return;
      const name = event.dataTransfer!.getData(DRAG.block);
      if (!name) return tell({ type: 'dropSection', name: event.dataTransfer!.getData(DRAG.section), index: found.index });
      tell({ type: 'dropBlock', name, to: found.column === undefined ? { index: found.index } : { section: found.section!, column: found.column, index: found.index } });
    };

    window.addEventListener('message', listen);
    const on: [string, (event: never) => void][] = [
      ['click', click],
      ['submit', stay],
      ['input', input],
      ['keydown', key],
      ['focusout', blur],
      ['pointerover', hover],
      ['dragstart', drag],
      ['dragover', dragOver],
      ['dragleave', dragOut],
      ['drop', dropped],
    ];
    for (const [name, run] of on) document.addEventListener(name, run as EventListener, true);
    document.documentElement.addEventListener('pointerleave', leave);
    tell({ type: 'ready' });
    return () => {
      window.removeEventListener('message', listen);
      for (const [name, run] of on) document.removeEventListener(name, run as EventListener, true);
      document.documentElement.removeEventListener('pointerleave', leave);
    };
  }, [router]);

  const block = blockOf(chosen?.el);
  const section = sectionOf(chosen?.part);

  /** Moves what is chosen with a mouse or a finger, starting on its handle. */
  const grab = (press: Press<HTMLButtonElement>) => {
    if (press.button) return;
    press.preventDefault();
    const handle = press.currentTarget;
    handle.setPointerCapture(press.pointerId);
    let found: Drop | null = null;
    let at = { x: press.clientX, y: press.clientY };
    let frame = 0;
    const look = () => {
      roll(at.y);
      found = block ? blockDrop(at.x, at.y) : sectionDrop(at.y);
      setDrop(found);
      frame = requestAnimationFrame(look);
    };
    const move = (e: PointerEvent) => {
      if (!frame && Math.hypot(e.clientX - at.x, e.clientY - at.y) < 4) return;
      at = { x: e.clientX, y: e.clientY };
      if (!frame) frame = requestAnimationFrame(look);
    };
    const end = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      setDrop(null);
      if (e.type === 'pointercancel' || !found) return;
      if (!block) return tell({ type: 'moveSection', from: section, to: found.index });
      tell({ type: 'moveBlock', from: { section, ...block }, to: { section: found.section!, column: found.column!, index: found.index } });
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  };

  if (!boxes) return null;
  const act = (action: Action) => () => chosen && tell({ type: 'do', action, spot: chosen });
  const movable = chosen && (block || (section >= 0 && !chosen.el));
  const first = block ? block.index === 0 : section === 0;
  const last = block ? block.index === boxes.blocks - 1 : section === boxes.count - 1;
  const what = block ? 'block' : 'section';
  /** The store puts it there, so there is only one of it. */
  const fixed = !block && chosen !== null && partOf(chosen.part)?.hasAttribute('data-fixed');
  const at = boxes.chosen;
  /** The rest of the store is not in the draft of a page that someone added. */
  const askable = chosen !== null && (section >= 0 || !location.pathname.startsWith('/pages/'));
  const visible = at && at.y + at.h > 0 && at.y < boxes.height;
  return (
    <div data-tool className="pointer-events-none fixed inset-0 z-[60] overflow-hidden text-sm">
      {boxes.hovered && !drop && <Frame box={boxes.hovered} className="border opacity-60" />}
      {at && !drop && <Frame box={at} className="border-2" />}
      {drop && <span className="absolute h-1 -translate-y-1/2 rounded-full bg-chart-1" style={{ left: drop.line.x, top: drop.line.y, width: drop.line.w }} />}
      {!drop &&
        boxes.add.map(({ at, index }) => (
          <button
            key={index}
            type="button"
            title="Add a section here"
            aria-label="Add a section here"
            onClick={() => tell({ type: 'pickSection', index })}
            className="pointer-events-auto absolute grid size-8 -translate-1/2 place-items-center rounded-full bg-chart-1 text-white shadow-sm pointer-coarse:size-11 dark:text-black"
            style={{ left: at.x, top: at.y }}
          >
            <Plus className="size-4" />
          </button>
        ))}
      {chosen && visible && (movable || chosen.el || askable) && (
        <div
          role="toolbar"
          aria-label={`Change this ${movable ? what : chosen.el ? 'text' : 'part'}`}
          // Text that is being typed stays selected while a button is pressed.
          onMouseDown={(e) => e.preventDefault()}
          className={cn('pointer-events-auto absolute flex rounded-lg border bg-popover p-0.5 text-popover-foreground shadow-md', drop && 'opacity-40')}
          style={{ ...(movable ? { left: Math.max(4, Math.min(at.x - 2, innerWidth - 376)) } : { right: Math.max(4, innerWidth - at.x - at.w - 4) }), top: at.y > 48 ? at.y - 44 : Math.min(Math.max(at.y + at.h + 6, 4), 60) }}
        >
          {askable && (
            <Tool label="Ask the assistant" onClick={act('ask')} className="flex w-auto items-center gap-1.5 px-2 font-medium pointer-coarse:w-auto">
              <Sparkles /> Ask
            </Tool>
          )}
          {movable && (
            <>
              <Tool label={`Drag this ${what}`} onPointerDown={grab} className="cursor-grab touch-none active:cursor-grabbing">
                <GripVertical />
              </Tool>
              <Tool label={`Move this ${what} up`} disabled={first} onClick={act('up')}>
                <ArrowUp />
              </Tool>
              <Tool label={`Move this ${what} down`} disabled={last} onClick={act('down')}>
                <ArrowDown />
              </Tool>
              {!fixed && (
                <Tool label={`Copy this ${what}`} onClick={act('copy')}>
                  <Copy />
                </Tool>
              )}
              <Tool label={`Remove this ${what}`} onClick={act('remove')}>
                <Trash2 />
              </Tool>
            </>
          )}
          {block && (
            <Tool label="Add a block under it" onClick={() => tell({ type: 'pickBlock', to: { section, column: block.column, index: block.index + 1 } })}>
              <Plus />
            </Tool>
          )}
          {chosen.el && (
            <Tool
              label="Choose the whole section"
              onClick={() => {
                const spot = { part: chosen.part };
                editing.current?.blur();
                setChosen(spot);
                tell({ type: 'chose', spot });
              }}
            >
              <SquareDashedMousePointer />
            </Tool>
          )}
          {section >= 0 && !chosen.el && !fixed && (
            <Tool label="Change the style" onClick={act('style')}>
              <LayoutTemplate />
            </Tool>
          )}
          {/* On a phone the settings are on the other side of the screen. */}
          <Tool label="Settings" onClick={act('settings')} className="hidden pointer-coarse:grid">
            <SlidersHorizontal />
          </Tool>
        </div>
      )}
    </div>
  );
}

const Frame = ({ box, className }: { box: Box; className: string }) => (
  <span className={cn('absolute rounded-sm border-chart-1', className)} style={{ left: box.x - 4, top: box.y - 4, width: box.w + 8, height: box.h + 8 }} />
);

const Tool = ({ label, className, children, ...props }: { label: string; className?: string; children: ReactNode; disabled?: boolean; onClick?: () => void; onPointerDown?: (press: Press<HTMLButtonElement>) => void }) => (
  <button
    type="button"
    title={label}
    aria-label={label}
    {...props}
    className={cn('grid size-8 place-items-center rounded-md hover:bg-muted disabled:opacity-35 pointer-coarse:size-10 [&_svg]:size-4', className)}
  >
    {children}
  </button>
);
