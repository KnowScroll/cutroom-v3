// The colour of each thing of a script and how the page draws what is made of points, both from the
// words of its look: no model is asked for them.
import type { Look } from './page.ts';
import type { Script, Thing } from './script.ts';

/** For things whose look names no colour, in this order; the main thing takes the first. */
const ORDER = ['hero', 'other', 'follow', 'hero2', 'strong'];

/** What a colour word means, so that the nearest colour of the look can stand for it. */
const MEANT = new Map([
  ['red', '#e02020'],
  ['orange', '#ff8c00'],
  ['amber', '#ffbf00'],
  ['gold', '#ffc800'],
  ['golden', '#ffc800'],
  ['yellow', '#ffe000'],
  ['green', '#209040'],
  ['teal', '#108080'],
  ['blue', '#2060e0'],
  ['violet', '#8020c0'],
  ['purple', '#8020c0'],
  ['pink', '#ff69b4'],
  ['brown', '#8b4513'],
  ['white', '#ffffff'],
  ['cream', '#fff6e0'],
  ['chalk', '#ffffff'],
  ['black', '#101010'],
  ['grey', '#808080'],
  ['gray', '#808080'],
]);
const COLOUR_WORD = new RegExp(
  `\\b(?:(light|pale|soft|dark|deep)[ -])?(${[...MEANT.keys()].join('|')})\\b`,
  'i',
);
const lightOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** The colour that a look names, as the look file has it: "hero" or "hero-light". */
function namedIn(says: string, { palette, tones, drawing }: Look): string | undefined {
  const [, shade, word = ''] = COLOUR_WORD.exec(says) ?? [];
  const meant = MEANT.get(word.toLowerCase());
  if (!meant) return undefined;
  const all = Object.entries(palette).flatMap(([name, hex]) => [
    { name, hex, more: 0 },
    ...Object.entries(tones[name] ?? {}).map(([tone, is]) => ({
      ...{ name: `${name}-${tone}`, hex: is, more: drawing.tone },
    })),
  ]);
  const off = ({ hex, more }: (typeof all)[number]) => {
    const has = lightOf(hex);
    return more + Math.hypot(...lightOf(meant).map((one, i) => one - (has[i] ?? 0)));
  };
  const [nearest] = all.toSorted((a, b) => off(a) - off(b));
  if (!nearest || !shade) return nearest?.name;
  return toned(nearest.name, /dark|deep/i.test(shade) ? 'dark' : 'light', { tones });
}

/** The same colour lighter or darker, where the look has that tone. */
function toned(name: string, tone: 'light' | 'dark', { tones }: Pick<Look, 'tones'>): string {
  return tones[name]?.[tone] ? `${name}-${tone}` : name;
}

const isPointer = ({ kind, look }: Thing) =>
  (kind === 'line' || kind === 'curve') && /\b(arrow|pointer|axis|vector)\b/i.test(look);
const isThin = ({ kind, look }: Thing) =>
  kind === 'angle' || (kind !== 'object' && kind !== 'shape' && /\b(thin|fine)\b/i.test(look));

/** The colour of each thing, by its look: things of the same look, such as a copy, share it. */
export function coloursOf(script: Script, look: Look): Map<string, string> {
  const main = script.scenes.flatMap((scene) => scene.main);
  const often = (id: string) => main.filter((one) => one === id).length;
  const colours = new Map<string, string>();
  for (const thing of script.things) {
    // Of somebody who acts, a colour word is one detail among many: a hat, a bowl.
    const isFigure = thing.kind === 'object' && thing.figure;
    const said = isFigure ? undefined : namedIn(thing.look, look);
    if (said) colours.set(thing.look, said);
    else if (isPointer(thing) || isThin(thing)) colours.set(thing.look, 'ink');
  }
  const taken = new Set([...colours.values()].map((one) => one.replace(/-(light|dark)$/, '')));
  const free = ORDER.filter((one) => !taken.has(one));
  const left = script.things
    .filter((one) => !colours.has(one.look))
    .toSorted((a, b) => often(b.id) - often(a.id));
  for (const { look: says } of left) {
    if (!colours.has(says)) colours.set(says, free.shift() ?? ORDER[colours.size % 5] ?? 'other');
  }
  return colours;
}

const FULL = 'filled|solid|disc|disk|ball';

/**
 * What the path of a thing made of points has besides its form. `wide` is how wide a circle is. One
 * that a scene draws with a pen is never dashed, for the pen is a dash itself.
 */
export function strokesOf(
  thing: Thing,
  colour: string,
  look: Look,
  { wide = 0, isPenned = false }: { wide?: number; isPenned?: boolean },
): string {
  const { kind, look: says } = thing;
  // A line as light as the ground it lies on is not seen.
  const line = `var(--${colour.startsWith('paper') ? 'ink' : colour.replace('-light', '')})`;
  const has = (words: string) => new RegExp(`\\b(?:${words})\\b`, 'i').test(says);
  if (isPointer(thing)) return `class="arrow" stroke="${line}"`;
  const isOpen = kind === 'line' || kind === 'curve' || kind === 'angle';
  const isDot = kind === 'circle' && wide < look.drawing.dot;
  // A large circle is one of a diagram, with lines in it, unless its look gives it a colour.
  const isDrawnRound =
    kind === 'circle' && !isDot && (isThin(thing) || !(COLOUR_WORD.test(says) || has(FULL)));
  const isHollow = isOpen || isDrawnRound || has('hollow|empty|line|outline of|ring|hoop');
  if (!isHollow) {
    // What is large takes the light tone, so that lines and names on it are seen.
    const fill = `var(--${isDot || /-(light|dark)$/.test(colour) ? colour : toned(colour, 'light', look)})`;
    const through = has('translucent|transparent|see-through|glassy|faint');
    return `class="ink" fill="${through ? `color-mix(in srgb, ${fill} 55%, transparent)` : fill}"`;
  }
  const dashes = has('dashed|dotted') && !isPenned ? ' stroke-dasharray="3 5"' : '';
  const isLight = isThin(thing) || dashes !== '' || (kind === 'circle' && !has('thick|bold|heavy'));
  return `class="${isLight ? 'ink' : 'thick'}" fill="none" stroke="${line}"${dashes}`;
}
