// The light of a place in a story: the whole ground changes colour and who stands there stays, after
// HyperFrames' "colour flood" (motion.md). The colours are in the look file.
import { z } from 'zod';
import { show } from './frame.ts';
import type { Look } from './page.ts';
import type { ScriptScene } from './script.ts';

/** The first is the light that a place is drawn in. */
const LIGHTS = ['own', 'evening', 'night', 'hot', 'cold'] as const;
export const light = z.enum(LIGHTS);
export type Light = z.infer<typeof light>;
/** `called` is its colour in plain words, for whoever writes the plan. */
const tint = z.object({ colour: z.string(), opacity: z.number(), called: z.string() });
export const lightsShape = z.object({ evening: tint, night: tint, hot: tint, cold: tint });

/** At both ends of a scene; what is left out is as it was. */
export const lightShape = z.object({ first: light.nullish(), last: light.nullish() }).nullish();
interface Lit {
  in: string;
  first?: unknown;
  light?: z.infer<typeof lightShape>;
}
export const lightOf = ({ light: said }: Pick<Lit, 'light'>) => {
  const first = said?.first ?? 'own';
  return { first, last: said?.last ?? first };
};

/** Every scene with its light, if it has one: a place keeps it until a scene changes it. */
export function withLights<S extends Lit>(scenes: S[]): S[] {
  const left = new Map<string, Light>();
  return scenes.map((scene) => {
    const was = left.get(scene.in) ?? 'own';
    const { first, last } = scene.light ?? {};
    // Where the picture goes on, so does the light: a `first` alone is then what it changes to.
    const said = scene.first ? { first: first ?? was, last } : { first: was, last: last ?? first };
    const now = lightOf({ light: said });
    left.set(scene.in, now.last);
    const isOwn = [was, now.first, now.last].every((one) => one === 'own');
    return { ...scene, light: isOwn ? undefined : now };
  });
}

const stepsOf = ({ steps }: Pick<ScriptScene, 'steps'>) =>
  steps.flatMap((step) => (step.do === 'light' ? [step] : [])).toSorted((a, b) => a.at - b.at);
const rect = ({ colour, opacity }: z.infer<typeof tint>, own = '') =>
  `<rect${own} width="100%" height="100%" fill="${colour}" opacity="${show(opacity)}"/>`;

/** What lies on a place at a second of its scene. */
export function lightAt(scene: Pick<ScriptScene, 'light' | 'steps'>, at: number, look: Look) {
  const now = stepsOf(scene).findLast((step) => step.at + step.seconds <= at)?.to ?? scene.light;
  return now && now !== 'own' ? rect(look.lights[now]) : '';
}

/** For who lays something on it: the place is told in its own colours. Nothing where it keeps them. */
export function lightTold(scene: ScriptScene, look: Look): string {
  const [steps, first] = [stepsOf(scene), scene.light ?? 'own'];
  if (steps.length === 0 && first === 'own') return '';
  const is = (one: Light) => {
    if (one === 'own') return 'its own, in the colours above';
    const { colour, opacity } = look.lights[one];
    return `${one}, ${colour} over all of it at opacity ${show(opacity)}`;
  };
  const later = steps.map(
    ({ to, at, seconds }) => `; from ${show(scene.start + at + seconds)} s ${is(to)}`,
  );
  return `The light of the place, behind the things on it: at the start ${is(first)}${later.join('')}. What you lay on the place has to be seen in it.`;
}

/** What lies on the place of a scene, one for each of its lights, and the calls that change it. */
export function litIn(scene: ScriptScene, look: Look): { svg: string; calls: string } {
  const steps = stepsOf(scene);
  const { ease } = look.motion.light;
  const idOf = (one: Light) => `place-${scene.id}-light-${one}`;
  let now: Light = scene.light ?? 'own';
  const all = new Set([now, ...steps.map(({ to }) => to)]);
  const svg = [...all].flatMap((one) =>
    one === 'own'
      ? []
      : [rect({ ...look.lights[one], ...(one !== now && { opacity: 0 }) }, ` id="${idOf(one)}"`)],
  );
  const calls = steps.flatMap(({ to, at, seconds: duration }) => {
    const [from, second] = [now, show(scene.start + at)];
    now = to;
    const goes = (one: Light, opacity: number) =>
      one === 'own' || from === to
        ? []
        : [`tl.to("#${idOf(one)}", ${JSON.stringify({ opacity, duration, ease })}, ${second});`];
    return [...goes(from, 0), ...goes(to, to === 'own' ? 0 : look.lights[to].opacity)];
  });
  return { svg: svg.join(''), calls: calls.join('\n') };
}
