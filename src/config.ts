import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { z } from 'zod';
import { DEFAULT_MODEL, MODELS, resolveLlm, runsAs } from './llm.ts';
import {
  EFFECTS,
  EVENTS,
  isSound,
  type Effect,
  type SoundEvent,
  type SoundSettings,
} from './sound.ts';

/** The one list of the steps that call a model. */
export const STEPS = [
  'idea',
  'logic',
  'facts',
  'cast',
  'acts',
  'words',
  'plan',
  'picture',
  'describe',
  'draw',
  'pick',
  'choose',
  'scene',
  'fix',
  'look',
] as const;
export type Step = (typeof STEPS)[number];
/** Those that are nothing without the pictures they are sent. */
const SEEING: readonly Step[] = ['pick', 'look'];
/** Of several answers to these somebody takes the better one. */
const PICKED: readonly Step[] = ['idea', 'cast', 'acts', 'draw', 'scene'];

const LEVEL = ['off', 'low', 'medium', 'high'] as const;
export type Level = (typeof LEVEL)[number];

export interface StepSettings {
  model: string;
  /** A model may have fewer levels: src/llm.ts says which, and a run that is affected says so. */
  thinking: Level;
  /** Versions asked for at the same time. */
  tries: number;
  /** How often an answer with something wrong goes back, each time for another kind of thing. */
  returns: number;
  maxTokens: number;
  /** In characters of thinking; past it the call is stopped and made again without. null: none. */
  thinkingLimit: number | null;
}

/** Who writes the scenes: a call for each of them, or one call for the whole reel (design §3). */
const WRITERS = ['scenes', 'reel'] as const;
export type Writer = (typeof WRITERS)[number];

/**
 * For the whole reel and all the thinking before it: with 64,000 one scene of real run 10 was cut
 * off. A model that writes less gets what it can.
 */
export const WHOLE_REEL_TOKENS = 128_000;

/** How one picture may follow another. */
export const WAYS = ['cut', 'slide', 'dive', 'pull-out', 'open', 'carry'] as const;

/** How a story is found and what it may hold (#47). */
export interface StorySettings {
  /** null: the model takes the kind that suits the subject. "drawing" skips the search for a story. */
  kind: 'figures' | 'drawing' | null;
  /** Ideas of a line each, and the storylines made of them, in each version of the idea. */
  ideas: number;
  storylines: number;
  /** Versions of the words on screen, of which one is taken. */
  wordings: number;
  /** Each of the cast and each place is drawn in calls of its own. */
  mostCast: number;
  mostPlaces: number;
  mostOnGround: number;
  /** Steps in a scene: each has to be seen and taken in. A guess, as the others. */
  mostSteps: number;
  /** `slide` stands in for any other, so it is always there. */
  ways: (typeof WAYS)[number][];
}

/** What of HyperFrames' ready-made pieces a scene is not offered: the page does these itself, or nobody. */
const PIECE_KINDS = ['changes', 'camera', 'words', 'backgrounds', 'overlays', 'screens'] as const;
/** Each entry is a tag of the catalogue or the name of one piece. */
export interface PieceSettings {
  /** An empty list offers that kind again. */
  notOffered: Record<(typeof PIECE_KINDS)[number], string[]>;
  /** What explains, and only happens to carry one of those tags. */
  offeredAnyway: string[];
}

export interface ReelSettings {
  seconds: number;
  /** null: worked out from the seconds. */
  fewestScenes: number | null;
  mostScenes: number | null;
  story: StorySettings;
  writer: Writer;
  /** Whether the model looks again at what the fixes after the first look changed. */
  secondLook: boolean;
  /** Whether someone who is told nothing says first what the stills show. */
  stranger: boolean;
  /**
   * In seconds: then the look goes on without the stranger. Measured: a look took 2 to 8 s in 11
   * runs, and 172 to 285 s in 4 where the model thought: thinking in `look` needs a longer limit.
   */
  strangerLimit: number;
  /** How often a scene goes back, by what found something wrong with it. */
  fixes: { check: number; look: number; secondLook: number };
  /** For writer "reel". null: WHOLE_REEL_TOKENS, or the model's most when that is less. */
  wholeReelMaxTokens: number | null;
  /** Calls in flight per service; MiniMax never gets more than 4, whatever this says. */
  concurrency: number;
  /** Effects on what happens (design, D4: no music). */
  sound: SoundSettings;
  pieces: PieceSettings;
}

/**
 * Every setting, in the file's form (settings/default.json); a step takes `all` but for what it names.
 * Thinking off is the owner's choice of 2026-12-29, not settled: run 1, with it everywhere, took
 * 1292 s and 253k output tokens; run 2, without, 67 s and 13k, and its pictures explained nothing.
 */
export const DEFAULTS: {
  all: StepSettings;
  steps: Record<Step, Partial<StepSettings>>;
  reel: ReelSettings;
} = {
  all: {
    model: DEFAULT_MODEL,
    thinking: 'off',
    tries: 1,
    returns: 1,
    maxTokens: 64_000,
    thinkingLimit: null,
  },
  steps: {
    idea: { tries: 2 },
    // They judge, and nothing else thinks. The limit is about 30 s of DeepSeek's thinking.
    logic: { thinking: 'low', thinkingLimit: 8000 },
    facts: { thinking: 'low', thinkingLimit: 8000 },
    cast: { tries: 2, returns: 2 },
    acts: { tries: 2 },
    words: {},
    plan: { returns: 2 },
    picture: { returns: 2 },
    // The limit is a guess, about 5,000 tokens.
    describe: { thinking: 'low', thinkingLimit: 20_000 },
    // The largest of 55 drawings that were looked at has 7 KB, about 3,000: this stops a runaway.
    draw: { tries: 2, maxTokens: 16_000 },
    // It judges too: the owner's rule of 2026-12-31 is that the better of two is picked.
    pick: { thinking: 'low', thinkingLimit: 8000 },
    choose: {},
    scene: { tries: 2 },
    fix: {},
    look: {},
  },
  reel: {
    seconds: 20,
    fewestScenes: null,
    mostScenes: null,
    // But for the ways these are guesses.
    story: {
      kind: null,
      ideas: 5,
      storylines: 2,
      wordings: 4,
      mostCast: 6,
      mostPlaces: 3,
      mostOnGround: 3,
      mostSteps: 4,
      ways: ['cut', 'slide', 'dive', 'pull-out', 'open', 'carry'],
    },
    writer: 'scenes',
    secondLook: true,
    stranger: true,
    strangerLimit: 20,
    fixes: { check: 2, look: 2, secondLook: 1 },
    wholeReelMaxTokens: null,
    concurrency: 4,
    // The volumes and the loudness are guesses nobody has heard yet; the hits are measured.
    sound: {
      on: true,
      loudness: -15,
      effects: {
        pop: {
          volume: 0.5,
          takes: [
            { file: 'pop-1.wav', hit: 0 },
            { file: 'pop-2.wav', hit: 0 },
            { file: 'pop-3.wav', hit: 0 },
          ],
        },
        whoosh: {
          volume: 0.6,
          takes: [
            { file: 'whoosh-1.wav', hit: 0.17 },
            { file: 'whoosh-2.wav', hit: 0.157 },
          ],
        },
        riser: { volume: 0.5, takes: [{ file: 'riser.wav', hit: 0.9 }] },
        impact: { volume: 1, takes: [{ file: 'impact.wav', hit: 0 }] },
        tick: { volume: 0.35, takes: [{ file: 'tick.wav', hit: 0 }] },
      },
      events: {
        appear: ['pop'],
        draw: [],
        leave: [],
        'point-out': [],
        move: [],
        copy: ['pop'],
        turn: [],
        travel: [],
        become: [],
        act: [],
        push: [],
        pull: [],
        shake: ['impact'],
        row: ['tick'],
        picture: ['whoosh'],
        payoff: ['riser', 'impact'],
      },
    },
    pieces: {
      notOffered: {
        changes: ['transition', 'transition-primitive', 'match-cut'],
        camera: ['camera', 'parallax', 'camera-rig-depth-stack'],
        words: ['captions', 'caption-style'],
        backgrounds: ['background', 'ambient', 'texture', 'shader', 'mesh-gradient-bg'],
        overlays: ['overlay', 'lower-third', 'social-overlay'],
        screens: [
          ...['device', 'browser', 'mobile', 'mock-ui', 'product-demo', 'ui-flow', 'cursor'],
          ...['interaction', 'transitions-dev-port', 'chat', 'social', 'notification', 'terminal'],
        ],
      },
      offeredAnyway: [
        ...['data', 'data-viz', 'chart', 'number', 'diagram', 'map', 'annotation', 'spotlight'],
        ...['compare', 'code', 'steps', 'path', 'icon', 'check', 'state-machine', 'speech-bubble'],
        'morph-swap',
      ],
    },
  },
};

export const secondsSchema = z.number().min(5).max(90);

const SECRET = /key|secret|password|credential|token|env|auth/i;

/** An object of the file: every entry may be left out, and no other name may stand in it. */
function closed<S extends z.ZodRawShape>(shape: S) {
  return z
    .strictObject(shape, {
      error: (issue) => {
        if (issue.code !== 'unrecognized_keys') return undefined;
        const why = issue.keys.some((key) => SECRET.test(key))
          ? '. Keys and anything secret have no place here: they stay in the file that CUTROOM_ENV_FILE names'
          : '';
        const unknown = issue.keys.map((key) => `"${key}"`).join(', ');
        return `unknown name ${unknown}. The names here are ${Object.keys(shape).join(', ')}${why}`;
      },
    })
    .partial();
}

const count = z.int().min(0).max(5);
const tags = z.array(z.string().min(1));
const scenes = z.int().min(2).max(10).nullable();
const some = z.int().min(1).max(10);
const volume = z.number().min(0).max(1);
const effect = closed({
  volume,
  takes: z
    .array(
      z.strictObject({
        file: z.string().refine(isSound, 'there is no such file of a sound'),
        hit: z.number().min(0),
      }),
    )
    .min(1),
});
const heard = z.array(z.enum(EFFECTS));
const soundShape = closed({
  on: z.boolean(),
  loudness: z.number().min(-40).max(-5),
  effects: closed(
    Object.fromEntries(EFFECTS.map((name) => [name, effect])) as Record<Effect, typeof effect>,
  ),
  events: closed(
    Object.fromEntries(EVENTS.map((name) => [name, heard])) as Record<SoundEvent, typeof heard>,
  ),
});
const stepShape = closed({
  model: z.string().min(1),
  thinking: z.enum(LEVEL),
  tries: z.int().min(1),
  // A fourth return would have no kind of thing left to be about.
  returns: z.int().min(0).max(3),
  maxTokens: z.int().min(1),
  thinkingLimit: z.int().min(1).nullable(),
});
const fileShape = closed({
  all: stepShape,
  // One entry of the same form for each step of the list.
  steps: closed(
    Object.fromEntries(STEPS.map((step) => [step, stepShape])) as Record<Step, typeof stepShape>,
  ),
  reel: closed({
    seconds: secondsSchema,
    fewestScenes: scenes,
    mostScenes: scenes,
    story: closed({
      kind: z.enum(['figures', 'drawing']).nullable(),
      ideas: some,
      storylines: some,
      wordings: some,
      mostCast: some,
      mostPlaces: some,
      mostOnGround: some,
      mostSteps: some,
      ways: z
        .array(z.enum(WAYS))
        .refine((ways) => ways.includes('slide'), 'it needs "slide"')
        .refine((ways) => new Set(ways).size === ways.length, 'it names a kind twice'),
    }),
    writer: z.enum(WRITERS),
    secondLook: z.boolean(),
    stranger: z.boolean(),
    strangerLimit: z.number().positive(),
    fixes: closed({ check: count, look: count, secondLook: count }),
    wholeReelMaxTokens: z.int().min(1).nullable(),
    concurrency: z.int().min(1),
    sound: soundShape,
    pieces: closed({
      notOffered: closed(
        Object.fromEntries(PIECE_KINDS.map((kind) => [kind, tags])) as Record<
          (typeof PIECE_KINDS)[number],
          typeof tags
        >,
      ),
      offeredAnyway: tags,
    }),
  }),
});
/** A file's settings: any of them, in the form of DEFAULTS. */
interface File {
  all?: Partial<StepSettings>;
  steps?: Partial<Record<Step, Partial<StepSettings>>>;
  reel?: Partial<Omit<ReelSettings, 'fixes' | 'story' | 'sound' | 'pieces'>> & {
    fixes?: Partial<ReelSettings['fixes']>;
    story?: Partial<StorySettings>;
    pieces?: Partial<Omit<PieceSettings, 'notOffered'>> & {
      notOffered?: Partial<PieceSettings['notOffered']>;
    };
    sound?: Partial<Omit<SoundSettings, 'effects' | 'events'>> & {
      effects?: Partial<Record<Effect, Partial<SoundSettings['effects'][Effect]>>>;
      events?: Partial<SoundSettings['events']>;
    };
  };
}

function readSettings(file: string | undefined): File {
  if (file === undefined) return {};
  const bad = (why: string) => new Error(`Bad settings in ${file}:\n${why}`);
  let text;
  try {
    // Some editors begin a file with a byte order mark, which JSON.parse refuses.
    text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  } catch {
    throw bad('the file cannot be read');
  }
  let json: unknown;
  try {
    json = text.trim() === '' ? {} : JSON.parse(text);
  } catch {
    // The parser's message quotes the file, which may be the wrong one and hold a key.
    throw bad('it is not valid JSON');
  }
  const parsed = fileShape.safeParse(json);
  if (!parsed.success) throw bad(z.prettifyError(parsed.error));
  // JSON holds no undefined: a name that the schema let through has a value.
  return parsed.data as File;
}

const LEVELS = new Map<string, Level>([
  ['off', 'off'],
  ['on', 'medium'],
  ['low', 'low'],
  ['medium', 'medium'],
  ['high', 'high'],
]);

/** CUTROOM_THINKING, "all,look=off": each part names a step or "all", and a level. */
const thinking = z
  .string()
  .default('')
  .transform((text, ctx) => {
    const parts: { name: Step | 'all'; level: Level }[] = [];
    for (const part of text.trim() === '' ? [] : text.split(',')) {
      const [, asked, word = 'on'] = /^(\w+)(?:=(\w+))?$/.exec(part.trim()) ?? [];
      const name = asked === 'all' ? asked : STEPS.find((step) => step === asked);
      const level = LEVELS.get(word);
      if (name === undefined || level === undefined) {
        ctx.addIssue({
          code: 'custom',
          message: `"${part.trim()}" is no step and no step=level. Steps: all, ${STEPS.join(', ')}. Levels: ${[...LEVELS.keys()].join(', ')}`,
        });
        return z.NEVER;
      }
      parts.push({ name, level });
    }
    return parts;
  });

/** The variables that are there win over the file. */
const variables = z.object({
  CUTROOM_ENV_FILE: z.string().min(1).optional(),
  CUTROOM_VAR: z.string().min(1).default('var'),
  CUTROOM_SETTINGS: z.string().min(1).optional(),
  CUTROOM_LLM_MODEL: z.string().min(1).optional(),
  CUTROOM_LOOK_MODEL: z.string().min(1).optional(),
  CUTROOM_THINKING: thinking,
  CUTROOM_WRITER: z.enum(WRITERS).optional(),
  CUTROOM_CONCURRENCY: z.coerce.number().int().min(1).optional(),
});
type Variables = z.infer<typeof variables>;

export interface Config {
  envFile: string | undefined;
  varDir: string;
  /** The model of `all`: a step may have its own. */
  model: string;
  steps: Record<Step, StepSettings>;
  reel: ReelSettings;
  /** What a person should know about these settings. */
  notes: string[];
}

function stepsOf(file: File, env: Variables): Record<Step, StepSettings> {
  const own = (step: Step) => file.steps?.[step] ?? {};
  // Where nothing is said of `picture` it thinks as `plan` does, in the file and in the variable.
  const { thinking: planned } = own('plan');
  const resolve = (step: Step): StepSettings => ({
    ...DEFAULTS.all,
    ...DEFAULTS.steps[step],
    ...file.all,
    ...(step === 'picture' && planned !== undefined ? { thinking: planned } : {}),
    ...own(step),
  });
  // Every step of the list is there.
  const steps = Object.fromEntries(STEPS.map((step) => [step, resolve(step)])) as Record<
    Step,
    StepSettings
  >;

  const pictureSaid =
    own('picture').thinking !== undefined ||
    env.CUTROOM_THINKING.some(({ name }) => name === 'picture');
  for (const { name, level } of env.CUTROOM_THINKING) {
    let named: readonly Step[] = name === 'all' ? STEPS : [name];
    if (name === 'plan' && !pictureSaid) named = ['plan', 'picture'];
    for (const step of named) steps[step].thinking = level;
  }
  for (const step of STEPS) steps[step].model = env.CUTROOM_LLM_MODEL ?? steps[step].model;
  for (const step of SEEING) steps[step].model = env.CUTROOM_LOOK_MODEL ?? steps[step].model;
  return steps;
}

/**
 * Refuses what would otherwise stop a run late, or be passed over. Returns what a model does
 * otherwise than set, each said once.
 */
function check(steps: Record<Step, StepSettings>, env: Variables): string[] {
  const notes = new Set<string>();
  for (const step of STEPS) {
    const { model, tries, maxTokens, thinking: level, thinkingLimit } = steps[step];
    const isSeeing = SEEING.includes(step);
    let from = `steps.${step}.model`;
    if (env.CUTROOM_LLM_MODEL !== undefined) from = 'CUTROOM_LLM_MODEL';
    if (isSeeing && env.CUTROOM_LOOK_MODEL !== undefined) from = 'CUTROOM_LOOK_MODEL';
    const llm = resolveLlm(model, from);
    if (isSeeing && !llm.images) {
      const able = Object.keys(MODELS).filter((name) => MODELS[name]?.images);
      throw new Error(
        `the ${step} step needs a model that reads pictures and "${model}" cannot: set CUTROOM_LOOK_MODEL or steps.${step}.model to one of ${able.join(', ')}`,
      );
    }
    if (tries > 1 && !PICKED.includes(step)) {
      throw new Error(
        `Bad settings: tries is ${String(tries)} for the ${step} step, which asks for one version only so far: set it to 1`,
      );
    }
    if (maxTokens > llm.most) {
      throw new Error(
        `Bad settings: maxTokens is ${String(maxTokens)} for the ${step} step, and ${model} writes at most ${String(llm.most)}`,
      );
    }
    if (runsAs(llm, level) !== level) {
      notes.add(`thinking "${level}" runs as "${runsAs(llm, level)}" on ${model}`);
    }
    if (thinkingLimit !== null && !llm.thinkingText) {
      notes.add(
        `thinkingLimit does nothing for the ${step} step: ${model} sends no thinking to count`,
      );
    }
  }
  return [...notes];
}

/** An entry of the file changes what it names, down to one value of one effect. */
function soundOf(given: NonNullable<File['reel']>['sound']): SoundSettings {
  const { effects, events, ...whole } = DEFAULTS.reel.sound;
  return {
    ...whole,
    ...given,
    // Every effect of the list is there.
    effects: Object.fromEntries(
      EFFECTS.map((name) => [name, { ...effects[name], ...given?.effects?.[name] }]),
    ) as SoundSettings['effects'],
    events: { ...events, ...given?.events },
  };
}

/** The settings of a run: the defaults, over them the file, over that the variables. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env, file?: string): Config {
  const parsed = variables.safeParse(env);
  if (!parsed.success) throw new Error(`Bad settings:\n${z.prettifyError(parsed.error)}`);
  const s = parsed.data;
  const given = readSettings(file ?? s.CUTROOM_SETTINGS);
  // Under its own name, even where every step has another model.
  if (s.CUTROOM_LLM_MODEL === undefined && given.all?.model !== undefined) {
    resolveLlm(given.all.model, 'all.model');
  }
  const steps = stepsOf(given, s);
  const notes = check(steps, s);
  const reel: ReelSettings = {
    ...DEFAULTS.reel,
    ...given.reel,
    fixes: { ...DEFAULTS.reel.fixes, ...given.reel?.fixes },
    story: { ...DEFAULTS.reel.story, ...given.reel?.story },
    sound: soundOf(given.reel?.sound),
    pieces: {
      ...DEFAULTS.reel.pieces,
      ...given.reel?.pieces,
      notOffered: { ...DEFAULTS.reel.pieces.notOffered, ...given.reel?.pieces?.notOffered },
    },
    ...(s.CUTROOM_WRITER === undefined ? {} : { writer: s.CUTROOM_WRITER }),
    ...(s.CUTROOM_CONCURRENCY === undefined ? {} : { concurrency: s.CUTROOM_CONCURRENCY }),
  };
  // The one call for the whole reel is a scene's.
  const { most } = resolveLlm(steps.scene.model);
  if (reel.wholeReelMaxTokens !== null && reel.wholeReelMaxTokens > most) {
    throw new Error(
      `Bad settings: reel.wholeReelMaxTokens is ${String(reel.wholeReelMaxTokens)}, and ${steps.scene.model} writes at most ${String(most)}`,
    );
  }
  reel.wholeReelMaxTokens ??= Math.min(WHOLE_REEL_TOKENS, most);
  const { fewestScenes, mostScenes } = reel;
  if (fewestScenes !== null && mostScenes !== null && fewestScenes > mostScenes) {
    throw new Error('Bad settings: reel.fewestScenes is more than reel.mostScenes');
  }
  return {
    envFile: s.CUTROOM_ENV_FILE,
    varDir: s.CUTROOM_VAR,
    model: s.CUTROOM_LLM_MODEL ?? given.all?.model ?? DEFAULTS.all.model,
    steps,
    reel,
    notes,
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
