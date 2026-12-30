import type { StorySettings } from './config.ts';
import type { Look } from './page.ts';
import type { Way } from './script.ts';
import {
  A_WORD,
  countFindings,
  LAST_STILL,
  listOf,
  named,
  orderFindings,
  STILL,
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
  type Still,
} from './stand.ts';
import type { Plan, PlanScene, Standings } from './tale.ts';
import { landsAt, whyNot } from './ways.ts';

export interface Limits extends StorySettings {
  fewest: number;
  most: number;
}

/** Words of a line, as long as none is written: a guess. */
const WORDS = 6;

/** What is named and is not there, or named twice: as long as there is any, nobody can be placed. */
export function planFaults(plan: Plan, facts: number): string[] {
  const { cast, places, scenes } = plan;
  const found: string[] = [];
  const once = (names: string[], what: string) => {
    const twice = names.filter((one, i) => names.indexOf(one) !== i);
    if (twice.length > 0) found.push(`${named(new Set(twice))}: ${what}`);
  };
  const figures = cast.flatMap(namesOf);
  once(figures, 'two of the cast have this name');
  once(
    places.map(({ id }) => id),
    'two places have this name',
  );
  const starts = startsOf(scenes);
  for (const [i, scene] of scenes.entries()) {
    const id = `s${String(i + 1)}`;
    const say = (what: string) => found.push(`${id}: ${what}`);
    const place = places.find((one) => one.id === scene.in);
    if (!place) {
      say(`"${scene.in}" is none of the places`);
      continue;
    }
    if (scene.says > facts) say(`says fact ${String(scene.says)}, and there are ${String(facts)}`);
    const before = scenes[i - 1];
    if (!scene.first && !before) say('the first scene needs "first": who is seen at its beginning');
    if (!scene.first && before && before.in !== scene.in) {
      say(`it is in another place than the scene before, so it needs "first": who is seen there`);
      continue;
    }
    const spots = Object.keys(place.spots);
    const standings: [string, Standings][] = [['last', scene.last]];
    if (scene.first) standings.unshift(['first', scene.first]);
    for (const [when, all] of standings) {
      for (const [one, { at, mood }] of Object.entries(all)) {
        const member = memberOf(plan, one);
        if (!member) {
          say(`"${one}" in "${when}" is not in the cast, which has ${named(figures)}`);
          continue;
        }
        const holder = all[at];
        if (!spots.includes(at) && (!holder || !spots.includes(holder.at))) {
          say(
            `"${one}" is at "${at}" in "${when}": that is no spot of "${place.id}", which has ${named(spots)}, and nobody who stands at one`,
          );
        }
        const moods = Object.keys(member.moods ?? {});
        if (mood ? !moods.includes(mood) : moods.length > 0) {
          say(
            moods.length > 0
              ? `"${one}" in "${when}" needs one of its moods: ${named(moods)}`
              : `"${one}" in "${when}" has the mood "${mood ?? ''}", and the cast gives it none`,
          );
        }
      }
    }
    const known = new Set([...Object.keys(starts[i] ?? {}), ...Object.keys(scene.last)]);
    if (!known.has(scene.main)) say(`its "main", "${scene.main}", is not in it`);
  }
  return found;
}

/** The faces that somebody stands before, and who that is. */
const hiddenIn = ({ stands }: Still, { figures: { hidden } }: Look) =>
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
      if (stills.every((still) => hiddenIn(still, look).length === 0)) {
        return `give "${id}" a spot "${spot}"`;
      }
    }
  }
  return 'let one of them leave';
}

/** What a viewer would miss in the plan of a story, before it has its words. */
export function planFindings(
  plan: Plan,
  {
    facts,
    seconds,
    look,
    limits,
  }: { facts: string[]; seconds: number; look: Look; limits: Limits },
): Finding[] {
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
  if (scenes[0] && scenes[0].says !== 0) {
    const exact =
      'it asks the question, so its "says" is 0: the facts begin with the scene after it';
    say('s1', 'The reel does not begin with the question.', exact, 'most');
  }
  const people = Object.keys(starts[0] ?? {}).concat(Object.keys(scenes[0]?.last ?? {}));
  const end = scenes.at(-1);
  if (end && !people.some((one) => Object.hasOwn(end.last, one))) {
    const exact = `nobody of the first scene (${named(new Set(people))}) is seen at the end of the last one: who asked has to have the answer`;
    say(undefined, 'Nobody of the beginning is there at the end.', exact, 'most');
  }

  // Where the biggest scene lies, by the seconds that code gives, which are not known to the writer.
  const long = secondsFor(withWays(plan, limits).plan, { seconds, look });
  const middles = long.map(
    (one, i) => (long.slice(0, i).reduce((a, b) => a + b, 0) + one / 2) / seconds,
  );
  const large = scenes.flatMap(({ biggest }, i) => (biggest ? [i] : []));
  const [aim, inside] = [
    (limits.biggestFrom + limits.biggestTo) / 2,
    (i: number) => (middles[i] ?? 0) >= limits.biggestFrom && (middles[i] ?? 0) <= limits.biggestTo,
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
  const nearer = stills[2 * only + 1]?.stands ?? [];
  const main = nearer.find(({ id }) => scenes[only] && id === actorOf(scenes[only]));
  const others = stills.flatMap(({ stands }) => (stands === nearer ? [] : stands)).concat(nearer);
  if (large.length === 1 && main) {
    const bigger = others.find((one) => one !== main && bulkOf(one) > bulkOf(main));
    const exact = `there is no room to show "${main.id}" larger than "${bigger?.id ?? ''}": let somebody leave, or give the others spots "behind"`;
    if (bigger) say(nth(only), 'What is most important is not the largest.', exact);
  }
  for (const [i, scene] of scenes.entries()) {
    const id = nth(i);
    const spots = places.find((one) => one.id === scene.in)?.spots ?? {};
    if (!Object.hasOwn(scene.last, scene.main)) {
      const exact = `its main one, "${scene.main}", is not seen at its end`;
      say(id, 'What the scene is about is gone at its end.', exact, 'most');
    }
    for (const [end, all] of [starts[i] ?? {}, scene.last].entries()) {
      // It begins as the scene before it ended: what is wrong there is said there.
      if (end === 0 && !scene.first) continue;
      const when = end === 0 ? 'start' : 'end';
      const standing = Object.entries(all).filter(([, { at }]) =>
        /^(left|middle|right|behind)/.test(spots[at] ?? ''),
      );
      if (standing.length > limits.mostOnGround) {
        const names = named(standing.map(([one]) => one));
        const exact = `${names} stand on the ground at its ${when}, and ${String(limits.mostOnGround)} is the most: let one leave, hang or be held`;
        say(id, 'Too many stand beside each other to be seen well.', exact, 'most');
      }
      const low = standing.filter(([one]) => memberOf(plan, one)?.size === 'small');
      if (low.length > 0) {
        const exact = `${named(low.map(([one]) => one))} is small and lies on the ground at its ${when}, where the apps cover it: let somebody hold it, or give it a spot "high"`;
        say(id, 'Something small lies where the apps cover it.', exact);
      }
      const still = stills[2 * i + end];
      const [worst] = still ? hiddenIn(still, look) : [];
      if (worst) {
        const other = otherSpot(plan, look, scene, all, [worst.id, ...worst.by]);
        const exact = `at its ${when} ${named(worst.by)} stands before the face of "${worst.id}": ${other}`;
        say(id, 'A face is hidden behind somebody.', exact);
      }
    }
  }
  return found;
}

/**
 * How long each scene is: until its picture stands, and then what its words need to be read, or what
 * happens in it to be seen; all of it stretched to the length of the reel. The biggest and the last
 * one stay longer. The ways have to be ones that can be taken.
 */
export function secondsFor(
  plan: Plan,
  { seconds, look, words }: { seconds: number; look: Look; words?: string[] },
): number[] {
  const starts = startsOf(plan.scenes);
  const needs = plan.scenes.map(({ last, biggest, way }, i) => {
    const count = words?.[i]?.trim().split(/\s+/).length ?? WORDS;
    const start = starts[i] ?? {};
    const changes = [...new Set([...Object.keys(start), ...Object.keys(last)])].filter(
      (one) => start[one]?.at !== last[one]?.at || start[one]?.mood !== last[one]?.mood,
    );
    const isLast = i === plan.scenes.length - 1;
    const stays = isLast ? LAST_STILL : biggest ? 2 * STILL : STILL;
    return (
      landsAt({ way }, look) +
      Math.max(TO_READ + A_WORD * count, Math.max(1, changes.length) + stays)
    );
  });
  const all = needs.reduce((sum, one) => sum + one, 0);
  const long = needs.map((one) => Math.round((10 * one * seconds) / all) / 10);
  const rest = seconds - long.slice(0, -1).reduce((sum, one) => sum + one, 0);
  return [...long.slice(0, -1), Math.round(1000 * rest) / 1000];
}

/**
 * The plan with a way to every new picture that can be done, and what was changed for it. That is
 * not worth a call: where one is missing, or is one plain cut too many, somebody who is in both
 * pictures is carried over, or else the new one slides in.
 */
export function withWays(
  plan: Plan,
  { cuts, ways }: Pick<StorySettings, 'cuts' | 'ways'>,
): { plan: Plan; notes: string[] } {
  const notes: string[] = [];
  const starts = startsOf(plan.scenes);
  const changes = plan.scenes.filter(({ first }, i) => i > 0 && first).length;
  let left = Math.floor(cuts * changes);
  const scenes = plan.scenes.map((scene, i) => {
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
      return scene;
    }
    const both = [scene.main, ...now].find((one) => before.has(one) && now.has(one));
    const carried: Way | undefined = both ? { kind: 'carry', to: both } : undefined;
    const other: Way = carried && !whyNotBy(carried) ? carried : { kind: 'slide', side: 'right' };
    say(`its way in is "${other.kind}": ${why ?? 'there were too many plain cuts'}`);
    return { ...scene, way: other };
  });
  return { plan: { ...plan, scenes }, notes };
}
