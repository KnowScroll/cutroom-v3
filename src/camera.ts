// What is seen of a scene, after HyperFrames' motion.md: scale, x and y of one layer that holds all
// but the words, the names and the formula. A script says at what and when, never how near.
import { z } from 'zod';
import { FRAME, show } from './frame.ts';
import type { Look } from './page.ts';
import { roomOf } from './room.ts';
import type { Place, Script, Step } from './script.ts';
import {
  afterAll,
  boxOf,
  endOf,
  half,
  put,
  scaleOf,
  standing,
  stateAt,
  statesOf,
  type Pose,
  type SceneStates,
  type Sides,
  type State,
} from './states.ts';

export const cameraShape = z.object({
  /** How many times as large as in the whole picture a thing is seen, the best first. */
  nearest: z.array(z.number()).min(1),
  /** In px, how far from the middle of the room it may stand, so that nothing else is cut in two. */
  aside: z.array(z.number()).min(1),
  /** The part of a box, each way, that is not to be cut: there is the face, or what a thing is known by. */
  middle: z.number(),
  /** Less than this is not seen as coming nearer. */
  least: z.number(),
  /** Seconds to the whole again, where the next scene goes on with a picture that was left near. */
  back: z.number(),
  /** Down by so many px in `seconds`, and back; nearer meanwhile, or the edge of the place shows. */
  shake: z.object({
    down: z.number(),
    nearer: z.number(),
    seconds: z.number(),
    ease: z.string(),
  }),
});

export const WHOLE: Pose = [1, 0, 0, 0];
const [MID_X, MID_Y] = [FRAME.width / 2, FRAME.height / 2];

type CameraStep = Extract<Step, { do: 'push' | 'pull' | 'shake' }>;
export const isCamera = (step: Step): step is CameraStep =>
  step.do === 'push' || step.do === 'pull' || step.do === 'shake';

interface Move {
  at: number;
  seconds: number;
  ease: string;
  to: Pose;
  /** The thing that it is then near to. */
  near: string | undefined;
  shakes: boolean;
}
/** A view is the pose of all that is in a scene: what stands at (x, y) is seen at `put(view, [x, y])`. */
export interface Camera {
  /** At the scene's first second, a `push` that takes no time done. */
  from: Pose;
  near: string | undefined;
  moves: Move[];
}

const seenIn = (view: Pose, { left, right, top, bottom }: Sides): Sides => {
  const [[a, b], [c, d]] = [put(view, [left, top]), put(view, [right, bottom])];
  return { left: a, right: c, top: b, bottom: d };
};
const meets = (a: Sides, b: Sides) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
/** By how many px a box sticks out of another. */
const past = (box: Sides, room: Sides) =>
  Math.max(0, room.left - box.left) +
  Math.max(0, box.right - room.right) +
  Math.max(0, room.top - box.top) +
  Math.max(0, box.bottom - room.bottom);

const middleOf = ({ left, right, top, bottom }: Sides, part: number): Sides => {
  const [wide, high] = [right - left, bottom - top].map((one) => (one * (1 - part)) / 2) as Place;
  return { left: left + wide, right: right - wide, top: top + high, bottom: bottom - high };
};

/** Of a figure, what has to be seen: its face, or all but its legs. */
function seenOf(state: State, id: string, part: 'face' | 'clear', look: Look): Sides | undefined {
  const { thing } = standing(state, id);
  if (thing.kind !== 'object' || !thing.figure) return undefined;
  const { face, clear } = look.figures.sizes[thing.figure];
  const [across, down] = part === 'face' ? face : [1, clear];
  const { left, right, top, bottom } = boxOf(state, [id]);
  const air = ((1 - across) * (right - left)) / 2;
  return { left: left + air, right: right - air, top, bottom: top + down * (bottom - top) };
}

/**
 * Whether something is seen of an object while the frame or the words cut through its middle, which
 * the whole picture has free.
 */
function isCutting(view: Pose, state: State, thing: string, look: Look): boolean {
  const frame = { left: 0, right: FRAME.width, top: 0, bottom: FRAME.height };
  const { words } = roomOf(look);
  const { middle } = look.motion.camera;
  const isFree = (box: Sides) => past(box, frame) === 0 && !meets(box, words);
  return [...state.seen].some((id) => {
    if (id === thing || state.things.get(id)?.thing.kind !== 'object') return false;
    const box = boxOf(state, [id]);
    const near = seenIn(view, box);
    const isGone = !meets(near, frame) || past(near, words) === 0;
    const known = seenOf(state, id, 'face', look) ?? middleOf(box, middle);
    return isFree(known) && !isFree(seenIn(view, known)) && !isGone;
  });
}

/**
 * As near to a thing as it still fits what the apps leave free, and never past the frame's edge. Of
 * the scales and places that the look allows, the first at which no other object is cut in two.
 */
function nearTo(state: State, thing: string, formula: boolean, look: Look): Pose {
  const { nearest, aside } = look.motion.camera;
  const box = seenOf(state, thing, 'clear', look) ?? boxOf(state, [thing]);
  const [upper, lower] = roomOf(look).picture(formula);
  const room = {
    left: Math.max(upper.left, lower.left),
    right: Math.min(upper.right, lower.right),
    top: upper.top,
    bottom: lower.bottom,
  };
  const fits = Math.min(
    (room.right - room.left) / (box.right - box.left || 1),
    (room.bottom - room.top) / (box.bottom - box.top || 1),
  );
  const [[x, y], [toX, toY]] = [half(box), half(room)];
  const viewOf = (scale: number, [right, down]: Place): Pose => {
    const inside = (shift: number, long: number) =>
      Math.min(0, Math.max(long * (1 - scale), shift));
    const [across, along] = [toX + right - scale * x, toY + down - scale * y];
    return [scale, 0, inside(across, FRAME.width), inside(along, FRAME.height)];
  };
  const both = [...new Set(aside.flatMap((one) => [one, -one]))];
  const places = both
    .flatMap((right) => both.map((down): Place => [right, down]))
    .toSorted((a, b) => Math.hypot(...a) - Math.hypot(...b));
  const best = viewOf(Math.max(1, Math.min(nearest[0] ?? 1, fits)), [0, 0]);
  const views = nearest.flatMap((one) => {
    const scale = Math.max(1, Math.min(one, fits));
    const out = past(seenIn(viewOf(scale, [0, 0]), box), room);
    return places
      .map((at) => viewOf(scale, at))
      .filter((view) => past(seenIn(view, box), room) <= out + 0.5);
  });
  return views.find((view) => !isCutting(view, state, thing, look)) ?? best;
}

/**
 * What a `push` shows. It is aimed at how all stands once the steps are over that have begun by its
 * end, and counts what appears while it stays there.
 */
export function aimOf(
  one: SceneStates,
  step: Extract<CameraStep, { do: 'push' }>,
  look: Look,
): Pose {
  const { steps, formula, duration } = one.scene;
  const later = steps.filter(({ do: does, at }) => /^pu(sh|ll)$/.test(does) && at > step.at);
  const until = Math.min(duration, ...later.map(({ at }) => at));
  const counted = steps.filter(
    ({ do: does, at }) =>
      at === step.at || at < endOf(step) || ((does === 'appear' || does === 'draw') && at < until),
  );
  return nearTo(afterAll(one, counted), step.to, Boolean(formula), look);
}

/** Where the camera of every scene goes. One that ends near is near when the picture goes on. */
export function camerasOf(all: SceneStates[], look: Look): Camera[] {
  let now = WHOLE;
  let near: string | undefined;
  return all.map((one, i) => {
    const { scene } = one;
    const before = all[i - 1];
    const old = before && stateAt(before, before.scene.duration).seen;
    const goesOn = !scene.way && [...stateAt(one, 0).seen].some((id) => old?.has(id));
    if (!goesOn) [now, near] = [WHOLE, undefined];
    const go = (step: CameraStep) => {
      if (step.do === 'push') [now, near] = [aimOf(one, step, look), step.to];
      if (step.do === 'pull') [now, near] = [WHOLE, undefined];
    };
    const cameraSteps = scene.steps.filter(isCamera).toSorted((a, b) => a.at - b.at);
    const start = cameraSteps.find(({ seconds }) => seconds === 0);
    const steps = cameraSteps.filter(({ seconds }) => seconds > 0);
    if (start) go(start);
    const from = { from: now, near };
    const moves: Move[] = [];
    for (const step of steps) {
      const { at, seconds } = step;
      go(step);
      const { ease } = look.motion.change;
      moves.push({ at, seconds, ease, to: now, near, shakes: step.do === 'shake' });
    }
    return { ...from, moves };
  });
}

/**
 * The script with a step for the way back to the whole, where a picture goes on that was left near.
 * It is written out, so that nothing moves that the script does not say.
 */
export function withBack(script: Script, look: Look): { script: Script; notes: string[] } {
  const { back } = look.motion.camera;
  const scenes = [...script.scenes];
  const notes: string[] = [];
  for (const [i, scene] of scenes.entries()) {
    const from = camerasOf(statesOf({ ...script, scenes }), look)[i]?.from ?? WHOLE;
    const own = scene.steps.filter(isCamera).toSorted((a, b) => a.at - b.at);
    if (scaleOf(from) === 1 || own.some((one) => one.do === 'pull')) continue;
    // A shake moves nothing away, so the way back waits until it is over.
    let at = 0;
    for (const one of own) if (one.do === 'shake' && one.at < at + back) at = endOf(one);
    const next = own.find((one) => one.do === 'push')?.at ?? scene.duration;
    if (next < at + back) continue;
    const pull: Step = { at, seconds: back, do: 'pull', reads: 'the whole picture again' };
    scenes[i] = { ...scene, steps: [pull, ...scene.steps].toSorted((a, b) => a.at - b.at) };
    notes.push(
      `${scene.id}: it begins near, so a step was added: "pull" from ${show(at)} to ${show(at + back)} s`,
    );
  }
  return { script: { ...script, scenes }, notes };
}

/** What is seen at a second of a scene, when what is over by then is done. */
export const viewAt = ({ from, moves }: Camera, seconds: number): Pose =>
  moves.findLast((one) => one.at + one.seconds < seconds + 0.001)?.to ?? from;

/** The thing that the camera is near to at a second, or on its way to or from. */
export function nearAt({ near, moves }: Camera, seconds: number): string | undefined {
  const [last, before] = moves.filter(({ at }) => at < seconds).toReversed();
  if (!last) return near;
  const isOver = last.at + last.seconds < seconds + 0.001;
  return last.near ?? (isOver ? undefined : before ? before.near : near);
}

export const isStill = ({ from, moves }: Camera) => scaleOf(from) === 1 && moves.length === 0;

/** Whether the camera has left a thing: its middle is outside of the frame or behind the words. */
export function isPast(view: Pose, state: State, thing: string, look: Look): boolean {
  if (scaleOf(view) === 1 || !state.things.has(thing)) return false;
  const [x, y] = put(view, half(boxOf(state, [thing])));
  return x < 0 || x > FRAME.width || y < roomOf(look).words.bottom || y > FRAME.height;
}

/** The calls of a scene's camera on the layers that it moves, both as large as the frame. */
export function cameraCalls(camera: Camera, layers: string, start: number, look: Look): string[] {
  // GSAP scales a layer around its middle.
  const vars = ([scale, , x, y]: Pose, [right, down]: Place = [0, 0]) => ({
    x: Number(show(x + MID_X * (scale - 1) + right)),
    y: Number(show(y + MID_Y * (scale - 1) + down)),
    scale: Number(show(scale, 4)),
  });
  const { shake } = look.motion.camera;
  const calls: string[] = [];
  const go = (at: number, from: object, to: object, duration: number, ease: string) => {
    const end = { ...to, duration: Number(show(duration, 3)), ease, immediateRender: false };
    calls.push(
      `tl.fromTo("${layers}", ${JSON.stringify(from)}, ${JSON.stringify(end)}, ${show(start + at, 3)});`,
    );
  };
  let now = camera.from;
  if (scaleOf(now) > 1) {
    calls.push(`tl.set("${layers}", ${JSON.stringify(vars(now))}, ${show(start, 3)});`);
  }
  for (const { at, seconds, ease, to, shakes } of camera.moves) {
    if (shakes) {
      const [scale, , x, y] = to;
      const { nearer } = shake;
      const [right, below] = [nearer * (x - MID_X), nearer * (y - MID_Y)];
      const near: Pose = [scale * nearer, 0, MID_X + right, MID_Y + below];
      const hit = vars(near, [0, shake.down]);
      const falls = Math.min(shake.seconds, seconds / 3);
      go(at, vars(to), hit, falls, 'none');
      go(at + falls, hit, vars(to), seconds - falls, shake.ease);
    } else go(at, vars(now), vars(to), seconds, ease);
    now = to;
  }
  return calls;
}
