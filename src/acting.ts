// What somebody does with his body and his parts, after HyperFrames' character.md and the numbers of
// its `mascot-rig`: a wind-up before and a rest after, the head first and the arms behind it.
// HyperFrames has no hand that reaches and no mouth that chews: those are ours.
import { z } from 'zod';
import { easeOf, type Box } from './follow.ts';
import { show } from './frame.ts';
import type { Call } from './moves.ts';
import type { Drawing, Look } from './page.ts';
import type { Values } from './refusals.ts';
import { roomOf } from './room.ts';
import type { Place } from './script.ts';
import { hiddenPart } from './stand.ts';
import { half, put, type Pose, type Sides } from './states.ts';

const range = z.tuple([z.number(), z.number()]);
export const actingShape = z.object({
  /**
   * Each a few small moves of the whole body, or `of` one part, which end as they began. `wide` and
   * `high` are times its size, `up` and `aside` shares of his height, `turn` is in degrees around his
   * feet or the part's joint. `aside` and `turn` go to the side of what the deed is about.
   */
  deeds: z.record(
    z.string(),
    z.array(
      z.strictObject({
        of: z.string().optional(),
        at: z.number(),
        seconds: z.number(),
        ease: z.string(),
        wide: z.number().optional(),
        high: z.number().optional(),
        up: z.number().optional(),
        aside: z.number().optional(),
        turn: z.number().optional(),
      }),
    ),
  ),
  /** What is done where nobody says how: the first of these deeds for which all parts are there. */
  floor: z.array(z.string()).min(1),
  /** Parts go one after another, so many seconds `apart`, and none further than its range in degrees. */
  pose: z.object({
    seconds: z.number(),
    ease: z.string(),
    apart: z.number(),
    head: range,
    /** Of an arm that hangs at the left of the picture; at the right it is the other way round. */
    arm: range,
  }),
  /**
   * For a hand to get to a thing the arm is seen so much shorter or longer, then he leans, at most so
   * many degrees, and then he takes one step, `up` a little on the way. The head turns to it, and
   * `deed` moves the eyes. An arm has no elbow: with the hand at his own face it is seen as short as
   * `fold`.
   */
  reach: z.object({
    deed: z.string(),
    arm: range,
    fold: z.number(),
    lean: z.number(),
    up: z.number(),
    head: z.number(),
    /** So much room is left around a face for the breadth of a hand, as a part of the face. */
    air: z.number(),
  }),
  /** Into a new mood: the deed that hides it, and when the old face goes for the new one. */
  take: z.object({ deed: z.string(), swaps: z.number() }),
  breath: z.object({ high: z.number(), seconds: z.number(), perSecond: z.number() }),
  blink: z.object({ deed: z.string(), first: z.number(), every: z.number() }),
});

/** What somebody has in his hands for a while. It then moves as his body and that hand do. */
export interface Hold {
  /** Of the groups that the page has around it for this. */
  id: string;
  /** The seconds of the reel from which on it comes to him, and goes from him, and how long that takes. */
  comes: { at: number; seconds: number };
  goes?: { at: number; seconds: number } | undefined;
  /** In his px. */
  box: Box;
  /** A point in his px as one in its own, and how many of its own one of his is long. */
  own: (point: Place) => Place;
  scale: number;
}
/** Somebody or something that acts in a scene. Its box, and those it is about, are in the same px. */
export interface Actor {
  /** Its id in the scene. */
  id: string;
  drawing: Drawing;
  box: Box;
  /** The mood it starts the scene in, and its parts that can move in a mood, by their names. */
  mood: string | undefined;
  partsIn: (mood: string | undefined) => Map<string, Part>;
  holds: Hold[];
  /** It breathes and blinks. */
  isAlive: boolean;
}
/** `at` a second of the reel, `call` the line of the writer that asks for it. */
export type Act = { at: number; call?: string } &
  /** `to`: points all along what it is about. */
  (
    | { deed: string; to?: Place[] | undefined }
    /** Parts turned to so many degrees from how they are drawn, clockwise. */
    | { turns: Record<string, number> }
    /** A hand goes to the outline of a thing, or with what it holds to a part of his face. */
    | { reach: Place[] | string }
    | { mood: string }
    /** A call of its writer's own on some elements. */
    | { moves: string[] }
    | { rest: true }
  );
/** A part with a joint: its id in the drawing, and the end of it, in the numbers of the drawing. */
export interface Part {
  id: string;
  joint: Place;
  tip: Place;
}

const round = (value: number) => Number(show(value, 3));
const spot = ([x, y]: Place) => `${show(x)} ${show(y)}`;
const within = (value: number, [least, most]: readonly [number, number]) =>
  Math.min(most, Math.max(least, value));
const RAD = Math.PI / 180;
/** So much of the way from one point to another, or beyond it. */
const between = ([x, y]: Place, [toX, toY]: Place, share: number): Place => [
  x + share * (toX - x),
  y + share * (toY - y),
];
/** A point turned around another one by so many degrees, clockwise. */
const around = ([x, y]: Place, [px, py]: Place, by: number): Place => {
  const [cos, sin] = [Math.cos(by * RAD), Math.sin(by * RAD)];
  return [x + (px - x) * cos - (py - y) * sin, y + (px - x) * sin + (py - y) * cos];
};

/** Of what somebody holds: the groups that go with his body, his breath, his hand, and turn it back. */
const HELD = ['with', 'along', 'hand', 'held'];
/** The groups the page puts around a drawing, those for each hold outside. No scene can name them. */
export const layered = (id: string, drawing: string, holds: string[]) =>
  [
    ...holds.flatMap((hold) => HELD.map((kind) => `${kind}-${hold}`)),
    `act-${id}`,
    `breath-${id}`,
  ].reduceRight((inside, layer) => `<g id="${layer}">${inside}</g>`, drawing);

/** Of one who has a face: where that is, and his body without the air at its sides. */
export interface Seen {
  id: string;
  face: Sides;
  body: Sides;
}
type Moved = (point: Place) => Place;
/** Why somebody cannot be so at a second of the reel, in words for a writer; else nothing. */
export interface Clear {
  /** An arm, by points along it with the hand the last: it is over no face. */
  arm: (points: Place[], at: number) => string | undefined;
  /** Whether a hand there is in the part of the frame that nothing covers. */
  hand: (point: Place, at: number) => boolean;
  /** What he holds, by its middle and points around it. */
  held: (points: Place[], at: number) => string | undefined;
  /** His body, moved, without the arm that goes out from `shoulder`: it hides no face, nor is his hidden. */
  body: (moved: Moved, shoulder: Place, at: number) => string | undefined;
}
/** All points are in his own px: `inFrame` says where one then is, and `inHis` the other way round. */
export function clearOf(
  {
    id,
    inFrame,
    inHis,
    seen,
    view,
    formula,
  }: {
    id: string;
    inFrame: (point: Place, at: number) => Place;
    inHis: (point: Place, at: number) => Place;
    /** Those with a face who are there then, back to front. */
    seen: (at: number) => Seen[];
    view: (at: number) => Pose;
    formula: boolean;
  },
  look: Look,
): Clear {
  const rooms = roomOf(look).picture(formula);
  const isFree = ([x, y]: Place) =>
    rooms.some(
      ({ left, right, top, bottom }) =>
        x > left - 1 && x < right + 1 && y > top - 1 && y < bottom + 1,
    );
  /** `air` is what has to stay free around it, as a part of it. */
  const overFace = (points: Place[], at: number, air = 0) =>
    seen(at).find(({ face }) => {
      const [midX, midY] = half(face);
      return points.some(
        ([x, y]) =>
          Math.hypot((x - midX) / (face.right - midX), (y - midY) / (face.bottom - midY)) < 1 + air,
      );
    });
  const whose = (one: string) => (one === id ? 'his own face' : `the face of "${one}"`);
  return {
    arm: (own, at) => {
      const points = own.map((point) => inFrame(point, at));
      const over =
        overFace(points.slice(0, -1), at) ??
        overFace(points.slice(-1), at, look.motion.acting.reach.air);
      return over && `his arm is over ${whose(over.id)}`;
    },
    hand: (own, at) => isFree(put(view(at), inFrame(own, at))),
    held: (own, at) => {
      const points = own.map((point) => inFrame(point, at));
      const over = overFace(points, at);
      if (over) return `what he holds is over ${whose(over.id)}`;
      return points.every(isFree)
        ? undefined
        : 'what he holds is under the words or where the apps put theirs';
    },
    body: (moved, shoulder, at) => {
      const all = seen(at);
      const nth = all.findIndex((one) => one.id === id);
      const him = all[nth];
      if (!him) return undefined;
      /** Moved as far aside as he is at the height of a face. */
      const aside = (own: Sides, { face }: Seen): Sides => {
        const [x, y] = half(face);
        const [now] = inFrame(moved(inHis([x, y], at)), at);
        return { ...own, left: own.left + now - x, right: own.right + now - x };
      };
      const [out] = inFrame(shoulder, at);
      const [mid] = half(him.body);
      // Half way from there to where his hand hangs: that is about how far his trunk goes.
      const trunk =
        out < mid
          ? { ...him.body, left: (him.body.left + out) / 2 }
          : { ...him.body, right: (him.body.right + out) / 2 };
      for (const [i, one] of all.entries()) {
        if (i === nth) continue;
        const [was, is] =
          i < nth
            ? [hiddenPart(one, [him]), hiddenPart(one, [{ body: aside(trunk, one) }])]
            : [hiddenPart(him, [one]), hiddenPart({ face: aside(him.face, him) }, [one])];
        if (is <= look.figures.hidden || is <= was) continue;
        return i < nth
          ? `he stands before the face of "${one.id}"`
          : `"${one.id}" stands before his face`;
      }
      return undefined;
    },
  };
}

/** What is done where nobody says how. */
export function floorOf(body: Map<string, Part>, { motion }: Look): string {
  const { floor, deeds } = motion.acting;
  const isThere = (of: string | undefined) => of === undefined || body.has(of);
  return floor.find((name) => deeds[name]?.every(({ of }) => isThere(of))) ?? '';
}

/** One value on its way to another; with no seconds it is there at once. */
interface Leg {
  at: number;
  seconds: number;
  to: number;
  ease: string;
}
interface Track {
  first: number;
  legs: Leg[];
}
const restingAt = (key: string) => (key.startsWith('scale') ? 1 : 0);
const valueAt = ({ first, legs }: Track, second: number) => {
  let value = first;
  for (const { at, seconds, to, ease } of legs) {
    if (at > second) break;
    const isOver = second >= at + seconds;
    value = isOver ? to : value + (to - value) * easeOf(ease)((second - at) / seconds);
  }
  return value;
};
/** Where a value stays when all that is said of it is over. */
const goalOf = ({ first, legs }: Track) => legs.at(-1)?.to ?? first;

/**
 * What each part does over a scene, value by value, one leg after another: what begins goes on from
 * where the one before it is, whose rest and way back are then gone. So no two calls ever move the
 * same thing at once, and a page that starts in the middle is like one that was played up to there.
 */
function sequenceOf() {
  const all = new Map<string, { origin: Place; tracks: Map<string, Track> }>();
  const trackOf = (target: string, key: string): Track => {
    const track = all.get(target)?.tracks.get(key);
    return track ?? { first: restingAt(key), legs: [] };
  };
  /** Its origin is the same in all of a scene: GSAP keeps the difference when that changes. */
  const placed = (target: string, origin: Place, key: string) => {
    const own = all.get(target) ?? { origin, tracks: new Map<string, Track>() };
    all.set(target, own);
    const track = trackOf(target, key);
    own.tracks.set(key, track);
    return track;
  };
  return {
    all,
    trackOf,
    begin: (target: string, origin: Place, values: Record<string, number>) => {
      for (const [key, value] of Object.entries(values)) placed(target, origin, key).first = value;
    },
    go: (target: string, origin: Place, values: Record<string, number>, leg: Omit<Leg, 'to'>) => {
      const at = round(leg.at);
      for (const [key, value] of Object.entries(values)) {
        const track = placed(target, origin, key);
        const now = valueAt(track, at);
        track.legs = track.legs.filter((one) => one.at < at || (one.at === at && !one.seconds));
        const last = track.legs.at(-1);
        if (last && last.at + last.seconds > at) {
          Object.assign(last, { seconds: round(at - last.at), to: round(now) });
        }
        const [to, seconds] = [round(value), round(leg.seconds)];
        if (Math.abs(to - now) > 0.0005) track.legs.push({ at, seconds, to, ease: leg.ease });
      }
    },
  };
}

/** From when to when an actor does something in a scene, in seconds of the reel. */
interface Span {
  start: number;
  end: number;
  /** The next scene has him as he is drawn, so he comes to rest in time. */
  goesOn: boolean;
  /** Which of all he is: no two breathe or blink together. */
  nth: number;
  clear: Clear;
}

/** How somebody gets a thing or gives it away: the thing goes as his arm does. */
const GIVEN = 'power2.inOut';

/** The deeds that a scene's writer may call: the page does the others by itself. */
export function offeredDeeds({ motion: { acting, count } }: Look) {
  const own = [acting.take.deed, acting.blink.deed, count.lands];
  return Object.entries(acting.deeds).filter(([deed]) => !own.includes(deed));
}

/** How long some moves of a deed take. */
export const lastsIn = (moves: { at: number; seconds: number }[] = []) =>
  Math.max(0, ...moves.map(({ at, seconds }) => at + seconds));
/** How long it takes until his head and all his parts are back. */
export const restSeconds = (parts: number, { motion }: Look) =>
  motion.acting.pose.seconds + Math.max(0, parts - 1) * motion.acting.pose.apart;
/** How long something that he does takes, of one with so many parts; a pose or a reach then stays. */
export function secondsOf(act: Act, parts: number, look: Look): number {
  const { deeds, take, pose } = look.motion.acting;
  if ('deed' in act) return lastsIn(deeds[act.deed]);
  if ('mood' in act) {
    return Math.max(lastsIn(deeds[take.deed]), take.swaps + restSeconds(parts, look));
  }
  if ('moves' in act) return 0;
  if ('turns' in act) return restSeconds(Object.keys(act.turns).length, look);
  return 'rest' in act ? restSeconds(parts, look) : pose.apart + pose.seconds;
}

/**
 * All that somebody does in a scene, breathing and blinking with it: how he and what he holds stand
 * at its start, for a `gsap.set`, the calls, and what he cannot do.
 */
export function actsOf(
  { id, drawing, box, mood: first, partsIn, holds, isAlive }: Actor,
  acts: Act[],
  { start, end, goesOn, nth, clear }: Span,
  look: Look,
): { sets: [string, Values][]; calls: Call[]; findings: string[] } {
  const { deeds, pose, reach, take, breath, blink } = look.motion.acting;
  const { id: name, moods = {} } = drawing;
  const corner: Place = [box.middle[0] - box.size[0] / 2, box.middle[1] - box.size[1] / 2];
  const [left, top, width, height] = drawing.view ?? [...corner, ...box.size];
  const inPx = ([x, y]: Place): Place => [
    corner[0] + ((x - left) * box.size[0]) / width,
    corner[1] + ((y - top) * box.size[1]) / height,
  ];
  const feet: Place = [box.middle[0], corner[1] + box.size[1]];
  const onPage = (part: string) => part.replace(name, id);
  const turnsIn = (one: string | undefined) => moods[one ?? '']?.turns ?? {};

  let mood = first;
  let parts = partsIn(mood);
  const bodies = [{ from: start, parts }];
  const partsAt = (at: number) => bodies.findLast(({ from }) => from <= at + 0.001)?.parts ?? parts;
  const findings: string[] = [];
  const { all, trackOf, begin, go } = sequenceOf();
  const whole = `act-${id}`;
  /** Where his body is, or is on its way to: he leans, and he stands beside his place. */
  const bodyNow = () => ({
    turn: goalOf(trackOf(whole, 'rotation')),
    aside: goalOf(trackOf(whole, 'x')),
  });
  /** A part's degrees from how it is drawn; on the page they count from his first mood. */
  const drawnTurn = ({ id }: Part) => turnsIn(first)[id] ?? 0;
  const turnOf = (part: string) => {
    const own = parts.get(part);
    return own ? goalOf(trackOf(onPage(own.id), 'rotation')) + drawnTurn(own) : 0;
  };

  const calls: Call[] = [];
  const heldAt = (at: number) =>
    holds.filter(({ comes, goes }) => comes.at <= at && at < (goes?.at ?? Infinity));
  const armsNow = () =>
    [...parts].flatMap(([part, { joint, tip }]) =>
      part.startsWith('arm') ? [{ part, from: inPx(joint), end: inPx(tip) }] : [],
    );
  /** The hand that is nearest to it has it. */
  const armOf = ({ box: { middle } }: Hold) => {
    const off = ({ end: [x, y] }: { end: Place }) => Math.hypot(x - middle[0], y - middle[1]);
    return armsNow().toSorted((a, b) => off(a) - off(b))[0];
  };
  const moveBody = (values: Record<string, number>, leg: Omit<Leg, 'to'>) => {
    go(whole, feet, values, leg);
  };
  const turn = (part: string, to: number, leg: Omit<Leg, 'to'>, size = 1) => {
    const own = parts.get(part);
    if (!own) return;
    const isArm = part.startsWith('arm');
    const values = { rotation: to - drawnTurn(own), ...(isArm && { scale: size }) };
    go(onPage(own.id), own.joint, values, leg);
  };
  /** The head leads, and one arm follows the other. */
  const inTurn = (some: string[]) =>
    some.toSorted((a, b) => Number(b === 'head') - Number(a === 'head'));

  /** Whether it lies left or right of him. */
  const sideOf = (some: Place[]) => {
    const xs = some.map(([x]) => x);
    return (Math.min(...xs) + Math.max(...xs)) / 2 < box.middle[0] ? -1 : 1;
  };
  /** So far up, as a share of his height, that his head stays below the words. */
  const upTo = (up: number, at: number): number => {
    const high = valueAt(trackOf(whole, 'scaleY'), at) * breath.high;
    const isSeen = clear.hand([feet[0], feet[1] - (high + up) * box.size[1]], at);
    return up <= 0 || isSeen ? up : upTo(Math.max(0, up - 0.01), at);
  };
  const play = (deed: string, from: number, to?: Place[]) => {
    const side = to ? sideOf(to) : 1;
    /** Where it was before this deed: there it goes back to. */
    const before = new Map<string, number>();
    for (const { of, wide, high, up, aside, turn: by, ...one } of deeds[deed] ?? []) {
      const leg = { ...one, at: from + one.at };
      const part = of === undefined ? undefined : partsAt(leg.at).get(of);
      if (of !== undefined && !part) continue;
      const target = part ? onPage(part.id) : whole;
      const was = (key: string) => {
        const known = before.get(target + key) ?? goalOf(trackOf(target, key));
        before.set(target + key, known);
        return known;
      };
      const tall = part ? height : box.size[1];
      const values = {
        ...(wide !== undefined && { scaleX: wide }),
        ...(high !== undefined && { scaleY: high }),
        ...(aside !== undefined && { x: was('x') + aside * tall * side }),
        ...(up !== undefined && { y: -(part ? up : upTo(up, leg.at + leg.seconds)) * tall }),
        ...(by !== undefined && { rotation: was('rotation') + by * side }),
      };
      go(target, part ? part.joint : feet, values, leg);
    }
  };

  /** Points along an arm that is turned so far, and seen so many times as long. */
  const alongArm = (part: string, by: number, size = 1): Place[] => {
    const arm = armsNow().find((one) => one.part === part);
    if (!arm) return [];
    const { from, end } = arm;
    return [0.25, 0.5, 0.75, 1].map((share) => around(from, between(from, end, share * size), by));
  };
  /** The middle, the corners and the sides of all that he then has in that hand. */
  const inHand = (part: string, by: number, at: number, size = 1): Place[][] =>
    heldAt(at).flatMap((one) => {
      const arm = armOf(one);
      if (arm?.part !== part) return [];
      const [x, y] = around(arm.from, between(arm.from, one.box.middle, size), by);
      // As much of it may be covered as of a face.
      const [wide, high] = one.box.size.map((size) => size * (0.5 - look.figures.hidden)) as Place;
      const sides = [-1, 0, 1].flatMap((a) => [-1, 0, 1].map((b): Place => [a, b]));
      return [sides.map(([a, b]): Place => [x + a * wide, y + b * high])];
    });
  const heldWell = (all: Place[][], at: number) =>
    all.flatMap((points) => clear.held(points, at) ?? []).at(0);
  /** With his body turned and beside its place. */
  const standing = ({ turn, aside }: ReturnType<typeof bodyNow>) => {
    return (point: Place): Place => {
      const [x, y] = around(feet, point, turn);
      return [x + aside, y];
    };
  };

  /** What is nearest to `asked` and keeps an arm out of what it may not cover; else as it is now. */
  const allowed = (part: string, asked: number, at: number): number => {
    if (part === 'head') return within(asked, pose.head);
    const own = parts.get(part);
    if (!own || !part.startsWith('arm')) return asked;
    const [least, most] = part.endsWith('right') ? [-pose.arm[1], -pose.arm[0]] : pose.arm;
    const [then, stands] = [at + pose.apart + pose.seconds, standing(bodyNow())];
    const isFree = (by: number) => {
      const points = alongArm(part, by).map(stands);
      const held = inHand(part, by, at).map((all) => all.map(stands));
      return (
        clear.arm(points, then) === undefined &&
        points.slice(-1).every((hand) => clear.hand(hand, then)) &&
        heldWell(held, then) === undefined
      );
    };
    const free = Array.from({ length: most - least + 1 }, (_, i) => least + i).filter(isFree);
    return free.toSorted((a, b) => Math.abs(a - asked) - Math.abs(b - asked))[0] ?? turnOf(part);
  };
  /** How far his mood turns a part; an arm only so far that what it holds, or gets, is seen well. */
  const restOf = (part: string, at: number): number => {
    let by = turnsIn(mood)[parts.get(part)?.id ?? ''] ?? 0;
    while (by !== 0 && heldWell(inHand(part, by, at), at) !== undefined) {
      by = Math.sign(by) * Math.max(0, Math.abs(by) - 2);
    }
    return by;
  };
  /** As his mood has him. */
  function comeToRest(at: number, seconds: number, ease: string) {
    for (const [i, part] of inTurn([...parts.keys()]).entries()) {
      turn(part, restOf(part, at), { at: at + i * pose.apart, seconds, ease });
    }
    moveBody({ rotation: 0, x: 0 }, { at, seconds, ease });
  }

  /** How an arm is turned and how long it is seen with its hand `way` px from its shoulder. */
  const aimed = (
    { from, end }: ReturnType<typeof armsNow>[number],
    [x, y]: Place,
    range: Place,
    tilt = 0,
  ) => {
    const [drawnX, drawnY] = [end[0] - from[0], end[1] - from[1]];
    const by = (Math.atan2(y, x) - Math.atan2(drawnY, drawnX)) / RAD - tilt;
    return {
      by: by - 360 * Math.round(by / 360),
      size: within(Math.hypot(x, y) / Math.hypot(drawnX, drawnY), range),
    };
  };
  const reachTo = (to: Place[], at: number, call: string) => {
    const side = sideOf(to);
    const [arm] = armsNow().toSorted((a, b) => side * (b.from[0] - a.from[0]));
    if (!arm) return;
    const { part, from, end } = arm;
    const off = ([x, y]: Place) => Math.hypot(x - from[0], y - from[1]);
    const [{ seconds, apart }, ease] = [pose, 'power2.out'];
    const then = at + apart + seconds;
    // He touches it where that is seen; what stands lower than that is touched there.
    const seen = to.filter((point) => clear.hand(point, then));
    const goal = (seen.length > 0 ? seen : to).reduce((a, b) => (off(b) < off(a) ? b : a));
    const [least, most] = reach.arm.map((times) => times * off(end)) as Place;
    const wayAt = (degrees: number): Place => {
      const [x, y] = around(feet, from, side * degrees);
      return [goal[0] - x, goal[1] - y];
    };

    let lean = 0;
    while (lean < reach.lean && Math.hypot(...wayAt(lean)) > most) lean += 1;
    const [across, down] = wayAt(lean);
    const far = Math.hypot(across, down);
    // One step on, or back, until the hand just gets there.
    const need = within(far, [least, most]);
    const aside = need === far ? 0 : across - side * Math.sqrt(Math.max(0, need ** 2 - down ** 2));
    let body = { turn: side * lean, aside };
    let hand = aimed(arm, [across - aside, down], reach.arm, body.turn);

    const stands = standing(body);
    const others = armsNow().flatMap((one) => (one.part === part ? [] : [one.part]));
    const held = [
      ...inHand(part, hand.by, at, hand.size),
      // What is not seen well in the other hand without this is not for him to mend.
      ...others
        .flatMap((one) => inHand(one, turnOf(one), at))
        .filter((points) => clear.held(points, then) === undefined),
    ];
    const why =
      clear.body(stands, from, then) ??
      clear.arm(alongArm(part, hand.by, hand.size).map(stands), then) ??
      heldWell(
        held.map((points) => points.map(stands)),
        then,
      );
    if (why !== undefined) {
      findings.push(
        `${call}: when his hand gets there, ${why}: let him show it from his place, with act.look and act.pose, or let somebody nearer do it`,
      );
      body = { turn: 0, aside: 0 };
      moveBody({ rotation: 0, x: 0 }, { at, seconds, ease });
      hand = { by: allowed(part, aimed(arm, wayAt(0), reach.arm).by, at), size: 1 };
    }
    turn('head', side * reach.head, { at, seconds, ease });
    play(reach.deed, at, to);
    if (body.aside !== 0) {
      moveBody({ y: -reach.up * box.size[1] }, { at, seconds: seconds / 2, ease });
      moveBody({ y: 0 }, { at: at + seconds / 2, seconds: seconds / 2, ease: 'power2.in' });
    }
    moveBody({ rotation: body.turn, x: body.aside }, { at, seconds, ease });
    turn(part, hand.by, { at: at + apart, seconds, ease }, hand.size);
  };
  /** What he holds, or else a hand, goes just below that part of his face. */
  const lift = (part: string, at: number) => {
    const own = parts.get(part);
    if (!own) return;
    const [x, y] = inPx(own.joint);
    const held = heldAt(at).flatMap((one) => {
      const arm = armOf(one);
      return arm ? [{ ...arm, end: one.box.middle, half: one.box.size[1] / 2 }] : [];
    });
    const free = armsNow().slice(-1);
    const hands = held.length > 0 ? held : free.map((arm) => ({ ...arm, half: 0 }));
    for (const [i, { half, ...arm }] of hands.entries()) {
      const way: Place = [x - arm.from[0], y + half - arm.from[1]];
      const { by, size } = aimed(arm, way, [reach.fold, reach.arm[1]]);
      const leg = { at: at + i * pose.apart, seconds: pose.seconds, ease: 'power2.out' };
      turn(arm.part, by, leg, size);
    }
  };
  const become = (to: string, at: number) => {
    const swap = at + take.swaps;
    if (!moods[to]) {
      play(take.deed, at);
      return;
    }
    bodies.push({ from: swap, parts: partsIn(to) });
    // The new eyes are as shut as the old ones were.
    for (const { of = '', high, at: from, seconds } of deeds[take.deed] ?? []) {
      const [old, is] = [partsAt(at).get(of), partsAt(swap).get(of)];
      if (!is || old?.id === is.id || high === undefined || from + seconds > take.swaps) continue;
      go(onPage(is.id), is.joint, { scaleY: high }, { at: swap, seconds: 0, ease: 'none' });
    }
    play(take.deed, at);
    const show = (which: string, opacity: number): Call => ({
      ...{ method: 'set', targets: [`#${id} [data-${which}]`], vars: [{ opacity }], at: swap },
    });
    const own = show(`mood~='${to}'`, 1);
    own.targets.push(`#${id} [data-lent~='${to}']`);
    calls.push(show('mood', 0), own);
    mood = to;
    parts = partsIn(mood);
    comeToRest(swap, pose.seconds, pose.ease);
  };

  /** The arm that has each thing, from when it is there. */
  const holders = new Map<Hold, string>();
  const takes = (one: Hold) => {
    const arm = armOf(one)?.part;
    if (arm !== undefined) holders.set(one, arm);
    return arm ?? '';
  };
  // What he holds from the start on is in his hand before the scene is seen, and so is his arm.
  for (const one of holds) if (one.comes.at <= start) takes(one);
  for (const [part, own] of parts) {
    const off = restOf(part, start) - drawnTurn(own);
    if (off !== 0) begin(onPage(own.id), own.joint, { rotation: off });
  }

  const events = [
    ...holds.flatMap((one) => {
      const { comes, goes } = one;
      const come = () => {
        comeToRest(comes.at, pose.seconds, pose.ease);
        const arm = takes(one);
        if (comes.seconds > 0) turn(arm, restOf(arm, comes.at), { ...comes, ease: GIVEN });
      };
      const leave = () => {
        comeToRest(goes?.at ?? end, pose.seconds, pose.ease);
      };
      return [
        ...(comes.at > start ? [{ ...comes, does: come }] : []),
        ...(goes ? [{ ...goes, does: leave }] : []),
      ];
    }),
    ...acts.map((act) => ({
      ...{ at: act.at, seconds: secondsOf(act, parts.size, look) },
      does: () => {
        doIt(act);
      },
    })),
  ];
  function doIt(act: Act) {
    const { at } = act;
    if ('deed' in act) play(act.deed, at, act.to);
    else if ('mood' in act) become(act.mood, at);
    else if ('rest' in act) comeToRest(at, pose.seconds, 'power2.inOut');
    else if ('moves' in act) {
      const arms = heldAt(at).map((one) => parts.get(armOf(one)?.part ?? ''));
      if (arms.some((arm) => arm && act.moves.includes(`#${onPage(arm.id)}`))) {
        findings.push(
          `${act.call ?? ''}: he holds something in that hand, and it does not go along with a call of yours: move that arm by act.pose or act.reach`,
        );
      }
    } else if ('turns' in act) {
      for (const [i, part] of inTurn(Object.keys(act.turns)).entries()) {
        const leg = { at: at + i * pose.apart, seconds: pose.seconds, ease: pose.ease };
        turn(part, allowed(part, act.turns[part] ?? 0, at), leg);
      }
    } else if (typeof act.reach === 'string') lift(act.reach, at);
    else reachTo(act.reach, at, act.call ?? '');
  }
  if (isAlive) {
    // A blink would spoil what he does.
    const busy = events.map(({ at, seconds }): Place => [at, at + seconds]);
    const shut = lastsIn(deeds[blink.deed]);
    for (let at = start + blink.first * (1 + 0.45 * nth); at + shut < end - 0.1;) {
      const from = at;
      const over = busy.filter(([a, b]) => from < b && from + shut > a).map(([, b]) => b);
      if (over.length > 0) at = Math.max(...over) + 0.2;
      else {
        events.push({
          ...{ at, seconds: shut },
          does: () => {
            play(blink.deed, from);
          },
        });
        at += blink.every * (1 + 0.13 * nth);
      }
    }
  }
  for (const { does } of events.toSorted((a, b) => a.at - b.at)) does();

  if (goesOn) {
    const lasts = restSeconds(parts.size, look);
    const share = Math.min(1, (end - start) / lasts);
    /** What does not get there of itself is brought there in time. */
    const back = (target: string, origin: Place, turned: number, nth: number) => {
      for (const [key, track] of all.get(target)?.tracks ?? []) {
        const to = key === 'rotation' ? turned : restingAt(key);
        const isOver = track.legs.every(({ at, seconds }) => at + seconds <= end);
        if (isOver && Math.abs(goalOf(track) - to) < 0.001) continue;
        const at = end - share * (lasts - nth * pose.apart);
        const leg = { at, seconds: share * pose.seconds, ease: 'power2.inOut' };
        go(target, origin, { [key]: to }, leg);
      }
    };
    back(whole, feet, 0, 0);
    for (const [i, name] of inTurn([...parts.keys()]).entries()) {
      const part = parts.get(name);
      if (part) back(onPage(part.id), part.joint, restOf(name, end) - drawnTurn(part), i);
    }
  }

  /** What an arm does in all of the scene, in degrees from how it is drawn, whatever its id in a mood. */
  const armTrack = (name: string, key: string): Track => {
    let first: number | undefined;
    let old: string | undefined;
    const legs = bodies.flatMap(({ from, parts }, i): Leg[] => {
      const part = parts.get(name);
      if (!part) return [];
      const until = bodies[i + 1]?.from ?? Infinity;
      const track = trackOf(onPage(part.id), key);
      const more = key === 'rotation' ? drawnTurn(part) : 0;
      first ??= track.first + more;
      const isOther = old !== undefined && old !== part.id;
      old = part.id;
      return [
        ...(isOther
          ? [{ at: from, seconds: 0, to: valueAt(track, from) + more, ease: 'none' }]
          : []),
        ...track.legs
          .filter(({ at }) => at < until && (i === 0 || at >= from))
          .map((leg) => ({ ...leg, to: leg.to + more })),
      ];
    });
    return { first: first ?? restingAt(key), legs };
  };
  // What he holds does what his body and that arm do, and stays upright and as large as it is.
  for (const [one, arm] of holders) {
    const { comes, goes, scale } = one;
    const there = comes.at + comes.seconds;
    const along = (
      target: string,
      origin: Place,
      key: string,
      track: Track,
      as: (value: number) => number,
    ) => {
      const to = (value: number) => ({ [key]: as(value) });
      if (comes.at <= start) begin(target, origin, to(track.first));
      else go(target, origin, to(valueAt(track, there)), { ...comes, ease: GIVEN });
      for (const leg of track.legs) {
        const [over, at] = [leg.at + leg.seconds, Math.max(leg.at, there)];
        if (over < there || leg.at >= (goes?.at ?? Infinity)) continue;
        go(target, origin, to(leg.to), { ...leg, at, seconds: over - at });
      }
      if (goes) go(target, origin, { [key]: restingAt(key) }, { ...goes, ease: GIVEN });
    };
    for (const [key, track] of all.get(whole)?.tracks ?? []) {
      const isWay = key === 'x' || key === 'y';
      along(`with-${one.id}`, one.own(feet), key, track, (n) => (isWay ? n * scale : n));
    }
    const from = armsNow().find(({ part }) => part === arm)?.from;
    if (!from) continue;
    const [turns, size] = [armTrack(arm, 'rotation'), armTrack(arm, 'scale')];
    const middle = one.own(one.box.middle);
    along(`hand-${one.id}`, one.own(from), 'rotation', turns, (n) => n);
    along(`hand-${one.id}`, one.own(from), 'scale', size, (n) => n);
    along(`held-${one.id}`, middle, 'rotation', turns, (n) => -n);
    along(`held-${one.id}`, middle, 'scale', size, (n) => 1 / n);
  }

  const sets = [...all].flatMap(([target, { origin, tracks }]): [string, Values][] => {
    const values = [...tracks].filter(([key, { first }]) => first !== restingAt(key));
    const isStill = values.length === 0 && [...tracks.values()].every(({ legs }) => !legs.length);
    const own = Object.fromEntries(values.map(([key, { first }]) => [key, round(first)]));
    return isStill ? [] : [[target, { svgOrigin: spot(origin), ...own }]];
  });
  for (const [target, { tracks }] of all) {
    const own = new Map<string, Call>();
    for (const [key, { legs }] of tracks) {
      for (const { at, seconds, to, ease } of legs) {
        const same = [at, seconds, ease].join(' ');
        const isSet = seconds === 0;
        const call: Call = own.get(same) ?? {
          ...{ method: isSet ? 'set' : 'to', targets: [`#${target}`], at },
          vars: [isSet ? {} : { duration: seconds, ease }],
        };
        Object.assign(call.vars[0] ?? {}, { [key]: to });
        own.set(same, call);
      }
    }
    for (const call of own.values()) {
      const vars = JSON.stringify(call.vars);
      const same = calls.find(
        (one) =>
          one.at === call.at && one.method === call.method && JSON.stringify(one.vars) === vars,
      );
      if (same) same.targets.push(...call.targets);
      else calls.push(call);
    }
  }
  const isTween = ({ method }: Call) => Number(method !== 'set');
  calls.sort((a, b) => a.at - b.at || isTween(a) - isTween(b));
  if (!isAlive) return { sets, calls, findings };

  // From rest to rest, however long the scene is.
  const times = 2 * Math.max(1, Math.round((end - start) / (breath.seconds * (2 + 0.3 * nth))));
  const each = (end - start) / times;
  const breathes = (target: string, origin: Place) => {
    const vars = {
      ...{ scaleY: breath.high, svgOrigin: spot(origin), duration: round(each) },
      ease: `steps(${String(Math.max(1, Math.round(each * breath.perSecond)))})`,
      ...{ yoyo: true, repeat: times - 1 },
    };
    calls.push({ method: 'to', targets: [`#${target}`], vars: [vars], at: round(start) });
  };
  breathes(`breath-${id}`, feet);
  for (const one of heldAt(start).filter(({ goes }) => (goes?.at ?? end) >= end)) {
    breathes(`along-${one.id}`, one.own(feet));
  }
  return { sets, calls, findings };
}
