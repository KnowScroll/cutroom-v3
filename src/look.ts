import { z } from 'zod';
import { askJson, gaveUp } from './ask.ts';
import { camerasOf, isCamera, nearAt } from './camera.ts';
import { PHONE_WIDTH } from './audit.ts';
import { momentsOf } from './check.ts';
import { BACKDROP } from './draw.ts';
import { inChrome } from './chrome.ts';
import { DEFAULTS, type ReelSettings } from './config.ts';
import { guide } from './guide.ts';
import type { LookFinding, Run, Sight } from './job.ts';
import type { ContentBlock, Model } from './model.ts';
import { FPS, FRAME, show } from './frame.ts';
import type { Look } from './page.ts';
import type { Script, ScriptScene } from './script.ts';
import { sentenceOf } from './script-check.ts';
import { endOf, startsAnew, stateAt, statesOf, wayOf, type SceneStates } from './states.ts';
import { landsAt } from './ways.ts';

/**
 * Of the stills of a scene's hold, half the frame's size, 540 x 960: a label of 56 px is still 28 px
 * tall. Two of each scene, at about 700 input tokens each by the usual count of width x height / 750.
 */
const SCALE = 0.5;

/** In seconds after a scene's picture stands (snapshotReview.ts of 0.10.79, as all that follow). */
const AFTER_START = 0.3;
/** In seconds after a change to another picture; the last still before it is as near to it. */
const AFTER_CUT = 0.1;
/** Stills of a scene's main step, evenly spread over it. Theirs are 8; issue #51 asks for 3. */
const DURING_STEP = 3;
/** In seconds: a still nearer than this to another one is not taken. Theirs is 0.05. */
const APART = 0.1;

/** In seconds; the stills of a 30 s reel take 4. */
const LIMIT = 120;

/** Where a finding belongs that is no fault of the building; no scene has that id. */
export const SCRIPT = 'script';

const list = z.array(z.object({ scene: z.string(), problem: z.string().min(1) }));
const sights = z.array(z.object({ scene: z.string(), sees: z.string().min(1) })).min(1);

/** PNG files in base64, by the second of the reel they show. */
export type Stills = Map<string, string>;

/** A scene that looks different after the fixes, and what the writers who changed it were told. */
export interface Changed {
  scene: string;
  sent: string[];
}

/** A moment that is looked at. */
export interface Glance {
  /** The second of the reel. */
  at: string;
  /** What it is taken for; '' in a scene's hold, whose stills are the large ones. */
  why: string;
}

/**
 * The moments of a scene that are looked at, after HyperFrames' snapshotReview.ts. The other side of
 * a change of picture is the last still of the scene before. The main step is the one that goes
 * farthest, or the longest where nothing goes anywhere; the camera's are none, and a still that
 * would fall into the middle of one, where things are cut only in passing, is taken beside it.
 */
export function glancesAt(one: SceneStates, before: SceneStates | undefined, look: Look): Glance[] {
  const { scene } = one;
  const lands = scene.start + landsAt(scene, look);
  const [main] = scene.steps
    .filter((step) => step.seconds > 0 && !isCamera(step))
    .map((step) => ({ step, way: wayOf(stateAt(one, step.at), step), long: endOf(step) - step.at }))
    .toSorted((a, b) => b.way - a.way || b.long - a.long);
  const onTheWay = scene.steps
    .filter((step) => step.do === 'push' || step.do === 'pull')
    .map((step) => [scene.start + step.at, scene.start + endOf(step)]);
  const beside = (at: number, from = lands, to = scene.start + scene.duration) => {
    const sides = onTheWay.find(([begins = 0, ends = 0]) => at > begins && at < ends) ?? [];
    const [nearest = at] = sides
      .filter((one) => one > from && one <= to)
      .toSorted((a, b) => Math.abs(a - at) - Math.abs(b - at));
    return nearest;
  };
  const shares = Array.from({ length: DURING_STEP }, (_, i) => (i + 0.5) / DURING_STEP);
  const small = [
    { at: beside(lands + AFTER_START), why: 'just after it starts' },
    ...(startsAnew(one, before) || lands > scene.start
      ? [{ at: beside(lands + AFTER_CUT), why: 'right after the change to another picture' }]
      : []),
    ...(main
      ? shares.map((share) => {
          const from = scene.start + main.step.at;
          return {
            at: beside(from + share * main.long, from + 0.1 * main.long, from + 0.9 * main.long),
            why: `on the way of its main movement (${main.step.reads})`,
          };
        })
      : []),
  ];
  const all: Glance[] = momentsOf(scene, [0.6]).map((at) => ({
    at: show(beside(Number(at))),
    why: '',
  }));
  for (const { at, why } of small) {
    if (all.every((other) => Math.abs(Number(other.at) - at) > APART - 0.001)) {
      all.push({ at: show(at), why });
    }
  }
  return all.toSorted((a, b) => Number(a.at) - Number(b.at));
}

/** Of the pages in these folders, all in one Chrome and at once: the stills of each. */
export const takeStills = (
  [dir, ...beside]: [string, ...string[]],
  glances: Glance[][],
  chrome?: string,
): Promise<Stills[]> =>
  inChrome({ dir, beside, limit: LIMIT, chrome }, (open) =>
    Promise.all(
      glances.map(async (own, i) => {
        const page = await open(SCALE, undefined, i);
        const stills: Stills = new Map();
        for (const { at, why } of own) {
          // Up to the next frame, since a scene may start between two; `at` is off by 0.5 ms at most.
          await page.goTo(Math.ceil(Number(at) * FPS - 0.02) / FPS);
          const size = why === '' ? SCALE : PHONE_WIDTH / FRAME.width;
          stills.set(at, await page.picture('png', size));
        }
        return stills;
      }),
    ),
  );

/** The words of a scene, what it is to show and what it is about. */
export function aboutOf({ id, in: place, says, text, main }: ScriptScene, script: Script): string {
  const sentence =
    sentenceOf(script.explanation, says) ??
    (id === script.scenes[0]?.id ? 'It only asks the question.' : 'It has no sentence of its own.');
  return `${id}${place ? `, in "${place}"` : ''}, "${text}". ${sentence}\nIt is about: ${main.join(', ')}.`;
}

export const still = (label: string, data: string | undefined): ContentBlock[] =>
  data === undefined
    ? []
    : [
        { type: 'text', text: `${label}:` },
        { type: 'image', source: { type: 'base64', media_type: 'image/png', data } },
      ];

/** What the stills show to someone who is told nothing. It is an extra: asked once, or left out. */
async function askStranger(
  model: Model,
  run: Run,
  stills: ContentBlock[],
  limit: number,
): Promise<Sight[]> {
  try {
    const seen = await askJson({
      model,
      request: {
        step: 'look as a stranger',
        system: guide('stranger', { ...FRAME }),
        messages: [{ role: 'user', content: stills }],
        limit,
      },
      schema: sights,
      check: () => [],
      returns: 0,
      onCheck: run.addCheck,
    });
    run.setStranger(seen);
    return seen;
  } catch (e) {
    if (!gaveUp(e)) throw e;
    run.addNote(`nobody said what the stills show to a stranger: ${e.message}`);
    return [];
  }
}

/**
 * Has the model look at every scene and list what is wrong; with `again`, only at the scenes that
 * changed since, those of their hold beside their stills from before. The list is empty, with a
 * note in the log, when no answer can be read: the page has passed its check without it.
 */
export async function lookAtPage(options: {
  model: Model;
  run: Run;
  script: Script;
  look: Look;
  again?: { changed: Changed[]; before: Stills };
  reel?: Pick<ReelSettings, 'stranger' | 'strangerLimit'>;
  /** For tests only: a script that stands in for Chrome. */
  chrome?: string | undefined;
}): Promise<{ problems: LookFinding[]; stills: Stills }> {
  const { model, run, script, look, again, reel = DEFAULTS.reel, chrome } = options;
  const sentOf = (id: string) => again?.changed.find(({ scene }) => scene === id)?.sent;
  const all = statesOf(script);
  const cameras = camerasOf(all, look);
  const shown = all
    .map((one, i) => ({
      scene: one.scene,
      camera: cameras[i],
      glances: glancesAt(one, all[i - 1], look),
    }))
    .filter(({ scene: { id } }) => !again || sentOf(id));
  const glances = shown.flatMap((one) => one.glances);
  const [stills = new Map<string, string>()] = await takeStills([run.dir], [glances], chrome);

  const untold = shown.flatMap(({ scene: { id }, glances }) =>
    glances.flatMap(({ at }) => still(`${id} at ${at} s`, stills.get(at))),
  );
  const seen =
    reel.stranger && !again ? await askStranger(model, run, untold, reel.strangerLimit) : [];

  const pictures = shown.flatMap(({ scene, camera, glances }): ContentBlock[] => {
    const { id, start, names, steps } = scene;
    const sent = sentOf(id);
    const sees = seen.filter((one) => one.scene === id).map((one) => one.sees);
    const about = `${aboutOf(scene, script)}${names.length > 0 ? ` Its names: ${names.map((one) => `"${one.text}" at ${one.of}`).join(', ')}.` : ''}`;
    const lines = [
      about,
      ...sees.map((one) => `A stranger, told nothing, saw in these stills: ${one}`),
      ...(sent ? [`It was changed for:\n${sent.join('\n')}`] : []),
    ];
    let read = -1;
    return glances.flatMap(({ at, why }, i): ContentBlock[] => {
      // What is over by then: each step is told before the first still that shows all of it.
      const now = steps.filter((one) => {
        const end = start + endOf(one);
        return end > read && end <= Number(at) + 0.001;
      });
      read = Number(at) + 0.001;
      const reads = now.map((one) => `${show(start + one.at)} s: ${one.reads}`);
      const near = camera && nearAt(camera, Number(at) - start);
      const meant = near
        ? [
            `The camera has gone near to ${near} here: what the edge or the words cut off is meant, and so are the names that are gone.`,
          ]
        : [];
      const before = [...(i === 0 ? lines : []), ...reads, ...meant].join('\n');
      return [
        ...(before ? [{ type: 'text' as const, text: before }] : []),
        ...(why === '' ? still(`${id} at ${at} s, before`, again?.before.get(at)) : []),
        ...still(
          `${id} at ${at} s${again ? ', after' : ''}${why === '' ? '' : `, ${why}`}`,
          stills.get(at),
        ),
      ];
    });
  });

  const things = script.things.map((thing) => {
    const { is, moods } = thing.kind === 'object' ? thing : {};
    const states = Object.entries(moods ?? {}).map(([mood, how]) => `${mood}: ${how}`);
    return [
      `${thing.id}: ${thing.look}`,
      is && `it stands for ${is}`,
      states.length > 0 && `it changes, ${states.join('; ')}`,
    ]
      .filter(Boolean)
      .join('; ');
  });
  const places = script.places
    ? `The places:\n${script.places.map(({ id, look }) => `${id}: ${look}`).join('\n')}`
    : `The place behind it: ${script.place}`;
  const story = `What the reel explains:\n${script.explanation.map((one, i) => `${String(i + 1)}. ${one}`).join('\n')}\n\n${places}\nIts things:\n${things.join('\n')}\n\nThe scenes:`;
  // What is drawn again after the second look would lie under every scene, and nobody would see it.
  const named = script.places?.map(({ id }) => id) ?? [];
  const isBare = script.scenes.some((scene) => !named.includes(scene.in ?? ''));
  const drawn = [...(isBare ? [BACKDROP] : []), ...named, ...script.things.map(({ id }) => id)];
  const known = [...shown.map(({ scene }) => scene.id), ...(again ? [] : [...drawn, SCRIPT])];
  try {
    const problems = await askJson({
      model,
      request: {
        step: again ? 'look after the fixes' : 'look',
        system: guide(again ? 'look-again' : 'look', { ...FRAME }),
        messages: [
          {
            role: 'user',
            content: [{ type: 'text', text: story }, ...pictures],
          },
        ],
      },
      schema: list,
      check: (answer) =>
        answer.flatMap(({ scene }, i) => {
          if (!known.includes(scene)) return [`"${scene}" is not one of ${known.join(', ')}`];
          const twice = again && answer.findIndex((one) => one.scene === scene) < i;
          return twice ? [`"${scene}" is listed twice: give only its worst problem`] : [];
        }),
      onCheck: run.addCheck,
    });
    run.setLook(problems, again ? 'secondLook' : 'look');
    return { problems, stills };
  } catch (e) {
    if (!gaveUp(e)) throw e;
    run.addNote(`nobody looked at the page${again ? ' after the fixes' : ''}: ${e.message}`);
    return { problems: [], stills };
  }
}
