import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { z } from 'zod';

const settings = z.object({
  CUTROOM_ENV_FILE: z.string().min(1).optional(),
  CUTROOM_VAR: z.string().min(1).default('var'),
  CUTROOM_MODEL: z.string().min(1).default('MiniMax-M3'),
  // MiniMax answers 429 near 10 concurrent requests; design §3 caps a run at 4.
  CUTROOM_CONCURRENCY: z.coerce.number().int().min(1).max(4).default(4),
});

export interface Config {
  envFile: string | undefined;
  varDir: string;
  model: string;
  maxInFlight: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = settings.safeParse(env);
  if (!parsed.success) throw new Error(`Bad settings:\n${z.prettifyError(parsed.error)}`);
  const s = parsed.data;
  return {
    envFile: s.CUTROOM_ENV_FILE,
    varDir: s.CUTROOM_VAR,
    model: s.CUTROOM_MODEL,
    maxInFlight: s.CUTROOM_CONCURRENCY,
  };
}

export function readApiKey(envFile: string | undefined): string {
  if (envFile === undefined) {
    throw new Error('CUTROOM_ENV_FILE is not set: it names the file that holds MINIMAX_API_KEY');
  }
  const key = parseEnv(readFileSync(envFile, 'utf8'))['MINIMAX_API_KEY'];
  if (!key) throw new Error(`MINIMAX_API_KEY is not set in ${envFile}`);
  return key;
}
