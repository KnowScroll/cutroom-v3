// The calls that the steps of a scene ask for, with the numbers of the script in them. As HyperFrames
// hands the builder of a frame the recipes that its frame names, and no other, a scene's writer gets
// those of its scene and types them (guide/moves.md has what is said about each).
import { lastsIn, offeredDeeds } from './acting.ts';
import { isCamera } from './camera.ts';
import { isNumber } from './count.ts';
import { FRAME, show } from './frame.ts';
import { guide } from './guide.ts';
import type { Look } from './page.ts';
import { isValues, type Tween, type Value, type Values } from './refusals.ts';
import type { Place, Step } from './script.ts';
import {
  after,
  boxOf,
  endOf,
  half,
  pointsOf,
  rangeOf,
  redrawn,
  scaleOf,
  standing,
  stateAt,
  thingsIn,
  where,
  type SceneStates,
  type State,
} from './states.ts';

export interface Call {
  method: 'to' | 'fromTo' | 'set';
  targets: string[];
  vars: Values[];
  /** The second of the reel. */
  at: number;
}

const round = (n: number) => Number(show(n, 3));

/** What fades all but some things for the time of a step, and brings them back. */
export function fadeOf({ seconds }: Step, { faded, leave }: Look['motion']): Values {
  const each = round(Math.min(leave.seconds, seconds / 3));
  const back = { opacity: 1, duration: each, delay: round(seconds - 2 * each) };
  return { keyframes: [{ opacity: faded, duration: each }, back] };
}

/** How far off some things are, as one, when they are just outside of a side, or within a thing. */
function asideOf(state: State, things: string[], where: string | undefined, within: number) {
  if (where === undefined) return undefined;
  const box = boxOf(state, things);
  if (state.things.has(where)) {
    const [[x, y], [toX, toY]] = [half(box), half(boxOf(state, [where]))];
    return { x: toX - x, y: toY - y, scale: within };
  }
  const far: Record<string, Place> = {
    ...{ left: [-box.right, 0], right: [FRAME.width - box.left, 0] },
    ...{ above: [0, -box.bottom], below: [0, FRAME.height - box.top] },
  };
  const [x, y] = far[where] ?? [];
  return x === undefined || y === undefined ? undefined : { x, y, scale: 1 };
}

/** Whether a thing has been seen in a scene by then, so that it comes back and does not come. */
const wasThere = ({ moments }: SceneStates, id: string, seconds: number) =>
  moments.some(({ at, state }) => at < seconds + 0.001 && state.seen.has(id));

/** Whether a step draws a thing as with a pen: an object, and a line that comes back, just comes in. */
const isPenned = (one: SceneStates, step: Step, id: string) =>
  step.do === 'draw' &&
  standing(stateAt(one, step.at), id).thing.kind !== 'object' &&
  !wasThere(one, id, step.at);

/** What grows faint while something is pointed out. What leaves meanwhile does only that. */
export const faintIn = (one: SceneStates, step: Step): string[] =>
  [...stateAt(one, step.at).seen].filter(
    (id) =>
      !thingsIn(step).includes(id) &&
      !one.scene.steps.some(
        (other) =>
          other.do === 'leave' &&
          other.what.includes(id) &&
          other.at < endOf(step) &&
          endOf(other) > step.at,
      ),
  );

/**
 * The calls of every step of a scene but those that the page does and what somebody `act`s. At its
 * start each thing stands as the page has put it, with no movement of its own yet: so x, y, scale
 * and rotation count from there, and each call goes on from the one before.
 */
export function callsOf(one: SceneStates, { motion }: Look): Map<Step, Call[]> {
  const { scene } = one;
  const all = new Map<Step, Call[]>();
  const left = new Map<string, { x: number; y: number; scale: number; rotation: number }>();
  const was = (id: string) => left.get(id) ?? { x: 0, y: 0, scale: 1, rotation: 0 };
  /** How far the page has carried what turned around a point on its way (`Carried` in follow.ts). */
  const carried = new Map<string, Place>();

  for (const step of scene.steps.toSorted((a, b) => a.at - b.at)) {
    if (
      step.seconds === 0 ||
      ['travel', 'become', 'act', 'light'].includes(step.do) ||
      isCamera(step)
    ) {
      continue;
    }
    const before = stateAt(one, step.at);
    const duration = step.seconds;
    const calls: Call[] = [];
    const add = (id: string, vars: Values[], at = step.at) => {
      const [target, second] = [`#${scene.id}-${id}`, round(scene.start + at)];
      const same = calls.find(
        (other) => other.at === second && JSON.stringify(other.vars) === JSON.stringify(vars),
      );
      if (same) same.targets.push(target);
      else {
        const method = vars.length > 1 ? 'fromTo' : 'to';
        calls.push({ method, targets: [target], vars, at: second });
      }
    };
    const origin = (id: string, [x, y]: Place) => {
      const [right, down] = carried.get(id) ?? [0, 0];
      return `${show(x - right)} ${show(y - down)}`;
    };
    /** From where the middle of all that moves with it is to where that goes. */
    const go = (id: string, from: Place, to: Place, times: number, turn = 0) => {
      const before = was(id);
      const { x, y, scale, rotation } = before;
      const now = {
        x: x + to[0] - from[0],
        y: y + to[1] - from[1],
        scale: scale * times,
        rotation: rotation + turn,
      };
      left.set(id, now);
      const rest = { x: 0, y: 0, scale: 1, rotation: 0 };
      const said = (['x', 'y', 'scale', 'rotation'] as const).flatMap((key) =>
        now[key] === before[key] && now[key] === rest[key] ? [] : [[key, round(now[key])] as const],
      );
      const { ease } = motion.change;
      add(id, [
        { ...Object.fromEntries<Value>(said), svgOrigin: origin(id, from), duration, ease },
      ]);
    };
    const things = thingsIn(step);
    /** As it is just outside of a side of the frame, or within another thing. */
    const away = (id: string, where: string | undefined): Values | undefined => {
      const far = asideOf(before, things, where, motion.acts.within);
      if (!far) return undefined;
      const { x, y, scale } = was(id);
      const svgOrigin = origin(id, half(boxOf(before, [id])));
      return {
        svgOrigin,
        x: round(x + far.x),
        y: round(y + far.y),
        scale: round(scale * far.scale),
      };
    };
    const goal = (to: Place | string | undefined, from: Place) =>
      typeof to === 'string' ? where(before, to) : (to ?? from);

    switch (step.do) {
      case 'appear':
      case 'draw':
        for (const [i, id] of things.entries()) {
          const at = step.at + i * (step.stagger ?? 0);
          const far = away(id, step.from);
          if (far) {
            const { x, y, scale } = was(id);
            const there = { x: round(x), y: round(y), scale: round(scale), opacity: 1 };
            const rest = { duration, ease: motion.arrive.ease, immediateRender: false };
            add(
              id,
              [
                { ...far, opacity: 1 },
                { ...there, ...rest },
              ],
              at,
            );
            continue;
          }
          if (isPenned(one, step, id)) {
            add(`${id}-shape`, [{ strokeDashoffset: 0, duration, ease: 'power2.out' }], at);
            continue;
          }
          const svgOrigin = origin(id, half(boxOf(before, [id])));
          const to = { scale: round(was(id).scale), opacity: 1 };
          const rest = { duration, ease: motion.arrive.ease };
          const vars = wasThere(one, id, step.at)
            ? // GSAP shows the start of a call at once, and until then this is still to be seen. Its
              // new middle it can only work out while the thing has a size.
              [
                { svgOrigin, scale: 0, opacity: 0 },
                { ...to, ...rest, immediateRender: false },
              ]
            : [
                { scale: 0, opacity: 0 },
                { ...to, svgOrigin, ...rest },
              ];
          add(id, vars, at);
        }
        break;
      case 'leave':
        for (const [i, id] of things.entries()) {
          const at = step.at + i * (step.stagger ?? 0);
          // One that ends on the very cut is taken for one that is never over.
          const most = round(Math.min(duration, scene.duration - at - 0.04));
          const rest = { opacity: 0, duration: most, ease: motion.leave.ease };
          add(id, [{ ...away(id, step.to), ...rest }], at);
        }
        break;
      case 'point-out':
        for (const id of faintIn(one, step)) add(id, [fadeOf(step, motion)]);
        break;
      case 'move': {
        const from = half(boxOf(before, things));
        const now = scaleOf(standing(before, things[0] ?? '').pose);
        for (const id of things) {
          if (step.to !== 'home') {
            go(id, from, goal(step.to, from), (step.scale ?? now) / now);
            continue;
          }
          const { pose } = standing(before, id);
          const home = pointsOf(after(before, step), id)[0] ?? from;
          const turned = (Math.atan2(pose[1], pose[0]) * 180) / Math.PI;
          go(id, pointsOf(before, id)[0] ?? from, home, 1 / scaleOf(pose), -turned);
        }
        break;
      }
      case 'copy': {
        const from = half(boxOf(before, things));
        const now = scaleOf(standing(before, step.what).pose);
        go(step.as, from, goal(step.to, from), (step.scale ?? now) / now);
        break;
      }
      case 'turn': {
        const around = where(before, step.around);
        const then = where(stateAt(one, endOf(step)), step.around);
        for (const id of things) {
          go(id, around, around, 1, -step.by);
          const [x, y] = carried.get(id) ?? [0, 0];
          carried.set(id, [x + then[0] - around[0], y + then[1] - around[1]]);
        }
      }
    }
    all.set(step, calls);
  }
  return all;
}

const text = (value: Value): string => {
  if (Array.isArray(value)) return `[${value.map(text).join(', ')}]`;
  if (!isValues(value)) return JSON.stringify(value);
  const said = Object.entries(value).map(([key, one]) => `${key}: ${text(one)}`);
  return `{ ${said.join(', ')} }`;
};

/** A call as a scene's js has it. */
export const written = ({ method, targets, vars, at }: Call) =>
  `tl.${method}(${[targets.length > 1 ? targets : (targets[0] ?? ''), ...vars, at].map(text).join(', ')});`;

/** All that a step can be told with: which things, and what becomes of them. */
function told(step: Step, one: SceneStates): string {
  const before = stateAt(one, step.at);
  const done = after(before, step);
  const at = (point: Place) => `(${point.map((one) => show(one, 0)).join(', ')})`;
  const what = thingsIn(step).join(', ');
  const place = (to: Place | string | undefined) =>
    Array.isArray(to) ? at(to) : to === undefined ? 'its place' : at(where(before, to));
  const size = (scale: number | undefined) =>
    scale === undefined ? '' : `, ${show(scale)} times as large as drawn`;
  switch (step.do) {
    case 'push':
      return `the camera goes nearer to ${step.to}: all but the words is seen larger, and what you draw stays in the px of the whole picture`;
    case 'pull':
      return 'the camera goes back until the whole picture is seen';
    case 'shake':
      return 'a jolt goes through the picture';
    case 'appear':
      return `${what} comes in${step.from ? `, from ${step.from}` : ''}`;
    case 'draw': {
      const penned = step.what.filter((id) => isPenned(one, step, id));
      const others = step.what.filter((id) => !penned.includes(id));
      const said = [
        penned.length > 0 && `${penned.join(', ')} is drawn`,
        others.length > 0 && `${others.join(', ')} comes in`,
      ];
      return said.filter(Boolean).join(', and ');
    }
    case 'leave':
      return `${what} goes away${step.to ? `, to ${step.to}` : ''}`;
    case 'become':
      return `${what} becomes ${step.mood}`;
    case 'light':
      return `the page gives the place another light: ${step.to}`;
    case 'act':
      return `${what} acts, and then is as before: ${step.how}`;
    case 'point-out':
      return `all but ${what} fades for a moment`;
    case 'move':
      if (step.to === 'home') return `${what} goes back to where it was drawn`;
      return `the middle of ${what} goes to ${place(step.to)}${size(step.scale)}`;
    case 'copy':
      return `${step.as}, a copy, comes out of ${what} and goes to ${place(step.to)}${size(step.scale)}`;
    case 'turn': {
      const goes = place(step.around) !== at(where(stateAt(one, endOf(step)), step.around));
      const way = `${step.by > 0 ? 'against' : 'with'} the clock around ${place(step.around)}`;
      return `${what} turns by ${show(Math.abs(step.by))}° ${way}${goes ? `, the point "${step.around}", which travels meanwhile and takes it along` : ''}`;
    }
    case 'travel': {
      const along = typeof step.to === 'number' ? ' along its circle' : '';
      const ways = step.what.map(
        (name) =>
          `the point "${name}" goes from ${at(where(before, name))} to ${at(where(done, name))}${along}`,
      );
      return `${ways.join(', ')}, and with ${ways.length > 1 ? 'them' : 'it'} ${redrawn(before, done).join(', ') || 'nothing that is seen'}`;
    }
  }
}

/** Where each thing is that is seen. */
const placesIn = (state: State) =>
  [...state.things.keys()]
    .filter((id) => state.seen.has(id))
    .map((id) => `${id} ${rangeOf(boxOf(state, [id]))}`)
    .join('; ') || 'nothing';

/** A scene from its first second to its last: each step with its time, its meaning and its calls. */
export function timelineOf(one: SceneStates, look: Look): string {
  const { scene, moments } = one;
  const { start, duration, steps, holds = [] } = scene;
  const calls = callsOf(one, look);
  const [first, last] = [moments[0], moments.at(-1)];
  if (!first || !last) return '';
  const moving = steps.filter(({ seconds }) => seconds > 0).toSorted((a, b) => a.at - b.at);
  const lines = moving.map((step, i) =>
    [
      `${String(i + 1)}. ${show(start + step.at)} to ${show(start + endOf(step))} s, ${step.do}: ${told(step, one)}.`,
      `The viewer reads: ${step.reads}`,
      ...(calls.get(step)?.map(written) ?? [
        step.do === 'act'
          ? 'How it does that is yours.'
          : 'The page does it: write no call for it.',
      ]),
    ].join('\n   '),
  );
  const held = holds.map(({ what, by, comes, goes }) => {
    const until = goes ? ` to ${show(start + goes.at)} s` : ' on';
    return `${by} holds ${what} from ${show(start + comes.at + comes.seconds)} s${until}: it goes where that hand goes, without a call, if that arm moves by act.pose or act.reach.`;
  });
  return [
    `At its start, ${show(start)} s: ${placesIn(first.state)}.`,
    ...held,
    ...lines,
    `At its end, still from ${show(start + last.at)} to ${show(start + duration)} s: ${placesIn(last.state)}.`,
  ].join('\n');
}

/** What is told about the movements of some scenes, each once. */
export function recipesFor(scenes: SceneStates[], look: Look): string {
  const wanted = new Set<string>();
  for (const one of scenes) {
    for (const step of one.scene.steps.filter(({ seconds }) => seconds > 0)) {
      if (step.do !== 'draw') wanted.add(step.do);
      else for (const id of step.what) wanted.add(isPenned(one, step, id) ? 'draw' : 'appear');
    }
  }
  const shown = scenes.flatMap(({ moments }) => [...(moments.at(-1)?.state.things.values() ?? [])]);
  if (wanted.size > 0 && shown.some(({ thing }) => thing.kind === 'object')) wanted.add('parts');
  const { pose } = look.motion.acting;
  const lasts = offeredDeeds(look).map(([deed, moves]) => `${deed} ${show(lastsIn(moves), 1)}`);
  const told = { touch: show(pose.apart + pose.seconds, 1), lasts: lasts.join(', ') };
  const sections = guide('moves', told).split(/^(?=## )/m);
  return sections
    .filter((one) => wanted.has(/^## ([\w-]+)/.exec(one)?.[1] ?? ''))
    .map((one) => one.trim())
    .join('\n\n');
}

/**
 * Calls on things of the script that are not those that were given, and given ones that are missing.
 * How a call eases is its writer's, and so is the point that something grows from.
 */
export function movesFindings(one: SceneStates, look: Look, tweens: Tween[]): string[] {
  const { id } = one.scene;
  const given = [...callsOf(one, look).values()].flat();
  const all = [...(one.moments.at(-1)?.state.things ?? [])];
  const things = all.map(([name]) => name);
  /** What a number shows is the page's alone, down to its parts. */
  const isShown = (target: string) => {
    const own = all.filter(([name]) => new RegExp(`^#${id}-${name}(?![a-z0-9])`).test(target));
    const last = own.toSorted(([a], [b]) => b.length - a.length)[0];
    return last !== undefined && isNumber(last[1].thing);
  };
  const theirs = new Set(things.flatMap((name) => [`#${id}-${name}`, `#${id}-${name}-shape`]));
  const near = (a: Value | undefined, b: Value | undefined, by: number) =>
    typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= by : a === b;
  const free = ['ease', 'overwrite', 'immediateRender'];
  const fits = (
    typed: Value | undefined,
    right: Value | undefined,
    but: string[],
    key = '',
  ): boolean => {
    if (Array.isArray(typed) && Array.isArray(right)) {
      return typed.length === right.length && right.every((one, i) => fits(typed[i], one, but));
    }
    if (!isValues(typed) || !isValues(right)) {
      return near(typed, right, /^[xy]$/.test(key) ? 1 : 0.02);
    }
    const keys = new Set([...Object.keys(right), ...Object.keys(typed)]);
    return [...keys].every((one) => but.includes(one) || fits(typed[one], right[one], but, one));
  };
  const isGiven = ({ call, vars, at }: Tween, { method, vars: wanted, at: second }: Call) => {
    const but = method === 'fromTo' ? [...free, 'svgOrigin'] : free;
    return (
      call.startsWith(`tl.${method}(`) &&
      near(at, second, 0.02) &&
      wanted.every((right, i) => fits(vars[i], right, but))
    );
  };
  const targetsOf = ({ targets }: Tween) =>
    targets.flatMap((target) => target.split(',')).map((target) => target.trim());
  const others = tweens.flatMap((tween) =>
    targetsOf(tween)
      .filter((target) => theirs.has(target) || isShown(target))
      .filter(
        (target) => !given.some((call) => call.targets.includes(target) && isGiven(tween, call)),
      )
      .map(
        (target) =>
          `${tween.call} at ${show(tween.at)} s is no call of the script on "${target}": take it out`,
      ),
  );
  const missing = given.filter(
    (call) =>
      !call.targets.every((target) =>
        tweens.some((tween) => targetsOf(tween).includes(target) && isGiven(tween, call)),
      ),
  );
  return [
    ...others,
    ...missing.map((call) => `this call of the script is missing: ${written(call)}`),
  ].map((found) => `${id}: ${found}`);
}
