import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowUp, X } from 'lucide-react';
import { Link } from '@/components/link';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { api, type PageDesign, type Storefront } from '@/lib/admin/api';
import { AssistantAccess, AssistantUsage, useAssistant } from '../assistant-setup';
import { Filter, Loading, Notice } from '../ui';
import { editorOf } from '../editor-address';

/** What someone asked for on another page, for the editor to do when it opens. */
const WAITING = 'freecommerce_ask';
export const askLater = (text: string) => sessionStorage.setItem(WAITING, text);
export const isAsking = () => typeof window !== 'undefined' && sessionStorage.getItem(WAITING) !== null;

/** The model that was chosen last, on this device. */
const MODEL = 'freecommerce_model';
type Turn = { role: 'user' | 'assistant'; text: string; pages?: { slug: string; title: string }[]; theme?: string; note?: string; model?: string };
type Design = Storefront | PageDesign;

const HOME_IDEAS = ['Make a theme for a modern furniture store, with earthy tones and beige backgrounds', 'Give the store a soft look for a baby brand', 'Use a more elegant font for headings', 'Write an About us page'];
/** What is pointed at: something that is there, or a place for something new. */
export type Selected = { kind: 'new' | 'text' | 'section' | 'part'; id: string; name: string };
const IDEAS_FOR = {
  new: ['Say why organic products are the way to go', 'Answer the questions that customers ask most', 'Show three products next to a short text'],
  text: ['Use an editorial font here', 'Make this shorter and clearer', 'Match this font in the rest of the store'],
  section: ['Design this section better', 'Turn this into two columns', 'Write better words for this'],
  part: ['Make this simpler', 'Give this another arrangement', 'Link to all my collections here'],
};
const PAGE_IDEAS = ['Add questions and answers at the end', 'Make this page easier to read on a phone', 'Add a row with two photos and a short text'];

/** A conversation that changes the page that is open. What it does is one step, which can be undone. */
export function Assistant({ design, where, selected, pointed, onApply, onUndo }: {
  design: Design;
  where: { page?: string; template?: string };
  selected: Selected | null;
  /** Changes when something is pointed at, to start typing. */
  pointed: number;
  onApply: (changes: Partial<Design>) => void;
  onUndo: (() => void) | null;
}) {
  const client = useQueryClient();
  const setup = useAssistant();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** Someone who does not mean the selected section can say so. */
  const [whole, setWhole] = useState('');
  const newest = useRef(design);
  newest.current = design;
  const end = useRef<HTMLDivElement>(null);
  /** Ideas for what was pointed at last, until something is asked about it. */
  const [fresh, setFresh] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const [picked, setPicked] = useState(() => (typeof window === 'undefined' ? '' : (localStorage.getItem(MODEL) ?? '')));
  const models = setup.data?.models ?? [];
  const model = (models.find((m) => m.id === picked) ?? models[0])?.id;
  const about = selected && whole !== selected.id ? selected : null;

  const send = async (asked: string) => {
    const words = asked.trim();
    if (!words || busy) return;
    const start = newest.current;
    const before = turns;
    const now: Turn[] = [...before, { role: 'user', text: words }];
    setTurns(now);
    setText('');
    setError('');
    setBusy(true);
    setFresh(false);
    try {
      // The newest ones, starting with a question.
      const recent = now.slice(-9);
      const answer = await api.askAssistant({ messages: recent.map(({ role, text }) => ({ role, text })), design: start, ...where, selected: about?.id ?? '', model });
      const latest = newest.current as Record<string, unknown>;
      const keys = Object.keys(answer.changes);
      const replaced = keys.some((key) => latest[key] !== (start as Record<string, unknown>)[key]);
      if (keys.length) onApply(answer.changes);
      const note = [
        answer.left_out > 0 && 'I could not do every part of it.',
        replaced && 'You changed the same part while I was working, and my version replaced yours. Undo brings it back.',
      ].filter(Boolean).join(' ');
      setTurns([...now, { role: 'assistant', text: answer.reply, pages: answer.pages, theme: answer.theme?.name, note, model: answer.model }]);
      client.setQueryData(['assistant'], (old: typeof setup.data) => old && { ...old, hosted: answer.hosted });
      // From now on, the owner's own key answers, with other models.
      if (answer.hosted && answer.hosted.used >= 100) client.invalidateQueries({ queryKey: ['assistant'] });
      if (answer.pages.length) client.invalidateQueries({ queryKey: ['pages'] });
      if (answer.theme) client.invalidateQueries({ queryKey: ['themes'] });
    } catch (err) {
      setTurns(before);
      setText(words);
      setError((err as Error).message);
      client.invalidateQueries({ queryKey: ['assistant'] });
    }
    setBusy(false);
  };

  const ready = setup.data?.ready;
  useEffect(() => {
    if (!pointed) return;
    setWhole('');
    setFresh(true);
    field.current?.focus();
  }, [pointed, ready]);
  const started = useRef(false);
  useEffect(() => {
    const waiting = sessionStorage.getItem(WAITING);
    if (ready === undefined || waiting === null || started.current) return;
    started.current = true;
    sessionStorage.removeItem(WAITING);
    if (ready) void send(waiting);
    else setText(waiting);
  });
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [turns, busy, error, fresh]);

  if (setup.error) return <Notice tone="error">{setup.error.message}</Notice>;
  if (!setup.data) return <Loading />;
  if (!ready) return <AssistantAccess data={setup.data} />;
  const { hosted } = setup.data;
  const included = hosted?.included && hosted.used < 100 ? hosted : null;
  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex-1 space-y-4" aria-live="polite">
        {turns.map((turn, i) =>
          turn.role === 'user' ? (
            <p key={i} className="ml-8 rounded-lg bg-muted px-3 py-2 break-words whitespace-pre-wrap">
              {turn.text}
            </p>
          ) : (
            <div key={i} className="space-y-2">
              <p className="break-words whitespace-pre-wrap">{turn.text}</p>
              {turn.note && <p className="text-muted-foreground">{turn.note}</p>}
              {turn.theme && <p className="text-muted-foreground">{`"${turn.theme}" is now also in your list of themes.`}</p>}
              {turn.model && <p className="text-xs text-muted-foreground">{turn.model}</p>}
              {turn.pages?.map((p) => (
                <Button key={p.slug} asChild variant="outline" size="sm">
                  <Link href={editorOf({ page: p.slug })}>{`Open "${p.title}"`}</Link>
                </Button>
              ))}
            </div>
          )
        )}
        {!busy && (turns.length === 0 || (about && fresh)) && (
          <div className="space-y-3">
            {turns.length === 0 && <p className="text-muted-foreground">Say what you want to change. Click anything on the page to talk about that. Shoppers see nothing until you publish.</p>}
            <div className="space-y-2">
              {(about ? IDEAS_FOR[about.kind] : where.page || where.template ? PAGE_IDEAS : HOME_IDEAS).map((idea) => (
                <button key={idea} type="button" onClick={() => (about ? void send(idea) : setText(idea))} className="block min-h-11 w-full rounded-lg border px-3 py-2 text-left hover:bg-muted">
                  {idea}
                </button>
              ))}
            </div>
          </div>
        )}
        {busy && <p className="animate-pulse text-muted-foreground motion-reduce:animate-none">Working on it. A whole theme can take a minute or two.</p>}
        {error && <Notice tone="error">{error}</Notice>}
        {!busy && turns.length > 0 && onUndo && (
          <Button type="button" variant="ghost" size="sm" className="-ml-2" onClick={onUndo}>
            Undo the last change
          </Button>
        )}
        <div ref={end} />
      </div>
      <form
        className="sticky -bottom-4 -mx-4 -mb-4 space-y-2 border-t bg-background p-4"
        onSubmit={(e) => {
          e.preventDefault();
          void send(text);
        }}
      >
        {about && (
          <p className="flex items-center gap-1 text-muted-foreground">
            <span className="min-w-0 truncate">{about.kind === 'new' ? about.name : `About: ${about.name}`}</span>
            <Button type="button" variant="ghost" size="icon" aria-label="Talk about the whole page" onClick={() => setWhole(about.id)}>
              <X />
            </Button>
          </p>
        )}
        <div className="flex items-end gap-2">
          <Textarea
            ref={field}
            aria-label="What to change"
            placeholder={about?.kind === 'new' ? 'What should be here?' : 'What should change?'}
            rows={2}
            maxLength={2000}
            className="max-h-48 min-h-11 flex-1 resize-none"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              void send(text);
            }}
          />
          <Button type="submit" size="icon" className="size-11 shrink-0" aria-label="Send" disabled={busy || !text.trim()}>
            <ArrowUp />
          </Button>
        </div>
        <Filter
          label="Model"
          className="h-11 sm:h-9"
          value={model}
          onChange={(e) => {
            setPicked(e.target.value);
            localStorage.setItem(MODEL, e.target.value);
          }}
        >
          {models.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </Filter>
        {included && <AssistantUsage {...included} />}
      </form>
    </div>
  );
}
