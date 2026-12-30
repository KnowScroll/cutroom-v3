// Who acts in a scene of a story, and what its script and the lines of its writer make him do.
import {
  actsOf,
  clearOf,
  floorOf,
  offeredDeeds,
  restSeconds,
  secondsOf,
  type Act,
  type Actor,
  type Hold,
  type Part,
  type Seen,
} from './acting.ts';
import { viewAt, type Camera } from './camera.ts';
import type { Box } from './follow.ts';
import { countCalls, countedIn, isNumber } from './count.ts';
import { FPS, show } from './frame.ts';
import { suffix } from './moods.ts';
import { written } from './moves.ts';
import { fitted, inMood, type Drawing, type Look, type Mood, type Stage } from './page.ts';
import { pointsIn, tipsOf } from './picture.ts';
import { isValues, readTweens, type Deed } from './refusals.ts';
import type { Place, Script } from './script.ts';
import {
  afterAll,
  boxOf,
  endOf,
  put,
  scaleOf,
  standing,
  stateAt,
  type Pose,
  type SceneStates,
  type State,
} from './states.ts';

/** What a scene has on the page, and the one after it. */
interface OnStage {
  states: SceneStates;
  next: SceneStates | undefined;
  stage: Stage;
  boxes: Map<string, Box>;
  camera: Camera;
  /** Who breathes and blinks (`livingIn`). */
  living: Set<string>;
}

/** The parts of a drawing that can move in a mood, by their names without its own and the mood's. */
export function bodyIn(drawing: Drawing, mood: string | undefined): Map<string, Part> {
  const { id: name, joints = {}, moods = {} } = drawing;
  const unturned = Object.entries(moods).map(([one, is]): [string, Mood] => [
    one,
    { ...is, turns: {} },
  ]);
  const drawn = inMood({ ...drawing, moods: Object.fromEntries(unturned) }, mood);
  const ends = suffix(Object.keys(moods));
  return new Map(
    Object.entries(tipsOf(drawn)).flatMap(([id, tip]) => {
      const joint = joints[id];
      const part = id.replace(ends, '').slice(name.length + 1);
      return joint ? [[part, { id, joint, tip }]] : [];
    }),
  );
}

const drawingOf = ({ things }: Stage, id: string): Drawing =>
  things.find((one) => one.id === id) ?? { id, svg: '' };

/** Those of a cast who do something in the reel, or have a face. */
export const livingIn = (script: Script, stage: Stage): Set<string> =>
  new Set(
    script.things.flatMap(({ id }) => {
      const acts = script.scenes.some(({ steps }) =>
        steps.some((step) => step.do === 'act' && step.what.includes(id)),
      );
      return acts || bodyIn(drawingOf(stage, id), undefined).has('eyes') ? [id] : [];
    }),
  );

/** Those of its cast that a scene shows at some time. */
const castIn = ({ moments }: SceneStates): string[] =>
  [...(moments[0]?.state.things ?? [])].flatMap(([id, { thing }]) => {
    const isSeen = moments.some(({ state }) => state.seen.has(id));
    return isSeen && 'figure' in thing && thing.figure ? [id] : [];
  });

/** The groups that the page has around each of a cast for those who hold it in a scene. */
export const holdsOf = ({ scene }: SceneStates, id: string): string[] =>
  (scene.holds ?? [])
    .filter(({ what }) => what === id)
    .map((_, i) => `${scene.id}-${id}-${String(i + 1)}`);

/** Where a point of the frame lies in something, before that stood as it stands. */
const from = ([a, b, e, f]: Pose, [x, y]: Place): Place => {
  const [right, down, size] = [x - e, y - f, a * a + b * b];
  return [(a * right + b * down) / size, (a * down - b * right) / size];
};

/** What the page does for a cast in a scene: its js without the lines on deeds, and what these are. */
export function actedOut(
  { states, next, stage, boxes, camera, living }: OnStage,
  js: string,
  look: Look,
): { js: string; sets: string; calls: string; findings: string[] } {
  const { scene } = states;
  const { tweens, deeds, rest } = readTweens(js);
  const { start, duration, steps } = scene;
  const cast = castIn(states);
  /** How all stands once what has begun by a second of the scene is over. */
  const soon = (at: number): State =>
    afterAll(
      states,
      steps.filter((step) => step.at < at - 0.001),
    );
  const poseIn = (state: State, id: string) => standing(state, id).pose;
  const boxed = (id: string): Box => boxes.get(id) ?? { middle: [0, 0], size: [1, 1] };

  const actors = cast.map((id): Actor & { name: string } => {
    const drawing = drawingOf(stage, id);
    const holds = (scene.holds ?? []).flatMap((one): Hold[] => {
      const { what, comes, goes } = one;
      const group = holdsOf(states, what)[
        scene.holds?.filter((o) => o.what === what).indexOf(one) ?? 0
      ];
      if (one.by !== id || group === undefined) return [];
      const then = soon(comes.at + comes.seconds);
      const [his, its] = [poseIn(then, id), poseIn(then, what)];
      const { middle, size } = boxed(what);
      const scale = scaleOf(his) / scaleOf(its);
      const inReel = (span: typeof comes) => ({ ...span, at: start + span.at });
      return [
        {
          ...{ id: group, comes: inReel(comes), goes: goes && inReel(goes) },
          box: { middle: from(his, put(its, middle)), size: [size[0] / scale, size[1] / scale] },
          ...{ own: (point) => from(its, put(his, point)), scale },
        },
      ];
    });
    return {
      ...{ name: id, id: `${scene.id}-${id}`, drawing, box: boxed(id), holds },
      ...{ mood: standing(stateAt(states, 0), id).mood, isAlive: living.has(id) },
      partsIn: (mood) => bodyIn(drawing, mood),
    };
  });

  const { seconds: long, apart } = look.motion.acting.pose;
  const findings: string[] = [];
  /** Those with a face, back to front. */
  const facesIn = (then: State): Seen[] =>
    [...then.things].flatMap(([id, { thing }]) => {
      const figure = 'figure' in thing && living.has(id) ? thing.figure : undefined;
      if (!figure || !then.seen.has(id)) return [];
      const { figures } = look;
      const { left, right, top, bottom } = boxOf(then, [id]);
      const [wide, high] = figures.sizes[figure].face;
      const sides = (aside: number, down: number) => {
        const [middle, reach] = [(left + right) / 2, aside * (right - left)];
        return {
          left: middle - reach,
          right: middle + reach,
          top,
          bottom: top + down * (bottom - top),
        };
      };
      return [{ id, face: sides(wide / 2, high), body: sides(figures.hand[0], 1) }];
    });
  /** Why a deed cannot be then: he is not there, or there is no time to end it and to come back. */
  const whenOf = (
    { call, at }: Deed,
    act: Act,
    id: string,
    parts: number,
    goesOn: boolean,
  ): string | undefined => {
    const end = start + duration;
    if (at < start - 0.001 || at >= end) {
      return `${call} at ${show(at)} s: the scene goes from ${show(start)} to ${show(end)} s`;
    }
    if (!soon(at - start + 0.01).seen.has(id)) {
      return `${call} at ${show(at)} s: it is not there then`;
    }
    const takes = secondsOf(act, parts, look);
    const stays = 'turns' in act || 'reach' in act;
    const back = goesOn && stays ? restSeconds(parts, look) : 0;
    const latest = end - takes - back;
    if (at <= latest + 0.02) return undefined;
    const why = back > 0 ? ` and then ${show(back, 2)} s to come back for the next scene` : '';
    const instead = [
      ...(latest < start ? ['leave it out'] : [`begin it at ${show(latest, 2)} s at the latest`]),
      ...('deed' in act ? ['take a shorter one'] : []),
    ].join(', or ');
    return `${call} at ${show(at)} s: it takes ${show(takes, 2)} s${why}, and the scene ends at ${show(end)} s: ${instead}`;
  };
  const counts: string[] = [];
  const all = actors.map((one, nth) => {
    const { name: id } = one;
    /** Points all along a thing when his hand gets there, in his px. */
    const outline = (thing: string, at: number): Place[] => {
      const then = soon(at - start + apart + long);
      if (!then.things.has(thing) || !then.seen.has(thing)) return [];
      const { mood, pose } = standing(then, thing);
      const drawn = fitted(inMood(drawingOf(stage, thing), mood), boxed(thing));
      const [[x, y], [wide, high]] = [boxed(thing).middle, boxed(thing).size];
      // A number has no lines: its corners.
      const corners = [-0.5, 0.5].flatMap((a) =>
        [-0.5, 0.5].map((b): Place => [x + a * wide, y + b * high]),
      );
      const lines = pointsIn(drawn);
      return (lines.length > 0 ? lines : corners).map((point) =>
        from(poseIn(then, id), put(pose, point)),
      );
    };
    const own = deeds.filter(({ target }) => target === one.id);
    // Somebody who is in the next picture too, or is carried into it, is there as he is drawn.
    const isCarried = next?.scene.way?.kind === 'carry' && next.scene.way.to === id;
    const goesOn =
      (next !== undefined && !next.scene.way && stateAt(next, 0).seen.has(id)) || isCarried;
    const acts = own.flatMap((line): Act[] => {
      const { mood } = standing(stateAt(states, line.at - start), id);
      const body = one.partsIn(mood);
      const act = actOf(line, body, outline, look);
      const wrong = typeof act === 'string' ? act : whenOf(line, act, id, body.size, goesOn);
      if (wrong !== undefined) findings.push(wrong);
      return typeof act === 'string' ? [] : [{ ...act, call: line.call }];
    });
    for (const { at, targets } of tweens) {
      const call = `the call on "${targets.join(', ')}" at ${show(at)} s`;
      acts.push({ at, call, moves: targets });
    }
    for (const step of steps) {
      if (!('what' in step) || !step.what.includes(id)) continue;
      const at = start + step.at;
      // Before what is written for that second: that then goes on from the new mood.
      if (step.do === 'become' && step.seconds > 0) {
        const { thing, mood = '' } = standing(soon(step.at), id);
        if (isNumber(thing) && 'moods' in thing) {
          const [was, is] = [thing.moods?.[mood] ?? '', thing.moods?.[step.mood] ?? ''];
          const shown = countedIn(was, is, step.seconds, look.motion.count.ease);
          counts.push(countCalls(one.id, step.mood, shown, at));
          acts.push({ at: at + (shown.length - 1) / FPS, deed: look.motion.count.lands });
        } else acts.unshift({ at, mood: step.mood });
      }
      if (step.do !== 'act') continue;
      const isThen = (second: number) =>
        second > at - step.seconds / 2 && second < start + endOf(step) + step.seconds / 2;
      const isWritten =
        own.some((line) => isThen(line.at)) ||
        tweens.some(
          (tween) =>
            isThen(tween.at) && tween.targets.some((target) => target.startsWith(`#${one.id}-`)),
        );
      const { mood } = standing(stateAt(states, step.at), id);
      const deed = floorOf(one.partsIn(mood), look);
      if (!isWritten) acts.push({ at, deed });
    }

    const poseAt = (at: number) => poseIn(soon(at - start), id);
    const clear = clearOf(
      {
        ...{ id, formula: Boolean(scene.formula), view: (at) => viewAt(camera, at - start) },
        inFrame: (point, at) => put(poseAt(at), point),
        inHis: (point, at) => from(poseAt(at), point),
        seen: (at) => facesIn(soon(at - start)),
      },
      look,
    );
    const made = actsOf(
      one,
      acts,
      { ...{ start, end: start + duration, nth }, goesOn, clear },
      look,
    );
    findings.push(...made.findings);
    return made;
  });
  for (const { call, target } of deeds) {
    const isHere = actors.some(({ id }) => id === target);
    if (!isHere) findings.push(`${call}: "#${target}" is nobody of this scene`);
  }
  return {
    js: rest,
    sets: all
      .flatMap(({ sets }) => sets)
      .map(([target, vars]) => `gsap.set("#${target}", ${JSON.stringify(vars)});`)
      .join('\n'),
    calls: [...all.flatMap(({ calls }) => calls).map(written), ...counts].join('\n'),
    findings,
  };
}

/** What a line of the writer asks of somebody with this body; or why it cannot be, in words for him. */
function actOf(
  { call, deed, about, at }: Deed,
  body: Map<string, Part>,
  outline: (thing: string, at: number) => Place[],
  look: Look,
): Act | string {
  const deeds = new Map(offeredDeeds(look));
  const has = [...body.keys()];
  const listed = has.length > 0 ? `it has ${has.join(', ')}` : 'it is all one piece';
  if (deed === 'rest') return { at, rest: true };
  if (deed === 'pose') {
    if (!isValues(about)) return `${call} needs { }: each part and its degrees`;
    const turns: Record<string, number> = {};
    for (const [part, by] of Object.entries(about)) {
      if (!has.includes(part)) return `${call}: there is no part "${part}", ${listed}`;
      if (typeof by !== 'number') return `${call}: "${part}" needs a number of degrees`;
      turns[part] = by;
    }
    return { at, turns };
  }
  const isOwn = typeof about === 'string' && deed === 'reach' && has.includes(about);
  const to = typeof about === 'string' && !isOwn ? outline(about, at) : undefined;
  if (about !== undefined && !isOwn && !to?.length) {
    return `${call}: ${JSON.stringify(about)} is not seen in the scene at ${show(at)} s`;
  }
  if (deed === 'reach') {
    if (!has.some((part) => part.startsWith('arm'))) return `${call}: it has no arm, ${listed}`;
    if (isOwn) return { at, reach: about };
    return to ? { at, reach: to } : `${call} needs what the hand goes to`;
  }
  const moves = deeds.get(deed);
  if (!moves) {
    return `${call}: there is no such deed, only ${[...deeds.keys(), 'pose', 'reach', 'rest'].join(', ')}; for any other write calls on the parts`;
  }
  const lacks = moves.find(({ of }) => of !== undefined && !has.includes(of))?.of;
  return lacks ? `${call} needs a part "${lacks}", ${listed}` : { at, deed, to };
}
