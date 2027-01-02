// What code completes in a model's story: only what follows from the plan without a doubt. All else
// goes back to its writer.
import { afterAct, othersIn, plainActs, whoIn, type Act } from './acts.ts';
import { withLights } from './light.ts';
import { named } from './script-check.ts';
import { memberOf, namesOf, startsOf } from './stand.ts';
import { stepFaults } from './tale-check.ts';
import type { Plan, Standings } from './tale.ts';

const asSpot = (name: string) => `${name}-spot`;
/**
 * The plan with another name for each spot that has the name of somebody in the cast, so that an
 * `at` says one thing. What is small is in the hands of the one with that name, if he is there then;
 * all others are at the spot.
 */
export function withOwnSpots<T extends Plan>(plan: T): { plan: T; notes: string[] } {
  const names = plan.cast.flatMap(namesOf);
  const spots = plan.places.flatMap((place) => Object.keys(place.spots));
  const others = new Map<string, string>();
  for (const one of spots.filter((spot) => names.includes(spot))) {
    let other = asSpot(one);
    while (names.includes(other) || spots.includes(other)) other = asSpot(other);
    others.set(one, other);
  }
  if (others.size === 0) return { plan, notes: [] };
  const starts = startsOf(plan.scenes);
  const scenes = plan.scenes.map((scene, i) => {
    const has = plan.places.find(({ id }) => id === scene.in)?.spots ?? {};
    const atOf = (id: string, at: string, all: Standings) => {
      const isHeld = id !== at && at in all && memberOf(plan, id)?.size === 'small';
      return (at in has && !isHeld && others.get(at)) || at;
    };
    const moved = (all: Standings): Standings =>
      Object.fromEntries(
        Object.entries(all).map(([id, one]) => [id, { ...one, at: atOf(id, one.at, all) }]),
      );
    const all = { ...starts[i], ...scene.last };
    const steps = scene.steps?.map((step) =>
      step.do === 'come' || step.do === 'go'
        ? { ...step, at: atOf(step.what[0] ?? '', step.at, all) }
        : step,
    );
    return {
      ...scene,
      ...{ last: moved(scene.last), ...(scene.first && { first: moved(scene.first) }) },
      ...(steps && { steps }),
    };
  });
  const places = plan.places.map((place) => ({
    ...place,
    spots: Object.fromEntries(
      Object.entries(place.spots).map(([spot, is]) => [others.get(spot) ?? spot, is]),
    ),
  }));
  const notes = Array.from(
    others,
    ([one, other]) => `"${one}" is one of the cast and a spot, so the spot is called "${other}"`,
  );
  return { plan: { ...plan, places, scenes }, notes };
}

/**
 * The plan with the one fact that comes after a later one told by the first scene that tells a later
 * one, where it has to be known: the words and the steps of a scene are written from its facts. With
 * several of them the later one may be what is misplaced, so all stay with their pictures.
 */
export function withOrder<T extends Pick<Plan, 'scenes'>>(plan: T): { plan: T; notes: string[] } {
  const late = plan.scenes.flatMap(({ says }, at) =>
    says.flatMap((fact) => {
      const home = plan.scenes.findIndex((scene) => scene.says.some((one) => one > fact));
      return home < at && home >= 0 ? [{ fact, at, home }] : [];
    }),
  );
  const [one] = late;
  if (!one || late.length > 1) return { plan, notes: [] };
  const { fact, at, home } = one;
  const isTold = plan.scenes.slice(0, at).some(({ says }) => says.includes(fact));
  // The first scene asks the question.
  if (home === 0 || isTold) return { plan, notes: [] };
  const scenes = plan.scenes.map((scene, i) => {
    if (i === home) return { ...scene, says: [fact, ...scene.says].toSorted((a, b) => a - b) };
    return i === at ? { ...scene, says: scene.says.filter((other) => other !== fact) } : scene;
  });
  const note = `fact ${String(fact)} is out of its order there, so it is told in s${String(home + 1)}`;
  return { plan: { ...plan, scenes }, notes: [`s${String(at + 1)}: ${note}`] };
}

/** The plan with what follows from its own form, and a line for each thing that was changed. */
export function settled(read: Plan, facts: string[], mostMoods: number) {
  const { plan, notes } = withOwnSpots(read);
  const scenes = plan.scenes.map((scene, i, all) => {
    const say = (what: string) => notes.push(`s${String(i + 1)}: ${what}`);
    const now = { ...scene };
    if (i === all.length - 1 && !scene.says.includes(facts.length)) {
      say(`as the last scene it says the last fact, too: "${facts.at(-1) ?? ''}"`);
      now.says = [...scene.says, facts.length];
    }
    const before = all[i - 1];
    const isThere = { ...before?.last, ...scene.last }[scene.main];
    if (scene.first && !scene.way && before?.in === scene.in && isThere) {
      say('the same place and no "way", so its picture goes on and its "first" is left out');
      now.first = undefined;
    }
    return now;
  });
  const cast = plan.cast.map((member) => {
    const moods = Object.entries(member.moods ?? {});
    const names = namesOf(member);
    const seen = scenes
      .flatMap(({ first, last }) => [first, last])
      .flatMap((there) => names.map((id) => there?.[id]?.mood));
    const used = moods.filter(([mood]) => seen.includes(mood));
    if (moods.length <= mostMoods || used.length === moods.length) return member;
    const idle = moods.flatMap(([mood]) => (seen.includes(mood) ? [] : [mood]));
    notes.push(`"${member.id}" is in no scene ${named(idle)}, so that is not drawn`);
    return { ...member, moods: Object.fromEntries(used) };
  });
  return { ...plan, cast, scenes: withLights(scenes), notes };
}

/**
 * The steps that a model wrote for a scene, with those that its two ends ask for and nobody wrote:
 * who is only at the end comes before he is needed, who is only at the start leaves, and a spot, a
 * mood or a light that no step touches changes. Where they then still do not lead to the end, they
 * are as they were written.
 */
export function led(plan: Plan, i: number, said: Act[]): { steps: Act[]; notes: string[] } {
  const [scene, start = {}] = [plan.scenes[i], startsOf(plan.scenes)[i]];
  if (!scene) return { steps: said, notes: [] };
  const { last, happens: reads } = scene;
  const spots = plan.places.find(({ id }) => id === scene.in)?.spots ?? {};
  const notes: string[] = [];
  // A spot that got another name may still be called by the old one. Whoever else is at that name
  // may be in a hand.
  const written = said.map((step) => {
    if (step.do !== 'come' && step.do !== 'go') return step;
    const at = asSpot(step.at);
    if (!(at in spots) || step.what.some((id) => id !== step.at)) return step;
    notes.push(`${named(step.what)} cannot hold itself, so its "${step.do}" is to "${at}"`);
    return { ...step, at };
  });
  const told = (step: Act) =>
    [
      `"${step.do}"${whoIn(step).length > 0 ? ` of ${named(whoIn(step))}` : ''}`,
      ...('at' in step ? [`to "${step.at}"`] : []),
      ...(step.do === 'light' ? [`to "${step.to}"`] : []),
      ...('mood' in step && step.mood ? [`"${step.mood}"`] : []),
    ].join(' ');

  const steps: Act[] = [];
  let all: Standings = start;
  const put = (step: Act) => {
    steps.push(step);
    all = afterAct(all, step);
  };
  /** Who comes has the mood of the end, or, if he gets that from a later step, his only other one. */
  function moodOf(id: string, later: Act[]) {
    const next = later.find((step) => whoIn(step).includes(id) && 'mood' in step && step.mood);
    if (!next || !('mood' in next)) return last[id]?.mood;
    const others = Object.keys(memberOf(plan, id)?.moods ?? {}).filter((one) => one !== next.mood);
    return others.length === 1 ? others[0] : undefined;
  }
  function bring(id: string, k: number, isHolder = false): void {
    const { at } = last[id] ?? {};
    if (!at || id in all) return;
    // Nobody holds him who holds something.
    if (!isHolder) bring(at, k, true);
    const [mood, when] = [moodOf(id, written.slice(k)), written[k]?.when];
    put({ do: 'come', what: [id], at, reads, ...(mood && { mood }), ...(when && { when }) });
    notes.push(`added ${told(steps.at(-1) ?? { do: 'pull', reads })}`);
  }
  const isAlready = (id: string, { at, mood }: { at: string; mood?: string | null | undefined }) =>
    all[id]?.at === at && (!mood || all[id].mood === mood);
  for (const [k, one] of written.entries()) {
    const what = whoIn(one);
    let step = one;
    if (one.do === 'come' && what.every((id) => id in all)) {
      const { reads: how, at, mood, when } = one;
      step = { do: 'go', what, at, reads: how, ...(mood && { mood }), ...(when && { when }) };
      notes.push(`${named(what)} is there already, so its "come" is a "go"`);
    }
    const isWay = step.do === 'come' || step.do === 'go';
    for (const id of [...(isWay ? [] : what), ...othersIn(step)]) bring(id, k);
    const [mood, ...others] = new Set(what.map((id) => moodOf(id, written.slice(k + 1))));
    if (step.do === 'come' && !step.mood && mood && others.length === 0) {
      put({ ...step, mood });
      notes.push(`${told(step)} is "${mood}"`);
    } else if (step.do === 'go' && what.every((id) => isAlready(id, step))) {
      const { at, reads: how, when } = step;
      put({ do: 'act', what, how, reads: how, ...(when && { when }) });
      notes.push(`${named(what)} is at "${at}" already, so its "go" is an "act"`);
    } else put(step);
  }

  const isFree = (id: string) =>
    (['at', 'mood'] as const).every((one) =>
      [start[id]?.[one], last[id]?.[one]].includes(all[id]?.[one]),
    );
  const isLit = written.some((step) => step.do === 'light');
  const rest = plainActs(scene, all).filter((step) =>
    step.do === 'light'
      ? !isLit
      : step.do !== 'act' && (step.do === 'leave' || isFree(whoIn(step)[0] ?? '')),
  );
  for (const step of rest) {
    // What somebody holds goes after the last that its holder does: eaten, it is in his hand till then.
    const holders = whoIn(step).map((id) => all[id]?.at ?? '');
    const who = [...whoIn(step), ...othersIn(step), ...holders].filter((id) => memberOf(plan, id));
    const own = steps.findLastIndex((one) =>
      [...whoIn(one), ...othersIn(one)].some((id) => who.includes(id)),
    );
    // Whom no step names comes, goes or leaves beside the first one; what he becomes is seen last.
    const isAside = own < 0 && steps.length > 0 && ['come', 'go', 'leave'].includes(step.do);
    let at = isAside ? 1 : own < 0 ? steps.length : own + 1;
    while (steps[at]?.when === 'with') at += 1;
    steps.splice(at, 0, isAside ? { ...step, when: 'with' } : step);
    notes.push(`added ${told(step)}`);
  }
  const isWhole = stepFaults(plan, { ...scene, steps }, start).length === 0;
  return isWhole ? { steps, notes } : { steps: said, notes: [] };
}
