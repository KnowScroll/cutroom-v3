import { pacedBy, stillsIn, throughOf, whoIn } from './acts.ts';
import type { StorySettings } from './config.ts';
import { SIDES } from './frame.ts';
import type { Look } from './page.ts';
import type { Way } from './script.ts';
import {
  A_WORD,
  countFindings,
  LAST_STILL,
  listOf,
  LITTLE,
  LONGEST_STILL,
  named,
  orderFindings,
  SCENE_STILL,
  TO_READ,
  type Finding,
} from './script-check.ts';
import {
  actorOf,
  bulkOf,
  hiddenPart,
  memberOf,
  namesOf,
  SPOTS,
  startsOf,
  stillsOf,
  type Stand,
} from './stand.ts';
import type { Plan, PlanScene, Standings } from './tale.ts';
import { lightOf } from './light.ts';
import { landsAt, rarest, slideBetween, whyNot } from './ways.ts';
import { hasNumber, isSaid } from './count.ts';

/** Words of a line as long as none is written: by them the plan gets its seconds. A guess. */
const WORDS = 6;
/** In seconds: how long the biggest scene stands still at its end. A guess. */
const BIGGEST_STILL = 2;
/**
 * So many times as long as asked for a reel may be where its story needs that: "Length follows the
 * story", and what the request says is a range (story.md). How wide a range is a guess.
 */
export const LONGER = 1.4;
/** The share of the changes of picture that may be plain cuts: HyperFrames' third (motion.md). */
export const CUTS = 0.34;
/** Kinds of change in a reel that has so many changes: HyperFrames' 3 to 5 (motion.md). */
export const [FEWEST_WAYS, MOST_WAYS] = [3, 5];
/** Where in the reel the middle of its biggest scene lies, 1 being the end (story.md, "Beats"). */
export const [BIGGEST_FROM, BIGGEST_TO] = [0.6, 0.8];

/** What a story is held to by its settings. */
export interface Limits extends StorySettings {
  /** Scenes. */
  fewest: number;
  most: number;
}

/** Who is not in the cast, stands nowhere or has a mood that nobody gave him, at one moment. */
function standingFaults(plan: Plan, scene: PlanScene, all: Standings, when: string): string[] {
  const place = plan.places.find((one) => one.id === scene.in);
  const spots = Object.keys(place?.spots ?? {});
  return Object.entries(all).flatMap(([one, { at, mood }]) => {
    const member = memberOf(plan, one);
    if (!member) {
      return `"${one}" ${when} is not in the cast, which has ${named(plan.cast.flatMap(namesOf))}`;
    }
    const [moods, holder] = [Object.keys(member.moods ?? {}), all[at]];
    const isPlaced = spots.includes(at) || (holder && spots.includes(holder.at));
    return [
      ...(isPlaced
        ? []
        : [
            `"${one}" is at "${at}" ${when}: that is no spot of "${scene.in}", which has ${named(spots)}, and nobody who stands at one`,
          ]),
      ...(moods.length > 0 && !moods.includes(mood ?? '')
        ? [`"${one}" ${when} needs one of its moods: ${named(moods)}`]
        : []),
      ...(moods.length === 0 && mood
        ? [`"${one}" ${when} has the mood "${mood}", and the cast gives it none`]
        : []),
    ];
  });
}

/** What cannot be done in the steps of a scene, and where they do not lead to its end. */
export function stepFaults(plan: Plan, scene: PlanScene, start: Standings): string[] {
  const found: string[] = [];
  const gone = new Set<string>();
  let all = start;
  /** Who is on his way already, of those that go together. */
  let going: string[] = [];
  for (const [k, after] of throughOf(scene, start).entries()) {
    const step = scene.steps?.[k];
    if (!step) break;
    const say = (what: string) => found.push(`step ${String(k + 1)}, "${step.do}": ${what}`);
    if (step.when !== 'with') going = [];
    const isWay = ['come', 'go', 'leave'].includes(step.do);
    for (const id of step.do === 'push' ? [step.to] : whoIn(step)) {
      if (step.do !== 'come' && !(id in all))
        say(`"${id}" is not there then: let it "come" before`);
      if (step.do === 'come' && id in all) say(`"${id}" is there already: let it "go" or "act"`);
      if (isWay && going.includes(id)) {
        say(`"${id}" cannot go two ways at once: leave out "when", or one of the two steps`);
      }
      if (isWay) going.push(id);
      if (gone.has(id)) say(`"${id}" has left: it can come again only in another scene`);
    }
    const aside = step.do === 'come' ? step.from : step.do === 'leave' ? step.to : undefined;
    if (aside && !SIDES.includes(aside) && !(aside in all)) {
      say(`"${aside}" is no side (${named(SIDES)}) and nobody who is there`);
    }
    const old = new Set(standingFaults(plan, scene, all, 'then'));
    for (const one of standingFaults(plan, scene, after, 'then')) if (!old.has(one)) say(one);
    for (const id of Object.keys(all)) if (!(id in after)) gone.add(id);
    all = after;
  }
  const { first, last } = lightOf(scene);
  let lit = first;
  for (const step of scene.steps ?? []) {
    if (step.do !== 'light') continue;
    if (step.to === lit) found.push(`the light is "${lit}" already: leave out the step to it`);
    lit = step.to;
  }
  if (lit !== last) {
    found.push(`after all steps the light is "${lit}", and the scene ends with "${last}"`);
  }
  const said = (one: Standings[string] | undefined) =>
    one ? `at "${one.at}"${one.mood ? `, ${one.mood}` : ''}` : 'not there';
  for (const id of new Set([...Object.keys(all), ...Object.keys(scene.last)])) {
    const [has, wants] = [said(all[id]), said(scene.last[id])];
    if (has !== wants) {
      found.push(`after all steps "${id}" is ${has}, and the scene ends with it ${wants}`);
    }
  }
  return found;
}

/** What a number of the cast shows and no fact says: with that, a story does not go on. */
function numberFaults({ cast, scenes }: Plan, starts: Standings[], facts: string[]): string[] {
  const moments = scenes.flatMap((scene, i) => [
    starts[i] ?? {},
    ...throughOf(scene, starts[i] ?? {}),
  ]);
  const wayOut = 'write it as the fact has it, or leave the number out of the cast';
  return cast.flatMap((member) => {
    if (member.size !== 'number') return [];
    const { id, look, moods } = member;
    const all = Object.values(moods ?? {});
    const bare = all.length > 0 ? all.filter((one) => !hasNumber(one)) : [''];
    // Its unit may be the first of the words below it.
    const free = all.filter((one) => !isSaid(`${one} ${look}`, facts, true));
    const left = namesOf(member).flatMap((name) => {
      const mood = moments.findLast((then) => name in then)?.[name]?.mood ?? '';
      return moods?.[mood] ?? [];
    });
    const begun = left.filter(
      (one) => !free.includes(one) && !isSaid(`${one} ${look}`, facts, false),
    );
    return [
      ...(bare.length > 0
        ? [
            `"${id}" is a number: each of its moods is what it then shows, in figures, such as "0" and "12,500"`,
          ]
        : []),
      ...(free.length > 0
        ? [`"${id}" shows ${named(free)} over "${look}", and no fact has that number: ${wayOut}`]
        : []),
      ...(begun.length > 0
        ? [
            `"${id}" shows ${named(begun)} when it is seen last, and no fact has that number: ${wayOut}`,
          ]
        : []),
    ];
  });
}

/** What is named and is not there, or named twice: as long as there is any, nobody can be placed. */
export function planFaults(plan: Plan, facts: string[]): string[] {
  const { cast, places, scenes } = plan;
  const found: string[] = [];
  const once = (names: string[], what: string) => {
    const twice = names.filter((one, i) => names.indexOf(one) !== i);
    if (twice.length > 0) found.push(`${named(new Set(twice))}: ${what}`);
  };
  const figures = cast.flatMap(namesOf);
  once(figures, 'two of the cast have this name');
  once(
    [...new Set(figures), ...places.map(({ id }) => id)],
    'two places, or a place and one of the cast, have this name',
  );
  const starts = startsOf(scenes);
  found.push(...numberFaults(plan, starts, facts));
  for (const [i, scene] of scenes.entries()) {
    const id = `s${String(i + 1)}`;
    const say = (what: string) => found.push(`${id}: ${what}`);
    const place = places.find((one) => one.id === scene.in);
    if (!place) {
      say(`"${scene.in}" is none of the places`);
      continue;
    }
    for (const one of scene.says) {
      if (one > facts.length)
        say(`says fact ${String(one)}, and there are ${String(facts.length)}`);
    }
    const before = scenes[i - 1];
    if (!scene.first && !before) say('the first scene needs "first": who is seen at its beginning');
    if (!scene.first && before && before.in !== scene.in) {
      say(`it is in another place than the scene before, so it needs "first": who is seen there`);
      continue;
    }
    const wrong = [
      ...(scene.first ? standingFaults(plan, scene, scene.first, 'in "first"') : []),
      ...standingFaults(plan, scene, scene.last, 'in "last"'),
    ];
    for (const one of wrong) say(one);
    if (scene.steps && wrong.length === 0) stepFaults(plan, scene, starts[i] ?? {}).forEach(say);
    const known = new Set([...Object.keys(starts[i] ?? {}), ...Object.keys(scene.last)]);
    if (!known.has(scene.main)) say(`its "main", "${scene.main}", is not in it`);
  }
  return found;
}

/** The faces that somebody stands before, and who that is. */
const hiddenIn = (stands: Stand[], { figures: { hidden } }: Look) =>
  stands.flatMap((one, k) => {
    const by = stands.slice(k + 1).filter((other) => hiddenPart(one, [other]) > hidden);
    return by.length > 0 ? [{ id: one.id, by: by.map(({ id }) => id) }] : [];
  });

/** How every face can be seen at a moment: another spot for one of these, if that is enough. */
function otherSpot(plan: Plan, look: Look, scene: PlanScene, all: Standings, ids: string[]) {
  for (const id of ids) {
    for (const spot of SPOTS) {
      const places = plan.places.map((one) => ({
        ...one,
        spots: { ...one.spots, [`to ${spot}`]: spot },
      }));
      const moved = { ...all, [id]: { ...all[id], at: `to ${spot}` } };
      const scenes = [{ ...scene, first: moved, last: moved }];
      const stills = stillsOf({ ...plan, places, scenes }, look);
      if (stills.flat().every((stands) => hiddenIn(stands, look).length === 0)) {
        return `give "${id}" a spot "${spot}"`;
      }
    }
  }
  return 'let one of them leave';
}

/**
 * What a viewer would miss in one scene: at its start, after each of its steps and at its end. Of
 * its steps alone, only what is between the two and is not so at one of them: that they cannot change.
 */
export function sceneFindings(
  plan: Plan,
  i: number,
  stands: Stand[][],
  look: Look,
  { mostOnGround }: Pick<Limits, 'mostOnGround'>,
  isStepsOnly = false,
): Finding[] {
  const { found, say } = listOf();
  const [scene, start = {}] = [plan.scenes[i], startsOf(plan.scenes)[i]];
  if (!scene) return found;
  const id = `s${String(i + 1)}`;
  if (!isStepsOnly && !Object.hasOwn(scene.last, scene.main)) {
    const exact = `its main one, "${scene.main}", is not seen at its end`;
    say(id, 'What the scene is about is gone at its end.', exact, 'most');
  }
  const moments = [start, ...throughOf(scene, start)];
  const spots = plan.places.find((one) => one.id === scene.in)?.spots ?? {};
  const onGround = (all: Standings) =>
    Object.entries(all).flatMap(([one, { at }]) => {
      const isSmall = memberOf(plan, one)?.size === 'small';
      return !isSmall && /^(left|middle|right|behind)/.test(spots[at] ?? '') ? [one] : [];
    });
  const ends = isStepsOnly ? [0, moments.length - 1] : [];
  const most = Math.max(mostOnGround, ...ends.map((k) => onGround(moments[k] ?? {}).length));
  const hiddenAtEnds = ends.flatMap((k) => hiddenIn(stands[k] ?? [], look).map(({ id }) => id));
  for (const [k, all] of moments.entries()) {
    // It begins as the scene before it ended: what is wrong there is said there.
    if (ends.includes(k) || (k === 0 && !scene.first)) continue;
    const isEnd = k === moments.length - 1;
    const when = k === 0 ? 'at its start' : isEnd ? 'at its end' : `after its step ${String(k)}`;
    const standing = onGround(all);
    if (standing.length > most) {
      const exact = `${when} ${named(standing)} stand on the ground, and ${String(mostOnGround)} is the most: let one leave, hang or be held`;
      say(id, 'Too many stand beside each other to be seen well.', exact, 'most');
    }
    const [worst] = hiddenIn(stands[k] ?? [], look).filter(({ id }) => !hiddenAtEnds.includes(id));
    if (worst) {
      const other = otherSpot(plan, look, scene, all, [worst.id, ...worst.by]);
      const exact = `${when} ${named(worst.by)} stands before the face of "${worst.id}": ${other}`;
      say(id, 'A face is hidden behind somebody.', exact);
    }
  }
  return found;
}

/** Whether what happens in a scene fits its time, and whether something happens in all of it. */
export function paceFindings(
  scene: PlanScene & { duration: number; steps: { begins: number; seconds: number }[] },
  start: Standings,
  { i, isLast, look, cast }: { i: number; isLast: boolean; look: Look } & Pick<Plan, 'cast'>,
): Finding[] {
  const { found, say } = listOf();
  const id = `s${String(i + 1)}`;
  const { duration, steps } = scene;
  const { lands, stays } = spentIn(scene, isLast, look);
  const needs = lands + pacedBy(scene, start, look, { cast }).over + stays;
  const tenth = (n: number) => String(Math.round(10 * n) / 10);
  if (needs > duration + LITTLE) {
    const exact = `its steps need ${tenth(needs)} s, and it has ${tenth(duration)}: leave out what one understands without it`;
    say(id, 'More happens than there is time to see.', exact);
  }
  for (const { from, to } of stillsIn(steps, { lands, duration })) {
    const exact = `nothing happens from ${tenth(from)} to ${tenth(to)} s, and ${tenth(LONGEST_STILL)} s is the most: one more step there, that shows more of what "happens" says`;
    say(id, 'Nothing happens for too long.', exact);
  }
  return found;
}

/** What the plan of a story is held to. */
interface Held {
  facts: string[];
  /** The storyline's place that the viewer knows; without one it is where the plan begins. */
  real?: string | null | undefined;
  look: Look;
  limits: Limits;
}

/** What a viewer would miss in the plan of a story, before it has its words. */
export function planFindings(plan: Plan, { facts, real, look, limits }: Held): Finding[] {
  const { cast, places, scenes } = plan;
  const { found, say } = listOf();
  found.push(...countFindings(plan, limits), ...orderFindings(facts, scenes));
  const more = (what: string, has: number, most: number) => {
    if (has <= most) return;
    const exact = `there are ${String(has)} ${what}, and ${String(most)} is the most: leave out who does least`;
    say(undefined, `There are too many ${what}.`, exact);
  };
  more('in the cast', cast.length, limits.mostCast);
  more('places', places.length, limits.mostPlaces);
  for (const { id, moods } of cast) {
    const has = Object.keys(moods ?? {});
    const most = look.drawing.moods;
    if (has.length <= most) continue;
    const exact = `"${id}" has ${String(has.length)} moods, and ${String(most)} is the most: ${named(has.slice(most))} would not be drawn, so give it only those that a scene needs`;
    say(undefined, `Not every mood of "${id}" can be drawn.`, exact, 'most');
  }

  const starts = startsOf(scenes);
  const everywhere = scenes.flatMap(({ last }, i) => [
    ...Object.keys(starts[i] ?? {}),
    ...Object.keys(last),
  ]);
  const idle = cast.filter((one) => !namesOf(one).some((name) => everywhere.includes(name)));
  if (idle.length > 0) {
    const names = named(idle.map(({ id }) => id));
    say(undefined, `Nobody ever sees ${names}.`, `${names}: in the cast and in no scene`);
  }
  if (scenes[0] && scenes[0].says.length > 0) {
    const exact =
      'it asks the question, so its "says" is []: the facts begin with the scene after it';
    say('s1', 'The reel does not begin with the question.', exact, 'most');
  }
  const people = Object.keys(starts[0] ?? {}).concat(Object.keys(scenes[0]?.last ?? {}));
  const end = scenes.at(-1);
  if (end && !people.some((one) => Object.hasOwn(end.last, one))) {
    const exact = `nobody of the first scene (${named(new Set(people))}) is seen at the end of the last one: who asked has to have the answer`;
    say(undefined, 'Nobody of the beginning is there at the end.', exact, 'most');
  }
  const wanted = real ?? scenes[0]?.in ?? '';
  const isHome = (id: string) => id.toLowerCase() === wanted.toLowerCase();
  const away = scenes.flatMap((scene, i, { length }) =>
    (i === 0 || i === length - 1) && !isHome(scene.in) ? [{ id: `s${String(i + 1)}`, scene }] : [],
  );
  if (away.length > 0) {
    const are = away.map(({ id, scene }) => `${id} is in "${scene.in}"`).join(' and ');
    const there = places.find(({ id }) => isHome(id));
    const home = there?.id ?? wanted;
    const nameless = there
      ? ''
      : `. No place has that name yet: if one of them is that real place, call it "${home}" everywhere`;
    const exact = `${are}: the first and the last scene are in "${home}", the real place where one sees what is asked about. Where the place then changes from one scene to the next, the later one needs its own "first" and "way"; another hour of "${home}" is a "light", not another place${nameless}`;
    say(undefined, 'It does not begin and end in one place that the viewer knows.', exact, 'most');
  }

  const { plan: settled, notes } = withWays(plan, limits.ways);
  const changes = settled.scenes.flatMap(({ way }) => way?.kind ?? []);
  const kinds = new Set(changes);
  const mayCut = Math.floor(CUTS * changes.length) > 0;
  const allowed = limits.ways.filter((kind) => kind !== 'cut' || mayCut);
  const fewest = Math.min(FEWEST_WAYS, allowed.length, changes.length);
  if (kinds.size < fewest || kinds.size > MOST_WAYS) {
    const wanted =
      kinds.size < fewest ? `take ${String(fewest)}` : `take at most ${String(MOST_WAYS)}`;
    const exact = `new pictures come in by ${changes.join(', ')}: ${wanted} different kinds of "way", each caused by something that is seen there${notes.map((note) => `; ${note}`).join('')}`;
    say(
      undefined,
      'New pictures come in too much alike, or each in a way of its own.',
      exact,
      'small',
    );
  }

  // Where the biggest scene lies, by the seconds that code gives, which are not known to the writer.
  const long = needsOf(settled, look);
  const until = (i: number) => long.slice(0, i).reduce((sum, one) => sum + one, 0);
  const middles = long.map((one, i) => (until(i) + one / 2) / until(long.length));
  const large = scenes.flatMap(({ biggest }, i) => (biggest ? [i] : []));
  const [aim, inside] = [
    (BIGGEST_FROM + BIGGEST_TO) / 2,
    (i: number) => (middles[i] ?? 0) >= BIGGEST_FROM && (middles[i] ?? 0) <= BIGGEST_TO,
  ];
  const off = (i: number) => Math.abs((middles[i] ?? 0) - aim);
  const best = scenes
    .map((_, i) => i)
    .slice(1, -1)
    .toSorted((a, b) => off(a) - off(b))[0];
  const nth = (i: number) => `s${String(i + 1)}`;
  const [only = 0] = large;
  if (best !== undefined && large.length !== 1) {
    const exact = `${String(large.length)} scenes have "biggest": exactly one has it, and s${String(best + 1)} lies where it belongs`;
    say(undefined, 'There is not one moment that is the largest.', exact, 'most');
  } else if (best !== undefined && only !== best && !inside(only)) {
    const exact = `"biggest" is ${String(Math.round(100 * (middles[only] ?? 0)))}% into the reel: what is largest happens in ${nth(best)}, which is at ${String(Math.round(100 * (middles[best] ?? 0)))}%`;
    say(nth(only), 'The largest moment comes too early or too late.', exact);
  }

  const stills = stillsOf(plan, look);
  const nearer = stills[only]?.at(-1) ?? [];
  const main = nearer.find(({ id }) => scenes[only] && id === actorOf(scenes[only]));
  const others = stills
    .flat()
    .flatMap((stands) => (stands === nearer ? [] : stands))
    .concat(nearer);
  if (large.length === 1 && main) {
    const bigger = others.find((one) => one !== main && bulkOf(one) > bulkOf(main));
    const exact = `there is no room to show "${main.id}" larger than "${bigger?.id ?? ''}": let somebody leave, or give the others spots "behind"`;
    if (bigger) say(nth(only), 'What is most important is not the largest.', exact);
  }
  for (const i of scenes.keys())
    found.push(...sceneFindings(plan, i, stills[i] ?? [], look, limits));
  return found;
}

/** Seconds of a scene in which nothing happens: until its picture stands, and at its end. */
export const spentIn = ({ way, biggest }: PlanScene, isLast: boolean, look: Look) => ({
  lands: landsAt({ way }, look),
  stays: isLast ? LAST_STILL : biggest ? BIGGEST_STILL : SCENE_STILL,
});

/**
 * The seconds that each scene needs: until its picture stands, and then for its words to be read, or
 * for what happens in it to be seen. The biggest and the last one stay longer. The ways have to be
 * ones that can be taken.
 */
export function needsOf(plan: Plan, look: Look, words?: string[]): number[] {
  const starts = startsOf(plan.scenes);
  return plan.scenes.map((scene, i) => {
    const count = words?.[i]?.trim().split(/\s+/).length ?? WORDS;
    const { lands, stays } = spentIn(scene, i === plan.scenes.length - 1, look);
    const { over } = pacedBy(scene, starts[i] ?? {}, look, plan);
    return lands + Math.max(TO_READ + A_WORD * count, over + stays);
  });
}

/** How long each scene is: what it needs, stretched to the seconds asked for, or pressed into LONGER. */
export function secondsFor(
  plan: Plan,
  { seconds, look, words }: { seconds: number; look: Look; words?: string[] },
): number[] {
  const needs = needsOf(plan, look, words);
  const all = needs.reduce((sum, one) => sum + one, 0);
  const [needed, most] = [Math.ceil(10 * all) / 10, Math.floor(10 * LONGER * seconds) / 10];
  const long = Math.max(seconds, Math.min(needed, most));
  let [sum, end] = [0, 0];
  return needs.map((one, i) => {
    const start = end;
    sum += one;
    end = i === needs.length - 1 ? long : Math.round((10 * sum * long) / all) / 10;
    return Math.round(1000 * (end - start)) / 1000;
  });
}

/**
 * The plan with a way to every new picture that can be done, and what was changed for it. That is
 * not worth a call: where one is missing, or is one plain cut too many, somebody who is in both
 * pictures is carried over, or the new one slides in, whichever there was less of before.
 */
export function withWays(plan: Plan, ways: StorySettings['ways']): { plan: Plan; notes: string[] } {
  const notes: string[] = [];
  const starts = startsOf(plan.scenes);
  const changes = plan.scenes.filter(({ first }, i) => i > 0 && first).length;
  let left = Math.floor(CUTS * changes);
  const taken: Way[] = [];
  const scenes = plan.scenes.map((scene, i, all) => {
    const say = (what: string) => notes.push(`s${String(i + 1)}: ${what}`);
    const { way, ...withoutWay } = scene;
    if (i === 0 || !scene.first) {
      if (way) say(`its way in, "${way.kind}", was left out: the picture goes on there`);
      return withoutWay;
    }
    const before = new Set(Object.keys(plan.scenes[i - 1]?.last ?? {}));
    const now = new Set(Object.keys(starts[i] ?? {}));
    const whyNotBy = (one: Way) =>
      ways.includes(one.kind)
        ? whyNot(one, before, now)
        : `"${one.kind}" is not among the kinds of this reel`;
    const why = way ? whyNotBy(way) : 'the script gave none';
    if (why === undefined && (way?.kind !== 'cut' || left > 0)) {
      if (way?.kind === 'cut') left -= 1;
      if (way) taken.push(way);
      return scene;
    }
    const both = [scene.main, ...now].find((one) => before.has(one) && now.has(one));
    const carried: Way | undefined = both ? { kind: 'carry', to: both } : undefined;
    const slide = slideBetween(taken, all.slice(i + 1).find(({ first }) => first)?.way);
    const used = taken.map(({ kind }) => kind);
    const isCarried = carried && !whyNotBy(carried) && rarest(['carry', 'slide'], used) === 'carry';
    const other = isCarried ? carried : slide;
    taken.push(other);
    say(`its way in is "${other.kind}": ${why ?? 'there were too many plain cuts'}`);
    return { ...scene, way: other };
  });
  return { plan: { ...plan, scenes }, notes };
}
