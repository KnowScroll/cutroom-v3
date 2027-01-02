// The colour of each thing of a script and how the page draws what is made of points, both from the
// words of its look: no model is asked for them.
import { attribute } from './outline.ts';
import { colours as coloursIn, type Look } from './page.ts';
import { chain } from './picture.ts';
import { readMarkup } from './refusals.ts';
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
/** "hero" of "hero-light". */
const baseOf = (name = '') => name.replace(/-(?:light|dark)$/, '');
const CLEAR = /\b(?:clear|colou?rless|transparent|translucent|see-through)\b(?!-)/i;
/** Where the words that name a thing end and those of its details begin. */
const DETAIL = /[,;:.]|\b(?:with|under|in|on|at|by|behind|and|who|that|whose|\w+ing)\b/i;
const lightOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const apart = (a: string, b: string) => {
  const of = lightOf(b);
  return Math.hypot(...lightOf(a).map((one, i) => one - (of[i] ?? 0)));
};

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
  const off = ({ hex, more }: (typeof all)[number]) => more + apart(meant, hex);
  const [nearest] = all.toSorted((a, b) => off(a) - off(b));
  if (!nearest || !shade) return nearest?.name;
  return toned(nearest.name, /dark|deep/i.test(shade) ? 'dark' : 'light', { tones });
}

/**
 * An svg with the names of the look in place of typed colours: the nearest where it has no such one,
 * as for a third tone of a skin. What can be seen through has four or eight digits, and stays.
 */
export function inNames(svg: string, look: Look): string {
  const all = Object.values(coloursIn(look)).flat();
  return svg.replace(/#(?:[\da-f]{6}|[\da-f]{3})\b/gi, (typed) => {
    const hex = typed.length < 7 ? typed.replace(/\w/g, '$&$&') : typed;
    const off = ([, is]: [string, string]) => apart(hex, is);
    const [nearest] = all.toSorted((a, b) => off(a) - off(b));
    return nearest ? `var(${nearest[0]})` : typed;
  });
}

/**
 * The colour of the look for one that it does not have, written as a word or as var(--name): by the
 * start of its name or by a word in it. None for numbers: they can be see-through, such as a shade.
 */
export function nearestTo(written: string, look: Look): string | undefined {
  const [, name, word] = /^\s*(?:var\(--([\w-]+)\)|([a-z]+))\s*$/i.exec(written) ?? [];
  const names = Object.values(coloursIn(look)).flatMap((all) => all.map(([one]) => one.slice(2)));
  const parts = name?.split('-') ?? [];
  const starts = parts.map((_, i) => parts.slice(0, parts.length - i).join('-'));
  const [own] = starts.flatMap(
    (start) => names.find((one) => one === start || one === `${start}-1`) ?? [],
  );
  return own ?? namedIn(word ?? parts.join(' '), look);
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
    if (colours.has(thing.look)) continue;
    // Of somebody who acts, a colour word in the look is one detail among many: a hat, a bowl. What
    // he stands for has his colour, unless another one has it already.
    const isFigure = thing.kind === 'object' && thing.figure !== undefined;
    const said = isFigure
      ? (namedIn(thing.is ?? '', look) ??
        (CLEAR.test(thing.look.split(DETAIL)[0] ?? '') ? 'paper' : undefined))
      : namedIn(thing.look, look);
    const isTaken = isFigure && [...colours.values()].some((one) => baseOf(one) === baseOf(said));
    if (said && !isTaken) colours.set(thing.look, said);
    else if (isPointer(thing) || isThin(thing)) colours.set(thing.look, 'ink');
  }
  const taken = [...colours.values()].map(baseOf);
  // What is nearly the colour of another thing comes last.
  const isNear = (one: string) => Number(taken.some((is) => `${is}2` === one || `${one}2` === is));
  const free = ORDER.filter((one) => !taken.includes(one)).toSorted(
    (a, b) => isNear(a) - isNear(b),
  );
  const left = script.things
    .filter((one) => !colours.has(one.look))
    .toSorted((a, b) => often(b.id) - often(a.id));
  for (const { look: says } of left) {
    if (!colours.has(says)) colours.set(says, free.shift() ?? ORDER[colours.size % 5] ?? 'other');
  }
  return colours;
}

const PAINT = /(?<=\s(?:fill|stroke)="var\(--)[\w-]+/g;
/** Where a colour lies on the colour wheel, in degrees; NaN for what is nearly white, grey or black. */
function onWheel(hex: string): number {
  const [r = 0, g = 0, b = 0] = lightOf(hex);
  if (Math.max(r, g, b) - Math.min(r, g, b) < 50) return NaN;
  return (Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b) * 180) / Math.PI;
}

/** The shapes of a drawing by their forms, each with its part and its colours. */
function paintedIn(svg: string) {
  const all = new Map<string, Record<'fill' | 'stroke', string | undefined> & { part: string }>();
  for (const tag of readMarkup(`<svg>${svg}</svg>`).tags) {
    const form = tag.attributes.filter(([key]) =>
      /^(?:d|points|transform|width|height|[cr]?[xyr]\d?)$/.test(key),
    );
    if (form.length === 0 || tag.name === 'g') continue;
    let key = `${tag.name} ${form.join(' ')}`;
    // Two moods can have the same form.
    while (all.has(key)) key += '+';
    const colour = (of: string) => /^var\(--([\w-]+)\)$/.exec(attribute(tag, of) ?? '')?.[1];
    // The eyes of two moods are one part of a head.
    const [part = ''] = chain(tag).flatMap((one) =>
      attribute(one, 'data-mood') === undefined ? (attribute(one, 'id') ?? []) : [],
    );
    all.set(key, { part, fill: colour('fill'), stroke: colour('stroke') });
  }
  return all;
}

/**
 * A mended drawing in the colours it had, and what was put back for which. A note is on one part: so
 * it asked for no change of a colour that several parts had and that is gone from the whole drawing.
 * The shapes that nobody touched show what came for it; that is put back unless a note names it.
 */
export function inOwnColours(before: string, after: string, notes: string[], look: Look) {
  const [said, back] = [notes.join(' '), new Map<string, string>()];
  const hexes = new Map(Object.values(coloursIn(look)).flat());
  const words = said.toLowerCase().match(/[a-z]+/g) ?? [];
  // No colour word means a tone of skin or hair, so a note on either asks for any of them.
  const ofPeople = /\b(?:skin|hair)\b/i.test(said) ? coloursIn(look).people : [];
  const asked = words.flatMap((word) => MEANT.get(word) ?? []).map(onWheel);
  const isAsked = (name: string) => {
    const is = onWheel(hexes.get(`--${name}`) ?? '');
    const isNear = (one: number) => Math.abs(((one - is + 540) % 360) - 180) < 45;
    return (
      said.includes(`--${name}`) ||
      ofPeople.some(([one]) => one === `--${name}`) ||
      asked.some((one) => (Number.isNaN(one) ? Number.isNaN(is) : isNear(one)))
    );
  };
  const [had, has] = [paintedIn(before), paintedIn(after)];
  const known = new Set<string>(before.match(PAINT));
  const left = new Set<string>(after.match(PAINT));
  for (const colour of known) {
    const those = [...had].filter(([, { fill, stroke }]) => [fill, stroke].includes(colour));
    // By its name a note speaks of the colour, and not of a part that has it.
    const isNamed = said.includes(`var(--${colour})`);
    if (isNamed || left.has(colour) || new Set(those.map(([, { part }]) => part)).size < 2)
      continue;
    for (const [form, { fill }] of those) {
      const is = has.get(form)?.[fill === colour ? 'fill' : 'stroke'];
      const isNew = is && !known.has(is) && baseOf(is) !== baseOf(colour);
      if (isNew && !isAsked(is) && !back.has(is)) back.set(is, colour);
    }
  }
  return { svg: after.replace(PAINT, (is) => back.get(is) ?? is), back };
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
