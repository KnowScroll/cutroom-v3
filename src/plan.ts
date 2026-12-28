import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { askJson } from './ask.ts';
import type { Run } from './job.ts';
import type { Model } from './model.ts';

/** Every reel's size in px. */
export const FRAME = { width: 1080, height: 1920 };

const MAX_WORDS = 12;
/** In px. In the owner's first two reels the subject was too small. */
const MAIN_WIDTH = 620;

const planShape = z.object({
  title: z.string().min(1),
  /** What stays from scene to scene, the main thing first. */
  stage: z.array(
    z.object({
      id: z.string().regex(/^(?!s\d)[a-z][a-z0-9-]*$/, 'use small letters, digits and "-"'),
      what: z.string().min(1),
      /** The centre, in px from the frame's top left. */
      x: z.number().min(0).max(FRAME.width),
      y: z.number().min(0).max(FRAME.height),
      width: z.number().positive(),
      height: z.number().positive(),
      /** The ids of the scenes it is seen in. */
      scenes: z.array(z.string()).min(1),
    }),
  ),
  scenes: z
    .array(
      z.object({
        id: z.string(),
        /** Seconds from the start of the reel. */
        start: z.number().min(0),
        duration: z.number().positive(),
        /** The words on screen; may be empty. */
        text: z.string(),
        visual: z.string().min(1),
        motion: z.string().min(1),
      }),
    )
    .min(1),
});

export type Plan = z.infer<typeof planShape>;
export type Scene = Plan['scenes'][number];
export type StageThing = Plan['stage'][number];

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

const show = (n: number) => String(Math.round(n * 1000) / 1000);

function guide(seconds: number): string {
  const between = (n: number) => Math.min(10, Math.max(2, Math.round(n)));
  const values: Record<string, number> = {
    ...FRAME,
    seconds,
    // A scene of 3 to 5 seconds, except in the longest reels: 10 scenes is the most.
    fewest: between(seconds / 5),
    most: between(seconds / 3),
    words: MAX_WORDS,
    mainWidth: MAIN_WIDTH,
  };
  const words = readFileSync(path.join(import.meta.dirname, '../guide/plan.md'), 'utf8');
  return words.replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
    const value = values[name];
    if (value === undefined) throw new Error(`guide/plan.md asks for an unknown {{${name}}}`);
    return String(value);
  });
}

/** Plans the reel in one model call and saves it as plan.json in the run folder. */
export async function makePlan(options: {
  model: Model;
  run: Run;
  brief: string;
  seconds: number;
}): Promise<Plan> {
  const { model, run, brief, seconds } = options;
  const plan = await askJson({
    model,
    request: {
      step: 'plan',
      system: guide(seconds),
      messages: [{ role: 'user', content: `Brief: ${brief}` }],
      effort: 'medium',
    },
    schema: planShape,
    check: (answer) => findings(answer, seconds),
    onCheck: run.addCheck,
  });
  writeFileSync(path.join(run.dir, 'plan.json'), `${JSON.stringify(plan, null, 2)}\n`);
  return plan;
}
