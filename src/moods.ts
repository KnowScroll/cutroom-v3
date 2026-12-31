// The moods of a drawing. What is seen in one mood only stands in <g data-mood="MOOD">, under the
// name that its part has in every mood; all else is seen always. Only the attribute says a mood.
import type { Subject } from './draw.ts';
import { show } from './frame.ts';
import { attribute, boundsOf, inside } from './outline.ts';
import { ID, inMood, type Drawing, type Look } from './page.ts';
import { chain, seenLines, seenShapes } from './picture.ts';
import type { Tag } from './refusals.ts';

/** On the page the name of a part that not every mood has ends in its mood; in a file it does not. */
export const suffix = (moods: string[]) => new RegExp(`(?<=-.+)[-_](${moods.join('|')})$`, 'i');
const HIDES = /(?<![\w-])(?:display|visibility|opacity)(?:=(?:"[^"]*"|'[^']*')|\s*:[^;"']*;?)/g;
const GONE = 'data-mood=""';
const ANGLES = Array.from({ length: 60 }, (_, i) => i * 3);

/** A file in which no group of a mood is hidden by its own hand: the page shows the one it needs. */
export const unhidden = (file: string) =>
  file.replace(/<g\b[^>]*\sdata-mood[^>]*>/g, (tag) => tag.replace(HIDES, ''));

/**
 * The inside of a file as the page needs it: what is not in every mood says in which it is seen, and
 * what a mood `lacks` is lent by the first that has it. No svg: its faces cannot be told apart.
 */
export function sorted(file: string, { id, moods = {} }: Subject) {
  const [all, faults] = [Object.keys(moods), new Set<string>()];
  const [ends, face] = [suffix(all), [`${id}-eyes`, `${id}-mouth`]];
  const say = (what: string) => void faults.add(`${id}: ${what}`);
  const svg = unhidden(file);
  const { tags, seen } = seenShapes(svg);
  const nameOf = (tag?: Tag) => (tag && attribute(tag, 'id'))?.replace(ends, '') ?? '';

  /** The moods of the group it is in: undefined outside of them, none in that of an unknown one. */
  const within = new Map<Tag | undefined, string[] | undefined>();
  for (const tag of tags) {
    const around = within.get(tag.parent);
    const said = attribute(tag, 'data-mood')?.split(/[\s,]+/);
    const end = around ? undefined : ends.exec(attribute(tag, 'id') ?? '')?.[1];
    const words = (said ?? [end]).map((word) => word?.toLowerCase());
    const own = all.filter((mood) => words.includes(mood.toLowerCase()));
    if (said && own.length === 0) say(`no mood is called "${said.join(' ')}": it is left out`);
    if (!said && end) say(`"${nameOf(tag)}-${end}" has to stand in <g data-mood="${end}">`);
    within.set(tag, said ? own : end && own[0] !== all[0] ? [] : around);
  }
  const isIn = (tag: Tag, mood: string) => within.get(tag)?.includes(mood) ?? false;
  const inMoods = seen.filter((shape) => within.get(shape)?.length);

  // The parts that every mood has: the outermost names in its groups, or the one around a group.
  const names = new Set(face);
  for (const shape of inMoods) {
    const named = chain(shape).filter(nameOf);
    names.add(nameOf(named.findLast((tag) => within.get(tag)) ?? named[0]));
  }
  names.delete('');
  const partOf = (shape: Tag) => chain(shape).find((tag) => names.has(nameOf(tag)));
  const shapesOf = (part: Tag) => seen.filter((shape) => partOf(shape) === part);
  /** No part, or one that has shapes in no mood, such as a head: what else it holds has no name. */
  const isFixed = (part?: Tag) =>
    !part || (!within.get(part) && shapesOf(part).some((shape) => !within.get(shape)));
  const lacks = new Map(all.map((mood): [string, string[]] => [mood, []]));
  /** The part of this name that one sees in a mood, and the mood it is drawn in. */
  const find = (name: string, mood: string) => {
    const those = tags.filter((tag) => nameOf(tag) === name);
    for (const as of [mood, ...all]) {
      const isThere = (shape: Tag) => !within.get(shape) || isIn(shape, as);
      const own = those.filter((tag) => shapesOf(tag).some(isThere));
      const part = own.find((tag) => within.get(tag)) ?? own[0];
      if (!part) continue;
      if (as !== mood) lacks.get(mood)?.push(name);
      else if (own.length > 1) say(`the mood "${mood}" has ${name} twice, or outside of it too`);
      return { part, as, isOwn: as === mood && !isFixed(part) };
    }
    return undefined;
  };
  const found = Object.fromEntries(
    all.map((mood) => [mood, new Map([...names].map((name) => [name, find(name, mood)]))]),
  );

  // In the moods of a face nothing may be without a name: it could be a second mouth.
  const shown = face.filter((name) => Object.values(found)[0]?.get(name));
  const other = new RegExp(`^${id}-(?:.*-)?(?:eyes?|mouths?)(?:-|$)`);
  const isOdd = tags.some((tag) => other.test(nameOf(tag)) && !shown.includes(nameOf(partOf(tag))));
  const isDouble = tags.some((tag) => attribute(tag, 'data-mood') && within.get(tag.parent));
  const isLoose = inMoods.some((shape) => isFixed(partOf(shape)));
  const isBare = all.some((mood) => !inMoods.some((shape) => isIn(shape, mood)));
  const isClear = all.every((mood) => face.every((name) => found[mood]?.get(name)?.isOwn));
  if (isOdd || isDouble || (isLoose && !isClear && (isBare || shown.length > 0))) {
    say(`no mood lies in another, each has one ${face.join(', one ')} and a name for all else`);
    return { svg: undefined, lacks, faults };
  }

  /** As which mood one sees a tag in each; undefined where it is not seen. */
  const seenAs = new Map<Tag | undefined, (string | undefined)[]>();
  /** What all shapes in a tag have in common: the moods in which they are seen, if not in all. */
  const marks = new Map<Tag | undefined, string>();
  for (const tag of tags) {
    const as = all.map((mood, i) => {
      const is = found[mood]?.get(nameOf(tag));
      if (names.has(nameOf(tag))) return is?.part === tag ? is.as : undefined;
      const around = (seenAs.get(tag.parent) ?? all)[i];
      return !within.get(tag) || (around && isIn(tag, around)) ? around : undefined;
    });
    seenAs.set(tag, as);
    if (tag.name === 'g') continue;
    const own = all.filter((mood, i) => as[i] === mood);
    const lent = all.filter((mood, i) => as[i] && as[i] !== mood);
    const isLent = lent.length > 0 ? ` data-lent="${lent.join(' ')}"` : '';
    const mark =
      own.length === all.length && !within.get(tag) ? '' : `data-mood="${own.join(' ')}"${isLent}`;
    for (const one of chain(tag)) marks.set(one, (marks.get(one) ?? mark) === mark ? mark : '');
  }
  const [open, left]: [Tag[], Tag[]] = [[], [...tags]];
  const written = svg.replace(/<(\/?)\w[^>]*>/g, (text, isEnd: string) => {
    const tag = isEnd ? open.pop() : left.shift();
    if (!tag) return text;
    if (!isEnd && !text.endsWith('/>')) open.push(tag);
    const mark = marks.get(tag) ?? GONE;
    if (mark === GONE || isEnd) return mark === GONE ? '' : text;
    const name = [nameOf(tag), ...(/(?<=")[\w-]+/.exec(mark) ?? [])].join('-');
    // Of two of one name in each other the outer one is the part, with what the inner one says.
    const twins = nameOf(tag)
      ? tags.filter((one) => one !== tag && nameOf(one) === nameOf(tag) && marks.get(one) === mark)
      : [];
    const isInner = chain(tag).some((one) => twins.includes(one));
    const inner = twins.filter((one) => chain(one).includes(tag));
    let bare = text.replace(/\sdata-mood="[^"]*"/, '').replace(ID, isInner ? '' : ` id="${name}"`);
    if (isInner) bare = bare.replace(/\sdata-(?:joint|turn)\s*=\s*(?:"[^"]*"|'[^']*')/g, '');
    for (const key of ['data-joint', 'data-turn']) {
      const [value] = inner.flatMap((one) => attribute(one, key) ?? []);
      if (isInner || value === undefined || attribute(tag, key) !== undefined) continue;
      bare = bare.replace(/^<\w+/, (start) => `${start} ${key}="${value}"`);
    }
    const isTop = mark !== '' && marks.get(tag.parent) !== mark;
    return isTop ? bare.replace(/^<\w+/, `$& ${mark}`) : bare;
  });
  return { svg: written, lacks, faults };
}

/**
 * A drawing in which no turned part leaves the viewBox: each at the nearest angle at which it fits,
 * and off the head if there is one; and what had to be turned.
 */
export function keptInside(drawing: Drawing, { size: [wide, high] }: Subject, { line }: Look) {
  const moods = structuredClone(drawing.moods);
  const faults: string[] = [];
  for (const [mood, { turns }] of Object.entries(moods ?? {})) {
    for (const [part, by] of Object.entries(turns)) {
      const at = (angle: number) => {
        const only = { [mood]: { lacks: [], turns: { [part]: angle } } };
        const linesOf = seenLines(inMood({ ...drawing, moods: only }, mood).svg);
        const [left, top, right, bottom] = boundsOf(linesOf(part)) ?? [0, 0, 0, 0];
        const isIn = Math.max(-left, -top, right - wide, bottom - high) <= line.outline;
        const head = linesOf(`${drawing.id}-head`);
        const isOn = linesOf(part).some((one) => one.some((point) => inside(point, head)));
        return { isIn, isFree: isIn && !isOn };
      };
      if (at(by).isIn) continue;
      const off = (angle: number) => Math.abs(angle - by);
      const near = ANGLES.map((one) => Math.sign(by) * one).toSorted((a, b) => off(a) - off(b));
      const angle = near.find((one) => at(one).isFree) ?? near.find((one) => at(one).isIn) ?? 0;
      turns[part] = angle;
      const what = `${drawing.id}: in "${mood}" "${part}" leaves the viewBox`;
      faults.push(`${what}: turned by ${show(angle)} and not by ${show(by)} it fits`);
    }
  }
  return { drawing: { ...drawing, moods }, faults };
}
