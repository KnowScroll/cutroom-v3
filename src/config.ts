import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { z } from 'zod';
import { DEFAULT_MODEL, MODELS, resolveLlm } from './llm.ts';

const settings = z.object({
  CUTROOM_ENV_FILE: z.string().min(1).optional(),
  CUTROOM_VAR: z.string().min(1).default('var'),
  CUTROOM_LLM_MODEL: z.string().min(1).default(DEFAULT_MODEL),
  CUTROOM_LOOK_MODEL: z.string().min(1).optional(),
  // Calls in flight per service; MiniMax never gets more than 4, whatever this says.
  CUTROOM_CONCURRENCY: z.coerce.number().int().min(1).default(4),
});

export interface Config {
  envFile: string | undefined;
  varDir: string;
  model: string;
  /** The look step's model; it reads pictures. */
  lookModel: string;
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
