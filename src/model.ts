import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import {
  NO_THINKING,
  readApiKey,
  type Config,
  type Level,
  type Step,
  type Thinking,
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
  /** Its first word is the step, which decides how much the model thinks: "fix s2 again". */
  step: Step | `${Step} ${string}`;
  system: string;
  messages: Message[];
  maxTokens?: number;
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
  /** True for an answer that reached the token limit. */
  readonly cutOff: boolean;
  constructor(message: string, retryable: boolean, cutOff = false) {
    super(message);
    this.name = 'ModelError';
    this.retryable = retryable;
    this.cutOff = cutOff;
  }
}

export type Model = (request: ModelRequest) => Promise<ModelResult>;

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
    delta: z.object({ type: z.string(), text: z.string().optional() }),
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
    if (event.delta.type === 'text_delta') answer.text += event.delta.text ?? '';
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
    throw new ModelError('the answer was cut off at the token limit', false, true);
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
function body(llm: Llm, request: ModelRequest, effort: Level): object {
  let { maxTokens = 64000 } = request;
  // Claude Sonnet 5.6 refuses 'disabled' (HTTP 400): 'off' is its lowest effort, with room for
  // that thinking beside the answer.
  if (effort === 'off' && llm.model === 'claude-sonnet-5-6') {
    effort = 'low';
    maxTokens += 8000;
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

type Limit = <T>(task: () => Promise<T>) => Promise<T>;

/** MiniMax answers 429 near 10 concurrent requests; design §3 caps it at 4. */
function inFlight(service: Service, asked: number): number {
  return service === 'minimax' ? Math.min(asked, 4) : asked;
}

function limiter(max: number): Limit {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async (task) => {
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
}

/** In ms, before each new attempt at a call whose error can be retried. */
const RETRY_WAITS = [5_000, 20_000, 60_000];

export function createModel(options: {
  apiKey: string;
  model: string;
  maxInFlight: number;
  /** Left out, no step thinks. */
  thinking?: Thinking;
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
  const { apiKey, onCall, onNote, thinking = NO_THINKING } = options;
  // The type of a step's name says that its first word is a step.
  const levelOf = ({ step }: ModelRequest) => thinking[step.split(' ')[0] as Step];
  const llm = resolveLlm(options.model);
  const limit = options.limit ?? limiter(inFlight(llm.service, options.maxInFlight));

  async function stream(request: ModelRequest, level: Level, answer: Answer): Promise<void> {
    const res = await fetch(options.endpoint ?? llm.url, {
      method: 'POST',
      redirect: 'error',
      headers: llmHeaders(llm, apiKey),
      body: JSON.stringify(body(llm, request, level)),
    });
    if (!res.ok) throw httpError(llm, res.status, await res.text());
    if (!res.headers.get('content-type')?.includes('text/event-stream')) {
      throw new ModelError(`the answer is not a stream: ${await res.text()}`, false);
    }

    const decoder = new TextDecoder();
    let buffer = '';
    for await (const chunk of res.body ?? []) {
      buffer += decoder.decode(chunk, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) readLine(line.trim(), answer);
    }
    readLine(buffer.trim(), answer);
  }

  async function call(request: ModelRequest, level: Level): Promise<ModelResult> {
    const started = performance.now();
    const answer: Answer = {
      text: '',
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
      await stream(request, level, answer);
      stopReason = finished(llm, answer);
    } catch (e) {
      let detail = String(e);
      let retryable = true;
      let cutOff = false;
      if (e instanceof ModelError) ({ message: detail, retryable, cutOff } = e);
      else if (e instanceof Error) {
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

  async function callWithRetries(request: ModelRequest, level: Level): Promise<ModelResult> {
    for (const wait of options.retryWaits ?? RETRY_WAITS) {
      try {
        return await call(request, level);
      } catch (e) {
        if (!(e instanceof ModelError && e.retryable)) throw e;
      }
      await sleep(wait);
    }
    return call(request, level);
  }

  return (request) =>
    // A call keeps its place while it waits, so a busy service gets fewer calls and not more.
    limit(async () => {
      const level = levelOf(request);
      try {
        return await callWithRetries(request, level);
      } catch (e) {
        if (level === 'off' || !(e instanceof ModelError && e.cutOff)) throw e;
      }
      // Real run 10: a scene thought for all of its 64,000 tokens. MiniMax-M3 has no lower level.
      onNote?.(
        `${request.step} went on without thinking: with it, the answer was cut off at the token limit`,
      );
      return callWithRetries(request, 'off');
    });
}

/**
 * The main model and the look step's model, from the settings. Only the keys their services need
 * are read, and two models of one service share its limit.
 */
export function createModels(
  config: Config,
  onCall?: (entry: CallEntry) => void,
  onNote?: (note: string) => void,
): { main: Model; look: Model } {
  const limits = new Map<Service, Limit>();
  const client = (model: string): Model => {
    const { service, keyName } = resolveLlm(model);
    const limit = limits.get(service) ?? limiter(inFlight(service, config.maxInFlight));
    limits.set(service, limit);
    return createModel({
      apiKey: readApiKey(config.envFile, keyName),
      model,
      maxInFlight: config.maxInFlight,
      thinking: config.thinking,
      limit,
      ...(onCall ? { onCall } : {}),
      ...(onNote ? { onNote } : {}),
    });
  };
  const main = client(config.model);
  return { main, look: config.lookModel === config.model ? main : client(config.lookModel) };
}
