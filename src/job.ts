import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { Config, Level, Writer } from './config.ts';
import type { Look } from './page.ts';

export interface CallEntry {
  step: string;
  model: string;
  /** The level that was asked for; a model that has no levels only knows it is not off. */
  thinking: Level;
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
  /** For a check of the page: how many of the findings are errors. */
  errors?: number;
  /** The findings themselves, one sentence each. */
  findings: string[];
  /** The file in the run folder with the answer they were found in. */
  answer?: string;
}

/** One time a scene, or the shared stage, went back to its writer. */
export interface TryEntry {
  /** What found something wrong with it. */
  after: 'check' | 'look' | 'second look';
  /** What the writer was told. */
  sent: string[];
  /** Why no new version came back; then the one before stays. */
  refused?: string;
  /** What the check after it found in it, and how many of those are errors. */
  errors: number;
  findings: string[];
}

/** Which version stayed when a round of tries was over. */
export interface KeptEntry {
  after: TryEntry['after'];
  /** The try it is from, the first being 1; 0 is the version from before them. */
  try: number;
  /** Of how many. */
  of: number;
  /** Why it is not the last one that came back. */
  why?: string;
}

export interface PartLog {
  tries: TryEntry[];
  /** One for each time that `tries` were made after something was found. */
  kept: KeptEntry[];
  /** Nobody looks after the second look: whether what it sent back is better now is not known. */
  end: 'as written' | 'fixed' | 'changed after the look' | 'plain card';
}

/** What was taken of one drawing or scene: the letter of a version, or "none". */
export interface PickEntry {
  id: string;
  /** What a stranger would call each of them. */
  seen: string;
  take: string;
  change: string[];
  /** Where a repair is among them: the letter of the last one. */
  repaired?: string;
  /** What decided it. */
  why?: string | undefined;
}

export interface LookFinding {
  /** A scene's id, or that of a thing or "backdrop", which the scenes share. */
  scene: string;
  problem: string;
}

/** What someone sees in the stills of a scene who has been told nothing about it. */
export interface Sight {
  scene: string;
  sees: string;
}

export interface RunLog {
  /** A "script" run ends with the script and its sketch: it has no scenes and no video. */
  kind: 'reel' | 'script';
  brief: string;
  secondsAsked: number;
  model: string;
  /** Version A, "scenes", or version B, "reel". */
  writer: Writer;
  /** What the run was set to. No key and no path of a key file is among them. */
  settings?: Pick<Config, 'steps' | 'reel'> & Partial<Pick<Look, 'drawing'>>;
  started: string;
  /** From the start to the last thing written here. */
  seconds: number;
  /** The steps of the run in order, with the time that passed in each. */
  steps: { step: string; seconds: number }[];
  /** Every call to a model, each failed attempt included. */
  calls: CallEntry[];
  /** Every answer that was read and every check of the page. */
  checks: CheckEntry[];
  /** By scene id; "stage" is there only when it went back to its writer. */
  scenes: Record<string, PartLog>;
  /** In their order: the drawings, their repairs, the scenes, what was repaired after that. */
  picks: PickEntry[];
  /** null when nobody was asked, or when there was no answer that could be read. */
  stranger: Sight[] | null;
  /** null when there was no answer that could be read. */
  look: LookFinding[] | null;
  /** The same for the look at what the fixes changed; null too when they changed nothing. */
  secondLook: LookFinding[] | null;
  /** The video's place in the run folder; null while there is none that passed its check. */
  video: string | null;
  /**
   * What a person should know: each plain card and why, a step that went on without thinking, a look
   * that failed, errors that are left.
   */
  notes: string[];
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
  /** `refused` is an answer with something wrong in it; it is kept in the run folder. */
  addCheck: (entry: CheckEntry, refused?: string) => void;
  addTry: (id: string, entry: TryEntry) => void;
  addKept: (id: string, entry: KeptEntry) => void;
  setEnd: (id: string, end: PartLog['end']) => void;
  addPicks: (picks: PickEntry[]) => void;
  setStranger: (seen: Sight[]) => void;
  setLook: (findings: LookFinding[], which: 'look' | 'secondLook') => void;
  setVideo: (file: string) => void;
  addNote: (note: string) => void;
  /** Does a step of the run and logs the time it took, also when it fails. */
  timed: <T>(step: string, work: () => Promise<T>) => Promise<T>;
}

/** The seconds since a performance.now(), to a tenth. */
export const secondsSince = (started: number): number =>
  Math.round((performance.now() - started) / 100) / 10;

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
  writer?: Writer;
  settings?: RunLog['settings'];
  kind?: RunLog['kind'];
}): Run {
  const clock = performance.now();
  const started = new Date().toISOString();
  const stamp = started.replace(/[-:.]/g, '');
  const runs = path.resolve(options.varDir, 'runs');
  const dir = path.join(runs, `${stamp}-${options.slug}`);
  mkdirSync(runs, { recursive: true });
  // Not recursive: an existing run folder is an error, never overwritten.
  mkdirSync(dir);

  const log: RunLog = {
    kind: options.kind ?? 'reel',
    brief: options.brief,
    secondsAsked: options.secondsAsked,
    model: options.model,
    writer: options.writer ?? 'scenes',
    ...(options.settings ? { settings: options.settings } : {}),
    started,
    seconds: 0,
    steps: [],
    calls: [],
    checks: [],
    scenes: {},
    picks: [],
    stranger: null,
    look: null,
    secondLook: null,
    video: null,
    notes: [],
    totals: {
      calls: 0,
      callSeconds: 0,
      inputTokens: 0,
      cachedTokens: 0,
      outputTokens: 0,
      costUsd: 0,
    },
  };
  const part = (id: string): PartLog =>
    (log.scenes[id] ??= { tries: [], kept: [], end: 'as written' });
  const save = () => {
    log.seconds = secondsSince(clock);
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
    addCheck(entry, refused) {
      if (refused === undefined) log.checks.push(entry);
      else {
        const number = String(log.checks.length + 1).padStart(2, '0');
        const answer = `refused/${number}-${slugify(entry.step)}.txt`;
        mkdirSync(path.join(dir, 'refused'), { recursive: true });
        writeFileSync(path.join(dir, answer), refused);
        log.checks.push({ ...entry, answer });
      }
      save();
    },
    addTry(id, entry) {
      part(id).tries.push(entry);
      save();
    },
    addKept(id, entry) {
      part(id).kept.push(entry);
      save();
    },
    setEnd(id, end) {
      part(id).end = end;
      save();
    },
    addPicks(picks) {
      log.picks.push(...picks);
      save();
    },
    setStranger(seen) {
      log.stranger = seen;
      save();
    },
    setLook(findings, which) {
      log[which] = findings;
      save();
    },
    setVideo(file) {
      log.video = file;
      save();
    },
    addNote(note) {
      log.notes.push(note);
      save();
    },
    async timed(step, work) {
      const from = performance.now();
      try {
        return await work();
      } finally {
        log.steps.push({ step, seconds: secondsSince(from) });
        save();
      }
    },
  };
}

const pastLog = z.looseObject({
  steps: z.array(z.unknown()),
  notes: z.array(z.string()).default([]),
});

/** A run that is over, to log one more render of it. */
export function openRun(dir: string): {
  addRender: (file: string, seconds: number, notes: string[]) => void;
} {
  const file = path.join(dir, 'log.json');
  const log = pastLog.parse(JSON.parse(readFileSync(file, 'utf8')));
  return {
    addRender(video, seconds, found) {
      const steps = [...log.steps, { step: 'render again', seconds }];
      const notes = [...log.notes, ...found];
      writeFileSync(file, `${JSON.stringify({ ...log, steps, video, notes }, null, 2)}\n`);
    },
  };
}
