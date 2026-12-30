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
  /** The most tokens one answer of it can have. */
  most: number;
  /** The thinking it really has, beside none; "on" is a model without levels. */
  levels: readonly string[];
  /** Whether its thinking comes as text in the stream, which a thinkingLimit counts. */
  thinkingText: boolean;
  /** What "off" runs as, where the model refuses to have thinking turned off. */
  off?: 'low';
}

// MiniMax-M3 ignores `output_config.effort`
// (platform.minimax.io/docs/api-reference/text-anthropic-api); its 512K is from
// platform.minimax.io/docs/guides/text-models-matrix.
const MINIMAX = { most: 512_000, levels: ['on'], thinkingText: true };
// The levels are DeepSeek's (api-docs.deepseek.com/guides/thinking_mode): it runs medium as high.
// 393,216 is what its own endpoint on OpenRouter writes at most; some providers there give less.
const DEEPSEEK = { most: 393_216, levels: ['low', 'high', 'max'], thinkingText: true };
// platform.claude.com/docs/en/models/overview. Unless `display` asks for it, which we do not, their
// thinking is left out of the stream (docs/en/build-with-claude/thinking).
const CLAUDE = { most: 128_000, levels: ['low', 'medium', 'high', 'max'], thinkingText: false };

export const DEFAULT_MODEL = 'MiniMax-M3';

export const MODELS: Readonly<Record<string, Entry>> = {
  'MiniMax-M3': { in: 0.3, cached: 0.06, out: 1.2, images: true, ...MINIMAX },
  'deepseek/deepseek-v4.1-flash-1017': {
    ...{ in: 0.15, cached: 0.003, out: 0.6, images: true },
    ...DEEPSEEK,
  },
  // DeepSeek's own price; other providers charge less, and the response's cost wins.
  'deepseek/deepseek-v4.1-flash-1214': {
    ...{ in: 0.15, cached: 0.003, out: 0.6, images: true },
    ...DEEPSEEK,
  },
  // Prompts up to 100K tokens; longer ones cost 5 times this.
  'claude-haiku-5-5': { in: 0.1, cached: 0.01, out: 0.5, images: true, ...CLAUDE },
  // It refuses 'disabled' (HTTP 400).
  'claude-sonnet-5-6': { in: 2, cached: 0.1, out: 10, images: true, ...CLAUDE, off: 'low' },
  // DeepSeek's peak price (01-04 and 06-10 UTC on weekdays), twice the other hours'. With
  // x-cmd-zdr a dearer provider may serve the call (commandcode.ai/docs/resources/zdr).
  // A still of 540 by 960 px was read rightly through Command Code (2026-12-30).
  // It accepts a max_tokens of 128,000 and stops at 65,536.
  'commandcode:deepseek/deepseek-v4.1-flash': {
    ...{ in: 0.3, cached: 0.006, out: 1.2, images: true },
    ...DEEPSEEK,
    most: 65_536,
  },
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

/** What a model really does when it is asked to think at this level. */
export function runsAs(llm: Llm, level: 'off' | 'low' | 'medium' | 'high'): string {
  if (level === 'off') return llm.off ?? level;
  if (llm.levels.includes(level)) return level;
  return llm.levels.includes('on') ? 'on' : 'high';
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
