// Whether what the script has happen can be seen on the page, and whether anything jumps. HyperFrames
// has the author write down what must appear and when (`*.motion.json`, lint-validate-inspect.md);
// here the script says it.
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import type { Raw } from './audit.ts';
import { boxesOf, originalsOf } from './follow.ts';
import { FPS } from './frame.ts';
import { callsOf } from './moves.ts';
import type { Look, SceneCode } from './page.ts';
import { LEAST_TURN, OFF_JOINT } from './picture.ts';
import { onceOf, readTweens } from './refusals.ts';
import type { Place, Script, Step, Thing } from './script.ts';
import {
  after,
  distance,
  endOf,
  pointsOf,
  redrawn,
  standing,
  startsAnew,
  stateAt,
  statesOf,
  thingsIn,
  type SceneStates,
  type State,
} from './states.ts';

/** Points asked along each shape. Few are enough: where none is on top, two pictures decide. */
const POINTS = 12;
/** In px: further than this from its thing the end of a line is loose, as HyperFrames has it. */
const LOOSE_END = 32;
/**
 * In px: what moves less at once is no jump. At its cut at 11 s a mark in run 17 goes 34 px, and the
 * owner watched that reel and called it perfect; the least that is wrong in runs 12, 13 and 16 is 76.
 */
const JUMP = 50;
/** Fewer movements than this may well share a curve. A guess: the saved reels have 13 to 81. */
const MANY_MOVES = 10;
/** Of its opacity: what changes by less at once does not pop on or off. A guess. */
const POP = 0.5;

/** A line that ends at the point which a thing stands on. */
interface Tie {
  line: string;
  /** 0 is where it starts, 1 where it ends. */
  end: 0 | 1;
  thing: string;
  /** Of an object, in the numbers of its drawing: its box is not the box of what is drawn in it. */
  middle?: Place | undefined;
}

/** What to ask the page at one second of the reel. */
export interface Ask {
  scene: string;
  time: number;
  /** Of each step the things that have to be seen, or of those that a point takes along one. */
  steps: { reads: string; groups: string[][] }[];
  ties: Tie[];
}

/** What a step shows, each thing for itself; a point on its way shows itself by what follows it. */
function shownBy(one: SceneStates, step: Step): string[][] {
  if (step.do === 'push') return [[step.to]];
  if (step.do === 'copy') return [[step.as]];
  if (step.do === 'travel') {
    const before = stateAt(one, step.at);
    return [redrawn(before, after(before, step))];
  }
  return thingsIn(step).map((id) => [id]);
}

/** The lines that end at a thing in this state of the script. */
function tiesIn(state: State): { line: Thing; end: 0 | 1; thing: Thing }[] {
  const seen = [...state.seen].map((id) => standing(state, id).thing);
  const lines = seen.filter(({ kind, times }) => (kind === 'line' || kind === 'curve') && !times);
  const things = seen.filter(
    ({ kind, times }) => (kind === 'circle' || kind === 'object') && !times,
  );
  return lines.flatMap((line) =>
    things.flatMap((thing) =>
      ([0, 1] as const).flatMap((end) => {
        const [at, middle] = [pointsOf(state, line.id).at(-end), pointsOf(state, thing.id)[0]];
        const isOne = line.points.at(-end) === thing.points[0];
        return isOne && at && middle && distance(at, middle) < 1 ? [{ line, end, thing }] : [];
      }),
    ),
  );
}

/** A scene that goes on with the picture of the one before, and what stays as it is by the script. */
interface Cut {
  scene: string;
  before: string;
  time: number;
  things: string[];
}
function cutsOf(states: SceneStates[]): Cut[] {
  return states.flatMap((one, i) => {
    const before = states[i - 1];
    if (!before || one.scene.way || startsAnew(one, before)) return [];
    const [old, now] = [stateAt(before, before.scene.duration), stateAt(one, 0)];
    const others = redrawn(old, now);
    const isSame = (id: string) =>
      now.seen.has(id) && !others.includes(id) && standing(old, id).mood === standing(now, id).mood;
    const { id: scene, start: time } = one.scene;
    return [{ scene, before: before.scene.id, time, things: [...old.seen].filter(isSame) }];
  });
}

/** All that a page is asked for. */
export interface Asked {
  asks: Ask[];
  cuts: Cut[];
  /** When each call that the script gives starts and ends: what it does is no fault of a writer. */
  given: { target: string; time: number }[];
  /** What the scenes' own code moves with any other call. */
  written: string[];
}
export function askedOf(script: Script, scenes: Map<string, SceneCode>, look: Look): Asked {
  const states = statesOf(script);
  const given = states.flatMap((one) =>
    [...callsOf(one, look).values()].flat().flatMap(({ targets, vars, at }) =>
      targets.flatMap((target) => [
        { target, time: at },
        { target, time: at + onceOf(vars.at(-1) ?? {}) },
      ]),
    ),
  );
  const written = [...scenes.values()].flatMap(({ js }) =>
    readTweens(js).tweens.flatMap(({ targets, at }) =>
      targets.filter((target) => !isGiven(given, target, at)),
    ),
  );
  return { asks: asksOf(script, states), cuts: cutsOf(states), given, written };
}
const isGiven = (given: Asked['given'], target: string | undefined, at: number) =>
  given.some((one) => one.target === target && Math.abs(one.time - at) < 0.01);

/** What of the script has to be seen, and when. */
function asksOf(script: Script, states: SceneStates[]): Ask[] {
  const [boxes, originals] = [boxesOf(script, states), originalsOf(script)];
  return states.flatMap((one) => {
    const { id: scene, start, duration, steps } = one.scene;
    const idOf = (id: string) => `#${scene}-${id}`;
    const moving = steps.filter(({ seconds }) => seconds > 0);
    // In its own frames: a scene may begin between two of them.
    const [first, last] = [Math.ceil(start * FPS - 0.001) / FPS - start, duration - 1 / FPS];
    const asks = new Map<number, Ask>();
    const askAt = (at: number) => {
      const time = Math.max(first, Math.min(at, last));
      const ask = asks.get(time) ?? { scene, time: start + time, steps: [], ties: [] };
      asks.set(time, ask);
      return ask;
    };
    for (const step of moving) {
      const at = step.do === 'leave' ? step.at : endOf(step);
      const { seen } = stateAt(one, at);
      const goes = (id: string) =>
        moving.some(
          (other) =>
            other !== step && other.do === 'leave' && other.what.includes(id) && other.at <= at,
        );
      const groups = shownBy(one, step).flatMap((group) => {
        const there = group.filter((id) => seen.has(id) && !goes(id)).map(idOf);
        return there.length > 0 ? [there] : [];
      });
      if (groups.length > 0) askAt(at).steps.push({ reads: step.reads, groups });
    }
    // On the way too: what goes together has to do so with one ease.
    const during = moving.flatMap((step) => [step.at + step.seconds / 2, endOf(step)]);
    for (const at of new Set([...during, duration])) {
      const state = stateAt(one, at);
      const underWay = moving.filter((step) => step.at < at && at < endOf(step));
      // The script itself may have the two go at different times.
      const then = tiesIn(
        underWay.reduce((now, step) => after(now, step, (at - step.at) / step.seconds), state),
      );
      askAt(at).ties = tiesIn(state)
        .filter((tie) => then.some((other) => isDeepStrictEqual(tie, other)))
        .map(({ line, end, thing: { id, kind } }) => ({
          ...{ line: `${idOf(line.id)}-shape`, end },
          ...(kind === 'circle'
            ? { thing: `${idOf(id)}-shape` }
            : { thing: `${idOf(id)} > g`, middle: boxes.get(originals.get(id) ?? id)?.middle }),
        }));
    }
    return [...asks.values()]
      .filter((ask) => ask.steps.length > 0 || ask.ties.length > 0)
      .toSorted((a, b) => a.time - b.time);
  });
}

/** A reel of which every movement speeds up and slows down alike. No writer sees more than a scene. */
export function oneCurve(scenes: Map<string, SceneCode>): Raw[] {
  const eases = [...scenes.values()].flatMap(({ js }) =>
    readTweens(js).tweens.flatMap(({ call, vars }) => {
      const how = vars.at(-1) ?? {};
      if (call.startsWith('tl.set(') || onceOf(how) === 0) return [];
      // GSAP's own default.
      return typeof how['ease'] === 'string' ? how['ease'] : 'power1.out';
    }),
  );
  const [first = ''] = eases;
  if (eases.length < MANY_MOVES || eases.some((ease) => ease !== first)) return [];
  const message = `All ${String(eases.length)} movements of the scenes have one curve: ${first}.`;
  const at = { time: 0, selector: '', containerSelector: '', text: '' };
  return [{ severity: 'warning', code: 'one_curve', ...at, message }];
}

const sightShape = z.object({
  selector: z.string(),
  /** On top somewhere, or why not; `nothing` is a drawing without a line or a fill. */
  on: z.enum(['top', 'under', 'outside', 'hidden', 'nothing']),
  cover: z.string().default(''),
  /** The writer of the scene drew that cover. */
  writers: z.boolean().default(false),
});
type Sight = z.infer<typeof sightShape>;

const WHY = {
  top: () => '',
  under: (cover: string) => `${cover} lies over it`,
  outside: () => 'it is outside of the frame',
  hidden: () => 'it is hidden then',
  nothing: () => 'it has no line and no fill that can be seen',
};

const jumpShape = z.object({
  px: z.number(),
  /** It comes or goes at once. */
  pops: z.enum(['', 'in', 'out']).default(''),
  time: z.number(),
  joint: z.string().default(''),
  /** The scene that it is in; at a cut the new one, then the one before. */
  sides: z
    .array(
      z.object({
        scene: z.string(),
        selector: z.string(),
        /** Who moves it, or what holds it, at that moment. */
        movers: z.array(
          z.object({ selector: z.string(), by: z.enum(['writer', 'figure', 'page']) }),
        ),
      }),
    )
    .min(1),
});
type Jump = z.infer<typeof jumpShape>;

function jumpSaid({ px, pops, time, joint }: Jump, scene: string, cuts: Cut[]) {
  const far = `${px.toFixed(0)} px`;
  if (joint) {
    const message = `It goes ${far} away from where it is fixed.`;
    return { message, fixHint: `The call that turns it needs svgOrigin: "${joint}".` };
  }
  const cut = cuts.find((one) => one.time === time);
  if (cut) {
    const isNew = cut.scene === scene;
    const what = { '': `jumps ${far}`, in: 'is there at once', out: 'is gone at once' }[pops];
    return {
      message: `At the cut from ${cut.before} to ${cut.scene} it ${what}, and by the script it stays as it is.`,
      fixHint: isNew ? 'Begin with it as it is drawn.' : `End with it as ${cut.scene} has it.`,
    };
  }
  if (pops === 'in') {
    const fixHint = 'Let it come: from opacity 0, or from outside of the frame.';
    return { message: 'It is there at once.', fixHint };
  }
  if (pops === 'out') {
    const fixHint = 'Let it go: to opacity 0, or out of the frame.';
    return { message: 'It is gone at once.', fixHint };
  }
  return {
    message: `It jumps ${far} at once.`,
    fixHint: 'Every call on it goes on from where it then is, a tl.to or a tl.fromTo from there.',
  };
}

/** What is wrong on the page with what was asked for. */
export async function movementIn(options: {
  asked: Asked;
  go: (time: number) => Promise<unknown>;
  /** Asks a function of src/inpage/movement.js. */
  ask: <T>(shape: z.ZodType<T>, name: string, ...given: unknown[]) => Promise<T>;
  picture: () => Promise<string>;
}): Promise<Raw[]> {
  const { asked, go, ask, picture } = options;
  const { asks, cuts, given, written } = asked;
  /** One for each thing, or for all that one cover of a writer lies over. */
  const unseen = new Map<string, Raw & { reads: Set<string> }>();
  /** The worst of each line. */
  const loose = new Map<string, Raw & { gap: number }>();
  for (const { scene, time, steps, ties } of asks) {
    await go(time);
    const raw = { severity: 'warning' as const, time, text: '', containerSelector: '' };
    const groups = steps.flatMap((step) => step.groups.map((group) => ({ ...step, group })));
    const sights = await ask(
      z.array(z.array(sightShape)),
      '__movementSeen',
      scene,
      groups.map(({ group }) => group),
      POINTS,
    );
    const isDoubtful = (all: Sight[] = []) => all.length > 0 && all.every(({ on }) => on !== 'top');
    const whole = sights.some(isDoubtful) ? await picture() : '';
    for (const [i, { reads, group }] of groups.entries()) {
      const all = sights[i] ?? [];
      const one = all.find(({ writers }) => writers) ?? all[0];
      if (!one || !isDoubtful(all)) continue;
      // Only pictures are sure: a thing may be seen through its cover, or between two of the points.
      await ask(z.unknown(), '__movementHide', group);
      const without = await picture();
      await ask(z.unknown(), '__movementHide', []);
      if (without !== whole) continue;
      const { selector, on, cover, writers } = one;
      const key = `${scene} ${on} ${writers ? cover : selector}`;
      const before = unseen.get(key);
      if (before) {
        before.lastSeen = time;
        before.reads.add(reads);
        continue;
      }
      // A drawing that shows nothing is the stage's fault. What the script itself lays over a thing,
      // or leaves outside, no writer can mend.
      const byScript = (on === 'under' && !writers) || on === 'outside';
      unseen.set(key, {
        ...{ ...raw, ...(on === 'nothing' ? {} : { scene }) },
        ...{ code: byScript ? 'step_hidden_by_script' : 'step_unseen', selector },
        ...{ firstSeen: time, reads: new Set([reads]) },
        message: `Nobody sees this: ${WHY[on](cover)}.`,
        fixHint: writers ? `You drew ${cover}: take it away from there.` : undefined,
      });
    }
    const apart = await ask(z.array(z.number().nullable()), '__movementGaps', ties);
    for (const [i, { line, thing }] of ties.entries()) {
      const gap = apart[i] ?? 0;
      if (gap <= Math.max(LOOSE_END, loose.get(line)?.gap ?? 0)) continue;
      const name = thing.replace(/-shape$| > g$/, '');
      loose.set(line, {
        ...{ ...raw, scene, gap, code: 'line_loose', selector: line, containerSelector: name },
        message: `Its end is ${gap.toFixed(0)} px away from the thing it leads to: both move together, or neither does.`,
      });
    }
  }
  const jumps = await ask(z.array(jumpShape), '__movementCuts', cuts, JUMP, POP);
  jumps.push(...(await ask(z.array(jumpShape), '__movementJoints', OFF_JOINT, LEAST_TURN)));
  /** Whether the picture changes there, of the thing `alone` or of all: a pen line has no ink yet. */
  const changes = async (nr: number, alone: boolean) => {
    const beside: string[] = [];
    for (const side of [-1, 1]) {
      await ask(z.unknown(), '__movementBeside', nr, side, alone);
      beside.push(await picture());
    }
    return beside[0] !== beside[1];
  };
  const inside = await ask(z.array(jumpShape), '__movementJumps', JUMP, POP);
  for (const [nr, one] of inside.entries()) {
    if (isGiven(given, one.sides[0]?.selector, one.time)) continue;
    if ((await changes(nr, true)) && (await changes(nr, false))) jumps.push(one);
  }
  await ask(z.unknown(), '__movementHide', []);
  // What figures do is one sequence for each part (`acting.ts`): a jump in it is a fault of ours, as
  // is one that the given calls make.
  const isOurs = (selector: string, by: string) =>
    by === 'figure' || given.some(({ target }) => target === selector);
  const isWriters = ({ movers }: Jump['sides'][number]) =>
    movers.some(
      ({ selector, by }) => by !== 'page' && (!isOurs(selector, by) || written.includes(selector)),
    );
  return [
    ...jumps.flatMap((one) => {
      const { time, joint, sides } = one;
      const writers = sides.find(isWriters);
      const kind = joint ? 'joint_loose' : 'jump';
      return (writers ? [writers] : sides.slice(0, 1)).map(({ scene, selector }) => ({
        ...{ severity: 'warning' as const, code: writers ? kind : `${kind}_by_page` },
        ...{ scene, time, selector, containerSelector: '', text: '' },
        ...jumpSaid(one, scene, cuts),
      }));
    }),
    ...[...unseen.values()].map(({ reads, fixHint, ...one }) => ({
      ...one,
      fixHint: [`The script has this then: ${[...reads].join('; ').replace(/\.$/, '')}.`, fixHint]
        .filter(Boolean)
        .join(' '),
    })),
    ...loose.values(),
  ];
}
