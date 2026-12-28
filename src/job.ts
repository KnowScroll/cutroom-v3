import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export interface CallEntry {
  step: string;
  model: string;
  seconds: number;
  inputTokens: number | null;
  cachedTokens: number | null;
  outputTokens: number | null;
  costUsd: number | null;
  stopReason: string | null;
  error?: string;
}

export interface CheckEntry {
  step: string;
  seconds: number;
  ok: boolean;
  /** The findings themselves, one sentence each. */
  findings: string[];
}

export interface RunLog {
  brief: string;
  secondsAsked: number;
  model: string;
  started: string;
  calls: CallEntry[];
  checks: CheckEntry[];
  totals: {
    calls: number;
    /** Summed over calls; calls made together overlap, so this is more than the time that passed. */
    callSeconds: number;
    inputTokens: number;
    cachedTokens: number;
    outputTokens: number;
    /** A call whose cost is unknown (no usage came back) adds nothing. */
    costUsd: number;
  };
}

export interface Run {
  dir: string;
  addCall: (entry: CallEntry) => void;
  addCheck: (entry: CheckEntry) => void;
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, 40)
    .replace(/-+$/, '');
}

export function createRun(options: {
  varDir: string;
  slug: string;
  brief: string;
  secondsAsked: number;
  model: string;
}): Run {
  const started = new Date().toISOString();
  const stamp = started.replace(/[-:.]/g, '');
  const runs = path.resolve(options.varDir, 'runs');
  const dir = path.join(runs, `${stamp}-${options.slug}`);
  mkdirSync(runs, { recursive: true });
  // Not recursive: an existing run folder is an error, never overwritten.
  mkdirSync(dir);

  const log: RunLog = {
    brief: options.brief,
    secondsAsked: options.secondsAsked,
    model: options.model,
    started,
    calls: [],
    checks: [],
    totals: {
      calls: 0,
      callSeconds: 0,
      inputTokens: 0,
      cachedTokens: 0,
      outputTokens: 0,
      costUsd: 0,
    },
  };
  const save = () => {
    writeFileSync(path.join(dir, 'log.json'), `${JSON.stringify(log, null, 2)}\n`);
  };
  save();

  return {
    dir,
    addCall(entry) {
      log.calls.push(entry);
      log.totals.calls += 1;
      log.totals.callSeconds = Math.round((log.totals.callSeconds + entry.seconds) * 10) / 10;
      log.totals.inputTokens += entry.inputTokens ?? 0;
      log.totals.cachedTokens += entry.cachedTokens ?? 0;
      log.totals.outputTokens += entry.outputTokens ?? 0;
      log.totals.costUsd = Math.round((log.totals.costUsd + (entry.costUsd ?? 0)) * 1e10) / 1e10;
      save();
    },
    addCheck(entry) {
      log.checks.push(entry);
      save();
    },
  };
}
