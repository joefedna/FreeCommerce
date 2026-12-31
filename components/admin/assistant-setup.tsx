'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { api, type AssistantSetup } from '@/lib/admin/api';
import type { ServiceId } from '@/src/lib/assistant';
import { ask } from './ask';
import { Upgrade } from './connections';
import { Loading, More, Notice, PageHeader, Section, TextField } from './ui';

export const useAssistant = () => useQuery({ queryKey: ['assistant'], queryFn: api.getAssistant });

export function Assistant() {
  const { data, error } = useAssistant();
  return (
    <div>
      <PageHeader title="Assistant" />
      <Section title="Design assistant">
        {error ? <Notice tone="error">{error.message}</Notice> : data ? <AssistantAccess data={data} /> : <Loading />}
      </Section>
    </div>
  );
}

/** Who answers: the host of the store while the plan has something left, and the owner's own keys. */
export function AssistantAccess({ data }: { data: AssistantSetup }) {
  const { hosted } = data;
  const own = Object.keys(data.keys).length > 0;
  const form = <Keys data={data} />;
  if (!hosted) return form;
  if (!hosted.included) {
    return (
      <div className="space-y-5">
        <Upgrade {...hosted}>{`With ${hosted.plan}, the assistant is included and there is nothing to set up. Your own keys work on every plan.`}</Upgrade>
        {form}
      </div>
    );
  }
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <AssistantUsage {...hosted} />
        <p className="text-muted-foreground">
          {hosted.used >= 100 ? (own ? 'Your own key is used until then.' : 'To go on now, connect your own key.') : `Large changes use more than small ones.${own ? ' When it is full, your own key is used.' : ''}`}
        </p>
      </div>
      <More title="Use your own keys when this is full" open={own || hosted.used >= 100}>
        {form}
      </More>
    </div>
  );
}

/** How much of the month's share is used. */
export function AssistantUsage({ used, renews }: { used: number; renews: string }) {
  const day = new Date(`${renews}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground tabular-nums">
        <span>{used >= 100 ? 'All used this month' : `${used}% used this month`}</span>
        <span>{`Starts again on ${day}`}</span>
      </div>
      <Progress value={used} aria-label="Assistant used this month" className={used >= 80 ? '[&>*]:bg-destructive' : undefined} />
    </div>
  );
}

const WHAT: Record<ServiceId, string> = {
  openrouter: 'One key for all six models, and Optimal Model.',
  openai: 'GPT-6.2 Sol, GPT-6.1 Terra and GPT-6 Luna.',
  anthropic: 'Claude Opus 5.6, Sonnet 5.6 and Haiku 5.5.',
  typesafe: 'Optimal Model, for the models of your OpenAI and Anthropic keys.',
};

function Keys({ data }: { data: AssistantSetup }) {
  const [open, setOpen] = useState<ServiceId | null>(null);
  const row = (id: ServiceId) => (
    <Key key={id} id={id} data={data} open={open === id} onOpen={(on) => setOpen(on ? id : null)} />
  );
  return (
    <div className="space-y-4">
      <p className="text-muted-foreground">
        Changes your pages when you ask for it in your own words. It needs a key from a company that runs the models, who charge you for what you use. They get what you write, your design, the names of your products,
        and for pages of text your store's contact details and delivery settings. They get nothing about customers or orders.
      </p>
      <p className="text-muted-foreground">Optimal Model picks a model for each request: a cheaper one for simple changes, and the best one for design work.</p>
      <div className="space-y-2">
        <h3 className="font-medium">One key for everything</h3>
        {row('openrouter')}
      </div>
      <div className="space-y-2">
        <h3 className="font-medium">Or separate keys</h3>
        {row('openai')}
        {row('anthropic')}
        {row('typesafe')}
      </div>
    </div>
  );
}

function Key({ id, data, open, onOpen }: { id: ServiceId; data: AssistantSetup; open: boolean; onOpen: (on: boolean) => void }) {
  const client = useQueryClient();
  const { name, keys } = data.services[id];
  const saved = data.keys[id];
  const [key, setKey] = useState('');
  const [model, setModel] = useState(saved?.model ?? '');
  const refresh = (next: AssistantSetup) => {
    client.setQueryData(['assistant'], next);
    setKey('');
    onOpen(false);
  };
  const save = useMutation({ mutationFn: () => api.saveAssistant({ service: id, api_key: key || undefined, model }), onSuccess: refresh });
  const remove = useMutation({ mutationFn: () => api.removeAssistant(id), onSuccess: refresh });
  const failed = save.error ?? remove.error;
  const title = id === 'typesafe' ? 'Jev by TypeSafe' : name;
  return (
    <div className="rounded-lg border p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">{title}</p>
          <p className="text-muted-foreground">{WHAT[id]}</p>
          {saved && <p className="mt-1 text-success">{`Connected, key ${saved.key_hint}`}</p>}
        </div>
        <Button type="button" variant="outline" size="sm" className="h-11 sm:h-8" aria-expanded={open} aria-label={`${open ? 'Close' : saved ? 'Change' : 'Connect'} ${title}`} onClick={() => onOpen(!open)}>
          {open ? 'Close' : saved ? 'Change' : 'Connect'}
        </Button>
      </div>
      {open && (
        <form
          className="mt-4 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <div>
            <TextField label="API key" type="password" autoComplete="off" required={!saved} placeholder={saved ? `Saved: ${saved.key_hint}` : ''} value={key} onChange={(e) => setKey(e.target.value)} />
            <a href={keys} target="_blank" rel="noopener noreferrer" className="mt-1.5 inline-block text-sm underline underline-offset-4">
              {`Make a key at ${name}`}
            </a>
          </div>
          {id !== 'typesafe' && <TextField label="Another model (optional)" hint={`Its name at ${name}, to choose it next to the others.`} value={model} onChange={(e) => setModel(e.target.value)} />}
          {failed && <Notice tone="error">{failed.message}</Notice>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? 'Checking...' : saved ? 'Save' : 'Connect'}
            </Button>
            {saved && (
              <Button
                type="button"
                variant="destructive"
                disabled={remove.isPending}
                onClick={async () => {
                  if (await ask({ title: `Remove the ${name} key?`, action: 'Remove', danger: true })) remove.mutate();
                }}
              >
                Remove
              </Button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
