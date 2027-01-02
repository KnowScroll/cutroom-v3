// The one text effect of a reel: in its scene the calls of the writer move the words of the page.
import type { Piece } from './catalog.ts';
import { show } from './frame.ts';
import { MARKER, type EffectOn, type Look } from './page.ts';
import { endOf, readMarkup, readTweens, stepsOf, valuesOf, type Values } from './refusals.ts';
import { A_WORD, LAST_STILL, TO_READ } from './script-check.ts';
import type { Script, ScriptScene } from './script.ts';
import { landsAt } from './ways.ts';

const MOVED: Values = { opacity: 1, x: 0, y: 0, scale: 1, rotation: 0, filter: 'blur(0px)' };
/** All that a call on them may change, as the page has written it: every call ends so. */
const WRITTEN: Record<EffectOn, Values> = {
  words: MOVED,
  letters: MOVED,
  markers: { backgroundPosition: MARKER.drawn },
};
/** What else it may have. Not `repeat`: a title that has landed is dead still (hfg-motion.md). */
const HOW = ['duration', 'delay', 'ease', 'stagger', 'keyframes', 'transformOrigin'];

/**
 * In seconds: how long an effect may take at least, which is the slowest entrance of the page with
 * seven words, and at most, which is the longest of the pieces (per-word-rise, marker-highlight).
 */
const [LEAST, MOST] = [0.8, 1.5];

/** The second of the reel from which on the words stand, so that they can be read (hfg-motion.md). */
export function standFrom(scene: ScriptScene, { scenes }: Script, look: Look): number {
  const lands = landsAt(scene, look);
  const read = TO_READ + A_WORD * scene.text.trim().split(/\s+/).length;
  const free = scene.duration - lands - Math.max(read, scene === scenes.at(-1) ? LAST_STILL : 0);
  return scene.start + lands + Math.min(MOST, Math.max(LEAST, free));
}

/** What the writer of its scene is told. */
export function effectTold(
  { name, source }: Piece,
  on: EffectOn,
  scene: ScriptScene,
  until: number,
  look: Look,
): string {
  const words = `#${scene.id}-words`;
  const all = `.${scene.id}-words-${on === 'letters' ? 'letter' : 'word'}`;
  const each = scene.text
    .trim()
    .split(/\s+/)
    .map((word, i) => `${words}-${String(i + 1)} "${word}"`);
  const from = show(scene.start + landsAt(scene, look));
  const ends = Object.entries(WRITTEN[on]).map(
    ([key, value]) => `${key}: ${JSON.stringify(value)}`,
  );
  const how =
    on === 'markers'
      ? `The page has the words there from the first frame, and you move none of them. Behind each lies a marker that is not drawn yet: draw it behind the one word, or the few side by side, that the line is about. The targets: ${each.join(', ')}. Such a call: \`tl.fromTo("${words}-${String(each.length)}", { backgroundPosition: "${MARKER.not}" }, { backgroundPosition: "${MARKER.drawn}", duration: 0.6, ease: "power2.inOut" }, ${from});\``
      : `The page writes the words, in their place, type and size, but here it does not bring them in: you do. The targets: "${all}" is every ${on === 'letters' ? 'letter' : 'word'}, "${words}-line" the whole line, and one word each ${each.join(', ')}. Their box stays as it is. Such a call: \`tl.fromTo("${all}", { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.3, stagger: 0.05, ease: "power3.out" }, ${from});\``;
  return `This scene has the one text effect of the reel, "${name}". So here, and only here, you make calls on the words.
- ${how}
- Each of these calls is a tl.fromTo and leaves the words as they are written. So what it changes ends, in its second { } or in the last of its keyframes, as ${ends.join(', ')}. It changes nothing else, and has no repeat and no yoyo.
- By ${show(until)} s the effect is over, and the words are dead still from then on.
- Take its movement: what comes in which order, how fast and with which eases. Leave out its exit, its drift, its colours and every other text it has.

${source}`;
}

/** What is wrong with the calls on the words: each has to leave them as the page has written them. */
export function effectFindings(
  { id }: Pick<ScriptScene, 'id'>,
  on: EffectOn,
  /** All that is in the scene, the words as they are on the page too. */
  html: string,
  js: string,
  until: number,
): string[] {
  const written = WRITTEN[on];
  const isWords = (target: string) => new RegExp(`[#.]${id}-words(?!\\w)`).test(target);
  const own = readTweens(js).tweens.filter(({ targets }) => targets.some(isWords));
  if (own.length === 0) return [`${id}: no call is on the words, and the scene has a text effect`];
  const classes = valuesOf(readMarkup(html).tags, 'class').flatMap((value) => value.split(/\s+/));
  return own.flatMap((tween) => {
    const { call, vars } = tween;
    const targets = tween.targets.flatMap((one) => one.split(',')).map((one) => one.trim());
    if (!call.startsWith('tl.fromTo')) {
      return [`${id}: ${call}: a call on the words is a tl.fromTo that ends as they are written`];
    }
    // It stands through a cut in a picture that goes on (design §3).
    if (targets.includes(`#${id}-words`)) {
      return [`${id}: ${call}: the box stays as it is: move "#${id}-words-line", the line in it`];
    }
    const [first = {}, last = {}] = vars;
    const steps = stepsOf(last);
    const keys = [first, last, ...steps].flatMap((one) => Object.keys(one));
    const wrong = [...new Set(keys)].flatMap((key) => {
      if (HOW.includes(key)) return [];
      const end = written[key];
      if (end === undefined)
        return `of the words it may only change ${Object.keys(written).join(', ')}, not ${key}`;
      const ends = steps.findLast((step) => key in step)?.[key];
      return ends === end ? [] : `it has to end with ${key}: ${JSON.stringify(end)}`;
    });
    const elements = targets.flatMap((target) =>
      target.startsWith('#') ? [target] : classes.filter((name) => `.${name}` === target),
    );
    const stop = endOf(tween, Math.max(1, elements.length));
    if (stop > until + 0.01) {
      wrong.push(
        `it ends at ${show(stop)} s, and the words have to stand from ${show(until)} s on`,
      );
    }
    return wrong.map((what) => `${id}: ${call}: ${what}`);
  });
}
