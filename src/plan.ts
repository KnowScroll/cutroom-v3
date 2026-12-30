import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { askJson } from './ask.ts';
import { guide } from './guide.ts';
import type { Run } from './job.ts';
import type { Model } from './model.ts';
import type { Look } from './page.ts';

/** Every reel's size in px. */
export const FRAME = { width: 1080, height: 1920 };
/** Frames a second of the video. */
export const FPS = 30;
/** Of every svg in the page: whatever is drawn, 1 unit is 1 px of the frame. */
export const VIEW_BOX = `0 0 ${String(FRAME.width)} ${String(FRAME.height)}`;

const MAX_WORDS = 12;
/** In px. In the owner's first two reels the subject was too small. */
const MAIN_WIDTH = 620;
/** The same beside a box of its own that a scene needs. */
const MAIN_BESIDE = 400;
/** In characters: one line of the look's type for it. */
const MAX_FORMULA = 24;
/** In px, between a box of its own and what is around it. */
const GAP = 20;

/** A text without its spaces. */
export const tight = (text: string) => text.replace(/\s+/g, '');

/** The centre, in px from the frame's top left, and the size. */
const box = {
  x: z.number().min(0).max(FRAME.width),
  y: z.number().min(0).max(FRAME.height),
  width: z.number().positive(),
  height: z.number().positive(),
};

const planShape = z.object({
  title: z.string().min(1),
  /** The whole explanation in full sentences, in order; the last is the answer to the brief. */
  explanation: z.array(z.string().min(1)).min(2).max(8),
  /** The one case the reel draws: where its parts are, so that each can be told from the others. */
  example: z.string().min(1),
  /** What lies behind every scene, from the top of the frame to the bottom. */
  place: z.string().min(1),
  /** What stays from scene to scene, the main thing first. */
  stage: z.array(
    z.object({
      id: z
        .string()
        .regex(/^[a-z][a-z0-9-]*$/, 'use small letters, digits and "-", a letter first')
        .regex(/^(?!s\d|backdrop$)/, '"backdrop" and names that start like a scene id are taken'),
      what: z.string().min(1),
      ...box,
      /** The point of the frame it turns around, when a scene turns it. */
      pivot: z.object({ x: z.number(), y: z.number() }).nullish(),
      /** The ids of the scenes it is seen in. */
      scenes: z.array(z.string()).min(1),
    }),
  ),
  scenes: z
    .array(
      z
        .object({
          id: z.string(),
          /** Seconds from the start of the reel. */
          start: z.number().min(0),
          duration: z.number().positive(),
          /** The words on screen; may be empty. */
          text: z.string(),
          visual: z.string().min(1),
          motion: z.string().min(1),
          /** The number of the sentence of the explanation that it shows; 0 for none. */
          says: z.number().int().min(0).default(0),
          /** What is written beside the parts of the picture. */
          names: z
            .array(z.object({ text: z.string().min(1), beside: z.string().min(1) }))
            .default([]),
          /** What its sentence states, in symbols. The page writes it. */
          formula: z.string().nullish(),
          /** Where it draws what it builds anew, apart from the stage. */
          apart: z.object(box).nullish(),
        })
        // The page writes the formula, so it is no name as well.
        .transform((scene) => ({
          ...scene,
          names: scene.names.filter(({ text }) => tight(text) !== tight(scene.formula ?? '')),
        })),
    )
    .min(1),
});

export type Plan = z.infer<typeof planShape>;
export type Scene = Plan['scenes'][number];
export type StageThing = Plan['stage'][number];

type Box = Pick<StageThing, 'x' | 'y' | 'width' | 'height'>;
interface Sides {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
const sidesOf = ({ x, y, width, height }: Box): Sides => ({
  left: x - width / 2,
  right: x + width / 2,
  top: y - height / 2,
  bottom: y + height / 2,
});
const range = ({ left, right, top, bottom }: Sides) =>
  `x ${show(left)} to ${show(right)}, y ${show(top)} to ${show(bottom)}`;

/** Where the plan puts things, one line for each: a writer has no sum to do. */
export const edges = (things: (Box & { id?: string })[]) =>
  things.map((one) => `${one.id ? `${one.id}: ` : ''}${range(sidesOf(one))}`).join('\n');

/** Seconds are typed by a model: 3.33 + 3.33 + 3.34 is 10. */
const same = (a: number, b: number) => Math.abs(a - b) < 0.001;

function findings(plan: Plan, seconds: number): string[] {
  const found: string[] = [];
  let before = 'the reel';
  let end = 0;
  for (const [i, scene] of plan.scenes.entries()) {
    const id = `s${String(i + 1)}`;
    if (scene.id !== id) found.push(`scene ${String(i + 1)} has the id "${scene.id}", not "${id}"`);
    if (!same(scene.start, end)) {
      const verb = i === 0 ? 'starts' : 'ends';
      found.push(
        `${id} starts at ${String(scene.start)} s, but ${before} ${verb} at ${show(end)} s`,
      );
    }
    before = id;
    end = scene.start + scene.duration;
  }
  if (!same(end, seconds)) {
    found.push(`${before} ends at ${show(end)} s, but the reel is ${String(seconds)} s long`);
  }

  const scenes = new Set(plan.scenes.map((scene) => scene.id));
  const things = new Set<string>();
  for (const thing of plan.stage) {
    if (things.has(thing.id)) found.push(`two stage things have the id "${thing.id}"`);
    things.add(thing.id);
    for (const id of thing.scenes) {
      if (!scenes.has(id)) found.push(`stage thing "${thing.id}" is in "${id}", which is no scene`);
    }
  }
  return found;
}

/** Where a formula or a box of its own has no room in its scene, with the numbers that would do. */
function crowded({ stage, scenes }: Plan, { spacing }: Look): string[] {
  const { side, stageTop, stageBottom, formulaTop } = spacing;
  return scenes.flatMap(({ id, formula, apart }) => {
    // What is as wide as the frame is a part of the place.
    const things = stage
      .filter((one) => one.scenes.includes(id) && one.width < FRAME.width)
      .map((one) => ({ id: one.id, ...sidesOf(one) }));
    const end = formula ? formulaTop - GAP : stageBottom;
    /** It belongs in the lower third: that is nearer to it than the room above. */
    const isLow = ({ top, bottom }: Sides) => stageBottom - top < bottom - end;
    const lower = `start at y ${show(stageBottom)} or lower`;
    const found = things
      .filter(({ top, bottom }) => formula && bottom > formulaTop && top < stageBottom)
      .map(
        (one) =>
          `${id}: its formula has y ${show(formulaTop)} to ${show(stageBottom)}, and stage thing "${one.id}" (${range(one)}) lies under it: it has to ${isLow(one) ? lower : `end at y ${show(end)} or higher`}`,
      );
    if (!apart) return found;

    const room = { left: side, right: FRAME.width - side, top: stageTop, bottom: end };
    const own = sidesOf(apart);
    const inRoom = things.filter(({ top }) => top < room.bottom);
    const meeting = (box: Sides) =>
      inRoom.filter(
        (one) =>
          one.left < box.right &&
          one.right > box.left &&
          one.top < box.bottom &&
          one.bottom > box.top,
      );
    const under = meeting(own);
    const leaves =
      own.left < room.left ||
      own.right > room.right ||
      own.top < room.top ||
      own.bottom > room.bottom;
    if (!leaves && under.length === 0) return found;

    const high = inRoom.filter((one) => !isLow(one));
    const free = [
      { ...room, top: Math.max(room.top, ...high.map(({ bottom }) => bottom + GAP)) },
      { ...room, left: Math.max(room.left, ...high.map(({ right }) => right + GAP)) },
      { ...room, right: Math.min(room.right, ...high.map(({ left }) => left - GAP)) },
    ].find(
      ({ left, right, top, bottom }) => right - left >= apart.width && bottom - top >= apart.height,
    );
    // Where nothing is wide and high enough, a third of the room below the things.
    const height = Math.min(apart.height, Math.floor((room.bottom - room.top) / 3));
    const right = free ?? { ...room, top: room.bottom - height };
    const fits: Box = {
      x: (right.left + right.right) / 2,
      y: (right.top + right.bottom) / 2,
      width: Math.min(apart.width, room.right - room.left),
      height: free ? apart.height : height,
    };
    const large = free ? [] : high.filter(({ bottom }) => bottom > right.top - GAP);
    const low = meeting(sidesOf(fits)).filter(isLow);
    const named = (all: { id: string }[]) => all.map((one) => `"${one.id}"`).join(', ');
    return [
      ...found,
      [
        `${id}: its box "apart", ${range(own)},`,
        leaves && `leaves the room there is for it, ${range(room)}`,
        leaves && under.length > 0 && 'and',
        under.length > 0 &&
          `lies over ${under.map((one) => `"${one.id}" (${range(one)})`).join(', ')}`,
        `- right would be ${JSON.stringify(fits)}`,
        large.length > 0 &&
          `with ${named(large)} planned smaller, to end at y ${show(right.top - GAP)} or higher in every scene`,
        low.length > 0 && `with ${named(low)} lower, to ${lower}`,
      ]
        .filter(Boolean)
        .join(' '),
    ];
  });
}

/** What a viewer would miss or stumble over in a plan that can be made as it is. */
function gaps(plan: Plan, look: Look): string[] {
  const { explanation, scenes, stage } = plan;
  const { stageTop } = look.spacing;
  const found = explanation.flatMap((sentence, i) =>
    scenes.some(({ says }) => says === i + 1)
      ? []
      : [`no scene shows sentence ${String(i + 1)} of the explanation, "${sentence}"`],
  );
  if (scenes.at(-1)?.says !== explanation.length) {
    found.push('the last scene must say the last sentence of the explanation, the answer');
  }
  for (const { id, y, width, height } of stage) {
    const top = y - height / 2;
    if (width >= FRAME.width && top > 0 && top < stageTop) {
      found.push(
        `stage thing "${id}" is as wide as the frame and starts at y ${show(top)}, with a strip of something else above it: a part of the place that reaches the top starts at y 0, any other at y ${show(stageTop)} or lower`,
      );
    }
  }
  for (const { id, formula } of scenes) {
    if (formula && formula.length > MAX_FORMULA) {
      found.push(
        `${id}: its formula has ${String(formula.length)} characters, and its line holds ${String(MAX_FORMULA)}: write it shorter, in symbols`,
      );
    }
  }
  return [...found, ...crowded(plan, look)];
}

/** Seconds, or px, as a text shows them. */
export const show = (n: number) => String(Math.round(n * 1000) / 1000);

function words(seconds: number, look: Look): string {
  const between = (n: number) => Math.min(10, Math.max(2, Math.round(n)));
  return guide('plan', {
    ...FRAME,
    seconds,
    // A scene of 3 to 5 seconds, except in the longest reels: 10 scenes is the most.
    fewest: between(seconds / 5),
    most: between(seconds / 3),
    // A scene for each, and one more for the question.
    sentences: Math.min(6, Math.max(2, between(seconds / 3) - 1)),
    words: MAX_WORDS,
    formulaLetters: MAX_FORMULA,
    mainWidth: MAIN_WIDTH,
    mainBeside: MAIN_BESIDE,
    fastest: look.motion.fastest.path,
    ...look.spacing,
    right: FRAME.width - look.spacing.side,
    formulaEnd: look.spacing.formulaTop - GAP,
  });
}

/** Plans the reel in one model call and saves it as plan.json in the run folder. */
export async function makePlan(options: {
  model: Model;
  run: Run;
  brief: string;
  seconds: number;
  look: Look;
}): Promise<Plan> {
  const { model, run, brief, seconds, look } = options;
  const plan = await askJson({
    model,
    request: {
      step: 'plan',
      system: words(seconds, look),
      messages: [{ role: 'user', content: `Brief: ${brief}` }],
    },
    schema: planShape,
    check: (answer) => findings(answer, seconds),
    wish: (answer) => gaps(answer, look),
    onCheck: run.addCheck,
  });
  savePlan(run.dir, plan);
  return plan;
}

export function savePlan(dir: string, plan: Plan): void {
  writeFileSync(path.join(dir, 'plan.json'), `${JSON.stringify(plan, null, 2)}\n`);
}

/**
 * Reads the plan.json of another run, checked as an answer of the model is. `gaps` is what would
 * have gone back to the model once and is no reason to refuse the plan.
 */
export function readPlan(file: string, seconds: number, look: Look) {
  const refused = (why: string) => new Error(`${file} is no plan for this reel:\n${why}`);
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    throw refused(e instanceof Error ? e.message : String(e));
  }
  const parsed = planShape.safeParse(json);
  if (!parsed.success) throw refused(z.prettifyError(parsed.error));
  const plan = parsed.data;
  const found = findings(plan, seconds);
  if (found.length > 0) throw refused(found.join('\n'));
  return { file: path.resolve(file), plan, gaps: gaps(plan, look) };
}
