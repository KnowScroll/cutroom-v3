// From one picture to the next, after HyperFrames' motion.md and a film made with it. It lies in the
// first part of the new scene, and the old one is seen for that much longer as its last state left it:
// so every second that a script names stays what it is.
import { z } from 'zod';
import { FRAME, show } from './frame.ts';
import type { Look } from './page.ts';
import type { Place, Script, ScriptScene, Way } from './script.ts';
import {
  boxOf,
  half,
  pointsOf,
  put,
  scaleOf,
  sizeOf,
  standing,
  stateAt,
  statesOf,
  type Pose,
  type SceneStates,
  type State,
} from './states.ts';

const move = z.object({ seconds: z.number(), ease: z.string() });
/** Seconds after which the new picture is as good as still, and its words may come. */
const lands = z.number();
/** The old scene grows to `out.scale`, and at its fastest frame the new one comes from `in.scale`. */
const zoom = z.object({
  out: move.extend({ scale: z.number() }),
  in: move.extend({ scale: z.number() }),
  lands,
});
export const waysShape = z.object({
  /** Both go past as one strip. */
  slide: move.extend({ lands }),
  dive: zoom,
  'pull-out': zoom,
  /** The new one opens as a circle out of the thing, over the old one. */
  open: move.extend({ lands }),
  /** A slide in which the thing goes straight from its old place to its new one. */
  carry: move.extend({ lands }),
  /** Seconds in which the old words go and the new names come, where they do not slide with the scenes. */
  fade: z.number(),
  /** In px on the screen, at the frame at which a zoom changes scenes. 0: none. */
  blur: z.number(),
});

/** How a scene comes in, in seconds from its start. */
export interface Change {
  /** From then on it is seen, */
  from: number;
  /** and until then the one before. */
  until: number;
  /** From then on its picture stands. */
  lands: number;
  /** What is taken along out of the one before: a thing, and what it holds in both. */
  carried?: string[];
  calls: string[];
}

/** From which second of a scene on its picture stands. */
export function landsAt({ way }: Pick<ScriptScene, 'way'>, { motion }: Look): number {
  if (!way || way.kind === 'cut') return 0;
  return motion.ways[way.kind].lands;
}

/** From which second of a scene on nothing of its way in moves. */
export function overAt(scene: Pick<ScriptScene, 'way'>, look: Look): number {
  const kind = scene.way?.kind ?? 'cut';
  if (kind === 'cut') return 0;
  const { ways } = look.motion;
  if (kind === 'slide') return ways.slide.seconds;
  const way = ways[kind];
  const seconds = 'out' in way ? way.out.seconds + way.in.seconds : way.seconds;
  return Math.max(seconds, way.lands + ways.fade);
}

/** Why a way cannot be taken from what is seen as one scene ends to what is seen as the next starts. */
export function whyNot(way: Way, before: Set<string>, now: Set<string>): string | undefined {
  if (way.kind === 'cut' || way.kind === 'slide') return undefined;
  const { kind, to } = way;
  if (kind !== 'pull-out' && !before.has(to)) {
    return `"${to}" is not seen at the end of the scene before`;
  }
  const isNow = kind === 'pull-out' || kind === 'carry';
  return isNow && !now.has(to) ? `"${to}" is not seen at its start` : undefined;
}

/** What was used least often until now; of several the first. */
export function rarest<T>(some: T[], used: T[]): T {
  const times = (one: T) => used.filter((other) => other === one).length;
  return some.reduce((best, one) => (times(one) < times(best) ? one : best));
}
/** A slide, which can stand in for any other way: not from the side of the way before or after it. */
export function slideBetween(before: Way[], next: Way | null | undefined): Way {
  const sidesOf = (ways: (Way | null | undefined)[]) =>
    ways.flatMap((one) => (one?.kind === 'slide' ? [one.side] : []));
  const beside = sidesOf([before.at(-1), next]);
  const free = (['right', 'left', 'up', 'down'] as const).filter((side) => !beside.includes(side));
  return { kind: 'slide', side: rarest(free, sidesOf(before)) };
}

/** The scenes whose way cannot be taken, by their ids, and why. */
export function wrongWays(all: SceneStates[]): Map<string, string> {
  const found = new Map<string, string>();
  for (const [i, one] of all.entries()) {
    const { id, way, first } = one.scene;
    const before = all[i - 1];
    if (!way) continue;
    const why = !before
      ? 'nothing comes before it'
      : first
        ? whyNot(way, stateAt(before, before.scene.duration).seen, stateAt(one, 0).seen)
        : 'the picture goes on there';
    if (why) found.set(id, why);
  }
  return found;
}

/** The script with ways that can all be taken, and what was changed: that is not worth a call. */
export function withWays(script: Script): { script: Script; notes: string[] } {
  const wrong = wrongWays(statesOf(script));
  const notes: string[] = [];
  const taken: Way[] = [];
  const scenes = script.scenes.map((scene, i, all) => {
    const why = wrong.get(scene.id);
    if (!why || !scene.way) {
      if (scene.way) taken.push(scene.way);
      return scene;
    }
    const slides = i > 0 && scene.first;
    notes.push(
      `${scene.id}: its way in, "${scene.way.kind}", ${slides ? 'became a "slide"' : 'was left out'}: ${why}`,
    );
    if (!slides) return { ...scene, way: undefined };
    const way = slideBetween(taken, all.slice(i + 1).find(({ first }) => first)?.way);
    taken.push(way);
    return { ...scene, way };
  });
  return { script: { ...script, scenes }, notes };
}

/** The `data-way` of the group by which a thing is carried: with an id it would be the thing itself. */
export const wayOf = (scene: string, thing: string) => `${scene}-${thing}`;

/** What somebody has in his hands at a second of a scene. */
const heldBy = (id: string, { holds = [] }: ScriptScene, at: number): string[] =>
  holds.flatMap(({ what, by, comes, goes }) =>
    by === id && comes.at <= at && (goes?.at ?? Infinity) > at ? [what] : [],
  );

/** How a scene comes in after the one before it; nothing when that is a plain cut. */
export function changeTo(
  states: SceneStates,
  before: SceneStates | undefined,
  /** What the camera shows as the one ends and the other begins. */
  views: { old: Pose; now: Pose },
  look: Look,
): Change | undefined {
  const { id, way, start } = states.scene;
  if (!before || !way || way.kind === 'cut') return undefined;
  const old = before.scene.id;
  const { ways } = look.motion;
  /** A scene and the place behind it. */
  const whole = (scene: string) => `#${scene}, #place-${scene}`;
  const goes = (
    target: string,
    at: number,
    [from, to]: [object, object],
    { seconds: duration, ease }: z.infer<typeof move>,
  ) => {
    // Not at once: until its second everything stands as its writer has it.
    const end = { ...to, duration, ease, immediateRender: false };
    return `tl.fromTo("${target}", ${JSON.stringify(from)}, ${JSON.stringify(end)}, ${show(start + at)});`;
  };

  // By a filter: the opacity of a name is the script's, and comes and goes with its thing.
  const [clear, gone] = [{ filter: 'opacity(1)' }, { filter: 'opacity(0)' }];
  const fade = { seconds: ways.fade, ease: 'none' };
  const written = (scene: string) => `#${scene} > .words, #${scene} > .tag, #${scene} > .formula`;
  const fades = (lands: number) => [
    goes(written(old), 0, [clear, gone], fade),
    `tl.set("${written(id)}", ${JSON.stringify(gone)}, ${show(start)});`,
    goes(written(id), lands, [gone, clear], fade),
  ];
  const [last, first] = [stateAt(before, before.scene.duration), stateAt(states, 0)];

  if (way.kind === 'slide' || way.kind === 'carry') {
    const one = ways[way.kind];
    const [across, down] = [FRAME.width, FRAME.height];
    const [x, y] = { left: [-across, 0], right: [across, 0], up: [0, -down], down: [0, down] }[
      way.kind === 'slide' ? way.side : 'right'
    ] as [number, number];
    const here = { x: 0, y: 0 };
    const calls = [
      goes(whole(old), 0, [here, { x: -x, y: -y }], one),
      goes(whole(id), 0, [{ x, y }, here], one),
    ];
    if (way.kind === 'carry') {
      // On its way with its new scene it is held back, so that it is seen where it stood.
      const seenIn = (state: State, view: Pose) => {
        const { thing, pose } = standing(state, way.to);
        // The middle of its box is another spot of it once it is turned.
        const [point = [0, 0]] = pointsOf(state, way.to);
        const turned = Math.atan2(pose[1], pose[0]) + Math.atan2(view[1], view[0]);
        const size = 'size' in thing ? sizeOf(state, way.to) : [scaleOf(pose), scaleOf(pose)];
        const [wide = 1, high = 1] = size.map((one) => one * scaleOf(view));
        return { point, at: put(view, point), wide, high, turned };
      };
      const [was, is] = [seenIn(last, views.old), seenIn(first, views.now)];
      const near = scaleOf(views.now);
      const by = was.turned - is.turned;
      const from = {
        x: Number(show((was.at[0] - is.at[0] - x) / near)),
        y: Number(show((was.at[1] - is.at[1] - y) / near)),
        scaleX: Number(show(was.wide / is.wide, 3)),
        scaleY: Number(show(was.high / is.high, 3)),
        rotation: Number(show((Math.atan2(Math.sin(by), Math.cos(by)) * 180) / Math.PI)),
      };
      const svgOrigin = is.point.map((one) => show(one)).join(' ');
      const stands = { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 };
      const target = (scene: string) => `[data-way='${wayOf(scene, way.to)}']`;
      calls.push(
        `tl.set("${target(old)}", { opacity: 0 }, ${show(start)});`,
        // Before anything has a size: GSAP leaves what is not as drawn where it then stands.
        `gsap.set("${target(id)}", { svgOrigin: "${svgOrigin}" });`,
        goes(target(id), 0, [from, stands], one),
        // From then on it is like all else in its scene: the next one comes in beside that, too.
        `tl.set("[data-free='${id}']", { overflow: "clip" }, ${show(start + one.seconds)});`,
        ...fades(one.lands),
      );
    }
    const change = { from: 0, until: one.seconds, lands: one.lands, calls };
    if (way.kind === 'slide') return change;
    const had = heldBy(way.to, before.scene, before.scene.duration);
    const has = heldBy(way.to, states.scene, 0);
    return { ...change, carried: [way.to, ...has.filter((what) => had.includes(what))] };
  }
  // Around a point outside of the frame, what lies past the edge of the place would come into view.
  const thing = (state: State, view: Pose): Place => {
    const [x, y] = put(view, half(boxOf(state, [way.to])));
    return [Math.min(FRAME.width, Math.max(0, x)), Math.min(FRAME.height, Math.max(0, y))];
  };
  if (way.kind === 'open') {
    const { open } = ways;
    const [x, y] = thing(last, views.old);
    const far = Math.hypot(Math.max(x, FRAME.width - x), Math.max(y, FRAME.height - y));
    const circle = (size: number) => ({
      clipPath: `circle(${show(size)}px at ${show(x)}px ${show(y)}px)`,
    });
    return {
      from: 0,
      until: open.seconds,
      lands: open.lands,
      calls: [goes(whole(id), 0, [circle(0), circle(far)], open), ...fades(open.lands)],
    };
  }

  const { out, in: into, lands } = ways[way.kind];
  const middle: Place = [FRAME.width / 2, FRAME.height / 2];
  const [oldAround, newAround] =
    way.kind === 'dive' ? [thing(last, views.old), middle] : [middle, thing(first, views.now)];
  // Around a point by a shift, not by `transformOrigin`: GSAP loses that when it goes back in time.
  const at = (scale: number, [x, y]: Place, blur: number) => ({
    x: (x - middle[0]) * (1 - scale),
    y: (y - middle[1]) * (1 - scale),
    scale,
    // It is made before its scene is scaled, and grows with it.
    ...(ways.blur > 0 ? { filter: `blur(${show(blur / scale)}px)` } : {}),
  });
  const still = at(1, middle, 0);
  return {
    from: out.seconds,
    until: out.seconds,
    lands,
    calls: [
      goes(whole(old), 0, [still, at(out.scale, oldAround, ways.blur)], out),
      goes(whole(id), out.seconds, [at(into.scale, newAround, ways.blur), still], into),
      ...fades(lands),
    ],
  };
}
