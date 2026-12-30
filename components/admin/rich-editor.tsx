'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Bold, Code, ImagePlus, Italic, Link2, List, ListOrdered, RemoveFormatting, Strikethrough, Underline } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/admin/api';
import { cleanHtml } from '@/src/lib/rich-text';
import { escapeHtml } from '@/src/lib/text';
import { Notice } from './ui';

const run = (command: string, value?: string) => document.execCommand(command, false, value);
const BLOCKS = { p: 'Paragraph', h2: 'Heading', h3: 'Smaller heading', h4: 'Smallest heading', blockquote: 'Quote' };
const MARKS: { command: string; label: string; icon: ReactNode }[] = [
  { command: 'bold', label: 'Bold', icon: <Bold /> },
  { command: 'italic', label: 'Italic', icon: <Italic /> },
  { command: 'underline', label: 'Underline', icon: <Underline /> },
  { command: 'strikeThrough', label: 'Strikethrough', icon: <Strikethrough /> },
  { command: 'insertUnorderedList', label: 'Bulleted list', icon: <List /> },
  { command: 'insertOrderedList', label: 'Numbered list', icon: <ListOrdered /> },
];

/** Writes formatted text. The server cleans what it gets, and this cleans what is pasted. */
export function RichEditor({ label, value, onChange }: { label: string; value: string; onChange: (html: string) => void }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLInputElement>(null);
  const range = useRef<Range | null>(null);
  const written = useRef<string | null>(null);
  const [source, setSource] = useState(false);
  const [block, setBlock] = useState('p');
  const [on, setOn] = useState<string[]>([]);
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState('');

  // Only when the text comes from somewhere else, because setting it moves the cursor.
  useEffect(() => {
    if (!box.current || written.current === value) return;
    box.current.innerHTML = cleanHtml(value);
    written.current = value;
  }, [value, source]);

  useEffect(() => {
    const look = () => {
      const selection = getSelection();
      if (!selection?.rangeCount || !box.current?.contains(selection.anchorNode)) return;
      range.current = selection.getRangeAt(0).cloneRange();
      setOn(MARKS.filter((m) => document.queryCommandState(m.command)).map((m) => m.command));
      const name = document.queryCommandValue('formatBlock').toLowerCase();
      setBlock(name in BLOCKS ? name : 'p');
    };
    document.addEventListener('selectionchange', look);
    return () => document.removeEventListener('selectionchange', look);
  }, []);

  const changed = () => {
    if (!box.current) return;
    written.current = box.current.innerHTML;
    onChange(written.current);
  };
  /** Puts the cursor back where it was, because menus take it away. */
  const edit = (command: string, value?: string) => {
    box.current?.focus();
    if (range.current) {
      const selection = getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range.current);
    }
    run(command, value);
    changed();
  };
  const currentLink = () => {
    const node = range.current?.startContainer;
    return (node instanceof Element ? node : node?.parentElement)?.closest('a') ?? null;
  };
  const saveLink = () => {
    const typed = (link ?? '').trim();
    setLink(null);
    const href = !typed || /^(https?:|mailto:|tel:|\/)/i.test(typed) ? typed : `https://${typed}`;
    const existing = currentLink();
    if (existing) {
      const all = document.createRange();
      all.selectNodeContents(existing);
      range.current = all;
    }
    if (!href) edit('unlink');
    else if (range.current?.collapsed ?? true) edit('insertHTML', `<a href="${escapeHtml(href)}">${escapeHtml(typed)}</a>`);
    else edit('createLink', href);
  };
  const addPicture = async (file?: File) => {
    if (!file) return;
    setError('');
    try {
      const { url } = await api.uploadImage(file);
      edit('insertHTML', `<img src="${escapeHtml(url)}" alt="">`);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  // Pressing a button must not take the selection out of the text.
  const keep = (e: React.MouseEvent) => e.preventDefault();
  return (
    <div className="space-y-1.5">
      <span id={id} className="text-sm leading-none font-medium">
        {label}
      </span>
      <div className="rounded-md border border-input focus-within:border-ring">
        <div role="toolbar" aria-label="Formatting" className="flex flex-wrap items-center gap-0.5 border-b p-1">
          {!source && (
            <>
              <NativeSelect size="sm" aria-label="Kind of text" className="border-0 shadow-none" value={block} onChange={(e) => edit('formatBlock', e.target.value)}>
                {Object.entries(BLOCKS).map(([value, name]) => (
                  <option key={value} value={value}>
                    {name}
                  </option>
                ))}
              </NativeSelect>
              {MARKS.map(({ command, label, icon }) => (
                <Button
                  key={command}
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={label}
                  title={label}
                  aria-pressed={on.includes(command)}
                  className="aria-pressed:bg-accent"
                  onMouseDown={keep}
                  onClick={() => edit(command)}
                >
                  {icon}
                </Button>
              ))}
              <Popover open={link !== null} onOpenChange={(open) => setLink(open ? (currentLink()?.getAttribute('href') ?? '') : null)}>
                <PopoverTrigger asChild>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label="Link" title="Link" onMouseDown={keep}>
                    <Link2 />
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="flex w-80 gap-2 p-2">
                  <Input
                    aria-label="Address of the link"
                    placeholder="https://"
                    value={link ?? ''}
                    onChange={(e) => setLink(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter') return;
                      e.preventDefault();
                      saveLink();
                    }}
                  />
                  <Button type="button" onClick={saveLink}>
                    {link ? 'Set link' : 'No link'}
                  </Button>
                </PopoverContent>
              </Popover>
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Add a picture" title="Add a picture" onMouseDown={keep} onClick={() => picture.current?.click()}>
                <ImagePlus />
              </Button>
              <input
                ref={picture}
                type="file"
                hidden
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={(e) => {
                  addPicture(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Clear formatting" title="Clear formatting" onMouseDown={keep} onClick={() => edit('removeFormat')}>
                <RemoveFormatting />
              </Button>
            </>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="ml-auto aria-pressed:bg-accent"
            aria-label="Edit as HTML"
            title="Edit as HTML"
            aria-pressed={source}
            onClick={() => {
              written.current = null;
              setSource(!source);
            }}
          >
            <Code />
          </Button>
        </div>
        {source ? (
          <Textarea
            aria-labelledby={id}
            rows={10}
            spellCheck={false}
            className="field-sizing-fixed rounded-t-none border-0 font-mono text-xs shadow-none focus-visible:ring-0"
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
        ) : (
          <div
            ref={box}
            role="textbox"
            aria-multiline
            aria-labelledby={id}
            contentEditable
            suppressContentEditableWarning
            className={cn('rich-text max-h-[32rem] min-h-36 overflow-y-auto px-3 py-2.5 text-sm outline-none')}
            onFocus={() => run('defaultParagraphSeparator', 'p')}
            onInput={changed}
            onPaste={(e) => {
              const html = e.clipboardData.getData('text/html');
              if (!html) return;
              e.preventDefault();
              run('insertHTML', cleanHtml(html.replace(/[\s\S]*<!--StartFragment-->|<!--EndFragment-->[\s\S]*/g, '')));
              changed();
            }}
          />
        )}
      </div>
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  );
}
