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
  put,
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
  /** Seconds in which the old words go and the new names come, where the scenes do not slide. */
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
  calls: string[];
}

/** From which second of a scene on its picture stands. */
export function landsAt({ way }: Pick<ScriptScene, 'way'>, { motion }: Look): number {
  if (!way || way.kind === 'cut') return 0;
  if (way.kind === 'open' || way.kind === 'carry') throw new Error(notBuilt(way.kind));
  return motion.ways[way.kind].lands;
}

/** From which second of a scene on nothing of its way in moves. */
export function overAt(scene: Pick<ScriptScene, 'way'>, look: Look): number {
  const lands = landsAt(scene, look);
  const kind = scene.way?.kind;
  const { ways } = look.motion;
  if (kind === 'slide') return ways.slide.seconds;
  if (kind !== 'dive' && kind !== 'pull-out') return lands;
  return Math.max(ways[kind].out.seconds + ways[kind].in.seconds, lands + ways.fade);
}

const notBuilt = (kind: string) => `the page cannot do the way "${kind}" yet (#50)`;

/** Why a way cannot be taken from what is seen as one scene ends to what is seen as the next starts. */
export function whyNot(way: Way, before: Set<string>, now: Set<string>): string | undefined {
  if (way.kind === 'open' || way.kind === 'carry') return notBuilt(way.kind);
  if (way.kind === 'dive' && !before.has(way.to)) {
    return `"${way.to}" is not seen at the end of the scene before`;
  }
  if (way.kind === 'pull-out' && !now.has(way.to)) return `"${way.to}" is not seen at its start`;
  return undefined;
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
  const scenes = script.scenes.map((scene, i) => {
    const why = wrong.get(scene.id);
    if (!why || !scene.way) return scene;
    const slides = i > 0 && scene.first;
    notes.push(
      `${scene.id}: its way in, "${scene.way.kind}", ${slides ? 'became a "slide"' : 'was left out'}: ${why}`,
    );
    return { ...scene, way: slides ? ({ kind: 'slide', side: 'right' } as const) : undefined };
  });
  return { script: { ...script, scenes }, notes };
}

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
  if (way.kind === 'open' || way.kind === 'carry') throw new Error(notBuilt(way.kind));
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

  if (way.kind === 'slide') {
    const { slide } = ways;
    const [across, down] = [FRAME.width, FRAME.height];
    const [x, y] = { left: [-across, 0], right: [across, 0], up: [0, -down], down: [0, down] }[
      way.side
    ] as [number, number];
    const here = { x: 0, y: 0 };
    const calls = [
      goes(whole(old), 0, [here, { x: -x, y: -y }], slide),
      goes(whole(id), 0, [{ x, y }, here], slide),
    ];
    return { from: 0, until: slide.seconds, lands: slide.lands, calls };
  }

  const { out, in: into, lands } = ways[way.kind];
  const middle: Place = [FRAME.width / 2, FRAME.height / 2];
  // Around a point outside of the frame, what lies past the edge of the place would come into view.
  const thing = (state: State, view: Pose): Place => {
    const [x, y] = put(view, half(boxOf(state, [way.to])));
    return [Math.min(FRAME.width, Math.max(0, x)), Math.min(FRAME.height, Math.max(0, y))];
  };
  const [oldAround, newAround] =
    way.kind === 'dive'
      ? [thing(stateAt(before, before.scene.duration), views.old), middle]
      : [middle, thing(stateAt(states, 0), views.now)];
  // Around a point by a shift, not by `transformOrigin`: GSAP loses that when it goes back in time.
  const at = (scale: number, [x, y]: Place, blur: number) => ({
    x: (x - middle[0]) * (1 - scale),
    y: (y - middle[1]) * (1 - scale),
    scale,
    // It is made before its scene is scaled, and grows with it.
    ...(ways.blur > 0 ? { filter: `blur(${show(blur / scale)}px)` } : {}),
  });
  const still = at(1, middle, 0);
  // By a filter: the opacity of a name is the script's, and comes and goes with its thing.
  const [clear, gone] = [{ filter: 'opacity(1)' }, { filter: 'opacity(0)' }];
  const fade = { seconds: ways.fade, ease: 'none' };
  const written = (scene: string) => `#${scene} > .words, #${scene} > .tag, #${scene} > .formula`;
  return {
    from: out.seconds,
    until: out.seconds,
    lands,
    calls: [
      goes(written(old), 0, [clear, gone], fade),
      goes(whole(old), 0, [still, at(out.scale, oldAround, ways.blur)], out),
      goes(whole(id), out.seconds, [at(into.scale, newAround, ways.blur), still], into),
      `tl.set("${written(id)}", ${JSON.stringify(gone)}, ${show(start)});`,
      goes(written(id), lands, [gone, clear], fade),
    ],
  };
}
