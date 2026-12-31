import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import {
  DEFAULTS,
  readApiKey,
  STEPS,
  type Config,
  type Level,
  type Step,
  type StepSettings,
} from './config.ts';
import type { CallEntry } from './job.ts';
import { llmHeaders, resolveLlm, type Llm, type Service } from './llm.ts';

export type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; source: { type: 'base64'; media_type: string; data: string } };

export interface Message {
  role: 'user' | 'assistant';
  content: string | ContentBlock[];
}

export interface ModelRequest {
  /** Its first word is the step, which decides the settings of the call: "fix s2 again". */
  step: Step | `${Step} ${string}`;
  system: string;
  messages: Message[];
  maxTokens?: number;
  /** In seconds. A call with one is made once, and stopped then. */
  limit?: number;
}

export interface ModelResult {
  text: string;
  seconds: number;
  /** null when the service did not say. */
  inputTokens: number | null;
  /** Input read from the service's cache; not part of inputTokens. */
  cachedTokens: number | null;
  outputTokens: number | null;
  /** US dollars: the service's own figure, else from the price table. */
  costUsd: number | null;
  stopReason: string;
}

export class ModelError extends Error {
  /** True for a 429, a server error or a broken connection: the same call may work later. */
  readonly retryable: boolean;
  /** Why the same call without thinking may work: what thinking did to this one. */
  readonly cutOff: string | undefined;
  constructor(message: string, retryable: boolean, cutOff?: string) {
    super(message);
    this.name = 'ModelError';
    this.retryable = retryable;
    this.cutOff = cutOff;
  }
}

export type Model = ((request: ModelRequest) => Promise<ModelResult>) & {
  /** How often an answer to this step goes back. */
  returns?: (step: ModelRequest['step']) => number;
  /** How many answers to this step are asked for at the same time. */
  tries?: (step: ModelRequest['step']) => number;
};

/** The type of a step's name says that its first word is a step. */
const stepOf = (step: ModelRequest['step']) => step.split(' ')[0] as Step;

const usage = z.object({
  input_tokens: z.number().nullish(),
  cache_read_input_tokens: z.number().nullish(),
  cache_creation_input_tokens: z.number().nullish(),
  // OpenRouter reports what the call cost.
  cost: z.number().nonnegative().nullish(),
  output_tokens: z.number().nullish(),
});

// Events of other types (ping, block start and stop, message_stop) carry nothing we read.
const anyEvent = z.object({ type: z.string() });
const events = z.discriminatedUnion('type', [
  z.object({ type: z.literal('message_start'), message: z.object({ usage: usage.optional() }) }),
  z.object({
    type: z.literal('content_block_delta'),
    delta: z.object({
      type: z.string(),
      text: z.string().optional(),
      thinking: z.string().optional(),
    }),
  }),
  z.object({
    type: z.literal('message_delta'),
    delta: z.object({ stop_reason: z.string().nullish() }).optional(),
    usage: usage.optional(),
  }),
  z.object({ type: z.literal('error'), error: z.object({ type: z.string().optional() }) }),
]);
const READ = new Set<string>(events.options.map((o) => o.shape.type.value));

interface Answer {
  text: string;
  /** How many characters of thinking have come. */
  thought: number;
  inputTokens: number | null;
  cachedTokens: number | null;
  cacheWriteTokens: number;
  outputTokens: number | null;
  cost: number | null;
  stopReason: string | null;
}

/** Tokens written to the cache are input tokens too. */
function inputOf(answer: Answer): number | null {
  return answer.inputTokens === null ? null : answer.inputTokens + answer.cacheWriteTokens;
}

function costOf(llm: Llm, answer: Answer): number | null {
  if (answer.cost !== null) return answer.cost;
  const input = inputOf(answer);
  if (input === null && answer.outputTokens === null) return null;
  const perMillion =
    (input ?? 0) * llm.in +
    (answer.cachedTokens ?? 0) * llm.cached +
    (answer.outputTokens ?? 0) * llm.out;
  return Math.round(perMillion * 1e4) / 1e10;
}

function readLine(line: string, answer: Answer): void {
  if (!line.startsWith('data:')) return;
  const data = line.slice(5).trim();
  if (data === '' || data === '[DONE]') return;

  let json: unknown;
  try {
    json = JSON.parse(data);
  } catch {
    throw new ModelError(`unreadable event in the stream: ${data}`, false);
  }
  const named = anyEvent.safeParse(json);
  if (named.success && !READ.has(named.data.type)) return;
  const parsed = events.safeParse(json);
  if (!parsed.success) throw new ModelError(`unexpected event in the stream: ${data}`, false);

  const event = parsed.data;
  if (event.type === 'error') {
    const kind = event.error.type ?? '';
    const retryable = ['rate_limit_error', 'overloaded_error', 'api_error'].includes(kind);
    throw new ModelError(`error in the stream: ${data}`, retryable);
  }
  if (event.type === 'content_block_delta') {
    const { type, text, thinking } = event.delta;
    if (type === 'text_delta') answer.text += text ?? '';
    if (type === 'thinking_delta') answer.thought += thinking?.length ?? 0;
    return;
  }
  const used = event.type === 'message_start' ? event.message.usage : event.usage;
  answer.inputTokens = used?.input_tokens ?? answer.inputTokens;
  answer.cachedTokens = used?.cache_read_input_tokens ?? answer.cachedTokens;
  answer.cacheWriteTokens = used?.cache_creation_input_tokens ?? answer.cacheWriteTokens;
  answer.outputTokens = used?.output_tokens ?? answer.outputTokens;
  answer.cost = used?.cost ?? answer.cost;
  if (event.type === 'message_delta') {
    answer.stopReason = event.delta?.stop_reason ?? answer.stopReason;
  }
}

/** Throws unless the answer is whole and has text; returns its stop reason. */
function finished(llm: Llm, answer: Answer): string {
  const stop = answer.stopReason;
  // Claude's safety check can decline a request; asking again gives the same.
  if (llm.service === 'anthropic' && stop === 'refusal') {
    throw new ModelError('the request was declined (stop reason refusal)', false);
  }
  if (stop === null) throw new ModelError('the answer was cut off: the stream ended early', true);
  if (stop === 'max_tokens') {
    throw new ModelError(
      'the answer was cut off at the token limit',
      false,
      'with it, the answer was cut off at the token limit',
    );
  }
  if (stop !== 'end_turn' && stop !== 'stop_sequence') {
    throw new ModelError(`the answer did not finish (stop reason ${stop})`, false);
  }
  if (!answer.text.trim()) throw new ModelError('empty answer', false);
  return stop;
}

function httpError(llm: Llm, status: number, body: string): ModelError {
  if (llm.service === 'openrouter' && status === 402) {
    return new ModelError(
      `HTTP 402: out of credits, add credits at https://openrouter.ai/settings/credits (${body})`,
      false,
    );
  }
  if (llm.service === 'anthropic' && /credit balance is too low/i.test(body)) {
    return new ModelError(
      `HTTP ${String(status)}: out of credits, add credits in the Claude Console under Billing (${body})`,
      false,
    );
  }
  const retryable = status === 429 || status >= 500;
  const hint = retryable ? ' (can be retried)' : '';
  return new ModelError(`HTTP ${String(status)}${hint} ${body}`, retryable);
}

/** The request body. 'off' is no thinking; any other effort is adaptive thinking at that effort. */
function body(llm: Llm, request: ModelRequest, effort: Level, maxTokens: number): object {
  // Where a model cannot have thinking off, its lowest effort gets room beside the answer.
  if (effort === 'off' && llm.off) {
    effort = llm.off;
    maxTokens = Math.min(maxTokens + 8000, llm.most);
  }
  return {
    model: llm.id,
    max_tokens: maxTokens,
    ...(effort === 'off'
      ? { thinking: { type: 'disabled' } }
      : { thinking: { type: 'adaptive' }, output_config: { effort } }),
    system: request.system,
    messages: request.messages,
    stream: true,
  };
}

type Limit = (<T>(task: () => Promise<T>) => Promise<T>) & { isFree: () => boolean };

/** MiniMax answers 429 near 10 concurrent requests; design §3 caps it at 4. */
function inFlight(service: Service, asked: number): number {
  return service === 'minimax' ? Math.min(asked, 4) : asked;
}

function limiter(max: number): Limit {
  let active = 0;
  const waiting: (() => void)[] = [];
  const run = async <T>(task: () => Promise<T>): Promise<T> => {
    if (active < max) active += 1;
    else await new Promise<void>((resolve) => waiting.push(resolve));
    try {
      return await task();
    } finally {
      // A finished call hands its slot straight to the next one waiting.
      const next = waiting.shift();
      if (next) next();
      else active -= 1;
    }
  };
  return Object.assign(run, { isFree: () => active < max });
}

/**
 * Once a call has thought for so much of its limit, the same is asked beside it without thinking.
 * In the second real story 5 of 6 picks were stopped at theirs, after 23 to 51 s, and an answer
 * without thinking took 7 to 19 s: begun here it is there by then, and what thinks little costs none.
 */
const BESIDE_FROM = 1 / 4;
interface Beside {
  /** Told, again and again, that the call has thought for that long. */
  onLong?: () => void;
  /** The same without thinking, once it is under way: then nothing waits for a new attempt. */
  other?: Promise<ModelResult>;
  /** Stops a call whose answer nobody needs any more. */
  unneeded?: AbortSignal;
}

/** In ms, before each new attempt at a call whose error can be retried. */
const RETRY_WAITS = [5_000, 20_000, 60_000];

export function createModel(options: {
  apiKey: string;
  model: string;
  maxInFlight: number;
  /** Left out, every step has its default. */
  steps?: Record<Step, StepSettings>;
  retryWaits?: number[];
  /** Shared with other clients of the same service; left out, this client has its own. */
  limit?: Limit;
  /** For tests only. No setting reaches this, so the key cannot be sent elsewhere by accident. */
  endpoint?: string;
  /** Told of every call, each failed attempt included. */
  onCall?: (entry: CallEntry) => void;
  /** Told of every step that went on without thinking, and why. */
  onNote?: (note: string) => void;
}): Model {
  const { apiKey, onCall, onNote, steps } = options;
  const settingsOf = (step: ModelRequest['step']): StepSettings =>
    steps?.[stepOf(step)] ?? { ...DEFAULTS.all, ...DEFAULTS.steps[stepOf(step)] };
  const llm = resolveLlm(options.model);
  const limit = options.limit ?? limiter(inFlight(llm.service, options.maxInFlight));

  async function stream(
    request: ModelRequest,
    level: Level,
    answer: Answer,
    { onLong, unneeded }: Beside,
  ): Promise<void> {
    const stops = [
      ...(request.limit === undefined ? [] : [AbortSignal.timeout(request.limit * 1000)]),
      ...(unneeded ? [unneeded] : []),
    ];
    const res = await fetch(options.endpoint ?? llm.url, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.any(stops),
      headers: llmHeaders(llm, apiKey),
      body: JSON.stringify(
        body(llm, request, level, request.maxTokens ?? settingsOf(request.step).maxTokens),
      ),
    });
    if (!res.ok) throw httpError(llm, res.status, await res.text());
    if (!res.headers.get('content-type')?.includes('text/event-stream')) {
      throw new ModelError(`the answer is not a stream: ${await res.text()}`, false);
    }

    // Not where the level is off: there is no call without thinking to make then.
    const limit = level === 'off' ? null : settingsOf(request.step).thinkingLimit;
    const decoder = new TextDecoder();
    let buffer = '';
    for await (const chunk of res.body ?? []) {
      buffer += decoder.decode(chunk, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) readLine(line.trim(), answer);
      if (limit !== null && answer.thought > BESIDE_FROM * limit) onLong?.();
      // Leaving the loop by a throw ends the stream.
      if (limit !== null && answer.thought > limit) {
        // What the stopped call used is not said: better unknown than the count it began with.
        answer.outputTokens = null;
        const past = `it thought past the thinkingLimit of ${String(limit)} characters`;
        throw new ModelError(`stopped: ${past}`, false, past);
      }
    }
    readLine(buffer.trim(), answer);
  }

  async function call(
    request: ModelRequest,
    level: Level,
    beside: Beside = {},
  ): Promise<ModelResult> {
    const started = performance.now();
    const answer: Answer = {
      text: '',
      thought: 0,
      inputTokens: null,
      cachedTokens: null,
      cacheWriteTokens: 0,
      outputTokens: null,
      cost: null,
      stopReason: null,
    };
    const entry = (): CallEntry => ({
      step: request.step,
      model: llm.model,
      thinking: level,
      seconds: Math.round((performance.now() - started) / 100) / 10,
      inputTokens: inputOf(answer),
      cachedTokens: answer.cachedTokens,
      outputTokens: answer.outputTokens,
      costUsd: costOf(llm, answer),
      stopReason: answer.stopReason,
    });

    let stopReason: string;
    try {
      await stream(request, level, answer, beside);
      stopReason = finished(llm, answer);
    } catch (e) {
      let detail = String(e);
      let retryable = true;
      let cutOff: string | undefined;
      if (e instanceof ModelError) ({ message: detail, retryable, cutOff } = e);
      else if (beside.unneeded?.aborted) {
        [detail, retryable] = ['stopped: the answer with thinking was there first', false];
      } else if (e instanceof Error && e.name === 'TimeoutError') {
        detail = `stopped: not done in ${String(request.limit)} s`;
      } else if (e instanceof Error) {
        const cause = e.cause instanceof Error ? ` (${e.cause.message})` : '';
        detail = `network error (can be retried): ${e.message}${cause}`;
      }
      // MiniMax's own code, in a 429 like any other: the plan's quota takes hours to come back.
      if (llm.service === 'minimax' && /\b2056\b/.test(detail)) {
        retryable = false;
        detail = `out of quota: ${detail.replace(' (can be retried)', '')}`;
      }
      // Command Code's words for a used-up 5-hour or longer window (docs/resources/usage-limits).
      if (llm.service === 'commandcode' && /reached your \S+ usage limit/i.test(detail)) {
        retryable = false;
        detail = `out of quota: ${detail.replace(' (can be retried)', '')}`;
      }
      // Redact before shortening, so that no part of the key survives the cut.
      const message = `${llm.label} ${request.step}: ${detail}`
        .replaceAll(apiKey, '[redacted]')
        .slice(0, 600);
      onCall?.({ ...entry(), error: message });
      throw new ModelError(message, retryable, cutOff);
    }

    const done = entry();
    onCall?.(done);
    const { seconds, inputTokens, cachedTokens, outputTokens, costUsd } = done;
    const { text } = answer;
    return { text, seconds, inputTokens, cachedTokens, outputTokens, costUsd, stopReason };
  }

  async function callWithRetries(
    request: ModelRequest,
    level: Level,
    beside?: Beside,
  ): Promise<ModelResult> {
    for (const wait of options.retryWaits ?? RETRY_WAITS) {
      try {
        return await call(request, level, beside);
      } catch (e) {
        if (!(e instanceof ModelError && e.retryable) || beside?.other) throw e;
      }
      await sleep(wait, undefined, { signal: beside?.unneeded });
    }
    return call(request, level, beside);
  }

  const model: Model = (request) =>
    // A call keeps its place while it waits, so a busy service gets fewer calls and not more.
    limit(async () => {
      const level = settingsOf(request.step).thinking;
      if (request.limit !== undefined) return call(request, level);
      const unneeded = new AbortController();
      const beside: Beside = {
        onLong: () => {
          if (beside.other || !limit.isFree()) return;
          beside.other = limit(() =>
            callWithRetries(request, 'off', { unneeded: unneeded.signal }),
          );
          // What becomes of it matters only where its answer is needed.
          beside.other.catch(() => undefined);
        },
      };
      let why: string;
      try {
        const result = await callWithRetries(request, level, beside);
        unneeded.abort();
        return result;
      } catch (e) {
        const goesOn = e instanceof ModelError && (beside.other ?? e.cutOff) !== undefined;
        if (level === 'off' || !goesOn) throw e;
        why = e.cutOff ?? e.message;
      }
      // Real run 10: a scene thought for all of its 64,000 tokens. MiniMax-M3 has no lower level.
      onNote?.(`${request.step} went on without thinking: ${why}`);
      // The same question, asked fresh: nothing of the thinking goes back.
      return beside.other ?? callWithRetries(request, 'off');
    });
  model.returns = (step) => settingsOf(step).returns;
  model.tries = (step) => settingsOf(step).tries;
  return model;
}

/**
 * The models of the steps, from the settings, behind one function. Only the keys their services need
 * are read, and the models of one service share its limit.
 */
export function createModels(
  config: Config,
  onCall?: (entry: CallEntry) => void,
  onNote?: (note: string) => void,
  /** For tests only, as in createModel. */
  endpoint?: string,
): Model {
  const limits = new Map<Service, Limit>();
  const { concurrency } = config.reel;
  const client = (model: string): Model => {
    const { service, keyName } = resolveLlm(model);
    const limit = limits.get(service) ?? limiter(inFlight(service, concurrency));
    limits.set(service, limit);
    return createModel({
      apiKey: readApiKey(config.envFile, keyName),
      model,
      maxInFlight: concurrency,
      steps: config.steps,
      limit,
      ...(endpoint === undefined ? {} : { endpoint }),
      ...(onCall ? { onCall } : {}),
      ...(onNote ? { onNote } : {}),
    });
  };
  // All at once, so that a missing key stops the run before it starts.
  const names = new Set(STEPS.map((step) => config.steps[step].model));
  const clients = new Map([...names].map((name) => [name, client(name)]));
  const models: Model = (request) => {
    const name = config.steps[stepOf(request.step)].model;
    const one = clients.get(name) ?? client(name);
    clients.set(name, one);
    return one(request);
  };
  models.returns = (step) => config.steps[stepOf(step)].returns;
  models.tries = (step) => config.steps[stepOf(step)].tries;
  return models;
}
