// Whether what the script has happen can be seen on the page. HyperFrames has the author write down
// what must appear and when (`*.motion.json`, lint-validate-inspect.md); here the script says it.
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import type { Raw } from './audit.ts';
import { boxesOf, originalsOf } from './follow.ts';
import { FPS } from './frame.ts';
import type { Place, Script, Step, Thing } from './script.ts';
import {
  after,
  distance,
  endOf,
  pointsOf,
  redrawn,
  standing,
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

/** What of the script has to be seen, and when. A deed and a new mood are not asked for yet. */
export function asksOf(script: Script): Ask[] {
  const states = statesOf(script);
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
      if (step.do === 'act' || step.do === 'become') continue;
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

/** What is wrong at the seconds that were asked for. */
export async function movementIn(options: {
  asks: Ask[];
  go: (time: number) => Promise<unknown>;
  /** Asks a function of src/inpage/movement.js. */
  ask: <T>(shape: z.ZodType<T>, name: string, ...given: unknown[]) => Promise<T>;
  picture: () => Promise<string>;
}): Promise<Raw[]> {
  const { asks, go, ask, picture } = options;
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
  return [
    ...[...unseen.values()].map(({ reads, fixHint, ...one }) => ({
      ...one,
      fixHint: [`The script has this then: ${[...reads].join('; ')}.`, fixHint]
        .filter(Boolean)
        .join(' '),
    })),
    ...loose.values(),
  ];
}
