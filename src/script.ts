import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { askJson } from './ask.ts';
import { withBack } from './camera.ts';
import type { ReelSettings } from './config.ts';
import { guide } from './guide.ts';
import type { Run } from './job.ts';
import { light } from './light.ts';
import type { Model } from './model.ts';
import type { Look } from './page.ts';
import { FRAME } from './frame.ts';
import {
  countFindings,
  numbersOf,
  picturesIn,
  pictureFaults,
  pictureFindings,
  sizeFor,
  storyFaults,
  storyFindings,
  type Finding,
} from './script-check.ts';
import { SIZES } from './stand.ts';
import { inOrder, thingsIn } from './states.ts';
import { withWays } from './ways.ts';

const name = z.string().regex(/^[a-z][\w-]*$/i, 'use letters, digits and "-", a letter first');
/** Of a thing or a copy. The page gives these ids to something of its own. */
export const thingName = name.refine(
  (id) => !/^(backdrop|words)$|-shape$/i.test(id),
  'it may not be "backdrop" or "words", or end in "-shape": give it another name',
);
/** Across and down, in px from the frame's top left. */
const place = z.tuple([z.number(), z.number()]);
const text = z.string().min(1);

const point = z.union(
  [
    place,
    /** On the rim of a circle. Degrees count against the clock from the right: 90 is up. */
    z.strictObject({ on: name, at: z.number() }),
    /** As far across as one point and as far down as another. */
    z.strictObject({ x: name, y: name }),
  ],
  {
    error:
      'a point is [x, y], { "on": "<circle>", "at": <degrees> } or { "x": "<point>", "y": "<point>" }',
  },
);

/** In px, or as long as from one point to another. */
const extent = z.union([z.number().positive(), z.tuple([name, name])], {
  error: 'each part of a size is a number or a pair of points',
});
const size = z.tuple(
  [extent, extent],
  'write "size": [width, height], each of them in px or as a pair of points',
);
/** What it says is all that a writer gets back who has left the points out. */
const several = (least: number) => {
  const right = `write "points" with the names of ${String(least)} points or more`;
  return z.array(name, right).min(least, right);
};

/**
 * One thing that is there `times` times: evenly turned `around` a point, over `over` degrees where
 * that is not the whole round, or each `by` so much further on. It is made of its first one.
 */
const many = {
  /** The most is a guess: each of them is drawn at every frame. */
  times: z.number().int().min(2).max(60).optional(),
  around: name.optional(),
  over: z.number().min(-360).max(360).optional(),
  by: place.optional(),
};
const thing = z.discriminatedUnion('kind', [
  /** A line goes straight from point to point, a curve smoothly through them. */
  z.object({
    id: thingName,
    kind: z.enum(['line', 'curve']),
    points: several(2),
    look: text,
    ...many,
  }),
  z.object({ id: thingName, kind: z.literal('shape'), points: several(3), look: text, ...many }),
  z.object({
    id: thingName,
    kind: z.enum(['circle', 'object']),
    points: z.tuple([name], 'its middle is its one point: write it as "points": ["hub"]'),
    size,
    look: text,
    ...many,
  }),
  /** The sign between two lines; its corner is the second point, `size` its reach along each line. */
  z.object({
    id: thingName,
    kind: z.literal('angle'),
    points: z.tuple(
      [name, name, name],
      'write "points" as the end of one line, the corner and the end of the other',
    ),
    size,
    look: text,
    ...many,
  }),
]);

const ids = z.union([name, z.array(name).min(1)]).transform((one) => [one].flat());
const target = z.union([place, name], { error: '"to" is [x, y] or the name of a point' });
const when = {
  /** Seconds from the start of the scene. */
  at: z.number().min(0),
  /** 0 only at 0: then it says where a thing stands before the scene is seen. */
  seconds: z.number().min(0),
  /** What the viewer sees and understands from it. */
  reads: text,
};
const step = z.discriminatedUnion('do', [
  /** With `stagger` each of them starts so many seconds after the one before it. */
  z.object({
    ...when,
    do: z.enum(['appear', 'draw', 'leave']),
    what: ids,
    stagger: z.number().positive().optional(),
  }),
  z.object({ ...when, do: z.literal('point-out'), what: ids }),
  /** `to` is where its middle goes, or "home"; `scale` is of its drawn size. */
  z.object({
    ...when,
    do: z.literal('move'),
    what: ids,
    to: target.optional(),
    scale: z.number().positive().optional(),
  }),
  z.object({
    ...when,
    do: z.literal('copy'),
    what: name,
    as: thingName,
    to: target,
    scale: z.number().positive().optional(),
  }),
  /** Degrees against the clock. */
  z.object({ ...when, do: z.literal('turn'), what: ids, around: name, by: z.number() }),
  /** Moves points, and with them all that is made of them; on a circle `to` is in degrees. */
  z.object({
    ...when,
    do: z.literal('travel'),
    what: ids,
    to: z.union([z.number(), place, name], {
      error: '"to" is degrees for a point on a circle, else [x, y] or the name of a point',
    }),
  }),
  /** The camera goes nearer to a thing and stays there; from one thing to another it goes across. */
  z.object({ ...when, do: z.literal('push'), to: name }),
  /** To the whole picture again; and a jolt, which ends as it began. */
  z.object({ ...when, do: z.enum(['pull', 'shake']) }),
]);

/** How another picture or place comes in. Without one the picture goes on. */
export const way = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('cut') }),
  /**
   * `dive` and `open` go through a thing seen at the end of the scene before, `pull-out` comes out
   * of one seen at the start of this one, `carry` keeps one in sight that is in both.
   */
  z.object({ kind: z.enum(['dive', 'pull-out', 'open', 'carry']), to: name }),
  /** The side on which the new place lies. */
  z.object({ kind: z.literal('slide'), side: z.enum(['left', 'right', 'up', 'down']) }),
]);
export type Way = z.infer<typeof way>;

const number = z.number().int().min(0);
/** The numbers of the sentences that a scene shows; none, or 0, where it only asks the question. */
export const says = z
  .union([number, z.array(number)])
  .default([])
  .transform((said) => [said].flat().filter((one) => one > 0));

const storyScene = z.object({
  says,
  /** The words on screen. */
  text,
  /** The one of them that the page stresses. */
  strong: z.string().nullish(),
  /** What its sentence states, in symbols. */
  formula: z.string().nullish(),
  duration: z.number().positive(),
});
const storyShape = z.object({
  title: text,
  /** The whole explanation in full sentences; the last is the answer to the brief. */
  explanation: z.array(text).min(2).max(8),
  scenes: z.array(storyScene).min(1),
});

const pictureScene = z.object({
  /** One of `places`; where a script has none of these, all scenes are in its one place. */
  in: name.nullish(),
  way: way.nullish(),
  /** Only where a new picture starts: what is seen there. Nothing goes back to its place by it. */
  first: z.array(name).nullish(),
  /** The one main thing; several only when they are compared. */
  main: z.array(name).min(1),
  steps: z.array(step),
  names: z.array(z.object({ text, of: name })).default([]),
});
/**
 * What a step brings in is not there before, whether `first` names it or the scene before left it.
 * Only what a step uses earlier is there from the start: it leaves and comes back.
 */
function withoutComing<T extends Pick<z.infer<typeof pictureScene>, 'first'> & { steps: Step[] }>(
  scenes: T[],
): T[] {
  let left: string[] = [];
  return scenes.map((scene) => {
    const steps = scene.steps.toSorted((a, b) => a.at - b.at);
    const brings = (step: Step) => {
      if (step.do === 'copy') return [step.as];
      return step.do === 'appear' || step.do === 'draw' ? step.what : [];
    };
    const comes = (id: string) => {
      const step = steps.find((one) => [...brings(one), ...thingsIn(one)].includes(id));
      return step !== undefined && brings(step).includes(id);
    };
    const start = scene.first ?? left;
    const first = start.filter((id) => !comes(id));
    const seen = new Set(first);
    for (const step of inOrder(scene.steps)) {
      for (const id of brings(step)) seen.add(id);
      if (step.do === 'leave') for (const id of step.what) seen.delete(id);
    }
    left = [...seen];
    return first.length < start.length ? { ...scene, first } : scene;
  });
}

const pictureShape = z.object({
  /** What lies behind every scene, from the top of the frame to the bottom. */
  place: text,
  /** Where a reel is in several places, each of them drawn. */
  places: z.array(z.object({ id: name, look: text })).nullish(),
  points: z.record(name, point),
  /** Back to front. */
  things: z.array(thing).min(1),
  scenes: z.array(pictureScene).min(1).transform(withoutComing),
});

const [brings, ...others] = step.options;
const [line, shape, solid, angle] = thing.options;
/** With what only a story with figures has, as `scriptOf` (acts.ts) makes it: no model writes this. */
const figuresStep = z.discriminatedUnion('do', [
  ...others,
  /** A side of the frame, or a thing: from there it appears, and there it leaves to. */
  brings.extend({ from: name.optional(), to: name.optional() }),
  /** Its mood is another one from then on; with 0 seconds at 0 it begins in it. */
  z.object({ ...when, do: z.literal('become'), what: ids, mood: name }),
  /** Something is done, in words, and it ends as it began. */
  z.object({ ...when, do: z.literal('act'), what: ids, how: text }),
  /** The place has another light from then on. */
  z.object({ ...when, do: z.literal('light'), to: light }),
]);
const figuresThing = z.discriminatedUnion('kind', [
  line,
  shape,
  angle,
  solid.extend({
    /** Of one of the cast: what it stands for, its size word, what is different when. */
    is: z.string().optional(),
    figure: z.enum(SIZES).optional(),
    moods: z.record(name, text).nullish(),
  }),
]);
const span = z.object({ at: z.number(), seconds: z.number() });
const figuresScene = pictureScene.extend({
  steps: z.array(figuresStep),
  /** Things back to front, where that is not their order in `things`. */
  order: z.array(name).optional(),
  /** What is seen from its beginning to its end. */
  happens: z.string().optional(),
  /** The light of its place as it begins. */
  light: light.optional(),
  /** The second at which the biggest moment of the reel comes, where it is in this scene. */
  biggest: z.number().optional(),
  /** Who has what in the hands: when it comes there and when it goes, and how long each takes. */
  holds: z.array(z.object({ what: name, by: name, comes: span, goes: span.optional() })).optional(),
});
const figuresPicture = pictureShape.extend({
  places: z.array(z.object({ id: name, look: text, ground: z.number().nullish() })).nullish(),
  things: z.array(figuresThing).min(1),
  scenes: z.array(figuresScene).min(1).transform(withoutComing),
});

const tight = (one: string) => one.replace(/\s+/g, '');

/** Ids and starts are worked out, never written: so they cannot be wrong. */
const scriptShape = z
  .object({
    ...storyShape.shape,
    ...figuresPicture.shape,
    scenes: z.array(figuresScene.extend(storyScene.shape)).min(1).transform(withoutComing),
  })
  .transform((script) => {
    let end = 0;
    const scenes = script.scenes.map((scene, i) => {
      const start = end;
      // Seconds are typed by a model: 3.33 + 3.33 + 3.34 is 10.
      end = Math.round((start + scene.duration) * 1000) / 1000;
      // The page writes the formula, so it is no name as well.
      const names = scene.names.filter(({ text }) => tight(text) !== tight(scene.formula ?? ''));
      return { id: `s${String(i + 1)}`, start, ...scene, names };
    });
    return { ...script, scenes };
  });

export type Place = z.infer<typeof place>;
export type PointIs = z.infer<typeof point>;
export type Extent = z.infer<typeof extent>;
export type Thing = z.infer<typeof figuresThing>;
export type Step = z.infer<typeof figuresStep>;
export type Story = z.infer<typeof storyShape>;
export type Picture = z.infer<typeof figuresPicture>;
export type Script = z.infer<typeof scriptShape>;
export type ScriptScene = Script['scenes'][number];

/** The story and its picture as one script. */
export const joined = (story: Story, picture: Picture): Script =>
  scriptShape.parse({
    ...story,
    ...picture,
    scenes: story.scenes.map((scene, i) => ({ ...scene, ...picture.scenes[i] })),
  });

/**
 * What goes back to a writer, that which decides most first: nothing when all of it is too little to
 * be worth a call.
 */
export const worthACall = (found: Finding[]) => {
  const rank = ({ most, small }: Finding) => (most ? 0 : small ? 2 : 1);
  const all = found.toSorted((a, b) => rank(a) - rank(b));
  return all.every(({ small }) => small) ? [] : all.map(({ exact }) => exact);
};
/** Of two answers the one with less of it is kept. */
export const weightOf = (found: Finding[]) =>
  found.reduce((sum, { small }) => sum + (small ? 0.01 : 1), 0);

/** Findings in one return: a guess. Scripts that got 21 and 28 back kept nearly all of them. */
export const MOST_AT_ONCE = 10;

/** What a script is asked for. */
export interface Asked {
  model: Model;
  run: Run;
  brief: string;
  seconds: number;
  look: Look;
  reel: ReelSettings;
}

/** Writes the script in two calls, the story and then its picture, and saves it as plan.json. */
export async function makeScript(
  options: Asked & {
    /** The facts and the storyline that were found for it. */
    told?: string;
  },
): Promise<Script> {
  const { model, run, seconds, look, reel } = options;
  const size = sizeFor(seconds, reel);
  const numbers = { ...FRAME, ...numbersOf(look), seconds, ...size };
  const found = (answer: Story) => [...countFindings(answer, size), ...storyFindings(answer, look)];
  const brief = `Brief: ${options.brief}${options.told ? `\n\nThe story to tell, its facts checked:\n${options.told}` : ''}`;
  const story = await askJson({
    model,
    request: {
      step: 'plan story',
      system: guide('story', numbers),
      messages: [{ role: 'user', content: brief }],
    },
    schema: storyShape,
    check: (answer) => storyFaults(answer, seconds),
    wish: (answer) => worthACall(found(answer)),
    most: MOST_AT_ONCE,
    weigh: (answer) => weightOf(found(answer)),
    onCheck: run.addCheck,
  });

  const scenes = story.scenes.map((scene, i) => ({ id: `s${String(i + 1)}`, ...scene }));
  const settled = (answer: Picture) => {
    const ways = withWays(joined(story, answer));
    const { script, notes } = withBack(ways.script, look);
    return { script, notes: [...ways.notes, ...notes] };
  };
  const faults = (answer: Picture) => {
    if (answer.scenes.length === scenes.length) {
      const picture = {
        ...answer,
        scenes: answer.scenes.map((one) => ({ ...one, way: undefined })),
      };
      return pictureFaults(picture, () => joined(story, picture));
    }
    return [
      `the story has ${String(scenes.length)} scenes, and the picture script has ${String(answer.scenes.length)}: give one for each, in the same order`,
    ];
  };
  const findings = (answer: Picture) => pictureFindings(settled(answer).script, look);
  const picture = await askJson({
    model,
    request: {
      step: 'picture',
      system: guide('picture', {
        ...numbers,
        newPictures: picturesIn(scenes.length),
      }),
      messages: [
        {
          role: 'user',
          content: `${brief}\n\nThe story:\n${JSON.stringify({ ...story, scenes }, null, 1)}`,
        },
      ],
    },
    schema: pictureShape,
    check: faults,
    wish: (answer) => (faults(answer).length > 0 ? [] : worthACall(findings(answer))),
    most: MOST_AT_ONCE,
    weigh: (answer) => weightOf(findings(answer)),
    onCheck: run.addCheck,
  });
  const { script, notes } = settled(picture);
  for (const note of notes) run.addNote(note);
  writeFileSync(path.join(run.dir, 'plan.json'), `${JSON.stringify(script, null, 2)}\n`);
  return script;
}

/** Reads the plan.json of another run. What cannot be built is refused. */
export function readScript(file: string): Script {
  const refused = (why: string) => new Error(`${file} is no script:\n${why}`);
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    throw refused(e instanceof Error ? e.message : String(e));
  }
  if (json instanceof Object && 'stage' in json)
    throw refused('it is a plan in the form before #36');
  const parsed = scriptShape.safeParse(json);
  if (!parsed.success) throw refused(z.prettifyError(parsed.error));
  const script = parsed.data;
  const seconds = script.scenes.reduce((sum, { duration }) => sum + duration, 0);
  const found = [...storyFaults(script, seconds), ...pictureFaults(script, () => script)];
  if (found.length > 0) throw refused(found.join('\n'));
  return script;
}
