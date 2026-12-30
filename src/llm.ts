// Which service a model name means, what it costs and whether it reads pictures (design §9, D21).
// Picker, prices and headers from cutroom-v2's engine/llm.mjs; Command Code's from
// commandcode.ai/docs/provider. All speak the Anthropic Messages format. A new model is one line in MODELS.

import { randomUUID } from 'node:crypto';

export type Service = 'minimax' | 'openrouter' | 'anthropic' | 'commandcode';

/** Marks a Command Code model, whose own id has a "/" as OpenRouter's do; cut off before the request. */
const COMMANDCODE = 'commandcode:';

// Command Code refuses a call without a session id. Random, one for each process, which is one run.
const SESSION = randomUUID();

interface Entry {
  /** USD per million tokens: input, cached input, output. */
  in: number;
  cached: number;
  out: number;
  /** For OpenRouter models: `architecture.input_modalities` in openrouter.ai/api/v1/models. */
  images: boolean;
}

export const DEFAULT_MODEL = 'MiniMax-M3';

export const MODELS: Readonly<Record<string, Entry>> = {
  'MiniMax-M3': { in: 0.3, cached: 0.06, out: 1.2, images: true },
  'deepseek/deepseek-v4.1-flash-1017': { in: 0.15, cached: 0.003, out: 0.6, images: true },
  // DeepSeek's own price; other providers charge less, and the response's cost wins.
  'deepseek/deepseek-v4.1-flash-1214': { in: 0.15, cached: 0.003, out: 0.6, images: true },
  // Prompts up to 100K tokens; longer ones cost 5 times this.
  'claude-haiku-5-5': { in: 0.1, cached: 0.01, out: 0.5, images: true },
  'claude-sonnet-5-6': { in: 2, cached: 0.1, out: 10, images: true },
  // DeepSeek's peak price (01-04 and 06-10 UTC on weekdays), twice the other hours'. With
  // x-cmd-zdr a dearer provider may serve the call (commandcode.ai/docs/resources/zdr).
  // A still of 540 by 960 px was read rightly through Command Code (2026-12-30).
  'commandcode:deepseek/deepseek-v4.1-flash': { in: 0.3, cached: 0.006, out: 1.2, images: true },
};

const SERVICES = {
  minimax: {
    label: 'MiniMax',
    url: 'https://api.minimax.io/anthropic/v1/messages',
    keyName: 'MINIMAX_API_KEY',
  },
  openrouter: {
    label: 'OpenRouter',
    url: 'https://openrouter.ai/api/v1/messages',
    keyName: 'OPENROUTER_API_KEY',
  },
  anthropic: {
    label: 'Anthropic',
    url: 'https://api.anthropic.com/v1/messages',
    keyName: 'ANTHROPIC_API_KEY',
  },
  commandcode: {
    label: 'Command Code',
    url: 'https://api.commandcode.ai/provider/v1/messages',
    keyName: 'COMMANDCODE_API_KEY',
  },
} as const;

export type Llm = Entry &
  (typeof SERVICES)[Service] & {
    service: Service;
    model: string;
    /** The model's name in the request. */
    id: string;
  };

/** `setting` names where the model name came from, for the error message. */
export function resolveLlm(model: string, setting = 'CUTROOM_LLM_MODEL'): Llm {
  const entry = Object.hasOwn(MODELS, model) ? MODELS[model] : undefined;
  if (!entry) {
    throw new Error(
      `${setting}: unknown model "${model}": no price is known for it; add it to MODELS in src/llm.ts (known: ${Object.keys(MODELS).join(', ')})`,
    );
  }
  let service: Service = 'minimax';
  if (model.startsWith(COMMANDCODE)) service = 'commandcode';
  else if (model.includes('/')) service = 'openrouter';
  else if (model.startsWith('claude-')) service = 'anthropic';
  const id = service === 'commandcode' ? model.slice(COMMANDCODE.length) : model;
  return { ...entry, ...SERVICES[service], service, model, id };
}

export function llmHeaders(llm: Llm, key: string): Record<string, string> {
  return {
    ...(llm.service === 'anthropic' ? { 'x-api-key': key } : { Authorization: `Bearer ${key}` }),
    'Content-Type': 'application/json',
    'anthropic-version': '2023-06-01',
    // x-cmd-zdr: no data kept and no training; the call fails where the provider behind cannot.
    ...(llm.service === 'commandcode'
      ? { 'CommandCode-Session-Id': SESSION, 'x-cmd-zdr': '1' }
      : {}),
  };
}
