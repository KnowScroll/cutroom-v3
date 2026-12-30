/// <reference lib="dom" />
// What each scene of a script shows, and the form of all that is made of points at every frame. Where
// a point is comes from states.ts alone: the page gets the finished values and works out nothing.
import type { Look } from './page.ts';
import { FPS, show } from './frame.ts';
import type { Place, Script, Step, Thing } from './script.ts';
import {
  after,
  formOf,
  inOrder,
  pointsOf,
  px,
  sizeOf,
  standing,
  stateAt,
  statesOf,
  where,
  type Pose,
  type SceneStates,
  type State,
} from './states.ts';

export interface Shown {
  id: string;
  kind: Thing['kind'];
  /** How many there are of it: all of them are one path. */
  times: number;
  /** Whose drawing it shows: its own, or that of the thing it is a copy of. */
  drawing: string;
  /** The step that brings it; none when it is there at the start of the scene. */
  comes: Step | undefined;
  /** At its first frame, as attributes: how the whole of it stands, and its path; an object has none. */
  transform: string;
  d: string | undefined;
  /** It turns around a point that travels: a group around it goes where that point goes. */
  carried: boolean;
}

/** An attribute of an element and its value at each of some frames. */
interface Part {
  find: string;
  set: 'd' | 'transform';
  to: string[];
}

/** What changes with the points of a scene. */
export interface Follow {
  /** Frames of the reel: the last one before anything changes, then each at which something does. */
  frames: number[];
  parts: Part[];
}

/**
 * What turns around a point on its way: `by` is how far that point has carried it, and `back` the
 * same in the drawing, where the thing then stays. So its writer's call turns it around one place,
 * and however that call eases, it turns around the point.
 */
interface Carried {
  by: Place;
  back: Place;
}
const NOT_CARRIED: Carried = { by: [0, 0], back: [0, 0] };

/** The same with nothing moved or turned as one piece: so the points lie in the drawings. */
const laidOut = (state: State, carried = new Map<string, Carried>()): State => ({
  ...state,
  things: new Map(
    [...state.things].map(([id, one]) => {
      const [x, y] = (carried.get(id) ?? NOT_CARRIED).back;
      return [id, { ...one, pose: [1, 0, x, y] }];
    }),
  ),
});

const boxIn = (state: State, id: string) => {
  const [middle = [0, 0]] = pointsOf(state, id);
  return { middle, size: sizeOf(state, id) };
};
export type Box = ReturnType<typeof boxIn>;

/**
 * The box that each object is drawn in: where it is at its largest while it is seen, for its size may
 * hang on points. In all other states the page fits the drawing into the box it then has.
 */
export function boxesOf(script: Script, states: SceneStates[]): Map<string, Box> {
  const all = states.flatMap(({ moments }) => moments.map(({ state }) => state));
  return new Map(
    script.things.flatMap(({ id, kind }): [string, Box][] => {
      if (kind !== 'object') return [];
      const seen = all.filter((one) => one.seen.has(id));
      const boxes = (seen.length > 0 ? seen : all).map((one) => boxIn(laidOut(one), id));
      const [largest] = boxes.toSorted((a, b) => Math.max(...b.size) - Math.max(...a.size));
      return largest ? [[id, largest]] : [];
    }),
  );
}

/** The transform of a thing with this pose, its drawing first fitted from one box into another. */
function transformOf([a, b, e, f]: Pose, now?: Box, drawn: Box | undefined = now): string {
  const [x = 0, y = 0] = now?.middle ?? [];
  const [fromX = 0, fromY = 0] = drawn?.middle ?? [];
  const [wide, high] = [0, 1].map((i) => (now?.size[i] ?? 1) / (drawn?.size[i] || 1)) as Place;
  const [right, down] = [x - wide * fromX, y - high * fromY];
  const turned = [a * wide, b * wide, -b * high, a * high].map((one) => show(one, 5));
  const moved = [a * right - b * down + e, b * right + a * down + f].map((one) => show(one, 3));
  return `matrix(${[...turned, ...moved].join(' ')})`;
}

/**
 * Two lines that pass a right angle on their way would show its corner for a frame or two, between
 * arcs: there the arc before stays. A corner that holds for a fifth of a second is one.
 */
function noFlash(signs: string[]): void {
  const isCorner = (one = '') => one.includes('L');
  for (let i = 1; i < signs.length; i += 1) {
    const before = signs[i - 1] ?? '';
    if (!isCorner(signs[i]) || isCorner(before)) continue;
    let end = i;
    while (end < signs.length && isCorner(signs[end])) end += 1;
    if (end < signs.length && end - i < FPS / 5) signs.fill(before, i, end);
    i = end;
  }
}

/** GSAP's own sums for its eases, so that what the page works out keeps step with what GSAP does. */
export function easeOf(name: string): (part: number) => number {
  const [, kind, power, way, over] =
    /^(power([1-4])|sine|back)\.(in|out|inOut)(?:\(([\d.]+)\))?$/.exec(name) ?? [];
  if (!kind)
    throw new Error(`nothing here goes with the ease "${name}": give a power, sine or back`);
  const beyond = Number(over ?? 1.70158);
  const inwards = (part: number) => {
    if (power) return part ** (Number(power) + 1);
    if (kind === 'sine') return 1 - Math.cos((part * Math.PI) / 2);
    return part * part * ((beyond + 1) * part - beyond);
  };
  if (way === 'in') return inwards;
  if (way === 'out') return (part) => 1 - inwards(1 - part);
  if (kind === 'sine') return (part) => (1 - Math.cos(part * Math.PI)) / 2;
  return (part) => (part < 0.5 ? inwards(2 * part) / 2 : 1 - inwards(2 - 2 * part) / 2);
}

function sceneOf(
  states: SceneStates,
  drawings: Map<string, string>,
  boxes: Map<string, Box>,
  ease: (part: number) => number,
): { states: SceneStates; things: Shown[]; follow: Follow | undefined } {
  const { scene, moments } = states;
  const [first, last] = [moments[0], moments.at(-1)];
  if (!first || !last) throw new Error(`${scene.id} has no start`);
  const start = first.state;
  // In the order of `statesOf`: so a step that is over has left everything where it says.
  const steps = inOrder(scene.steps.filter((one) => !first.steps.includes(one)));
  const during = (seconds: number) => {
    const carried = new Map<string, Carried>();
    let state = start;
    for (const step of steps) {
      if (seconds <= step.at) continue;
      if (step.do === 'turn') {
        const [x, y] = where(state, step.around);
        const [fromX, fromY] = where(stateAt(states, step.at), step.around);
        const [right, down] = [x - fromX, y - fromY];
        for (const id of right || down ? step.what : []) {
          const { by, back } = carried.get(id) ?? NOT_CARRIED;
          const [a, b] = standing(state, id).pose;
          const all = a * a + b * b;
          carried.set(id, {
            by: [by[0] + right, by[1] + down],
            back: [back[0] - (a * right + b * down) / all, back[1] - (a * down - b * right) / all],
          });
        }
      }
      state = after(state, step, ease(Math.min(1, (seconds - step.at) / step.seconds)));
    }
    return { state, carried };
  };

  const comes = new Map<string, Step>();
  for (const step of scene.steps.toSorted((a, b) => a.at - b.at)) {
    const brings = step.do === 'appear' || step.do === 'draw' ? step.what : [];
    for (const id of step.do === 'copy' ? [step.as] : brings) {
      if (!start.seen.has(id) && !comes.has(id)) comes.set(id, step);
    }
  }
  const from = Math.ceil(scene.start * FPS - 0.001);
  const until = Math.ceil((scene.start + scene.duration) * FPS - 0.001);
  const times = Array.from({ length: until - from }, (_, i) =>
    during((from + i) / FPS - scene.start),
  );
  const frames = times.map(({ state, carried }) => laidOut(state, carried));

  const all = [...last.state.things].flatMap(
    ([id, { thing }]): { shown: Shown; parts: Part[] }[] => {
      const step = comes.get(id);
      if (!step && !start.seen.has(id)) return [];
      // A copy stands where its original is when it comes out of it.
      const { pose } = standing(
        step?.do === 'copy' ? after(during(step.at).state, step, 0) : start,
        id,
      );
      const before = frames.find(({ things }) => things.has(id)) ?? laidOut(last.state);
      const there = frames.map((state) => (state.things.has(id) ? state : before));
      const find = `#${scene.id}-${id}`;
      const carried = times.some((one) => one.carried.has(id));
      const by = times.map((one) => (one.carried.get(id) ?? NOT_CARRIED).by);
      const group: Part = {
        find: `g:has(> ${find})`,
        set: 'transform',
        to: by.map(([x, y]) => `translate(${px(x)} ${px(y)})`),
      };
      const own = carried ? [group] : [];
      const { kind, times: many = 1 } = thing;
      const one = { id, kind, times: many, drawing: drawings.get(id) ?? id, comes: step, carried };
      if (thing.kind === 'object') {
        const drawn = boxes.get(one.drawing);
        const to = there.map((state) => transformOf(pose, boxIn(state, id), drawn));
        const shown: Shown = { ...one, transform: to[0] ?? '', d: undefined };
        return [{ shown, parts: [...own, { find: `${find} > g`, set: 'transform', to }] }];
      }
      const to = there.map((state) => formOf(state, id));
      if (thing.kind === 'angle') noFlash(to);
      const shown: Shown = { ...one, transform: transformOf(pose), d: to[0] };
      return [{ shown, parts: [...own, { find: `${find}-shape`, set: 'd', to }] }];
    },
  );

  const moving = all
    .flatMap(({ parts }) => parts)
    .filter(({ to }) => to.some((one) => one !== to[0]));
  const changes = frames.flatMap((_, i) =>
    i > 0 && moving.some(({ to }) => to[i] !== to[i - 1]) ? [i] : [],
  );
  const kept = [(changes[0] ?? 0) - 1, ...changes];
  return {
    states,
    things: all.map(({ shown }) => shown),
    follow:
      changes.length > 0
        ? {
            frames: kept.map((i) => from + i),
            parts: moving.map((one) => ({ ...one, to: kept.map((i) => one.to[i] ?? '') })),
          }
        : undefined,
  };
}

/** How a thing stands in a state, as the transform of its drawing in this box. */
export const standsAs = (state: State, id: string, drawn: Box | undefined): string =>
  transformOf(standing(state, id).pose, boxIn(laidOut(state), id), drawn);

/** Whose drawing each copy shows. */
export function originalsOf(script: Script): Map<string, string> {
  const originals = new Map<string, string>();
  for (const step of script.scenes.flatMap(({ steps }) => steps)) {
    if (step.do === 'copy') originals.set(step.as, originals.get(step.what) ?? step.what);
  }
  return originals;
}

type Followed = ReturnType<typeof sceneOf>[];
/** It takes a tenth of a second, and a run asks for the same script again and again. */
const known = new WeakMap<Script, Followed>();

/** What every scene of a script shows, back to front, and what in it follows its points. */
export function followed(script: Script, look: Look): Followed {
  const before = known.get(script);
  if (before) return before;
  const states = statesOf(script);
  const drawings = originalsOf(script);
  const boxes = boxesOf(script, states);
  const ease = easeOf(look.motion.travel.ease);
  const all = states.map((one) => sceneOf(one, drawings, boxes, ease));
  known.set(script, all);
  return all;
}

/** What of GSAP's timeline is used here. */
interface Timeline {
  fromTo: (target: { at: number }, from: object, to: object, at: number) => unknown;
}

/**
 * Runs in the page, which gets its text: it uses nothing from outside itself. It lets everything made
 * of points follow them, by a setter as `placeNames` has one: that one goes through the timeline with
 * events off, where an `onUpdate` would not run. It gives back the elements whose form it changes.
 */
export function followPoints(tl: Timeline, scenes: Follow[], fps: number): Element[] {
  return scenes.flatMap(({ frames, parts }) => {
    const found = parts.flatMap(({ find, set, to }) => {
      const element = document.querySelector(find);
      if (!element) return [];
      // Each of many arrows is a path of its own in one group.
      if (set === 'transform' || element.children.length === 0) return [{ element, set, to }];
      const each = to.map((d) => d.split(/(?=M)/));
      return [...element.children].map((one, i) => ({
        ...{ element: one, set },
        to: each.map((all) => all[i] ?? ''),
      }));
    });
    const [from = 0, last = 0] = [frames[0], frames[frames.length - 1]];
    const follower = {
      get at() {
        return from;
      },
      set at(frame: number) {
        let i = 0;
        // A frame that is a hair early, by rounding, is that frame.
        while ((frames[i + 1] ?? Infinity) <= frame + 0.01) i += 1;
        for (const { element, set, to } of found) element.setAttribute(set, to[i] ?? '');
      },
    };
    tl.fromTo(
      follower,
      { at: from },
      { at: last, duration: (last - from) / fps, ease: 'none', immediateRender: false },
      from / fps,
    );
    return found.filter(({ set }) => set === 'd').map(({ element }) => element);
  });
}
