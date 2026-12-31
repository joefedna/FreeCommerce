'use client';

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Bold, Heading2, Heading3, Italic, Link2, List, ListOrdered, Minus, Quote } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { markdownHtml } from '@/src/lib/markdown';

/** What stands before a line. A number counts up. */
const STARTS = /^(#{1,6} |> |[-*+] |\d+[.)] )/;
type Tool = { label: string; icon: ReactNode; key?: string } & ({ around: string } | { before: (n: number) => string } | { insert: string });
const TOOLS: Tool[] = [
  { label: 'Heading', icon: <Heading2 />, before: () => '## ' },
  { label: 'Smaller heading', icon: <Heading3 />, before: () => '### ' },
  { label: 'Bold', icon: <Bold />, around: '**', key: 'b' },
  { label: 'Italic', icon: <Italic />, around: '*', key: 'i' },
  { label: 'Bulleted list', icon: <List />, before: () => '- ' },
  { label: 'Numbered list', icon: <ListOrdered />, before: (n) => `${n}. ` },
  { label: 'Quote', icon: <Quote />, before: () => '> ' },
  { label: 'Dividing line', icon: <Minus />, insert: '\n\n---\n\n' },
];

/** Writes Markdown, with buttons for those who do not know it, and shows what shoppers will see. */
export function MarkdownEditor({ label, value, disabled, onChange }: { label: string; value: string; disabled?: boolean; onChange: (markdown: string) => void }) {
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const [view, setView] = useState<'write' | 'read'>('write');
  const [link, setLink] = useState<{ words: string; to: string; from: number; end: number } | null>(null);

  /** Puts text in place of what is between two points, as if it was typed, so that the browser can undo it. */
  const put = (from: number, end: number, text: string, select: [number, number]) => {
    const box = field.current!;
    box.focus();
    box.setSelectionRange(from, end);
    if (!document.execCommand(text ? 'insertText' : 'delete', false, text)) {
      box.setRangeText(text);
      onChange(box.value);
    }
    box.setSelectionRange(...select);
  };
  const use = (tool: Tool) => {
    const { value: all, selectionStart: from, selectionEnd: end } = field.current!;
    if ('insert' in tool) return put(from, end, tool.insert, [from + tool.insert.length, from + tool.insert.length]);
    if ('around' in tool) {
      const mark = tool.around;
      const size = mark.length;
      // One star next to another is bold and not italic.
      const outside = all.slice(from - size, from) === mark && all.slice(end, end + size) === mark && (size > 1 || all[from - 2] !== '*' || all[from - 3] === '*');
      if (outside) return put(from - size, end + size, all.slice(from, end), [from - size, end - size]);
      // Marks do not work with a space inside them.
      const [, left, words, right] = all.slice(from, end).match(/^(\s*)([\s\S]*?)(\s*)$/)!;
      const start = from + left.length + size;
      return put(from, end, `${left}${mark}${words}${mark}${right}`, [start, start + words.length]);
    }
    const start = all.lastIndexOf('\n', from - 1) + 1;
    const stop = all.indexOf('\n', end) < 0 ? all.length : all.indexOf('\n', end);
    const rows = all.slice(start, stop).split('\n');
    let n = 0;
    const marked = rows.map((row) => (row.trim() || rows.length === 1 ? tool.before(++n) + row.replace(STARTS, '') : row));
    // Pressing it again takes it away.
    const next = (marked.join('\n') === rows.join('\n') ? rows.map((row) => row.replace(STARTS, '')) : marked).join('\n');
    put(start, stop, next, rows.length === 1 ? [start + next.length, start + next.length] : [start, start + next.length]);
  };
  const openLink = () => {
    const { value: all, selectionStart: from, selectionEnd: end } = field.current!;
    setLink({ words: all.slice(from, end), to: '', from, end });
  };
  const saveLink = () => {
    if (!link) return;
    const typed = link.to.trim();
    setLink(null);
    if (!typed) return;
    const to = /^(https?:|mailto:|tel:|\/)/i.test(typed) ? typed : /^[^\s@/]+@[^\s@/]+$/.test(typed) ? `mailto:${typed}` : `https://${typed}`;
    const text = `[${link.words.trim() || typed}](${to.replace(/ /g, '%20')})`;
    // After the menu has closed and given the focus back.
    setTimeout(() => put(link.from, link.end, text, [link.from + text.length, link.from + text.length]));
  };
  const press = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey) {
      const key = e.key.toLowerCase();
      const tool = TOOLS.find((t) => t.key === key);
      if (!tool && key !== 'k') return;
      e.preventDefault();
      return tool ? use(tool) : openLink();
    }
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
    const { value: all, selectionStart: from, selectionEnd: end } = e.currentTarget;
    const start = all.lastIndexOf('\n', from - 1) + 1;
    const item = from === end && all.slice(start, from).match(/^(\s*)(?:([-*+])|(\d+)([.)])) (.*)$/);
    if (!item) return;
    e.preventDefault();
    // An empty item ends the list.
    if (!item[5]) return put(start, from, '', [start, start]);
    const next = `\n${item[1]}${item[2] ?? `${Number(item[3]) + 1}${item[4]}`} `;
    put(from, from, next, [from + next.length, from + next.length]);
  };

  const keep = (e: React.MouseEvent) => e.preventDefault();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm leading-none font-medium">
        {label}
      </label>
      <div className="rounded-md border border-input focus-within:border-ring">
        <div className="flex flex-wrap items-center justify-between gap-1 border-b p-1">
          <div role="toolbar" aria-label="Formatting" className="flex flex-wrap items-center gap-0.5">
            {TOOLS.map((tool) => (
              <Button key={tool.label} type="button" variant="ghost" size="icon-sm" className="pointer-coarse:size-11" aria-label={tool.label} title={tool.label} disabled={disabled || view === 'read'} onMouseDown={keep} onClick={() => use(tool)}>
                {tool.icon}
              </Button>
            ))}
            <Popover open={link !== null} onOpenChange={(open) => (open ? openLink() : setLink(null))}>
              <PopoverTrigger asChild>
                <Button type="button" variant="ghost" size="icon-sm" className="pointer-coarse:size-11" aria-label="Link" title="Link" disabled={disabled || view === 'read'} onMouseDown={keep}>
                  <Link2 />
                </Button>
              </PopoverTrigger>
              <PopoverContent
                align="start"
                className="w-80 max-w-[calc(100vw-2rem)] space-y-2 p-3"
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || (e.target as Element).tagName !== 'INPUT') return;
                  e.preventDefault();
                  saveLink();
                }}
              >
                <Input aria-label="Words of the link" placeholder="Words of the link" value={link?.words ?? ''} onChange={(e) => link && setLink({ ...link, words: e.target.value })} />
                <Input aria-label="Address of the link" placeholder="https:// or /products" value={link?.to ?? ''} onChange={(e) => link && setLink({ ...link, to: e.target.value })} />
                <Button type="button" size="sm" disabled={!link?.to.trim()} onClick={saveLink}>
                  Add link
                </Button>
              </PopoverContent>
            </Popover>
          </div>
          <ToggleGroup type="single" size="sm" aria-label="Write or preview" value={view} onValueChange={(next) => next && setView(next as typeof view)}>
            <ToggleGroupItem value="write" className="px-3 pointer-coarse:h-11">
              Write
            </ToggleGroupItem>
            <ToggleGroupItem value="read" className="px-3 pointer-coarse:h-11">
              Preview
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
        {/* It stays while the preview is shown, so that undo still works. */}
        <Textarea
          ref={field}
          id={id}
          hidden={view === 'read'}
          readOnly={disabled}
          maxLength={50000}
          className="field-sizing-fixed h-96 max-h-[60dvh] resize-y rounded-t-none border-0 leading-relaxed shadow-none focus-visible:ring-0"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={press}
        />
        {view === 'read' &&
          (value.trim() ? (
            <div className="rich-text h-96 max-h-[60dvh] overflow-y-auto px-4 py-3" dangerouslySetInnerHTML={{ __html: markdownHtml(value) }} />
          ) : (
            <p className="h-96 max-h-[60dvh] px-4 py-3 text-muted-foreground">Nothing written yet.</p>
          ))}
      </div>
    </div>
  );
}
