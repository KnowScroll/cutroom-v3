import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { act, name, plainActs, scriptOf, text, timed, withWholes, type Act } from './acts.ts';
import { askJson, gaveUp } from './ask.ts';
import { guide } from './guide.ts';
import type { Run } from './job.ts';
import { wordsClass, type Look } from './page.ts';
import { roomOf } from './room.ts';
import {
  makeScript,
  MOST_AT_ONCE,
  readScript,
  thingName,
  way,
  weightOf,
  worthACall,
  type Asked,
  type Script,
} from './script.ts';
import { LIGHTS, lightShape, withLights } from './light.ts';
import { nearFindings, sizeFor, wordsFindings, type Finding } from './script-check.ts';
import { namesOf, SIZES, SPOTS, startsOf, stillsOf } from './stand.ts';
import {
  BIGGEST_FROM,
  BIGGEST_TO,
  CUTS,
  FEWEST_WAYS,
  MOST_WAYS,
  paceFindings,
  planFaults,
  planFindings,
  sceneFindings,
  secondsFor,
  spentIn,
  withWays,
  type Limits,
} from './tale-check.ts';

const storyline = z.object({
  name: text,
  kind: z.enum(['figures', 'drawing']),
  shape: text,
  device: text,
  form: text,
  world: text,
  sees: text,
  feels: text,
  opens: text,
  beats: z.array(text).min(3),
  look: text,
  claim: text,
});
type Storyline = z.infer<typeof storyline>;
const facts = z.array(text).min(2).max(6);
const ideaShape = z.object({
  facts,
  ideas: z.array(text),
  storylines: z.array(storyline).min(1),
  take: z.number().int().min(1),
  because: text,
});
const mendedShape = z.object({ facts, storyline });
const logicShape = z.object({ chain: z.array(text), wrong: z.array(text) });
const claimsShape = z.object({
  claims: z.array(
    z.object({
      nr: z.number().int(),
      is: z.enum(['true', 'limited', 'unsure']),
      say: z.string().nullish(),
    }),
  ),
});
const steps = z.array(act).min(1);
const actsAnswer = z.object({ steps });
/** A line of the words, with its one stressed word between stars. */
const line = text.transform((said) => {
  const strong = /\*([^\s*]+)\*/.exec(said)?.[1];
  return { text: said.replaceAll('*', ''), ...(strong && { strong }) };
});
type Line = z.infer<typeof line>;
const wordsShape = z.object({ versions: z.array(z.array(line)).min(1) });

/** Who is seen at a moment: at a spot of the place, or held by another one. */
const standings = z.record(name, z.object({ at: name, mood: name.nullish() }));
export type Standings = z.infer<typeof standings>;
const planScene = z.object({
  in: name,
  way: way.nullish(),
  light: lightShape,
  /** The number of the fact it shows; 0 for a scene that only asks the question. */
  says: z.number().int().min(0),
  happens: text,
  main: name,
  biggest: z.boolean().nullish(),
  /** Only at a new place or after a jump in time: else all is as the scene before left it. */
  first: standings.nullish(),
  last: standings,
  /** What happens between the two; a call of its own writes it. */
  steps: steps.nullish(),
});
export type PlanScene = z.infer<typeof planScene>;
const planShape = z.object({
  title: text,
  cast: z
    .array(
      z.object({
        id: name.pipe(thingName),
        /** What it stands for, and what it may not be seen to do. */
        is: text,
        never: text,
        size: z.enum(SIZES),
        look: text,
        /** What is different in each. */
        moods: z.record(name, text).nullish(),
        times: z.number().int().min(2).max(9).nullish(),
      }),
    )
    .min(1),
  places: z.array(z.object({ id: name, look: text, spots: z.record(name, z.enum(SPOTS)) })).min(1),
  scenes: z.array(planScene).min(2),
});
/** Who is in a story, where it happens, and who stands where at both ends of every scene. */
export type Plan = z.infer<typeof planShape>;
const settledShape = planShape.transform((plan) => ({ ...plan, scenes: withLights(plan.scenes) }));

/** A story with figures, as plan.json has it: `scriptOf` gives it its places in px. */
const taleShape = z
  .object({
    ...planShape.shape,
    kind: z.literal('figures'),
    /** The facts, in full sentences; the last is the answer to the brief. */
    explanation: facts,
    scenes: z
      .array(
        planScene.extend({
          ...{ text, strong: text.nullish(), duration: z.number().positive() },
          /** With their seconds, from the start of the scene. */
          steps: z.array(act.and(z.object({ begins: z.number(), seconds: z.number() }))).min(1),
        }),
      )
      .min(2),
  })
  .transform((tale) => {
    let end = 0;
    const scenes = withLights(tale.scenes).map((scene, i) => {
      const start = end;
      end = Math.round((start + scene.duration) * 1000) / 1000;
      return { id: `s${String(i + 1)}`, start, ...scene };
    });
    return { ...tale, scenes };
  });
export type Tale = z.infer<typeof taleShape>;
export const isTale = (plan: Script | Tale): plan is Tale => 'cast' in plan;

/** What still is wrong with a story that is there, its words included. */
export function taleFindings(tale: Tale, look: Look, limits: Limits): Finding[] {
  const seconds = tale.scenes.reduce((sum, { duration }) => sum + duration, 0);
  return [
    ...planFindings(tale, { facts: tale.explanation, seconds, look, limits }),
    ...tale.scenes.flatMap((scene, i, { length }) => {
      const isLast = i === length - 1;
      return paceFindings(scene, startsOf(tale.scenes)[i] ?? {}, {
        i,
        isLast,
        look,
        cast: tale.cast,
      });
    }),
    ...nearFindings(scriptOf(tale, look), look),
    ...wordsFindings(tale.scenes, look),
  ];
}
export function limitsFor({ seconds, reel }: Pick<Asked, 'seconds' | 'reel'>): Limits {
  const { fewest, most } = sizeFor(seconds, reel);
  return { ...reel.story, fewest, most };
}

const json = (value: unknown) => JSON.stringify(value, null, 1);

/** What a check or a mend says; without an answer the story goes on, and its page says so. */
async function answered<T>(run: Run, call: Promise<T>): Promise<T | undefined> {
  try {
    return await call;
  } catch (e) {
    if (!gaveUp(e)) throw e;
    run.addNote(`the story goes on without an answer: ${e.message}`);
    return undefined;
  }
}

/** What two calls that did not write it find wrong in the logic and in the facts of a story. */
async function checkStory({ model, run, brief }: Asked, told: string[], storyline: Storyline) {
  const { name: title, sees, opens, beats, claim } = storyline;
  const claims = [...told, claim];
  const ask = (step: 'logic' | 'facts', content: string) => ({
    ...{ model, onCheck: run.addCheck },
    request: { step, system: guide(step, {}), messages: [{ role: 'user' as const, content }] },
  });
  const story = json({ facts: told, name: title, sees, opens, beats, claim });
  const numbered = claims.map((one, i) => `${String(i + 1)}. ${one}`).join('\n');
  const [logic, facts] = await Promise.all([
    answered(
      run,
      askJson({
        ...ask('logic', `Brief: ${brief}\n\n${story}`),
        ...{ schema: logicShape, check: () => [] },
      }),
    ),
    answered(
      run,
      askJson({
        ...{ ...ask('facts', numbered), schema: claimsShape },
        check: (answer) =>
          claims.flatMap((_, i) =>
            answer.claims.some(({ nr }) => nr === i + 1)
              ? []
              : [`number ${String(i + 1)} is missing`],
          ),
      }),
    ),
  ]);
  const doubted = claims.flatMap((one, i) => {
    const { is, say } = facts?.claims.find(({ nr }) => nr === i + 1) ?? { is: 'true' };
    if (is === 'true') return [];
    return [
      is === 'limited' && say
        ? `"${one}" holds only like this: "${say}"`
        : `"${one}" is not sure: leave it out, or say only what is sure of it`,
    ];
  });
  return {
    ...{ logic, claims: facts?.claims, wrong: [...(logic?.wrong ?? []), ...doubted] },
    lines: [
      logic ? `Its logic: ${logic.wrong.join(' ') || 'holds'}` : 'Its logic was not checked.',
      facts
        ? `Its facts: ${doubted.join('; ') || 'nothing doubted'}`
        : 'Its facts were not checked.',
    ],
  };
}

/** The storyline to tell, checked and mended, and how it was found, for who reads the sketch. */
async function findStory(options: Asked) {
  const { model, run, brief, seconds, reel } = options;
  const { ideas, storylines, mostCast, mostPlaces, kind } = reel.story;
  const { sentences } = sizeFor(seconds, reel);
  const tooMany = (said: string[]) =>
    said.length > sentences
      ? [
          `there are ${String(said.length)} facts, and ${String(sentences)} is the most in this time: leave out what the answer does not need`,
        ]
      : [];
  const system = guide('idea', {
    ...{ seconds, sentences, ideas, storylines, mostCast, mostPlaces },
    kinds: kind === 'figures' ? ' This time all of them are `figures`.' : '',
  });
  const ask = { role: 'user' as const, content: `Brief: ${brief}` };
  const idea = await askJson({
    ...{ model, schema: ideaShape, onCheck: run.addCheck },
    request: { step: 'idea', system, messages: [ask] },
    check: ({ facts: said, take, storylines: all }) => {
      const one = all[take - 1];
      if (!one) {
        const has = String(all.length);
        return [...tooMany(said), `"take" is ${String(take)}, and there are ${has} storylines`];
      }
      return kind && one.kind !== kind
        ? [...tooMany(said), `the storyline you take has to be of the kind "${kind}"`]
        : tooMany(said);
    },
    wish: ({ ideas: lines, storylines: all }) => [
      ...(lines.length < ideas ? [`"ideas" has ${String(lines.length)} of ${String(ideas)}`] : []),
      ...(all.length < storylines
        ? [`there are ${String(all.length)} storylines, and ${String(storylines)} are asked for`]
        : []),
    ],
    most: MOST_AT_ONCE,
  });
  const taken = idea.storylines[idea.take - 1] ?? idea.storylines[0];
  if (!taken) throw new Error('an idea has a storyline: its form says so');

  const { wrong, lines, ...checked } = await checkStory(options, idea.facts, taken);
  let told = { facts: idea.facts, storyline: taken };
  if (wrong.length > 0) {
    const mended = await answered(
      run,
      askJson({
        ...{ model, schema: mendedShape, onCheck: run.addCheck },
        check: ({ facts: said }) => tooMany(said),
        request: {
          ...{ step: 'idea mended', system },
          messages: [
            ask,
            { role: 'assistant', content: json(idea) },
            {
              role: 'user',
              content: `Someone else has checked the storyline that you took:\n${wrong.join('\n')}\n\nMend this in it and in the facts, and change nothing else. Answer with one json block: {"facts": [...], "storyline": {...}}, the storyline in the same form as before.`,
            },
          ],
        },
      }),
    );
    // Its kind is settled: the page of a mended story is the one that was taken.
    if (mended) told = { ...mended, storyline: { ...mended.storyline, kind: taken.kind } };
  }
  writeFileSync(
    path.join(run.dir, 'idea.json'),
    `${JSON.stringify({ ...idea, ...checked, told }, null, 2)}\n`,
  );
  const mended = told.storyline === taken ? 'not mended' : 'mended';
  const line = ({ name: one, device, form, claim: end }: Storyline) =>
    `"${one}": ${device}; ${form}. "${end}"`;
  return {
    ...told,
    lines: [
      `Taken: ${line(taken)}, because ${idea.because}`,
      ...idea.storylines.filter((one) => one !== taken).map((one) => `Not taken: ${line(one)}`),
      ...lines,
      ...(wrong.length > 0 ? [`What was found is ${mended}.`] : []),
    ],
  };
}

/** The steps of one scene, in a call that writes no other; without an answer, code writes them. */
async function actsFor(options: Asked, plan: Plan, i: number, facts: string[]) {
  const { model, run, seconds, look } = options;
  const limits = limitsFor(options);
  const [scene, start = {}] = [plan.scenes[i], startsOf(plan.scenes)[i]];
  if (!scene) return undefined;
  const isLast = i === plan.scenes.length - 1;
  const planOf = (one: PlanScene): Plan => ({ ...plan, scenes: plan.scenes.with(i, one) });
  const faultsOf = (steps: Act[]) => planFaults(planOf({ ...scene, steps }), facts);
  const longOf = (one: PlanScene) => secondsFor(planOf(one), { seconds, look })[i] ?? 0;
  const { lands, stays } = spentIn(scene, isLast, look);
  const free = Math.max(1, longOf(scene) - lands - stays);
  // Never fewer than it takes from the one end to the other.
  const most = Math.max(
    plainActs(scene, start).length,
    Math.min(limits.mostSteps, Math.ceil(free / look.motion.acts.act)),
  );
  const { happens, main, biggest, last, says } = scene;
  const asked = {
    cast: plan.cast.map((one) => ({ ...one, id: undefined, names: namesOf(one) })),
    place: plan.places.find(({ id }) => id === scene.in),
    ...{ before: plan.scenes[i - 1]?.happens, happens, after: plan.scenes[i + 1]?.happens },
    ...{ goesOn: !scene.first, light: scene.light },
    ...{ fact: facts[says - 1], main, biggest, most, start, last },
  };
  const found = await answered(
    run,
    askJson({
      ...{ model, schema: actsAnswer, onCheck: run.addCheck },
      request: {
        ...{ step: `acts s${String(i + 1)}`, system: guide('acts', {}) },
        messages: [{ role: 'user', content: json(asked) }],
      },
      check: ({ steps }) => faultsOf(steps),
      wish: ({ steps }) => {
        // Nobody can be placed by names that are not there.
        if (faultsOf(steps).length > 0) return [];
        const one = { ...scene, steps };
        const duration = longOf(one);
        const spent = { lands, stays };
        const paced = timed({ scene: one, start, duration, cast: plan.cast }, spent, look);
        const alone = { ...plan, scenes: [{ ...one, first: start }] };
        const [stands = []] = stillsOf(alone, look);
        const [has, may] = [String(steps.length), String(most)];
        return [
          ...(steps.length > most ? [`it has ${has} steps, and ${may} is the most`] : []),
          ...[
            ...paceFindings({ ...one, duration, steps: paced }, start, {
              i,
              isLast,
              look,
              cast: plan.cast,
            }),
            ...sceneFindings(planOf(one), i, stands, look, limits, true),
          ].map(({ exact }) => exact),
        ];
      },
      most: MOST_AT_ONCE,
    }),
  );
  return found?.steps;
}

/** Writes the script of a reel and saves it as plan.json: a story with figures, or a drawing. */
export async function makeStory(
  options: Asked,
): Promise<{ script: Script | Tale; told: string[] }> {
  const { model, run, brief, seconds, look } = options;
  const { story } = options.reel;
  if (story.kind === 'drawing') return { script: await makeScript(options), told: [] };
  const { facts, storyline, lines: told } = await findStory(options);
  if (storyline.kind === 'drawing') {
    return { script: await makeScript({ ...options, told: json({ facts, storyline }) }), told };
  }

  const limits = limitsFor(options);
  const percent = (part: number) => Math.round(100 * part);
  const asked = await askJson({
    ...{ model, schema: settledShape, onCheck: run.addCheck },
    request: {
      step: 'cast',
      system: guide('cast', {
        ...{ seconds, fewest: limits.fewest, most: limits.most, cuts: percent(CUTS) },
        ...{ mostCast: story.mostCast, mostPlaces: story.mostPlaces },
        ...{ mostMoods: look.drawing.moods, lights: LIGHTS.slice(1).join(', ') },
        ...{ mostOnGround: story.mostOnGround, ways: story.ways.join(', ') },
        fewestWays: Math.min(FEWEST_WAYS, story.ways.length),
        mostWays: Math.min(MOST_WAYS, story.ways.length),
        ...{ biggestFrom: percent(BIGGEST_FROM), biggestTo: percent(BIGGEST_TO) },
      }),
      messages: [{ role: 'user', content: `Brief: ${brief}\n\n${json({ facts, storyline })}` }],
    },
    check: (answer) => planFaults(answer, facts),
    wish: (answer) =>
      planFaults(answer, facts).length > 0
        ? []
        : worthACall(planFindings(answer, { facts, seconds, look, limits })),
    most: MOST_AT_ONCE,
    weigh: (answer) => weightOf(planFindings(answer, { facts, seconds, look, limits })),
  });
  const { plan, notes } = withWays(asked, story.ways);
  for (const note of notes) run.addNote(note);

  let { scenes } = plan;
  const starts = startsOf(scenes);
  const { words } = roomOf(look);
  const withWords = (version: Line[]) => {
    const words = version.map((one) => one.text);
    const long = secondsFor({ ...plan, scenes }, { seconds, look, words });
    return scenes.map((scene, i) => {
      const [duration, start] = [long[i] ?? 0, starts[i] ?? {}];
      const steps = timed(
        { scene, start, duration, cast: plan.cast },
        spentIn(scene, i === scenes.length - 1, look),
        look,
      );
      return { ...scene, text: '', ...version[i], duration, steps };
    });
  };
  /** What is wrong with a version, and how many of its lines are too long for the largest type. */
  const weighed = (version: Line[]) => {
    const found = wordsFindings(withWords(version), look);
    const small = version.filter((one) => !wordsClass(one.text, look).includes('headline')).length;
    return { version, found, weight: 10 * weightOf(found) + small };
  };
  const lightest = (versions: Line[][]) =>
    versions
      .filter((version) => version.length === scenes.length)
      .map(weighed)
      .toSorted((a, b) => a.weight - b.weight)[0] ?? weighed([]);
  const wording = askJson({
    ...{ model, schema: wordsShape, onCheck: run.addCheck },
    request: {
      step: 'words',
      system: guide('words', {
        versions: story.wordings,
        letters: Math.floor((words.right - words.left - 70) / (0.55 * look.type.headline.size)),
      }),
      messages: [
        {
          role: 'user',
          content: `Brief: ${brief}\n\n${json({
            facts,
            claim: storyline.claim,
            scenes: scenes.map(({ says, happens }, i) => ({ scene: i + 1, says, happens })),
          })}`,
        },
      ],
    },
    check: ({ versions: all }) =>
      all.some((version) => version.length === scenes.length)
        ? []
        : [`no version has a line for each of the ${String(scenes.length)} scenes`],
    wish: ({ versions: all }) => worthACall(lightest(all).found),
    most: MOST_AT_ONCE,
    weigh: ({ versions: all }) => lightest(all).weight,
  });
  const [{ versions }, ...acts] = await Promise.all([
    wording,
    ...scenes.map((_, i) => actsFor(options, plan, i, facts)),
  ]);
  scenes = scenes.map((scene, i) => ({ ...scene, steps: acts[i] }));
  const { tale, notes: wholes } = withWholes(
    taleShape.parse({
      ...{ kind: 'figures', ...plan, explanation: facts },
      scenes: withWords(lightest(versions).version),
    }),
    look,
  );
  for (const note of wholes) run.addNote(note);
  savePlan(run.dir, tale);
  return { script: tale, told };
}

export function savePlan(dir: string, plan: Script | Tale): void {
  writeFileSync(path.join(dir, 'plan.json'), `${JSON.stringify(plan, null, 2)}\n`);
}

/** The script that the page is made of. */
export const builtFrom = (plan: Script | Tale, look: Look): Script =>
  isTale(plan) ? scriptOf(plan, look) : plan;

/** Reads the plan.json of another run, of either kind. What cannot be used is refused. */
export function readPlan(file: string): Script | Tale {
  let written: unknown;
  try {
    written = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    // What is wrong with it is said there.
    return readScript(file);
  }
  if (!(written instanceof Object && 'cast' in written)) return readScript(file);
  const refused = (why: string) => new Error(`${file} is no script:\n${why}`);
  const parsed = taleShape.safeParse(written);
  if (!parsed.success) throw refused(z.prettifyError(parsed.error));
  const found = planFaults(parsed.data, parsed.data.explanation);
  if (found.length > 0) throw refused(found.join('\n'));
  return parsed.data;
}
