// What happens in a scene of a story with figures, from its start to its end: who does what, in
// names alone. Code says when, and where everybody then stands.
import { z } from 'zod';
import { withBack } from './camera.ts';
import { light, lightOf } from './light.ts';
import type { Look } from './page.ts';
import type { Place, Script, Step } from './script.ts';
import { LITTLE, LONGEST_STILL } from './script-check.ts';
import { groundOf, memberOf, namesOf, startsOf, stillsOf, type Stand } from './stand.ts';
import { distance, endOf, half } from './states.ts';
import type { Plan, PlanScene, Standings, Tale } from './tale.ts';

export const text = z.string().min(1);
/** "wall clock" is taken as "wall-clock": a space is not worth a call. */
export const name = z
  .string()
  .transform((said) => said.trim().replace(/\s+/g, '-'))
  .pipe(z.string().regex(/^[a-z][\w-]*$/i, 'use letters, digits and "-", a letter first'))
  // Such as "constructor": every object of the language has it, so he would always be there.
  .refine((said) => !(said in {}), 'it may not be this word: take another name');

const seen = {
  /** What the viewer sees and understands from it. */
  reads: text,
  /** Where it does not follow of itself: together with the step before, or only when that is over. */
  when: z.enum(['with', 'after']).nullish(),
};
const told = {
  ...seen,
  what: z.union([name, z.array(name).min(1)]).transform((one) => [one].flat()),
};
const mood = name.nullish();
export const act = z.discriminatedUnion('do', [
  /** `at` is a spot or who holds it; `from` a side of the frame, or somebody out of whom it comes. */
  z.object({ ...told, do: z.literal('come'), at: name, mood, from: name.nullish() }),
  z.object({ ...told, do: z.literal('go'), at: name, mood }),
  z.object({ ...told, do: z.literal('leave'), to: name.nullish() }),
  z.object({ ...told, do: z.literal('become'), mood: name }),
  /** It ends as it began. */
  z.object({ ...told, do: z.literal('act'), how: text }),
  /** The camera goes near to somebody who is there; it shows the whole again; a jolt. */
  z.object({ ...seen, do: z.literal('push'), to: name }),
  z.object({ ...seen, do: z.enum(['pull', 'shake']) }),
  /** The whole place gets another light. */
  z.object({ ...seen, do: z.literal('light'), to: light }),
]);
export type Act = z.infer<typeof act>;
const spotEach = z.looseObject({ what: z.array(name), at: z.array(name) });
/** Several with a spot for each are a step for each, together. */
function oneSpotEach(step: unknown): unknown[] {
  const { data } = spotEach.safeParse(step);
  if (data?.what.length !== data?.at.length || !data) return [step];
  return data.what.map((what, i) => ({
    ...{ ...data, what, at: data.at[i] },
    ...(i > 0 && { when: 'with' }),
  }));
}
export const steps = z
  .array(z.unknown())
  .transform((all) => all.flatMap(oneSpotEach))
  .pipe(z.array(act).min(1));
/** Who does something in a step: in one of the camera's or of the light nobody. */
export const whoIn = (step: Act): string[] => ('what' in step ? step.what : []);
/** Whom it needs besides: who gives or takes, who is gone near to. A side of the frame may be among them. */
export const othersIn = (step: Act): string[] =>
  [
    step.do === 'come' || step.do === 'go' ? step.at : undefined,
    step.do === 'come' ? step.from : undefined,
    step.do === 'leave' || step.do === 'push' ? step.to : undefined,
  ].flatMap((one) => one ?? []);

export const actsShape = z.object({
  /** Seconds of a change of mood, of a deed, of a move of the camera and of a jolt. */
  become: z.number(),
  act: z.number(),
  camera: z.number(),
  shake: z.number(),
  /** The next step begins when so much of one is done; after a mood or a deed nothing for `rest`. */
  begins: z.number(),
  rest: z.number(),
  /** Several that do the same begin so much of its time one after another: no crowd moves as one. */
  apart: z.number(),
  /** How large one is while it is still within the one it comes out of, or goes into. */
  within: z.number(),
  /** Of the biggest scene: stillness before its main one does something, and how much slower it is. */
  still: z.number(),
  slower: z.number(),
});

/** Who is where after a step; who leaves takes along what he holds. */
export function afterAct(all: Standings, step: Act): Standings {
  const now = { ...all };
  const what = whoIn(step);
  for (const id of what) {
    const { at = '', mood } = now[id] ?? {};
    if (step.do === 'come' || step.do === 'go') now[id] = { at: step.at, mood: step.mood ?? mood };
    if (step.do === 'become') now[id] = { at, mood: step.mood };
  }
  if (step.do !== 'leave') return now;
  return Object.fromEntries(
    Object.entries(now).filter(([id, { at }]) => !what.includes(id) && !what.includes(at)),
  );
}

/** Everybody at the end of each step of a scene; of one that has none yet, at its end. */
export function throughOf({ steps, last }: Pick<PlanScene, 'steps' | 'last'>, start: Standings) {
  const all: Standings[] = [];
  for (const step of steps ?? []) all.push(afterAct(all.at(-1) ?? start, step));
  return steps ? all : [last];
}

/**
 * The steps that lead from the one end of a scene to the other, where nobody has written any: so
 * that nobody holds what he takes away with him, and nothing comes into a hand that is not there.
 */
export function plainActs(scene: PlanScene, start: Standings): Act[] {
  const { last, main, happens: reads } = scene;
  const { first, last: to } = lightOf(scene);
  const told = (id: string) => ({ what: [id], reads });
  const isGone = (id = '') => id in start && !(id in last);
  const leaves = Object.keys(start).filter((id) => isGone(id) && !isGone(start[id]?.at));
  const hands = (id: string) => Object.keys(last).some((one) => start[one]?.at === id);
  const changes = Object.entries(last).flatMap(([id, { at, mood }]): Act[] => {
    const old = start[id];
    if (!old) return [{ ...told(id), do: 'come', at, ...(mood && { mood }) }];
    if (old.at !== at) return [{ ...told(id), do: 'go', at, ...(mood && { mood }) }];
    return mood && old.mood !== mood ? [{ ...told(id), do: 'become', mood }] : [];
  });
  const isLeft = (at: string) =>
    Object.entries(last).some(([id, to]) => start[id]?.at === at && to.at !== at);
  // First who leaves with empty hands, so that there is room; then who comes, for he is what moves
  // the others; a new mood answers what has come. Who holds something leaves, or is taken into a
  // hand, only when that is out of his own.
  const rank = (step: Act) => {
    if (step.do === 'become') return 6;
    const isTaken = 'at' in step && step.at in last;
    if ((step.do === 'leave' || isTaken) && whoIn(step).some(hands)) return 5;
    if (step.do === 'leave') return 0;
    if (isTaken) return 4;
    if (step.do !== 'come') return 2;
    return isLeft(step.at) ? 3 : 1;
  };
  const all = [...leaves.map((id): Act => ({ ...told(id), do: 'leave' })), ...changes];
  if (all.length === 0) all.push({ ...told(main), do: 'act', how: reads });
  all.sort((a, b) => rank(a) - rank(b));
  // It comes of what is done.
  return to === first ? all : [...all, { do: 'light', to, reads }];
}

const isDeed = (step: Act) => step.do === 'act' || step.do === 'become';
const hasMood = (step: Act) => 'mood' in step && Boolean(step.mood);
/** Whom a step moves or needs: who does it, what he holds, who gives or takes, who is gone near to. */
function touchedBy(step: Act, there: Standings): string[] {
  const who = whoIn(step);
  const others = othersIn(step);
  return Object.entries(there)
    .filter(([id, { at }]) => who.includes(id) || who.includes(at) || others.includes(id))
    .map(([id]) => id);
}

/**
 * When the steps of a scene begin, in seconds from where its picture stands, and how long each
 * takes: as HyperFrames has it, the next begins while one is still under way, but what answers it
 * waits until it is over; so does all that is about somebody of an earlier step; and after every
 * deed there is time to take it in.
 */
export function pacedBy(
  scene: PlanScene,
  start: Standings,
  { motion }: Look,
  cast: Pick<Plan, 'cast'>,
) {
  const { acts, arrive, travel, leave, light, count } = motion;
  const long = {
    ...{ come: arrive.seconds, go: travel.seconds, leave: leave.seconds },
    ...{ become: acts.become, act: acts.act, shake: acts.shake },
    ...{ push: acts.camera, pull: acts.camera, light: light.seconds },
  };
  const steps = scene.steps ?? plainActs(scene, start);
  const own = scene.biggest ? steps.findIndex((step) => whoIn(step).includes(scene.main)) : -1;
  // The stillness is before all that goes together with it.
  const main = steps.findLastIndex(({ when }, i) => i <= own && (i === 0 || when !== 'with'));
  const all = [start, ...throughOf({ steps, last: scene.last }, start)];
  const touched = steps.map((step, i) => touchedBy(step, { ...all[i], ...all[i + 1] }));
  const paced: { at: number; seconds: number; over: number }[] = [];
  /** When the camera is still again, and the light: each goes one way at a time. */
  const still = { camera: 0, light: 0 };
  /** The first of those that go together. */
  let first = 0;
  for (const [i, step] of steps.entries()) {
    const [before, last] = [steps[i - 1], paced.at(-1)];
    const what = whoIn(step);
    // A new picture whose first step is a `push` begins near.
    const isNear = i === 0 && step.do === 'push' && scene.first;
    const counts = step.do === 'become' && what.some((id) => memberOf(cast, id)?.size === 'number');
    const slow = long[step.do] * (scene.biggest ? acts.slower : 1);
    const seconds = isNear ? 0 : counts ? count.seconds : slow;
    if (step.when !== 'with') first = i;
    let at = 0;
    if (before && last) {
      // Both come of what was done before.
      const isJolt = step.do === 'shake' || step.do === 'light';
      const isBrought = step.do === 'come' && before.do === 'come' && before.what.includes(step.at);
      if (step.when === 'with') at = last.at + acts.apart * last.seconds;
      else if (step.when === 'after' || isDeed(step) || isJolt) at = last.over;
      else at = last.at + acts.begins * last.seconds;
      for (const [j, { over }] of paced.entries()) {
        const [isTogether, earlier] = [j >= first, steps[j]];
        if (!earlier) continue;
        const isSame = touched[j]?.some((id) => touched[i]?.includes(id));
        // One can do something on his way, once he is there, and what he brings comes with him.
        const isTwice = earlier.do === step.do || (hasMood(earlier) && hasMood(step));
        const isDoing = (isDeed(earlier) || isDeed(step)) && !isTwice && earlier.do !== 'come';
        if (isSame && !(isTogether && (isDoing || isBrought))) at = Math.max(at, over);
        if (isDeed(earlier) && !isTogether && !isJolt) at = Math.max(at, over + acts.rest);
      }
    }
    if (i === main) at = Math.max(0, ...paced.map(({ over }) => over)) + acts.still;
    if (what.length === 0) {
      const own = step.do === 'light' ? 'light' : 'camera';
      at = Math.max(at, still[own]);
      still[own] = at + seconds;
    }
    paced.push({
      at,
      seconds,
      over: at + seconds * (1 + acts.apart * Math.max(0, what.length - 1)),
    });
  }
  return { paced, over: Math.max(...paced.map(({ over }) => over)) };
}

const round = (n: number) => Math.round(100 * n) / 100;
/** So that what waits for something never begins before its end, a beginning goes up and a length down. */
const [up, down] = [
  (n: number) => Math.max(0, Math.ceil(100 * n - 0.001)) / 100,
  (n: number) => Math.floor(100 * n + 0.001) / 100,
];

/** Where nothing begins and nothing is under way for longer than a scene may stand still. */
export function stillsIn(
  steps: { begins: number; seconds: number }[],
  { lands, duration }: { lands: number; duration: number },
): { from: number; to: number }[] {
  let from = lands;
  return [...steps, { begins: duration, seconds: 0 }].flatMap(({ begins, seconds }) => {
    const gap = { from, to: begins };
    from = Math.max(from, begins + seconds);
    return gap.to - gap.from > LONGEST_STILL + LITTLE ? [gap] : [];
  });
}

/**
 * The steps of a scene with their seconds, spread over the time it has. Where nobody has written any,
 * code does, with the same time before and after each; and as long as it would stand still for too
 * long, its main one does something once more.
 */
export function timed(
  {
    scene,
    start,
    duration,
    cast,
  }: { scene: PlanScene; start: Standings; duration: number } & Pick<Plan, 'cast'>,
  { lands, stays }: { lands: number; stays: number },
  look: Look,
): Tale['scenes'][number]['steps'] {
  const has = duration - lands;
  function spread(steps: Act[]) {
    const { paced, over } = pacedBy({ ...scene, steps }, start, look, { cast });
    const [spare, part] = [Math.max(0, has - over - stays), Math.min(1, has / (over + stays))];
    const even = Math.max(0, has - over) / (steps.length + 1);
    const each = scene.steps ? spare / steps.length : Math.min(even, spare / steps.length);
    let gaps = scene.steps ? 0 : 1;
    return steps.map((step, i) => {
      if (i > 0 && step.when !== 'with') gaps += 1;
      const { at = 0, seconds = 0 } = paced[i] ?? {};
      // What takes no time says how the scene begins.
      const begins = seconds === 0 ? 0 : up(lands + part * at + each * gaps);
      return { ...step, begins, seconds: down(part * seconds) };
    });
  }
  if (scene.steps) return spread(scene.steps);
  const steps = plainActs(scene, start);
  const { main, last, happens } = scene;
  let made = spread(steps);
  while (
    main in last &&
    steps.length < duration &&
    stillsIn(made, { lands, duration }).length > 0
  ) {
    steps.push({ do: 'act', what: [main], how: happens, reads: happens });
    made = spread(steps);
  }
  return made;
}

/**
 * A story with figures as a script like any other: everybody a thing with a box, every step with its
 * place in px. So the drawings, the page and the writers of its scenes know one form only.
 */
export function scriptOf(tale: Tale, look: Look): Script {
  const { travel, leave } = look.motion;
  const { apart } = look.motion.acts;
  const stills = stillsOf(tale, look);
  const [seen, starts] = [stills.flat(2), startsOf(tale.scenes)];
  const high = ({ box }: Pick<Stand, 'box'>) => box.bottom - box.top;
  const largest = (of: string) => Math.max(...seen.filter((one) => one.of === of).map(high));
  /** Where everybody was left, and in which mood: before all, as he is drawn. */
  const left = new Map<string, Pick<Stand, 'box' | 'mood'>>();
  const points: Script['points'] = {};
  const things = tale.cast.flatMap((member): Script['things'] =>
    namesOf(member).flatMap((id): Script['things'] => {
      const first = seen.find((one) => one.id === id);
      if (!first) return [];
      const [mood] = Object.keys(member.moods ?? {});
      const [x, y] = half(first.box);
      const tall = largest(member.id);
      const wide = ((first.box.right - first.box.left) * tall) / high(first);
      const [right, bottom] = [x + wide / 2, y + tall / 2];
      points[id] = [x, y];
      left.set(id, { mood, box: { left: right - wide, right, top: bottom - tall, bottom } });
      const { is, look, size: figure, moods } = member;
      const size: [number, number] = [wide, tall];
      return [{ id, kind: 'object', points: [id], size, look, is, figure, moods }];
    }),
  );
  const isAt = (a: Pick<Stand, 'box'>, b: Pick<Stand, 'box'>) =>
    distance(half(a.box), half(b.box)) < 0.5 && Math.abs(high(a) - high(b)) < 0.5;
  /** Where the middle of somebody is then, and how large he is of what is drawn. */
  const goalOf = (now: Stand) => ({ to: half(now.box), scale: high(now) / largest(now.of) });
  /** What takes no time before a scene: its people are put where they are first seen, in their mood. */
  function put(now: Stand, old: Pick<Stand, 'box' | 'mood'> | undefined, reads: string): Step[] {
    const told = { what: [now.id], at: 0, seconds: 0, reads };
    const { mood } = now;
    return [
      ...(old && isAt(now, old) ? [] : [{ ...told, do: 'move' as const, ...goalOf(now) }]),
      ...(mood && old?.mood !== mood ? [{ ...told, do: 'become' as const, mood }] : []),
    ];
  }

  const scenes = tale.scenes.map((scene, i): Script['scenes'][number] => {
    const [start = [], ...after] = stills[i] ?? [];
    const { happens } = scene;
    const steps = start.flatMap((one) => put(one, left.get(one.id), happens));
    for (const { id, box, mood } of start) left.set(id, { box, mood });
    /** Those who come, as they come in, and until when; and the last way of each that has gone one. */
    const coming = new Map<
      string,
      { now: Stand; old: Pick<Stand, 'box' | 'mood'> | undefined; over: number }
    >();
    const ways = new Map<string, { step: Extract<Step, { do: 'move' }>; from: Stand['box'] }>();
    const holds: NonNullable<Script['scenes'][number]['holds']> = [];
    /** Where what somebody holds then is, of his height: held elsewhere, it is in the other hand. */
    const places = new Map<string, Place>();
    /** From `at` on it goes into these hands, or out of any. */
    function given({ id, box }: Stand, by: Stand | undefined, at: number, seconds: number): void {
      const old = holds.findLast((one) => one.what === id && !one.goes);
      const [[x, y], [toX, toY]] = [half(by?.box ?? box), half(box)];
      const place: Place = [(toX - x) / high(by ?? { box }), (toY - y) / high(by ?? { box })];
      if (old && old.by === by?.id && distance(places.get(id) ?? [0, 0], place) < 0.01) return;
      if (old) old.goes = { at, seconds };
      if (!by) return;
      holds.push({ what: id, by: by.id, comes: { at, seconds } });
      places.set(id, place);
    }
    const holderOf = (id: string, there: Standings, all: Stand[]) =>
      all.find((one) => one.id === there[id]?.at);
    for (const one of start) given(one, holderOf(one.id, starts[i] ?? {}, start), 0, 0);
    /** Somebody has to be somewhere else. If he is on his way, that goes there: one way, one end. */
    function moved(now: Stand, at: number, seconds: number, reads: string): void {
      const { id, box } = now;
      const old = left.get(id);
      if (!old || isAt(now, old)) return;
      left.set(id, { ...old, box });
      const [comes, way] = [coming.get(id), ways.get(id)];
      if (comes && comes.over > at) comes.now = { ...comes.now, box };
      else if (way && endOf(way.step) > at) {
        Object.assign(way.step, goalOf(now), { seconds: round(at + seconds - way.step.at) });
      } else {
        const step = { do: 'move' as const, what: [id], ...goalOf(now), at, seconds, reads };
        ways.set(id, { step, from: old.box });
        steps.push(step);
      }
    }
    /** Who leaves while he makes room for somebody stops doing so. */
    function stopped(id: string, at: number): void {
      const way = ways.get(id);
      if (!way || endOf(way.step) <= at) return;
      way.step.seconds = round(at - way.step.at);
      if (way.step.seconds >= leave.seconds) return;
      steps.splice(steps.indexOf(way.step), 1);
      left.set(id, { mood: undefined, ...left.get(id), box: way.from });
    }
    for (const [k, step] of scene.steps.entries()) {
      const { do: does, begins, seconds, reads } = step;
      const what = whoIn(step);
      const camera = { at: begins, seconds, reads };
      if (step.do === 'push') steps.push({ ...camera, do: 'push', to: step.to });
      if (step.do === 'pull' || step.do === 'shake') steps.push({ ...camera, do: step.do });
      if (step.do === 'light') steps.push({ ...camera, do: 'light', to: step.to });
      const now = after[k] ?? [];
      const before = (after[k - 1] ?? start).map(({ id }) => id);
      const gone = before.filter((id) => !now.some((one) => one.id === id));
      const from = (n: number) => round(begins + down(Math.max(0, n) * apart * seconds));
      // What somebody brings with him comes as one with him.
      const old = scene.steps[k - 1];
      const brought = old?.do === 'come' ? old.what : [];
      const bringer =
        does === 'come' && step.when === 'with' && brought.includes(step.at)
          ? steps.findLast((one) => one.do === 'appear' && one.what.includes(step.at))
          : undefined;
      if (bringer?.do === 'appear') bringer.what.push(...what);
      for (const [n, id] of what.entries()) {
        const told = { what: [id], at: from(n), seconds, reads };
        const one = now.find((other) => other.id === id);
        if (does === 'come' && one) {
          const over = bringer ? endOf(bringer) : round(told.at + seconds);
          coming.set(id, { now: one, old: left.get(id), over });
          left.set(id, { box: one.box, mood: one.mood });
          if (!bringer) steps.push({ ...told, do: 'appear', from: step.from ?? undefined });
        }
        if (does === 'act') steps.push({ ...told, do: 'act', how: step.how });
        if (does !== 'leave') continue;
        const held = n === 0 ? gone.filter((other) => !what.includes(other)) : [];
        for (const other of [id, ...held]) stopped(other, told.at);
        steps.push({ ...told, what: [id, ...held], do: 'leave', to: step.to ?? undefined });
      }
      const all = throughOf(scene, starts[i] ?? {})[k] ?? {};
      for (const one of now) {
        // Who does it; what he holds goes with him.
        const n = Math.max(what.indexOf(one.id), what.indexOf(all[one.id]?.at ?? ''));
        // Who makes room or comes nearer has more time for it, up to where he has to move again.
        const next = scene.steps.findIndex((_, later) => {
          const then = after[later]?.find(({ id }) => id === one.id);
          return later > k && !(then && isAt(then, one));
        });
        const room = (scene.steps[next]?.begins ?? scene.duration) - begins;
        const leaves = next >= 0 && !after[next]?.some(({ id }) => id === one.id);
        if (n < 0 && leaves && room < leave.seconds) continue;
        const slow =
          next < 0 || leaves || room >= seconds ? Math.min(travel.seconds, room) : travel.seconds;
        moved(one, from(n), n < 0 ? round(slow) : seconds, reads);
        const isNew = does === 'come' && what.includes(one.id);
        given(one, holderOf(one.id, all, now), from(n), isNew ? 0 : seconds);
        const { mood } = one;
        const was = left.get(one.id);
        if (!mood || !was || was.mood === mood) continue;
        left.set(one.id, { ...was, mood });
        steps.push({ do: 'become', what: [one.id], mood, at: from(n), seconds, reads });
      }
    }
    steps.unshift(...Array.from(coming.values(), ({ now, old }) => put(now, old, happens)).flat());
    const own = scene.steps.find((step) => whoIn(step).includes(scene.main)) ?? scene.steps.at(-1);
    const order: string[] = [];
    for (const all of [start, ...after].toReversed()) {
      for (const [k, { id }] of all.entries()) {
        if (order.includes(id)) continue;
        const next = all.slice(k + 1).find((one) => order.includes(one.id));
        order.splice(next ? order.indexOf(next.id) : order.length, 0, id);
      }
    }
    return {
      ...{ id: scene.id, start: scene.start, duration: scene.duration },
      ...{ in: scene.in, way: scene.way, says: scene.says, happens },
      light: scene.light ? lightOf(scene).first : undefined,
      ...{ text: scene.text, strong: scene.strong },
      ...{ first: scene.first ? start.map(({ id }) => id) : undefined, main: [scene.main] },
      ...{ steps, order, names: [], biggest: scene.biggest ? own?.begins : undefined, holds },
    };
  });
  const [{ look: place } = { look: '' }] = tale.places;
  const { title, explanation } = tale;
  const places = tale.places.map((one) => ({
    ...{ id: one.id, look: one.look, ground: groundOf(tale, one, stills, look) },
  }));
  return { title, explanation, place, places, points, things, scenes };
}

/** A story with a step for the camera's way back, where a picture goes on that was left near. */
export function withWholes(tale: Tale, look: Look): { tale: Tale; notes: string[] } {
  const script = scriptOf(tale, look);
  const { script: whole, notes } = withBack(script, look);
  const scenes = tale.scenes.map((scene, i) => {
    const old = script.scenes[i]?.steps ?? [];
    const back = whole.scenes[i]?.steps.find((step) => step.do === 'pull' && !old.includes(step));
    if (!back) return scene;
    const { at: begins, seconds, reads } = back;
    const next = scene.steps.findIndex((step) => step.begins >= begins);
    const pull = { do: 'pull' as const, begins, seconds, reads };
    return {
      ...scene,
      steps: scene.steps.toSpliced(next < 0 ? scene.steps.length : next, 0, pull),
    };
  });
  return { tale: { ...tale, scenes }, notes };
}
