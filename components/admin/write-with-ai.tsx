'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { Link } from '@/components/link';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/admin/api';
import { AssistantUsage, useAssistant } from './assistant-setup';
import { Notice } from './ui';

/** Lets the assistant write the text of a page, or change what is there. It uses the same keys and monthly share as in the editor. */
export function WriteWithAi({ title, text, onWritten, onBusy }: { title: string; text: string; onWritten: (text: string) => void; onBusy: (busy: boolean) => void }) {
  const client = useQueryClient();
  const setup = useAssistant();
  const [request, setRequest] = useState('');
  const [before, setBefore] = useState<{ old: string; now: string } | null>(null);
  const write = useMutation({
    mutationFn: () => api.writeText({ title: title.trim(), text, request }),
    onMutate: () => onBusy(true),
    onSettled: () => onBusy(false),
    onSuccess: (answer) => {
      setBefore({ old: text, now: answer.text });
      setRequest('');
      onWritten(answer.text);
      client.setQueryData(['assistant'], (old: typeof setup.data) => old && { ...old, hosted: answer.hosted });
      // From now on, the owner's own key answers.
      if (answer.hosted && answer.hosted.used >= 100) client.invalidateQueries({ queryKey: ['assistant'] });
    },
    onError: () => client.invalidateQueries({ queryKey: ['assistant'] }),
  });
  if (!setup.data) return null;
  const { hosted, ready } = setup.data;
  if (!ready) {
    return (
      <p className="rounded-lg border p-3 text-muted-foreground">
        The assistant can write this page for you.{' '}
        <Link href="/admin/settings?tab=assistant" className="underline underline-offset-4">
          Set it up in Settings
        </Link>
      </p>
    );
  }
  const go = () => title.trim() && !write.isPending && write.mutate();
  return (
    <div className="space-y-3 rounded-lg border p-3">
      <Textarea
        aria-label="What the assistant should write"
        rows={2}
        maxLength={2000}
        className="min-h-16 resize-none"
        placeholder={text.trim() ? 'What should change? Such as: make it shorter' : 'Anything it should know? Such as: we do not take back earrings'}
        value={request}
        onChange={(e) => setRequest(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
          e.preventDefault();
          go();
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" disabled={!title.trim() || write.isPending || (Boolean(text.trim()) && !request.trim())} onClick={go}>
          <Sparkles /> {write.isPending ? 'Writing...' : text.trim() ? 'Change with AI' : 'Write with AI'}
        </Button>
        {before && before.now === text && !write.isPending && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              onWritten(before.old);
              setBefore(null);
            }}
          >
            Undo
          </Button>
        )}
        {!title.trim() && <span className="text-muted-foreground">Enter a title first</span>}
      </div>
      <div aria-live="polite">
        {write.isPending && <p className="text-muted-foreground">This can take up to a minute.</p>}
        {before && before.now === text && !write.isPending && <p className="text-muted-foreground">This is a draft. Check that every sentence is true for your store before you save. It is not legal advice.</p>}
        {write.error && <Notice tone="error">{write.error.message}</Notice>}
      </div>
      {hosted?.included && hosted.used < 100 && <AssistantUsage {...hosted} />}
    </div>
  );
}
