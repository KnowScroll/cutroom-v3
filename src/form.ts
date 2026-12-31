// A drawing whose form is wrong, though one sees in it what it is. Code writes its file anew without
// what the rules refuse; they judge what comes of it like any other answer, so nothing passes here
// that would not pass there.
import type { Subject } from './draw.ts';
import { sorted, unhidden } from './moods.ts';
import type { Look } from './page.ts';
import { nearestTo } from './paint.ts';
import { readMarkup } from './refusals.ts';

/** The svg of an answer: its own tag, and what is in it. */
export interface File {
  tag: string;
  inside: string;
  /** Why it is seen as in one mood in all of them. */
  only?: string[] | undefined;
}

interface Part {
  name: string;
  attributes: [string, string][];
  inside: Part[];
}

const TAG = /<(\/?)([a-z][\w:.-]*)((?:[^<>"']|"[^"]*"|'[^']*')*)>/gi;
const SAID = /([^\s=/"'<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+)))?/g;
const SHAPES = /^(?:path|circle|ellipse|rect|line|polygon|polyline)$/;
/** What draws nothing where it stands, or only words. */
const UNDRAWN =
  /^(?:defs|title|desc|metadata|clipPath|mask|marker|pattern|symbol|filter|(?:linear|radial)Gradient|animate\w*|set|text|style)$/;
/** The classes that the page has. */
const OURS = /^(?:ink|fine|thick|quiet|arrow|)$/;
const HARM = /^on|href|src|url\s*\(|script:|data:|\/\//i;
/** What of a face there is one of. */
const FACE = [/-eyes?(?:-|$)/, /-mouths?(?:-|$)/];

/** All elements in a text, whatever is wrong with it: one that has no end holds what follows. */
function partsIn(svg: string): Part[] {
  const all: Part = { name: 'g', attributes: [], inside: [] };
  const open = [all];
  for (const [, isEnd, name = '', rest = ''] of svg.matchAll(TAG)) {
    if (isEnd) {
      const at = open.findLastIndex((one) => one.name === name);
      if (at > 0) open.length = at;
      continue;
    }
    const attributes = new Map<string, string>();
    for (const [, key = '', double, single, bare] of rest.matchAll(SAID)) {
      const value = (double ?? single ?? bare ?? '').replaceAll('"', "'");
      // Of two of one name a browser takes the first.
      if (!attributes.has(key)) attributes.set(key, value);
    }
    const part = { name, attributes: [...attributes], inside: [] };
    open.at(-1)?.inside.push(part);
    if (!rest.endsWith('/') && !SHAPES.test(name)) open.push(part);
  }
  return all.inside;
}

const startOf = ({ name, attributes }: Part) =>
  [name, ...attributes.map(([key, value]) => `${key}="${value}"`)].join(' ');
const written = (parts: Part[]): string =>
  parts
    .map((one) =>
      SHAPES.test(one.name)
        ? `<${startOf(one)}/>`
        : `<${startOf(one)}>\n${written(one.inside)}\n</${one.name}>`,
    )
    .join('\n');

const each = (parts: Part[]): Part[] => parts.flatMap((one) => [one, ...each(one.inside)]);
const said = ({ attributes }: Part, key: string) =>
  attributes.find(([one]) => one === key)?.[1] ?? '';
const moodsOf = (part: Part): string[] =>
  said(part, 'data-mood')
    .toLowerCase()
    .match(/[^\s,'<>&\\]+/g) ?? [];

const isHidden = (part: Part) =>
  ['display', 'visibility'].some((key) => said(part, key)) ||
  /(?:display|visibility)\s*:/.test(said(part, 'style'));

const isAllowed = (key: string, value: string) =>
  /^data-(?:mood|joint|turn)$/.test(key) ||
  (!value.includes('url(') &&
    readMarkup(`<svg><g ${key}="${value}"></g></svg>`).findings.length === 0);

/**
 * The file with what is certain put right: what draws nothing goes, and what no rule knows; a colour
 * that the look does not have becomes the nearest one, and an id begins as it should. Where nobody
 * can tell which face belongs to which mood, one mood is seen in all. What could do harm stays and is
 * refused; only as the `last` resort it is left out too.
 */
export function inForm(
  file: File,
  { id, taken, ...subject }: Subject,
  look: Look,
  isLast: boolean,
): File {
  const all = Object.keys(subject.moods ?? {}).map((mood) => mood.toLowerCase());
  const parts = partsIn(unhidden(file.inside));
  const isOurs = each(parts).every((one) =>
    said(one, 'class')
      .split(/\s+/)
      .every((name) => OURS.test(name)),
  );

  const valueOf = (key: string, value: string): string | undefined => {
    if (key === 'style') {
      const own = value.split(';').flatMap((one) => {
        const [property = '', is = ''] = one.split(/:(.*)/s).map((word) => word.trim());
        if (property === '' || isAllowed(key, `${property}: ${is}`)) return property ? [one] : [];
        const now = valueOf(property, is);
        return now === undefined ? [] : [`${property}: ${now}`];
      });
      return own.join(';') || undefined;
    }
    // Code reads no scale, but the same numbers in a matrix.
    const now = value.replace(
      /\bscale\(\s*([-\d.]+)(?:[\s,]+([-\d.]+))?\s*\)/g,
      (_, x: string, y: string | undefined) => `matrix(${x} 0 0 ${y ?? x} 0 0)`,
    );
    if (isAllowed(key, now)) return now;
    if (!isLast && (HARM.test(key) || HARM.test(value))) return value;
    return /^(?:fill|stroke|color)$/.test(key) ? `var(--${nearestTo(value, look)})` : undefined;
  };

  /** Every part as it can be used, with all its moods or with the one that is seen in all. */
  const mended = (only?: string): Part[] => {
    const names = new Set<string>();
    const nameOf = (was: string, isShared: boolean) => {
      const own = was.replace(/[^a-z\d]+/gi, '-');
      let name = own.startsWith(`${id}-`) ? own : `${id}-${own}`;
      if (taken.some((one) => name === one || name.startsWith(`${one}-`))) {
        name = name.replace(id, `${id}-its`);
      }
      const first = name;
      // The same name in the group of each mood is one part.
      for (let i = 2; isShared && names.has(name); i += 1) name = `${first}-${String(i)}`;
      names.add(name);
      return name;
    };
    const isOf = (part: Part) => only !== undefined && moodsOf(part).includes(only);
    const faces = each(each(parts).filter(isOf)).map((one) => said(one, 'id'));
    const own = (part: Part, around?: string[]): Part[] => {
      const { name } = part;
      if (name !== 'g' && !SHAPES.test(name)) {
        if (UNDRAWN.test(name) && (isLast || name !== 'style' || isOurs)) return [];
        // What is drawn in an element that no rule knows stays.
        return isLast ? part.inside.flatMap((one) => own(one, around)) : [part];
      }
      const moods = moodsOf(part);
      const isMood = moods.length > 0;
      // What it hides is not to be seen all at once.
      if (isHidden(part)) return isLast ? [] : [part];
      // Outside of the one group that is left no second face is seen.
      const is = said(part, 'id');
      if (
        only &&
        !around &&
        !isMood &&
        FACE.some((of) => of.test(is) && faces.some((one) => of.test(one)))
      )
        return [];
      if (isMood && only && !moods.includes(only)) return [];
      // In the group of another mood nobody would ever see it.
      const known = moods.filter((mood) => all.includes(mood));
      if (isMood && around && !known.some((mood) => around.includes(mood))) return [];
      const isAnyway = only !== undefined || around?.every((mood) => known.includes(mood)) === true;
      const attributes = part.attributes.flatMap(([key, value]): [string, string][] => {
        if (key === 'data-mood') return isAnyway ? [] : [[key, moods.join(' ')]];
        if (key === 'id') return [[key, nameOf(value, !isMood && !around)]];
        const now = valueOf(key, value);
        return now === undefined ? [] : [[key, now]];
      });
      const inside = part.inside.flatMap((one) => own(one, isMood ? known : around));
      return name === 'g' && inside.length === 0 ? [] : [{ name, attributes, inside }];
    };
    return parts.flatMap((one) => own(one));
  };
  let inside = written(mended());
  let only: string[] | undefined;
  const faults = all.length > 1 ? sorted(inside, { id, taken, ...subject }) : undefined;
  if (faults && faults.svg === undefined) {
    only = [...faults.faults];
    const groups = each(parts).filter((one) =>
      each(one.inside).some(({ name }) => SHAPES.test(name)),
    );
    const drawn = groups.flatMap(moodsOf);
    inside = written(mended(all.find((mood) => drawn.includes(mood)) ?? drawn[0] ?? ''));
  }
  const [own] = partsIn(file.tag);
  const attributes = own?.attributes.flatMap(([key, value]): [string, string][] => {
    const now = valueOf(key, value);
    return now === undefined ? [] : [[key, now]];
  });
  return {
    tag: `<${startOf({ name: 'svg', attributes: attributes ?? [], inside: [] })}>`,
    inside,
    only,
  };
}
