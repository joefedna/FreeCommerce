import type { Database } from '../db';
import { ApiError } from '../types';
import type { Included } from './host';
import { readConfig } from './settings';

// The model behind the design assistant. The owner connects accounts of their own with these services, or whoever
// hosts the store offers theirs, with a share for each month. OpenRouter alone gives every model and Optimal Model.
// The same comes from separate keys of OpenAI and Anthropic, with one of TypeSafe to pick between their models.

/** The models we recommend, from two companies. */
export const NAMES = {
  sol: 'GPT-6.2 Sol',
  terra: 'GPT-6.1 Terra',
  luna: 'GPT-6 Luna',
  opus: 'Claude Opus 5.6',
  sonnet: 'Claude Sonnet 5.6',
  haiku: 'Claude Haiku 5.5',
} as const;
export type ModelId = keyof typeof NAMES;
export const MODEL_IDS = Object.keys(NAMES) as ModelId[];

/** What kind of work a request is, and who does it in each family. A choice of the first two lets a decision model pick within that family. */
export type Work = 'design' | 'part' | 'exact';
export const FAMILIES = {
  auto_openai: { name: 'Optimal Model (OpenAI)', design: 'sol', part: 'terra', exact: 'luna' },
  auto_claude: { name: 'Optimal Model (Claude)', design: 'opus', part: 'sonnet', exact: 'haiku' },
} as const satisfies Record<string, { name: string } & Record<Work, ModelId>>;
export type Family = keyof typeof FAMILIES;
export const FAMILY_IDS = Object.keys(FAMILIES) as Family[];

/** `decider` is a model that picks another one for each request. `check` answers for free whether a key works. */
type Service = { name: string; base: string; models: Partial<Record<ModelId, string>>; decider: { model: string; path: string } | null; check: string; keys: string };
const GPT = { sol: 'gpt-6.2-sol', terra: 'gpt-6.1-terra', luna: 'gpt-6-luna' };
export const SERVICES = {
  openrouter: {
    name: 'OpenRouter',
    base: 'https://openrouter.ai/api/v1',
    models: {
      sol: `openai/${GPT.sol}`,
      terra: `openai/${GPT.terra}`,
      luna: `openai/${GPT.luna}`,
      opus: 'anthropic/claude-opus-5.6',
      sonnet: 'anthropic/claude-sonnet-5.6',
      haiku: 'anthropic/claude-haiku-5.5',
    },
    decider: { model: 'typesafe/jev-1.14', path: '/decisions' },
    check: '/key',
    keys: 'https://openrouter.ai/settings/keys',
  },
  openai: { name: 'OpenAI', base: 'https://api.openai.com/v1', models: GPT, decider: null, check: '/models', keys: 'https://platform.openai.com/api-keys' },
  anthropic: {
    name: 'Anthropic',
    base: 'https://api.anthropic.com/v1',
    models: { opus: 'claude-opus-5-6', sonnet: 'claude-sonnet-5-6', haiku: 'claude-haiku-5-5' },
    decider: null,
    check: '/models',
    keys: 'https://platform.claude.com/settings/keys',
  },
  typesafe: { name: 'TypeSafe', base: 'https://api.typesafe.ai/v1', models: {}, decider: { model: 'jev-1.14.0', path: '/systemone' }, check: '/models', keys: 'https://console.typesafe.ai/keys' },
} as const satisfies Record<string, Service>;
export type ServiceId = keyof typeof SERVICES;
export const SERVICE_IDS = Object.keys(SERVICES) as [ServiceId, ...ServiceId[]];

/** Who can answer a request. The ones with "own_" are a model that the owner entered by name, at that service. */
type OwnModel = `own_${ServiceId}`;
export type Choice = Family | ModelId | OwnModel;
export const CHOICES = [...FAMILY_IDS, ...MODEL_IDS, ...SERVICE_IDS.map((id): OwnModel => `own_${id}`)] as Choice[] as [Choice, ...Choice[]];
/** Everything that can be chosen, with its name. The first one is used until the owner chooses. */
export type Offer = { id: Choice; name: string }[];

/** The keys that the owner saved. `model` is one that they entered by name. */
export type AssistantKeys = Partial<Record<ServiceId, { api_key: string; model?: string }>>;
type Account = { service: ServiceId; api_key: string };
export type Said = { role: 'system' | 'user' | 'assistant'; content: string };
/** `spent` means that what the host includes does not cover this, so that the owner's own key can do it. */
export type Thought = { text: string; model: ModelId } | { error: string; spent?: boolean };
/**
 * What whoever hosts the store offers. `used` is how much of the month's share is gone, from 0 to 100, and `renews` the
 * day it starts again. `decides` says that a decision model can pick one of the models.
 */
export type Assistant = Included & { used: number; renews: string; models: ModelId[]; decides: boolean };

/** What the choice between the models depends on. */
export type Wish = { request: string; earlier_requests: string[]; pointing_at: string; page: string };

export const ASSISTANT_KEY = 'assistant.key';
/** A large answer is a whole theme. */
const MOST_TOKENS = 24_000;
/** How long one answer may take, in milliseconds. */
export const LONGEST = 180_000;

export async function savedKeys(db: Database): Promise<AssistantKeys> {
  const saved = JSON.parse((await readConfig(db, ASSISTANT_KEY)) ?? '{}');
  // Before there could be several keys, the row was one of them.
  return saved.service ? { [saved.service]: { api_key: saved.api_key } } : saved;
}

const service = (id: ServiceId): Service => SERVICES[id];
/** The account that a model is used through. The company's own comes before OpenRouter. */
const accountFor = (keys: AssistantKeys, id: ModelId): Account | null => {
  const at = (['openai', 'anthropic', 'openrouter'] as const).find((s) => keys[s] && service(s).models[id]);
  return at ? { service: at, api_key: keys[at]!.api_key } : null;
};
const deciderOf = (keys: AssistantKeys): Account | null => {
  const at = (['typesafe', 'openrouter'] as const).find((s) => keys[s]);
  return at ? { service: at, api_key: keys[at]!.api_key } : null;
};

const offerOf = (models: readonly ModelId[], decides: boolean): Offer => [
  ...FAMILY_IDS.filter((f) => decides && models.includes(FAMILIES[f].design)).map((id) => ({ id, name: FAMILIES[id].name })),
  ...MODEL_IDS.filter((id) => models.includes(id)).map((id) => ({ id, name: NAMES[id] })),
];
export const hostedOffer = ({ models, decides }: Assistant) => offerOf(models, decides);
export const ownOffer = (keys: AssistantKeys): Offer => [
  ...SERVICE_IDS.flatMap((s) => (keys[s]?.model ? [{ id: `own_${s}` as const, name: keys[s].model }] : [])),
  ...offerOf(MODEL_IDS.filter((id) => accountFor(keys, id)), Boolean(deciderOf(keys))),
];

type ChatAnswer = { choices?: { finish_reason?: string; message?: { content?: string | null; refusal?: string | null } }[] };
type ClaudeAnswer = { stop_reason?: string; content?: { type: string; text?: string }[] };
export type Answer = { error?: { message?: string; code?: string | number; type?: string } } & ChatAnswer & ClaudeAnswer;

function problem(service: ServiceId, model: string, status: number, error: Answer['error']): string {
  const { name } = SERVICES[service];
  if (status === 401 || status === 403) return `${name} does not accept the key. Make a new one and save it`;
  if (status === 402 || error?.code === 'insufficient_quota') return `Your ${name} account has no credit left. Add some there, then try again`;
  if (status === 429 || status === 529) return `${name} is busy. Try again in a minute`;
  if (status === 404) return `${name} has no model called "${model}"`;
  return `${name}: ${error?.message?.slice(0, 200) || `error ${status}`}`;
}

async function call(service: ServiceId, api_key: string, path: string, init: RequestInit, wait: number): Promise<Response> {
  const key: Record<string, string> = service === 'anthropic' ? { 'x-api-key': api_key, 'anthropic-version': '2026-10-21' } : { Authorization: `Bearer ${api_key}` };
  try {
    return await fetch(SERVICES[service].base + path, { ...init, headers: { ...key, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(wait) });
  } catch (err) {
    throw new Error((err as Error).name === 'TimeoutError' ? 'The answer took too long. Ask for a smaller change' : `${SERVICES[service].name} cannot be reached. Try again in a minute`);
  }
}

/** Returns what is wrong with a key, or with the model that was entered for it, or null when both work. Costs nothing. */
export async function keyProblem({ service: at, api_key }: Account, model?: string): Promise<string | null> {
  try {
    // OpenRouter does not say whether it has a model, and tells it with the first request.
    const res = await call(at, api_key, service(at).check + (model && at !== 'openrouter' ? `/${encodeURIComponent(model)}` : ''), {}, 15_000);
    if (res.ok) return null;
    return problem(at, model ?? '', res.status, ((await res.json().catch(() => null)) as Answer | null)?.error);
  } catch (err) {
    return (err as Error).message;
  }
}

/** The guide is the same in every request, so Claude is told to remember it. The other models do that by themselves. */
const remembered = (text: string) => [{ type: 'text', text, cache_control: { type: 'ephemeral' } }];

/** What is sent to services that speak the language of OpenAI. */
export const chatQuestion = (model: string, messages: Said[], out = MOST_TOKENS) =>
  model.startsWith('anthropic/')
    ? { model, messages: messages.map((m) => (m.role === 'system' ? { ...m, content: remembered(m.content) } : m)), max_completion_tokens: out }
    : { model, messages, response_format: { type: 'json_object' }, max_completion_tokens: out };

/** What is sent to services that speak the language of Anthropic. */
export const claudeQuestion = (model: string, messages: Said[], out = MOST_TOKENS) => ({
  model,
  system: messages.filter((m) => m.role === 'system').flatMap((m) => remembered(m.content)),
  messages: messages.filter((m) => m.role !== 'system'),
  max_tokens: out,
  output_config: { effort: 'low' },
});

/** The text of an answer. Throws what is wrong with it. */
export function textOf(data: Answer | null): string {
  const [choice] = data?.choices ?? [];
  if (choice?.finish_reason === 'length' || data?.stop_reason === 'max_tokens') throw new Error('That was too much for one answer. Ask for one part of it first');
  if (data?.stop_reason === 'refusal') throw new Error('The model declined to answer this. Say it in another way, or choose another model');
  const text = choice?.message?.content || (data?.content ?? []).map((part) => (part.type === 'text' ? part.text : '')).join('');
  if (!text) throw new Error(choice?.message?.refusal?.slice(0, 200) || 'The assistant gave no answer. Try again');
  return text;
}

/** What a decision model is asked, the same at OpenRouter and Cloudflare. It answers with probabilities, and writes nothing. */
export const decision = (wish: Wish) => ({
  state: wish,
  questions: {
    work: {
      type: 'choice',
      instructions: 'The owner of an online shop asks an assistant to change a page. What kind of work is "request"?',
      criteria: {
        exact: 'One small change that is said exactly, such as a given colour, font, size, link or text, or hiding, moving or removing one thing. Or only a question or a greeting.',
        part: 'Work on one part of a page that is there, which needs some judgement: adding or arranging one section, writing or improving a few words, or a few clear changes together.',
        design: 'Work where taste decides the result: a theme, a style or a mood, writing or designing a whole page such as an About us page, several sections, or a vague wish to make something look better.',
      },
    },
  },
});
export type Decision = { answers?: { work?: { probabilities?: Partial<Record<Work, number>> } }; usage?: { input_tokens?: number } };
/** How sure it has to be that a cheaper model is enough. A weak design costs the owner more than a few paise. */
const SURE = 0.7;
export function workOf(data: Decision | null): Work {
  const { exact = 0, part = 0 } = data?.answers?.work?.probabilities ?? {};
  return exact >= SURE ? 'exact' : exact + part >= SURE ? 'part' : 'design';
}
/** How long a decision may take, in milliseconds. */
export const QUICK_DECISION = 4_000;

async function decide({ service: at, api_key }: Account, wish: Wish): Promise<Work> {
  const { model, path } = service(at).decider!;
  try {
    const res = await call(at, api_key, path, { method: 'POST', body: JSON.stringify({ model, ...decision(wish) }) }, QUICK_DECISION);
    return workOf(res.ok ? await res.json() : null);
  } catch {
    return 'design';
  }
}

/** One answer of the model, as text. */
async function complete({ service: at, api_key }: Account, model: string, messages: Said[]): Promise<string> {
  const [path, body] =
    at === 'anthropic'
      ? ['/messages', claudeQuestion(model, messages)]
      : ['/chat/completions', { ...chatQuestion(model, messages), ...(at === 'openai' ? { reasoning_effort: 'low' } : { reasoning: { effort: 'low' } }) }];
  const res = await call(at, api_key, path, { method: 'POST', body: JSON.stringify(body) }, LONGEST);
  const data = (await res.json().catch(() => null)) as Answer | null;
  // OpenRouter can also answer 200 with an error inside.
  if (!res.ok || data?.error) throw new Error(problem(at, model, res.ok ? Number(data?.error?.code) || 502 : res.status, data?.error));
  return textOf(data);
}

/** Says who does each try of one request. The kind of work is decided once, and what a cheaper model got wrong goes to the best one. */
function chooser(offer: Offer, asked: Choice | undefined, decide: () => Promise<Work>): () => Promise<ModelId | OwnModel> {
  const choice = offer.find((o) => o.id === asked)?.id ?? offer[0].id;
  let work: Work | null = null;
  return async () => {
    if (!(choice in FAMILIES)) return choice as ModelId | OwnModel;
    work = work ? 'design' : await decide();
    return FAMILIES[choice as Family][work];
  };
}

/** Answers with text, and the name of the model that wrote it. */
export type Think = (messages: Said[]) => Promise<{ text: string; model: string }>;

/** Who answers: whoever hosts the store while the plan has something left, and then the owner's own key. */
export async function thinker(db: Database, wish: Wish, asked?: Choice): Promise<Think> {
  const [hosted, own] = await Promise.all([db.assistant(), savedKeys(db)]);
  const failed = (message: string) => new ApiError('assistant_failed', 502, message);

  let withOwn: Think | null = null;
  const offer = ownOffer(own);
  if (offer.length) {
    const choose = chooser(offer, asked, () => decide(deciderOf(own)!, wish));
    withOwn = async (messages) => {
      const id = await choose();
      const entered = SERVICE_IDS.find((s) => id === `own_${s}`);
      const account = entered ? { service: entered, api_key: own[entered]!.api_key } : accountFor(own, id as ModelId)!;
      const model = entered ? own[entered]!.model! : service(account.service).models[id as ModelId]!;
      try {
        return { text: await complete(account, model, messages), model: entered ? model : NAMES[id as ModelId] };
      } catch (err) {
        throw failed((err as Error).message);
      }
    };
  }

  if (hosted?.included && hosted.used < 100) {
    const choose = chooser(hostedOffer(hosted), asked, () => db.decide(wish));
    return async (messages) => {
      const thought = await db.think(messages, (await choose()) as ModelId);
      if ('error' in thought && thought.spent && withOwn) return withOwn(messages);
      if ('error' in thought) throw failed(thought.error);
      return { text: thought.text, model: NAMES[thought.model] };
    };
  }
  if (withOwn) return withOwn;
  throw new ApiError(
    'assistant_needed',
    402,
    hosted?.included ? 'You have used what your plan includes this month. Connect your own key to go on' : 'Connect an OpenRouter, OpenAI or Anthropic key first'
  );
}
