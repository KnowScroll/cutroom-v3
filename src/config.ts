import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { z } from 'zod';
import { DEFAULT_MODEL, MODELS, resolveLlm } from './llm.ts';

const STEPS = ['plan', 'picture', 'choose', 'stage', 'scene', 'fix', 'look'] as const;
export type Step = (typeof STEPS)[number];
export type Level = 'off' | 'low' | 'medium' | 'high';
/**
 * How much the model thinks in each step. `picture` is the picture of a script, whose story is
 * `plan`; `fix` is a stage or a scene that was sent back.
 */
export type Thinking = Record<Step, Level>;

/**
 * The owner's choice of 2026-12-29, not settled. MiniMax-M3 ignores `output_config.effort`
 * (platform.minimax.io/docs/api-reference/text-anthropic-api), so on it thinking is on or off.
 * Run 1, with it in every step: 1292 s and 253k output tokens. Run 2, with none: 67 s and 13k, and
 * pictures that explained nothing.
 */
export const NO_THINKING: Thinking = {
  plan: 'off',
  picture: 'off',
  choose: 'off',
  stage: 'off',
  scene: 'off',
  fix: 'off',
  look: 'off',
};

const LEVELS = new Map<string, Level>([
  ['off', 'off'],
  ['on', 'medium'],
  ['low', 'low'],
  ['medium', 'medium'],
  ['high', 'high'],
]);

/**
 * Reads "all,look=off" from left to right: a later part wins over an earlier one. Where nothing is
 * said of `picture` it thinks as `plan` does.
 */
const thinking = z
  .string()
  .default('')
  .transform((text, ctx): Thinking => {
    const levels = { ...NO_THINKING };
    const withPlan: Step[] = /\bpicture\b/.test(text) ? ['plan'] : ['plan', 'picture'];
    for (const part of text.trim() === '' ? [] : text.split(',')) {
      const [, name, asked = 'on'] = /^(\w+)(?:=(\w+))?$/.exec(part.trim()) ?? [];
      const level = LEVELS.get(asked);
      const steps =
        name === 'plan' ? withPlan : STEPS.filter((step) => name === 'all' || name === step);
      if (steps.length === 0 || level === undefined) {
        ctx.addIssue({
          code: 'custom',
          message: `"${part.trim()}" is no step and no step=level. Steps: all, ${STEPS.join(', ')}. Levels: ${[...LEVELS.keys()].join(', ')}`,
        });
        return z.NEVER;
      }
      for (const step of steps) levels[step] = level;
    }
    return levels;
  });

/** Who writes the scenes: a call for each of them, or one call for the whole reel (design §3). */
const WRITERS = ['scenes', 'reel'] as const;
export type Writer = (typeof WRITERS)[number];

const settings = z.object({
  CUTROOM_ENV_FILE: z.string().min(1).optional(),
  CUTROOM_VAR: z.string().min(1).default('var'),
  CUTROOM_LLM_MODEL: z.string().min(1).default(DEFAULT_MODEL),
  CUTROOM_LOOK_MODEL: z.string().min(1).optional(),
  CUTROOM_THINKING: thinking,
  CUTROOM_WRITER: z.enum(WRITERS).default('scenes'),
  // Calls in flight per service; MiniMax never gets more than 4, whatever this says.
  CUTROOM_CONCURRENCY: z.coerce.number().int().min(1).default(4),
});

export interface Config {
  envFile: string | undefined;
  varDir: string;
  model: string;
  /** The look step's model; it reads pictures. */
  lookModel: string;
  thinking: Thinking;
  writer: Writer;
  maxInFlight: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = settings.safeParse(env);
  if (!parsed.success) throw new Error(`Bad settings:\n${z.prettifyError(parsed.error)}`);
  const s = parsed.data;
  resolveLlm(s.CUTROOM_LLM_MODEL);
  const lookModel = s.CUTROOM_LOOK_MODEL ?? s.CUTROOM_LLM_MODEL;
  if (!resolveLlm(lookModel, 'CUTROOM_LOOK_MODEL').images) {
    const able = Object.keys(MODELS).filter((name) => MODELS[name]?.images);
    throw new Error(
      `the look step needs a model that reads pictures and "${lookModel}" cannot: set CUTROOM_LOOK_MODEL to one of ${able.join(', ')}`,
    );
  }
  return {
    envFile: s.CUTROOM_ENV_FILE,
    varDir: s.CUTROOM_VAR,
    model: s.CUTROOM_LLM_MODEL,
    lookModel,
    thinking: s.CUTROOM_THINKING,
    writer: s.CUTROOM_WRITER,
    maxInFlight: s.CUTROOM_CONCURRENCY,
  };
}

export function readApiKey(envFile: string | undefined, keyName: string): string {
  if (envFile === undefined) {
    throw new Error(`CUTROOM_ENV_FILE is not set: it names the file that holds ${keyName}`);
  }
  const key = parseEnv(readFileSync(envFile, 'utf8'))[keyName];
  if (!key) throw new Error(`${keyName} is not set in ${envFile}`);
  return key;
}
