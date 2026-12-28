import { z } from 'zod';
import type { CallEntry } from './job.ts';

const ENDPOINT = 'https://api.minimax.io/anthropic/v1/messages';

export type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; source: { type: 'base64'; media_type: string; data: string } };

export interface Message {
  role: 'user' | 'assistant';
  content: string | ContentBlock[];
}

export interface ModelRequest {
  step: string;
  system: string;
  messages: Message[];
  effort: 'off' | 'low' | 'medium' | 'high';
  maxTokens?: number;
}

export interface ModelResult {
  text: string;
  seconds: number;
  /** null when the service did not say. */
  inputTokens: number | null;
  outputTokens: number | null;
  stopReason: string;
}

export class ModelError extends Error {
  /** True for a 429, a server error or a broken connection: the same call may work later. */
  readonly retryable: boolean;
  constructor(message: string, retryable: boolean) {
    super(message);
    this.name = 'ModelError';
    this.retryable = retryable;
  }
}

export type Model = (request: ModelRequest) => Promise<ModelResult>;

const usage = z.object({
  input_tokens: z.number().nullish(),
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
  outputTokens: number | null;
  stopReason: string | null;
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
  answer.outputTokens = used?.output_tokens ?? answer.outputTokens;
  if (event.type === 'message_delta') {
    answer.stopReason = event.delta?.stop_reason ?? answer.stopReason;
  }
}

/** Throws unless the answer is whole and has text; returns its stop reason. */
function finished(answer: Answer): string {
  const stop = answer.stopReason;
  if (stop === null) throw new ModelError('the answer was cut off: the stream ended early', true);
  if (stop === 'max_tokens') {
    throw new ModelError('the answer was cut off at the token limit', false);
  }
  if (stop !== 'end_turn' && stop !== 'stop_sequence') {
    throw new ModelError(`the answer did not finish (stop reason ${stop})`, false);
  }
  if (!answer.text.trim()) throw new ModelError('empty answer', false);
  return stop;
}

function limiter(max: number): <T>(task: () => Promise<T>) => Promise<T> {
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

export function createModel(options: {
  apiKey: string;
  model: string;
  maxInFlight: number;
  /** For tests only. No setting reaches this, so the key cannot be sent elsewhere by accident. */
  endpoint?: string;
  /** Told of every call, failed ones included. */
  onCall?: (entry: CallEntry) => void;
}): Model {
  const { apiKey, onCall } = options;
  const limit = limiter(options.maxInFlight);

  async function stream(request: ModelRequest, answer: Answer): Promise<void> {
    const res = await fetch(options.endpoint ?? ENDPOINT, {
      method: 'POST',
      redirect: 'error',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: options.model,
        max_tokens: request.maxTokens ?? 64000,
        ...(request.effort === 'off'
          ? { thinking: { type: 'disabled' } }
          : { thinking: { type: 'adaptive' }, output_config: { effort: request.effort } }),
        system: request.system,
        messages: request.messages,
        stream: true,
      }),
    });
    if (!res.ok) {
      const retryable = res.status === 429 || res.status >= 500;
      const hint = retryable ? ' (can be retried)' : '';
      throw new ModelError(`HTTP ${String(res.status)}${hint} ${await res.text()}`, retryable);
    }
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

  async function call(request: ModelRequest): Promise<ModelResult> {
    const started = performance.now();
    const answer: Answer = { text: '', inputTokens: null, outputTokens: null, stopReason: null };
    const entry = (): CallEntry => ({
      step: request.step,
      seconds: Math.round((performance.now() - started) / 100) / 10,
      inputTokens: answer.inputTokens,
      outputTokens: answer.outputTokens,
      stopReason: answer.stopReason,
    });

    let stopReason: string;
    try {
      await stream(request, answer);
      stopReason = finished(answer);
    } catch (e) {
      let detail = String(e);
      let retryable = true;
      if (e instanceof ModelError) ({ message: detail, retryable } = e);
      else if (e instanceof Error) {
        const cause = e.cause instanceof Error ? ` (${e.cause.message})` : '';
        detail = `network error (can be retried): ${e.message}${cause}`;
      }
      // Redact before shortening, so that no part of the key survives the cut.
      const message = `MiniMax ${request.step}: ${detail}`
        .replaceAll(apiKey, '[redacted]')
        .slice(0, 600);
      onCall?.({ ...entry(), error: message });
      throw new ModelError(message, retryable);
    }

    const done = entry();
    onCall?.(done);
    const { seconds, inputTokens, outputTokens } = done;
    return { text: answer.text, seconds, inputTokens, outputTokens, stopReason };
  }

  return (request) => limit(() => call(request));
}
