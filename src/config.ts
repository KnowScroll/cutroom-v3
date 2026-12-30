import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { z } from 'zod';
import { FRAME } from './frame.ts';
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
  'choose',
  'scene',
  'fix',
  'look',
] as const;
export type Step = (typeof STEPS)[number];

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
  /** Ideas of a line each, and the storylines made of them. */
  ideas: number;
  storylines: number;
  /** Versions of the words on screen, of which code takes one. */
  wordings: number;
  /** Each of the cast and each place is drawn in calls of its own. */
  mostCast: number;
  mostPlaces: number;
  mostOnGround: number;
  /** Steps in a scene: each has to be seen and taken in. A guess, as the others. */
  mostSteps: number;
  /** Words of a line as long as none is written: by them the plan gets its seconds. */
  wordsALine: number;
  /** In seconds: how long the biggest scene stands still at its end. Another has `sceneStill`. */
  biggestStill: number;
  /** `slide` stands in for any other, so it is always there. */
  ways: (typeof WAYS)[number][];
  /** The share of the changes of picture that may be plain cuts: HyperFrames' third (motion.md). */
  cuts: number;
  /** Kinds of change in a reel that has so many changes: HyperFrames' 3 to 5 (motion.md). */
  fewestWays: number;
  mostWays: number;
  /** Where in the reel the middle of its biggest scene lies, 1 being the end (story.md, "Beats"). */
  biggestFrom: number;
  biggestTo: number;
}

/** What the picture of a diagram is held to (#46); its writer is told the same. */
export interface DiagramSettings {
  /** Steps of a scene, as its writer is told. */
  steps: number;
  /** A guess: run 17, which the owner liked, has 3 at most; the first real scripts had up to 6. */
  mostSteps: number;
  /** In the picture, besides its words: a guess. */
  mostNames: number;
  /** How often a thing may turn back in a scene: there and back is 1, there again 2. A guess. */
  mostTurns: number;
  /**
   * Of the reel's length: a guess. Something moves in 34% of run 17 and in over half of the first
   * real scripts. HyperFrames takes a third of the motion out of a film that feels busy
   * (hf-review.md).
   */
  moving: number;
  /** Of the scenes, those that may start another picture: a guess. The first script had 5 of 8. */
  newPictures: number;
  /** Of the shorter side of the room for the picture: a guess. It was 620 of 820 px before. */
  main: number;
  /** Of the frame's width, HyperFrames' least for it (hfg-spec.md): it holds too, up to the room. */
  mainOfFrame: number;
  /**
   * Of the width of the room, the smallest of the things that are compared: a guess. 50 px could not
   * be read in run 18; 160 px in run 15 and 192 px in run 17 could.
   */
  compared: number;
  /** In px: a guess. Nobody saw the 37 px that run 18 began with; the least in run 17 was 206. */
  seenMove: number;
}

/** What of HyperFrames' ready-made pieces a scene is not offered: the page does these itself, or nobody. */
const PIECE_KINDS = ['changes', 'camera', 'words', 'backgrounds', 'overlays', 'screens'] as const;
/** Each entry is a tag of the catalogue or the name of one piece. */
export interface PieceSettings {
  /** An empty list offers that kind again. */
  notOffered: Record<(typeof PIECE_KINDS)[number], string[]>;
  /** What explains, and only happens to carry one of those tags. */
  offeredAnyway: string[];
  /** For each scene, the best matches: a guess. Each is a line that the model reads. */
  mostOffered: number;
}

export interface ReelSettings {
  seconds: number;
  /** null: worked out from the seconds. */
  fewestScenes: number | null;
  mostScenes: number | null;
  story: StorySettings;
  diagram: DiagramSettings;
  writer: Writer;
  /** Whether the model looks again at what the fixes after the first look changed. */
  secondLook: boolean;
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
 * What the checks and the look go by. A file named here is one of HyperFrames: a `.ts` of 0.10.79, a
 * text as docs/research/hyperframes-guide has it.
 */
export interface CheckSettings {
  /** In seconds: the time to read a scene's words, and more for each of them (hfg-story.md). */
  toRead: number;
  aWord: number;
  /** In seconds: how soon a scene has something to see, when it begins with nothing. A guess. */
  firstSight: number;
  /** In seconds: how long a scene stands still at its end (svg-icon-enrichment.md, v0.8.34). */
  sceneStill: number;
  /** The same for the last one of the reel (hfg-story.md). */
  lastStill: number;
  /**
   * In seconds: how long nothing may change, in a script (hf-review.md) and in its page
   * (craftAudit.ts, `dead_stretch`).
   */
  longestStill: number;
  /**
   * In seconds: what is short by no more does not send a script back. That costs minutes, and nobody
   * sees so little.
   */
  little: number;
  /** Findings in one return of a script: a guess. Scripts that got 21 and 28 back kept nearly all of them. */
  mostAtOnce: number;
  /** In seconds at the end of the reel, where the picture may stand still (the same place). */
  stillEnding: number;
  /**
   * In seconds from one picture to the next that it is compared with. Theirs is 0.5
   * (verifyHolds.ts); at 1 the same was found on 4 saved pages, in less time.
   */
  stillEvery: number;
  /** In seconds: how long the video may be empty, black included (blankSpan.ts). */
  longestEmpty: number;
  /**
   * In dB: frames of the video that differ by less are the same. Measured on 7 saved videos: -70
   * misses a small thing that moves (run 15), -90 takes the noise of the encoder for movement.
   */
  freezeNoise: number;
  /** Of 255: an edge in the video fainter than this is none (framePixels.ts, as the next). */
  faintestEdge: number;
  /** A frame with fewer pixels on an edge is empty. */
  fewestEdgePixels: number;
  /** Whether someone who is told nothing says first what the stills show. */
  stranger: boolean;
  /**
   * In seconds: then the look goes on without the stranger. Measured: a look took 2 to 8 s in 11
   * runs, and 172 to 285 s in 4 where the model thought: thinking in `look` needs a longer limit.
   */
  strangerLimit: number;
  /** In seconds after a scene's picture stands (snapshotReview.ts, as all that follow). */
  afterStart: number;
  /** In seconds after a change to another picture; the last still before it is as near to it. */
  afterCut: number;
  /** Stills of a scene's main step, evenly spread over it. Theirs are 8; issue #51 asks for 3. */
  duringStep: number;
  /** In seconds: a still nearer than this to another one is not taken. Theirs is 0.05. */
  stillsApart: number;
  /** In px: how wide these stills are. The two of a scene's hold are 540. */
  phoneWidth: number;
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
  checks: CheckSettings;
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
    idea: {},
    // They judge, and nothing else thinks. The limit is about 30 s of DeepSeek's thinking.
    logic: { thinking: 'low', thinkingLimit: 8000 },
    facts: { thinking: 'low', thinkingLimit: 8000 },
    cast: { returns: 2 },
    acts: {},
    words: {},
    plan: { returns: 2 },
    picture: { returns: 2 },
    // The limit is a guess, about 5,000 tokens.
    describe: { thinking: 'low', thinkingLimit: 20_000 },
    // The largest of 55 drawings that were looked at has 7 KB, about 3,000: this stops a runaway.
    draw: { tries: 2, maxTokens: 16_000 },
    choose: {},
    scene: {},
    fix: {},
    look: {},
  },
  reel: {
    seconds: 20,
    fewestScenes: null,
    mostScenes: null,
    // But for the ways, the cuts and where the biggest scene lies these are guesses.
    story: {
      kind: null,
      ideas: 5,
      storylines: 3,
      wordings: 4,
      mostCast: 6,
      mostPlaces: 3,
      mostOnGround: 3,
      mostSteps: 4,
      wordsALine: 6,
      biggestStill: 2,
      ways: ['cut', 'slide', 'dive', 'pull-out', 'open', 'carry'],
      cuts: 0.34,
      fewestWays: 3,
      mostWays: 5,
      biggestFrom: 0.6,
      biggestTo: 0.8,
    },
    diagram: {
      steps: 3,
      mostSteps: 4,
      mostNames: 3,
      mostTurns: 2,
      moving: 0.45,
      newPictures: 0.5,
      main: 0.75,
      mainOfFrame: 0.4,
      compared: 0.22,
      seenMove: 100,
    },
    writer: 'scenes',
    secondLook: true,
    fixes: { check: 2, look: 2, secondLook: 1 },
    wholeReelMaxTokens: null,
    concurrency: 4,
    // The volumes, the loudness and the gap are guesses nobody has heard yet; the hits are measured.
    sound: {
      on: true,
      loudness: -15,
      peak: -1.5,
      gap: 1.2,
      after: 1,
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
      mostOffered: 5,
    },
  },
  checks: {
    toRead: 0.5,
    aWord: 0.3,
    firstSight: 0.5,
    sceneStill: 1,
    lastStill: 2,
    longestStill: 3,
    little: 0.25,
    mostAtOnce: 10,
    stillEnding: 3,
    stillEvery: 1,
    longestEmpty: 0.5,
    freezeNoise: -80,
    faintestEdge: 24,
    fewestEdgePixels: 16,
    stranger: true,
    strangerLimit: 20,
    afterStart: 0.3,
    afterCut: 0.1,
    duringStep: 3,
    stillsApart: 0.1,
    phoneWidth: 360,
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
const time = z.number().positive();
const span = z.number().min(0);
const tags = z.array(z.string().min(1));
const scenes = z.int().min(2).max(10).nullable();
const some = z.int().min(1).max(10);
const share = z.number().min(0).max(1);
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
  peak: z.number().min(-20).max(0),
  gap: z.number().min(0),
  after: z.int().min(0),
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
      wordsALine: some,
      biggestStill: span,
      ways: z
        .array(z.enum(WAYS))
        .refine((ways) => ways.includes('slide'), 'it needs "slide"')
        .refine((ways) => new Set(ways).size === ways.length, 'it names a kind twice'),
      cuts: share,
      fewestWays: some,
      mostWays: some,
      biggestFrom: share,
      biggestTo: share,
    }),
    diagram: closed({
      steps: some,
      mostSteps: some,
      mostNames: z.int().min(0),
      // With 0 nothing could go somewhere and come back.
      mostTurns: z.int().min(1),
      // With less there is hardly time for a step.
      moving: z.number().min(0.05).max(1),
      newPictures: share,
      main: share,
      mainOfFrame: share,
      compared: share,
      seenMove: span,
    }),
    writer: z.enum(WRITERS),
    secondLook: z.boolean(),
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
      mostOffered: some,
    }),
  }),
  checks: closed({
    toRead: span,
    aWord: time,
    firstSight: span,
    sceneStill: span,
    lastStill: span,
    longestStill: time,
    little: span,
    mostAtOnce: z.int().min(1),
    stillEnding: span,
    stillEvery: time,
    longestEmpty: time,
    freezeNoise: z.number().negative(),
    faintestEdge: z.int().min(1).max(63),
    fewestEdgePixels: z.int().min(1),
    stranger: z.boolean(),
    strangerLimit: time,
    afterStart: time,
    afterCut: time,
    duringStep: z.int().min(0).max(8),
    stillsApart: span,
    phoneWidth: z.int().min(90).max(FRAME.width),
  }),
});
/** A file's settings: any of them, in the form of DEFAULTS. */
interface File {
  all?: Partial<StepSettings>;
  steps?: Partial<Record<Step, Partial<StepSettings>>>;
  reel?: Partial<Omit<ReelSettings, 'fixes' | 'story' | 'diagram' | 'sound' | 'pieces'>> & {
    fixes?: Partial<ReelSettings['fixes']>;
    story?: Partial<StorySettings>;
    diagram?: Partial<DiagramSettings>;
    pieces?: Partial<Omit<PieceSettings, 'notOffered'>> & {
      notOffered?: Partial<PieceSettings['notOffered']>;
    };
    sound?: Partial<Omit<SoundSettings, 'effects' | 'events'>> & {
      effects?: Partial<Record<Effect, Partial<SoundSettings['effects'][Effect]>>>;
      events?: Partial<SoundSettings['events']>;
    };
  };
  checks?: Partial<CheckSettings>;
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
  checks: CheckSettings;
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
  steps.look.model = env.CUTROOM_LOOK_MODEL ?? steps.look.model;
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
    let from = `steps.${step}.model`;
    if (env.CUTROOM_LLM_MODEL !== undefined) from = 'CUTROOM_LLM_MODEL';
    if (step === 'look' && env.CUTROOM_LOOK_MODEL !== undefined) from = 'CUTROOM_LOOK_MODEL';
    const llm = resolveLlm(model, from);
    if (step === 'look' && !llm.images) {
      const able = Object.keys(MODELS).filter((name) => MODELS[name]?.images);
      throw new Error(
        `the look step needs a model that reads pictures and "${model}" cannot: set CUTROOM_LOOK_MODEL or steps.look.model to one of ${able.join(', ')}`,
      );
    }
    if (tries > 1 && step !== 'draw') {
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
    diagram: { ...DEFAULTS.reel.diagram, ...given.reel?.diagram },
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
  if (reel.story.biggestFrom > reel.story.biggestTo) {
    throw new Error('Bad settings: reel.story.biggestFrom is more than reel.story.biggestTo');
  }
  if (reel.story.fewestWays > reel.story.mostWays) {
    throw new Error('Bad settings: reel.story.fewestWays is more than reel.story.mostWays');
  }
  if (reel.diagram.steps > reel.diagram.mostSteps) {
    throw new Error('Bad settings: reel.diagram.steps is more than reel.diagram.mostSteps');
  }
  const checks = { ...DEFAULTS.checks, ...given.checks };
  const { sceneStill, lastStill, longestStill } = checks;
  const stills: [string, number][] = [
    ['checks.sceneStill', sceneStill],
    ['checks.lastStill', lastStill],
    ['reel.story.biggestStill', reel.story.biggestStill],
  ];
  for (const [name, still] of stills.toSorted((a, b) => b[1] - a[1])) {
    // Half a second between the two: nobody hits one exact length.
    const least = Math.round(100 * (still + 0.5)) / 100;
    if (longestStill >= least) break;
    throw new Error(
      `Bad settings: by ${name} a picture has to stand still for ${String(still)} s at its end, and by checks.longestStill it may for ${String(longestStill)} s at most. Make checks.longestStill ${String(least)} or more, or ${name} less`,
    );
  }
  return {
    envFile: s.CUTROOM_ENV_FILE,
    varDir: s.CUTROOM_VAR,
    model: s.CUTROOM_LLM_MODEL ?? given.all?.model ?? DEFAULTS.all.model,
    steps,
    reel,
    checks,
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
