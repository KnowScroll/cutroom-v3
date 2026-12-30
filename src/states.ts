import { show } from './frame.ts';
import type { Extent, Place, PointIs, Script, ScriptScene, Step, Thing } from './script.ts';

export interface Sides {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** [a, b, e, f]: a point (x, y) as drawn stands at (ax - by + e, bx + ay + f). */
export type Pose = [number, number, number, number];
const AS_DRAWN: Pose = [1, 0, 0, 0];

export interface Standing {
  thing: Thing;
  pose: Pose;
  mood?: string | undefined;
  /** Only of a copy: the points, for each time, and the size its original had, which it keeps. */
  kept?: { points: Place[][]; size: Place };
}

/** Everything at one moment. What is not seen stands somewhere too: where it was last left. */
export interface State {
  points: Record<string, PointIs>;
  /** Back to front. */
  things: Map<string, Standing>;
  seen: Set<string>;
  /** How far the signs between two lines open, in radians, once a point of theirs has travelled. */
  openings: Record<string, number>;
}

/** A moment of a scene at which nothing moves on its own way any more: its start, or the end of steps. */
export interface Moment {
  /** Seconds from the start of the scene. */
  at: number;
  state: State;
  /** The steps that end at it. */
  steps: Step[];
}

export interface SceneStates {
  scene: ScriptScene;
  /** The start first, then one for each time at which a step ends. */
  moments: Moment[];
}

export const radians = (degrees: number) => (degrees * Math.PI) / 180;
export const put = ([a, b, e, f]: Pose, [x, y]: Place): Place => [
  a * x - b * y + e,
  b * x + a * y + f,
];
/** How large it is, 1 being as drawn. */
export const scaleOf = ([a, b]: Pose) => Math.hypot(a, b);
export const distance = ([a, b]: Place, [c, d]: Place) => Math.hypot(a - c, b - d);
export const half = ({ left, right, top, bottom }: Sides): Place => [
  (left + right) / 2,
  (top + bottom) / 2,
];

/** Of what a script names and does not have; its checks say so before anything is worked out. */
function known<T>(one: T | undefined, what: string): T {
  if (one === undefined) throw new Error(`the script has no ${what}`);
  return one;
}

export const standing = (state: State, id: string) => known(state.things.get(id), `thing "${id}"`);

/** Where a point is. */
export function where(state: State, name: string): Place {
  const is = known(state.points[name], `point "${name}"`);
  if (Array.isArray(is)) return is;
  if ('x' in is) return [where(state, is.x)[0], where(state, is.y)[1]];
  const { thing } = standing(state, is.on);
  if (thing.kind !== 'circle') throw new Error(`"${is.on}" is no circle`);
  const [x, y] = where(state, thing.points[0]);
  const [width, height] = [lengthOf(state, thing.size[0]), lengthOf(state, thing.size[1])];
  const angle = radians(is.at);
  return [x + (width / 2) * Math.cos(angle), y - (height / 2) * Math.sin(angle)];
}

/** From the one line to the other on the nearer side; above 0 it opens with the clock. */
function nearer([one, corner, other]: Place[]): number {
  if (!one || !corner || !other) return 0;
  const [ax, ay] = [one[0] - corner[0], one[1] - corner[1]];
  const [bx, by] = [other[0] - corner[0], other[1] - corner[1]];
  return Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
}

const lengthOf = (state: State, one: Extent) =>
  typeof one === 'number' ? one : distance(where(state, one[0]), where(state, one[1]));

/** The points of a thing as drawn, for each time that it is there; the first time has its own. */
function drawnOf(state: State, id: string): Place[][] {
  const { thing, kept } = standing(state, id);
  if (kept) return kept.points;
  const { times = 1, around, over = 360, by: [right, down] = [0, 0] } = thing;
  const points = thing.points.map((one) => where(state, one));
  const [x, y] = around === undefined ? [0, 0] : where(state, around);
  const each = around === undefined ? 0 : over / (Math.abs(over) < 360 ? times - 1 : times);
  return Array.from({ length: times }, (_, i) => {
    const angle = radians(-each * i);
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const way: Pose = [
      cos,
      sin,
      x - cos * x + sin * y + i * right,
      y - sin * x - cos * y + i * down,
    ];
    return points.map((one) => put(way, one));
  });
}

/** The points of a thing for each time that it is there, where it stands and as large as it is now. */
export function eachOf(state: State, id: string): Place[][] {
  const { pose } = standing(state, id);
  return drawnOf(state, id).map((points) => points.map((one) => put(pose, one)));
}

/** Its own points: those of the first. */
export const pointsOf = (state: State, id: string): Place[] => eachOf(state, id)[0] ?? [];

/** Width and height of a circle, an object or an angle as large as it is now; of others 0. */
export function sizeOf(state: State, id: string): Place {
  const { thing, pose, kept } = standing(state, id);
  if (!('size' in thing)) return [0, 0];
  const [width, height] = kept?.size ?? [
    lengthOf(state, thing.size[0]),
    lengthOf(state, thing.size[1]),
  ];
  return [width * scaleOf(pose), height * scaleOf(pose)];
}

/** The points that hold it: its own, or the corners of its box, turned with it. */
export function cornersOf(state: State, id: string, points = eachOf(state, id).flat()): Place[] {
  const { thing, pose } = standing(state, id);
  if (thing.kind === 'angle') return points.slice(1, 2);
  if (thing.kind !== 'circle' && thing.kind !== 'object') return points;
  const [width, height] = sizeOf(state, id);
  // A circle looks the same however it is turned; one that is not round is never turned.
  const turned = thing.kind === 'circle' ? 0 : Math.atan2(pose[1], pose[0]);
  const [cos, sin] = [Math.cos(turned) / 2, Math.sin(turned) / 2];
  return points.flatMap(([x, y]) =>
    [
      [-width, -height],
      [width, -height],
      [width, height],
      [-width, height],
    ].map(([a = 0, b = 0]): Place => [x + a * cos - b * sin, y + a * sin + b * cos]),
  );
}

function boxAround(all: Place[]): Sides {
  const [across, down] = [all.map(([x]) => x), all.map(([, y]) => y)];
  return {
    left: Math.min(...across),
    right: Math.max(...across),
    top: Math.min(...down),
    bottom: Math.max(...down),
  };
}

/** The box around some things. */
export const boxOf = (state: State, ids: string[]): Sides =>
  boxAround(ids.flatMap((id) => cornersOf(state, id)));

/** The box of a thing for each time that it is there. */
export const eachBox = (state: State, id: string): Sides[] =>
  eachOf(state, id).map((points) => boxAround(cornersOf(state, id, points)));

/** A box in px of the frame. */
export function rangeOf({ left, right, top, bottom }: Sides): string {
  const range = (from: number, to: number) =>
    show(from, 0) === show(to, 0) ? show(from, 0) : `${show(from, 0)} to ${show(to, 0)}`;
  return `x ${range(left, right)}, y ${range(top, bottom)}`;
}

export const thingsIn = (step: Step): string[] =>
  step.do === 'travel' || !('what' in step) ? [] : [step.what].flat();

/** When a step is over, in seconds from the start of its scene. To a thousandth: 1.1 + 0.2 is 1.3. */
export function endOf(step: Step): number {
  const later = 'stagger' in step ? (step.stagger ?? 0) * (thingsIn(step).length - 1) : 0;
  return Math.round(1000 * (step.at + step.seconds + later)) / 1000;
}

/**
 * The order in which steps work: by their ends. Of those that end together a travel is first, so that
 * a thing which rolls turns around where its middle then is.
 */
export const inOrder = (steps: Step[]): Step[] =>
  steps.toSorted(
    (a, b) =>
      endOf(a) - endOf(b) || Number(b.do === 'travel') - Number(a.do === 'travel') || a.at - b.at,
  );

/** The same thing `scale` times as large as now around a middle, and then with that middle elsewhere. */
const moved = ([a, b, e, f]: Pose, scale: number, from: Place, to: Place): Pose => [
  a * scale,
  b * scale,
  (e - from[0]) * scale + to[0],
  (f - from[1]) * scale + to[1],
];

/**
 * How everything stands after a step, or after `part` of its way. The points of what is moved,
 * turned or copied stay where they are, and so does all else that is made of them; only `travel`
 * moves a point.
 */
export function after(before: State, step: Step, part = 1): State {
  const state: State = {
    points: { ...before.points },
    things: new Map(before.things),
    seen: new Set(before.seen),
    openings: { ...before.openings },
  };
  const between = (from: number, to: number) => from + (to - from) * part;
  const pose = (id: string, change: (now: Pose) => Pose) => {
    const one = standing(state, id);
    state.things.set(id, { ...one, pose: change(one.pose) });
  };
  /** Moves some things as one, the middle of all of them to a place. */
  const move = (things: string[], to: Place | string | undefined, scale: number | undefined) => {
    const from = half(boxOf(state, things));
    const now = scaleOf(standing(state, things[0] ?? '').pose);
    const goal = typeof to === 'string' ? where(state, to) : (to ?? from);
    const middle: Place = [between(from[0], goal[0]), between(from[1], goal[1])];
    for (const id of things) {
      pose(id, (one) => moved(one, between(1, (scale ?? now) / now), from, middle));
    }
  };
  switch (step.do) {
    case 'appear':
    case 'draw':
      for (const id of step.what) state.seen.add(id);
      break;
    case 'leave':
      for (const id of step.what) state.seen.delete(id);
      break;
    case 'point-out':
    case 'act':
      break;
    case 'become':
      for (const id of part < 0.5 ? [] : step.what) {
        state.things.set(id, { ...standing(state, id), mood: step.mood });
      }
      break;
    case 'move':
      if (step.to === 'home') {
        for (const id of step.what) {
          pose(id, (now) => {
            const [a, b, e, f] = now.map((one, i) => between(one, AS_DRAWN[i] ?? 0));
            return [a ?? 1, b ?? 0, e ?? 0, f ?? 0];
          });
        }
      } else move(step.what, step.to, step.scale);
      break;
    case 'copy': {
      const { thing, pose: now } = standing(state, step.what);
      const points = drawnOf(state, step.what);
      const size = sizeOf(state, step.what).map((one) => one / scaleOf(now));
      state.things.set(step.as, {
        thing: { ...thing, id: step.as },
        pose: now,
        kept: { points, size: [size[0] ?? 0, size[1] ?? 0] },
      });
      state.openings[step.as] = state.openings[step.what] ?? nearer(points[0] ?? []);
      state.seen.add(step.as);
      move([step.as], step.to, step.scale);
      break;
    }
    case 'turn': {
      const [x, y] = where(state, step.around);
      const angle = radians(-step.by * part);
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      for (const id of step.what) {
        pose(id, ([a, b, e, f]) => [
          cos * a - sin * b,
          cos * b + sin * a,
          cos * (e - x) - sin * (f - y) + x,
          sin * (e - x) + cos * (f - y) + y,
        ]);
      }
      break;
    }
    case 'travel': {
      const { what, to } = step;
      const signs = [...state.things].filter(([, one]) => one.thing.kind === 'angle' && !one.kept);
      for (const [id] of signs) state.openings[id] ??= nearer(pointsOf(state, id));
      // A sign that opens past 180° stays on the side where it began, so it is followed on its way.
      const stretches = signs.length > 0 ? 24 : 1;
      for (let i = 1; i <= stretches; i += 1) {
        const go = (a: number, b: number) => a + ((b - a) * part * i) / stretches;
        for (const name of what) {
          const is = known(before.points[name], `point "${name}"`);
          if (typeof to === 'number') {
            if (Array.isArray(is) || 'x' in is) throw new Error(`"${name}" is on no circle`);
            state.points[name] = { ...is, at: go(is.at, to) };
          } else {
            const from = where(before, name);
            const [x, y] = Array.isArray(to) ? to : where(before, to);
            state.points[name] = [go(from[0], x), go(from[1], y)];
          }
        }
        for (const [id] of signs) {
          const [was, now] = [state.openings[id] ?? 0, nearer(pointsOf(state, id))];
          const on = now + 2 * Math.PI * Math.round((was - now) / (2 * Math.PI));
          // Where a side has shrunk to nothing and grows the other way, a new sign begins.
          state.openings[id] = Math.abs(on - was) < Math.PI / 2 ? on : now;
        }
      }
    }
  }
  return state;
}

/** The things that look another way than before though no step names them: a point took them along. */
export function redrawn(before: State, now: State): string[] {
  const form = (state: State, id: string) =>
    JSON.stringify([eachOf(state, id), boxOf(state, [id])]);
  return [...before.seen].filter((id) => form(before, id) !== form(now, id));
}

/** How far a step moves what it moves, in px: the longest way that any part of it goes. */
export function wayOf(before: State, step: Step): number {
  const done = after(before, step);
  const farthest = (from: Place[], to: Place[]) =>
    Math.max(...from.map((one, i) => distance(one, to[i] ?? one)));
  switch (step.do) {
    case 'move':
      return Math.max(
        ...step.what.map((id) => farthest(cornersOf(before, id), cornersOf(done, id))),
      );
    case 'copy':
      return farthest(cornersOf(before, step.what), cornersOf(done, step.as));
    case 'turn': {
      const middle = where(before, step.around);
      const reach = step.what.flatMap((id) =>
        standing(before, id).thing.kind === 'circle'
          ? eachOf(before, id)
              .flat()
              .map((one) => distance(one, middle) + sizeOf(before, id)[0] / 2)
          : cornersOf(before, id).map((one) => distance(one, middle)),
      );
      return Math.abs(radians(step.by)) * Math.max(...reach);
    }
    case 'travel': {
      const { to } = step;
      const ways = step.what.map((name) => {
        const is = before.points[name];
        if (typeof to !== 'number' || !is || !('on' in is)) {
          return distance(where(before, name), where(done, name));
        }
        return (Math.abs(radians(to - is.at)) * Math.max(...sizeOf(before, is.on))) / 2;
      });
      return Math.max(...ways);
    }
    default:
      return 0;
  }
}

/** How everything stands at a second of a scene: what has ended by then is done. */
export function stateAt({ moments }: SceneStates, seconds: number): State {
  const found = moments.findLast((one) => one.at < seconds + 0.001) ?? moments[0];
  if (!found) throw new Error('a scene has no start');
  return found.state;
}

/** How everything stands once these steps of a scene are over, whatever else happens in it. */
export const afterAll = (one: SceneStates, steps: Step[]): State =>
  inOrder(steps.filter((step) => endOf(step) > 0)).reduce(
    (state, step) => after(state, step),
    stateAt(one, 0),
  );

/** Whether a scene starts another picture: it begins with something that the last did not end with. */
export function startsAnew({ scene: { first } }: SceneStates, before?: SceneStates): boolean {
  if (!before || !first) return false;
  const old = stateAt(before, before.scene.duration).seen;
  return first.length === 0 || first.some((thing) => !old.has(thing));
}

/** Works out where everything stands at every moment of a script, which its writer never says. */
export function statesOf(script: Script): SceneStates[] {
  let state: State = {
    points: script.points,
    things: new Map(
      script.things.map((thing) => {
        const [mood] = Object.keys(('moods' in thing && thing.moods) || {});
        return [thing.id, { thing, pose: AS_DRAWN, mood }];
      }),
    ),
    seen: new Set(),
    openings: {},
  };
  return script.scenes.map((scene) => {
    if (scene.first) state = { ...state, seen: new Set(scene.first) };
    const { order } = scene;
    if (order) {
      const placeOf = (id: string) => order.indexOf(id);
      const things = [...state.things].toSorted(([a], [b]) => placeOf(a) - placeOf(b));
      state = { ...state, things: new Map(things) };
    }
    const moments: Moment[] = [{ at: 0, state, steps: [] }];
    for (const step of inOrder(scene.steps)) {
      state = after(state, step);
      const last = moments.at(-1);
      if (last?.at === endOf(step)) {
        last.state = state;
        last.steps.push(step);
      } else moments.push({ at: endOf(step), state, steps: [step] });
    }
    return { scene, moments };
  });
}

/** Of a path: a hundredth of a px is finer than anyone sees. */
export const px = (n: number) => show(n, 2);

/** The `d` of a line, a curve or a shape through its points. */
export function pathOf(kind: 'line' | 'curve' | 'shape', points: Place[]): string {
  const at = ([x, y]: Place) => `${px(x)} ${px(y)}`;
  const [first, ...rest] = points;
  if (!first) return '';
  if (kind !== 'curve') {
    return `M${at(first)}${rest.map((one) => `L${at(one)}`).join('')}${kind === 'shape' ? 'Z' : ''}`;
  }
  // Catmull and Rom: at each point it runs the way from the point before to the point after.
  const near = (i: number) => points[Math.max(0, Math.min(points.length - 1, i))] ?? first;
  const bend = ([x, y]: Place, [a, b]: Place, [c, d]: Place): Place => [
    x + (c - a) / 6,
    y + (d - b) / 6,
  ];
  return `M${at(first)}${rest
    .map((one, i) => {
      const from = near(i);
      return `C${at(bend(from, near(i - 1), one))} ${at(bend(one, near(i + 2), from))} ${at(one)}`;
    })
    .join('')}`;
}

/** The `d` of the sign between two lines: a corner for a right angle, else an arc. */
export function signOf(state: State, id: string): string {
  const points = pointsOf(state, id);
  const [one, corner, other] = points;
  if (!one || !corner || !other) return '';
  /** The point so far along a side; a sign never reaches past half of a short one. */
  const on = (end: Place, reach: number): Place => {
    const long = distance(corner, end);
    const part = long === 0 ? 0 : Math.min(reach / long, 0.5);
    return [corner[0] + part * (end[0] - corner[0]), corner[1] + part * (end[1] - corner[1])];
  };
  const [along, up] = sizeOf(state, id);
  const [a, b] = [on(one, along), on(other, up)];
  const open = (state.openings[id] ?? nearer(points)) % (2 * Math.PI);
  // Within one degree.
  if (Math.abs(Math.abs(open) - Math.PI / 2) < 0.02) {
    return pathOf('line', [a, [a[0] + b[0] - corner[0], a[1] + b[1] - corner[1]], b]);
  }
  const reach = Math.min(distance(corner, a), distance(corner, b));
  const [from, to] = [on(one, reach), on(other, reach)];
  const [large, clockwise] = [Math.abs(open) > Math.PI, open > 0].map(Number);
  return `M${px(from[0])} ${px(from[1])}A${px(reach)} ${px(reach)} 0 ${String(large)} ${String(clockwise)} ${px(to[0])} ${px(to[1])}`;
}

/** The `d` of a thing with all of it that is there many times; of an object its box. */
export function formOf(state: State, id: string): string {
  const { kind } = standing(state, id).thing;
  if (kind === 'angle') return signOf(state, id);
  if (kind === 'object') return pathOf('shape', cornersOf(state, id));
  const [across = 0, down = 0] = sizeOf(state, id).map((one) => one / 2);
  const half = `A${px(across)} ${px(down)} 0 0 0`;
  const all = eachOf(state, id).map((points) => {
    if (kind !== 'circle') return pathOf(kind, points);
    const [[x, y] = [0, 0]] = points;
    const [left, right] = [x - across, x + across].map((one) => `${px(one)} ${px(y)}`);
    return `M${String(right)}${half} ${String(left)}${half} ${String(right)}Z`;
  });
  return all.join('');
}
