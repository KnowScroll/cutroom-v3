// Parts that a drawing leaves in the air. Models are weak at positions, but a gap can be measured: so
// code moves what hangs beside the rest until it lies on it, in every mood.
import { show } from './frame.ts';
import { suffix } from './moods.ts';
import {
  attribute,
  boundsOf,
  inside,
  nearestOn,
  spaced,
  type Bounds,
  type Line,
  type Point,
} from './outline.ts';
import { ID, inMood, type Drawing } from './page.ts';
import { chain, seenShapes } from './picture.ts';
import type { Tag } from './refusals.ts';

/** A shape as it is seen in a mood. */
interface Piece {
  /** Its place among all elements. */
  i: number;
  tag: Tag;
  lines: Line[];
  box: Bounds;
  /** How far its own line reaches out of its outline. */
  half: number;
}

/** In px, how far a part goes into the other: where the two only touch it looks put on. */
const INTO = 10;
/** In px, between the points of an outline from which is measured. */
const STEP = 12;
const FACE = /-(?:eyes|mouth)(?:-|$)/;
const LIMB = /-(?:arm|hand|leg|foot|wing|tail)(?:-|$)/;

const lengthOf = ([x, y]: Point) => Math.hypot(x, y);
const boxOf = (lines: Line[]): Bounds => boundsOf(lines) ?? [0, 0, 0, 0];
const boxAround = (lot: Piece[]) => boxOf(lot.flatMap(({ lines }) => lines));
/** How much there is of it: rays all around are less than the sun between them. */
const massOf = (lot: Piece[]) =>
  lot.reduce(
    (all, { box: [left, top, right, bottom] }) => all + (right - left) * (bottom - top),
    0,
  );
const middleOf = (lot: Piece[]): Point => {
  const [left, top, right, bottom] = boxAround(lot);
  return [(left + right) / 2, (top + bottom) / 2];
};
/** From the inside out. */
const idsOf = ({ tag }: Piece) => chain(tag).flatMap((one) => attribute(one, 'id') ?? []);

/** The shortest way from one shape to another, and where it ends on that. */
function wayTo(a: Piece, b: Piece): { way: Point; at: Point; long: number } {
  let best = { way: [0, 0] as Point, at: [0, 0] as Point, long: Infinity };
  const take = (from: Point, at: Point) => {
    const way: Point = [at[0] - from[0], at[1] - from[1]];
    if (lengthOf(way) < best.long) best = { way, at, long: lengthOf(way) };
  };
  for (const point of a.lines.flat()) take(point, nearestOn(point, b.lines));
  for (const point of b.lines.flat()) take(nearestOn(point, a.lines), point);
  return best;
}

function touch(a: Piece, b: Piece): boolean {
  const near = a.half + b.half + 1;
  const [[left, top, right, bottom], [from, over, to, under]] = [a.box, b.box];
  if (left - near > to || from - near > right || top - near > under || over - near > bottom) {
    return false;
  }
  const isIn = (one: Piece, other: Piece) =>
    one.lines.some(([point]) => point !== undefined && inside(point, other.lines));
  return isIn(a, b) || isIn(b, a) || wayTo(a, b).long <= near;
}

/** The shapes in lots of which each hangs together. */
function lotsOf(pieces: Piece[], areOne = touch): Piece[][] {
  const left = new Set(pieces);
  return pieces.flatMap((first) => {
    if (!left.delete(first)) return [];
    const lot = [first];
    for (const one of lot) {
      for (const other of left) {
        if (!areOne(one, other)) continue;
        left.delete(other);
        lot.push(other);
      }
    }
    return [lot];
  });
}

/** The shapes of a drawing in each of its moods, as they are drawn and as they are moved. */
function moving(drawing: Drawing, moods: string[]) {
  const still = Object.fromEntries(moods.map((mood) => [mood, { lacks: [], turns: {} }]));
  const seen = new Map(
    moods.map((mood) => {
      const { tags, painted } = seenShapes(inMood({ ...drawing, moods: still }, mood).svg);
      const pieces = painted.map(({ tag, lines = [], stroke, width }): Piece => {
        const fine = lines.map((line) => spaced(line, STEP));
        const half = stroke === 'none' ? 0 : width / 2;
        return { i: tags.indexOf(tag), tag, lines: fine, box: boxOf(fine), half };
      });
      return [mood, new Map(pieces.map((one) => [one.i, one]))];
    }),
  );
  const ways = new Map<string, Point>();
  const wayOf = (mood: string, i: number): Point => ways.get(`${mood} ${String(i)}`) ?? [0, 0];
  return {
    wayOf,
    piecesIn: (mood = '') => [...(seen.get(mood)?.values() ?? [])],
    moodsOf: (i: number) => moods.filter((mood) => seen.get(mood)?.has(i)),
    move(mood: string, lot: Piece[], [x, y]: Point) {
      for (const one of lot) {
        const lines = one.lines.map((line) => line.map((at): Point => [at[0] + x, at[1] + y]));
        seen.get(mood)?.set(one.i, { ...one, lines, box: boxOf(lines) });
        const [right, down] = wayOf(mood, one.i);
        ways.set(`${mood} ${String(one.i)}`, [right + x, down + y]);
      }
    },
  };
}
type Moving = ReturnType<typeof moving>;

/** The svg with its shapes where they were moved to; one that is elsewhere in each mood is there for each. */
function written(svg: string, { moodsOf, wayOf }: Moving): string {
  const { tags } = seenShapes(svg);
  const placesOf = (i: number) => {
    const places = new Map<string, string[]>();
    for (const mood of moodsOf(i)) {
      const way = wayOf(mood, i)
        .map((one) => show(one))
        .join(' ');
      places.set(way, [...(places.get(way) ?? []), mood]);
    }
    return [...places];
  };
  const split = tags.filter((_, i) => placesOf(i).length > 1);
  // A group that is seen in some moods only would hide what is there for another one.
  const opened = new Set(
    split.flatMap(chain).filter((tag) => attribute(tag, 'data-mood') !== undefined),
  );
  const open: string[] = [];
  let i = -1;
  return svg.replace(/<(\/?)\w[^>]*>/g, (text, isEnd: string) => {
    if (isEnd) return open.pop() ?? text;
    const tag = tags[(i += 1)];
    const places = placesOf(i);
    const isIn = tag && chain(tag).some((one) => opened.has(one));
    const bare = tag && opened.has(tag) ? text.replace(/\sdata-(?:mood|lent)="[^"]*"/g, '') : text;
    const isMoved = places.some(([way]) => way !== '0 0');
    const isWhole = text.endsWith('/>');
    if (places.length === 0 || !(isMoved || isIn)) {
      if (!isWhole) open.push(`</${tag?.name ?? 'g'}>`);
      return bare;
    }
    if (!isWhole) open.push('');
    // On the shape and not on its part: a call that moves the part would take it for a start.
    const shape = bare.replace(ID, '').replace(/\s*\/?>$/, '/>');
    const all = places.map(([way, moods]) => {
      const is = `translate(${way})`;
      const own = tag && attribute(tag, 'transform');
      const put = own
        ? shape.replace(/(?<=\stransform=["'])/, `${is} `)
        : shape.replace('/>', ` transform="${is}"/>`);
      const at = way === '0 0' ? shape : put;
      return isIn || places.length > 1 ? `<g data-mood="${moods.join(' ')}">${at}</g>` : at;
    });
    const id = ID.exec(text)?.[0];
    return id ? `<g${id}>${all.join('')}</g>` : all.join('');
  });
}

/**
 * What all moods share goes along with what it lies on, when that is elsewhere in another mood: a hat
 * with the head under it.
 */
function goAlong(all: Moving, [first = '', ...others]: string[]): void {
  const ends = suffix([first, ...others]);
  const nameOf = (one: Piece) => idsOf(one).at(-1)?.replace(ends, '') ?? '';
  const areOne = (a: Piece, b: Piece) =>
    (nameOf(a) !== '' && nameOf(a) === nameOf(b)) || touch(a, b);
  for (const mood of others) {
    // By its outline: the same shape is often drawn once more in the group of another mood.
    const [before, after] = [all.piecesIn(first), all.piecesIn(mood)];
    const [inFirst, inThis] = [before, after].map(
      (pieces) => new Set(pieces.map(({ lines }) => String(lines))),
    );
    const was = before.filter(({ lines }) => !inThis?.has(String(lines)));
    const is = after.filter(({ lines }) => !inFirst?.has(String(lines)));
    for (const lot of lotsOf(
      after.filter((one) => !is.includes(one)),
      areOne,
    )) {
      const held = lot.filter((one) => was.some((other) => touch(one, other)));
      const lost = held.filter((one) => !is.some((other) => touch(one, other)));
      if (lost.length * 2 <= held.length) continue;
      const names = was.filter((other) => held.some((one) => touch(one, other))).map(nameOf);
      const [largest] = [...new Set(names)]
        .map((name) => [was, is].map((ones) => ones.filter((one) => nameOf(one) === name)))
        .filter(([, there = []]) => there.length > 0)
        .toSorted(([a = []], [b = []]) => massOf(b) - massOf(a));
      const [from, to] = largest?.map(middleOf) ?? [];
      if (from && to && massOf(lot) < massOf(largest?.[0] ?? []))
        all.move(mood, lot, [Math.round(to[0] - from[0]), Math.round(to[1] - from[1])]);
    }
  }
}

/**
 * A drawing without the gaps that moving a part can close, and what was moved. A lot with a joint
 * that touches nothing else goes to the trunk by the shortest way, if that is not longer than `most`,
 * and turns from then on around the point where it meets it.
 */
export function withoutGaps(
  drawing: Drawing,
  asked: string[],
  most: number,
): { drawing: Drawing; moved: string[] } {
  const { id, svg } = drawing;
  const joints = { ...drawing.joints };
  const moods = asked.length > 1 ? asked : [''];
  const all = moving(drawing, moods);
  goAlong(all, moods);
  const isIn = (part: string) => (one: Piece) => idsOf(one).includes(part);
  const tied = new Set<string>();
  for (const mood of moods) {
    // Each time there is one lot less.
    for (let left = Object.keys(joints).length; left > 0; left -= 1) {
      const pieces = all.piecesIn(mood);
      const lots = lotsOf(pieces).toSorted((a, b) => massOf(b) - massOf(a));
      // The head is what is put on, however large it is.
      const main = lots.find((lot) => !lot.every(isIn(`${id}-head`))) ?? [];
      const trunk = main.filter((one) => !idsOf(one).some((name) => LIMB.test(name)));
      const [next] = lots
        .flatMap((lot) => {
          const parts = Object.keys(joints).filter((part) => {
            const own = FACE.test(part) ? [] : pieces.filter(isIn(part));
            return own.length > 0 && own.every((one) => lot.includes(one));
          });
          if (lot === main || parts.length === 0) return [];
          const to = trunk.length > 0 ? trunk : main;
          return lot.flatMap((one) => to.map((other) => ({ lot, parts, ...wayTo(one, other) })));
        })
        .toSorted((a, b) => a.long - b.long);
      if (!next || next.long > most) break;
      const { lot, parts, way, at, long } = next;
      const [x, y] = way.map((one) => Math.round(one * (1 + INTO / long)));
      all.move(mood, lot, [x ?? 0, y ?? 0]);
      const [part = '', ...others] = parts;
      if (others.length > 0 || tied.has(part)) continue;
      joints[part] = at;
      tied.add(part);
    }
  }

  // The joints of all else that was moved go with it.
  for (const [part, [x, y]] of Object.entries(joints)) {
    const mood = moods.find((one) => all.piecesIn(one).some(isIn(part)));
    if (mood === undefined || tied.has(part)) continue;
    const ways = all
      .piecesIn(mood)
      .filter(isIn(part))
      .map(({ i }) => all.wayOf(mood, i));
    const [right, down] = ways[0] ?? [0, 0];
    if (new Set(ways.map(String)).size === 1) joints[part] = [x + right, y + down];
  }
  const moved = new Map<string, Set<string>>();
  for (const mood of moods) {
    for (const one of all.piecesIn(mood)) {
      const way = all
        .wayOf(mood, one.i)
        .map((by) => show(by))
        .join(' ');
      const what = `"${idsOf(one).at(-1) ?? id}" hung in the air: moved by ${way}`;
      if (way !== '0 0') moved.set(what, (moved.get(what) ?? new Set()).add(mood));
    }
  }
  if (moved.size === 0) return { drawing, moved: [] };
  const told = [...moved].map(([what, { size }]) =>
    size === moods.length
      ? `${id}: ${what}`
      : `${id}: in "${[...(moved.get(what) ?? [])].join('", "')}" ${what}`,
  );
  return { drawing: { ...drawing, joints, svg: written(svg, all) }, moved: told };
}
