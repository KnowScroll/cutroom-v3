// Where the shapes of a drawing run, in px of the frame. A form that is not read here has no
// outline: undefined, never a guess.
import type { Tag } from './refusals.ts';

export type Point = [number, number];
export type Line = Point[];

export const attribute = (tag: Tag, name: string) =>
  tag.attributes.find(([key]) => key === name)?.[1];

/** How many numbers each command of a path takes; S and T are not read. */
const SIZES: Record<string, number> = {
  M: 2,
  L: 2,
  H: 1,
  V: 1,
  C: 6,
  Q: 4,
  A: 7,
  Z: 0,
};
const between = (a: Point, b: Point, share: number): Point => [
  a[0] + (b[0] - a[0]) * share,
  a[1] + (b[1] - a[1]) * share,
];

/** Eight points of a curve, by its ends and handles. */
function curve(points: Line): Line {
  const at = (share: number, all: Line): Point =>
    all.length > 1
      ? at(
          share,
          all.slice(1).map((one, i) => between(all[i] ?? one, one, share)),
        )
      : (all[0] ?? [0, 0]);
  return [1, 2, 3, 4, 5, 6, 7, 8].map((i) => at(i / 8, points));
}

function arc(from: Point, radii: Point, large: boolean, sweep: boolean, to: Point): Line {
  const [dx, dy] = [(from[0] - to[0]) / 2, (from[1] - to[1]) / 2];
  const reach = Math.hypot(dx / radii[0], dy / radii[1]);
  if (!Number.isFinite(reach) || reach === 0) return [to];
  const [rx, ry] = [radii[0] * Math.max(1, reach), radii[1] * Math.max(1, reach)];
  const off = Math.sqrt(1 / Math.min(1, reach) ** 2 - 1) * (large === sweep ? -1 : 1);
  const cx = (from[0] + to[0]) / 2 + (off * rx * dy) / ry;
  const cy = (from[1] + to[1]) / 2 - (off * ry * dx) / rx;
  const angle = ([x, y]: Point) => Math.atan2((y - cy) / ry, (x - cx) / rx);
  const start = angle(from);
  let turn = angle(to) - start;
  if (sweep && turn < 0) turn += 2 * Math.PI;
  if (!sweep && turn > 0) turn -= 2 * Math.PI;
  return Array.from({ length: 16 }, (_, i): Point => {
    const now = start + (turn * (i + 1)) / 16;
    return [cx + rx * Math.cos(now), cy + ry * Math.sin(now)];
  });
}

function pathLines(d: string): Line[] | undefined {
  const lines: Line[] = [];
  let line: Line = [];
  let at: Point = [0, 0];
  let closed = false;
  for (const [, letter = '', rest = ''] of d.matchAll(/([a-df-z])([^a-df-z]*)/gi)) {
    const kind = letter.toUpperCase();
    const size = SIZES[kind];
    const n = (rest.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? []).map(Number);
    if (size === undefined || (size === 0 ? n.length > 0 : n.length === 0 || n.length % size > 0)) {
      return undefined;
    }
    if (kind === 'Z') {
      at = line[0] ?? at;
      line.push(at);
    }
    for (let i = 0; i < n.length; i += size) {
      const from = at;
      const [left, top] = letter === kind ? [0, 0] : from;
      const pair = (k: number): Point => [(n[i + k] ?? 0) + left, (n[i + k + 1] ?? 0) + top];
      if ((kind === 'M' && i === 0) || closed) {
        line = kind === 'M' ? [] : [from];
        lines.push(line);
      }
      if (kind === 'H') at = [(n[i] ?? 0) + left, from[1]];
      else if (kind === 'V') at = [from[0], (n[i] ?? 0) + top];
      else at = pair(size - 2);
      if (kind === 'C') line.push(...curve([from, pair(0), pair(2), at]));
      else if (kind === 'Q') line.push(...curve([from, pair(0), at]));
      else if (kind === 'A') {
        const [rx = 0, ry = 0, tilt = 0, large = 0, sweep = 0] = n.slice(i, i + 5);
        if (tilt !== 0 && rx !== ry) return undefined;
        line.push(...arc(from, [Math.abs(rx), Math.abs(ry)], large === 1, sweep === 1, at));
      } else line.push(at);
      closed = false;
    }
    closed = kind === 'Z';
  }
  return lines;
}

/** A shape's outline in its own numbers. */
export function outlineOf(tag: Tag): Line[] | undefined {
  const n = (name: string) => {
    const value = attribute(tag, name) ?? '0';
    return /^\s*-?[\d.]+(?:px)?\s*$/.test(value) ? Number.parseFloat(value) : NaN;
  };
  const round = (rx: number, ry: number): Line[] => [
    Array.from({ length: 33 }, (_, i): Point => {
      const turn = (i * Math.PI) / 16;
      return [n('cx') + rx * Math.cos(turn), n('cy') + ry * Math.sin(turn)];
    }),
  ];
  const numbers = (attribute(tag, 'points') ?? '').match(/-?[\d.]+/g)?.map(Number) ?? [];
  const corners = numbers.flatMap((x, i): Line =>
    i % 2 === 0 ? [[x, numbers[i + 1] ?? NaN]] : [],
  );
  switch (tag.name) {
    case 'path':
      return pathLines(attribute(tag, 'd') ?? '');
    case 'line': {
      const ends: Line = [
        [n('x1'), n('y1')],
        [n('x2'), n('y2')],
      ];
      return [ends];
    }
    case 'polyline':
      return [corners];
    case 'polygon':
      return [[...corners, ...corners.slice(0, 1)]];
    case 'circle':
      return round(n('r'), n('r'));
    case 'ellipse':
      return round(n('rx'), n('ry'));
    case 'rect': {
      const [x, y, right, bottom] = [n('x'), n('y'), n('x') + n('width'), n('y') + n('height')];
      const box: Line = [
        [x, y],
        [right, y],
        [right, bottom],
        [x, bottom],
        [x, y],
      ];
      return [box];
    }
    default:
      return undefined;
  }
}

/** The point after a transform attribute; undefined for a form that is not read here. */
export function transformed(point: Point, transform: string): Point | undefined {
  let [x, y] = point;
  const all = [...transform.matchAll(/(\w+)\(([^)]*)\)/g)];
  if (all.length === 0) return undefined;
  for (const [, name, inside = ''] of all.reverse()) {
    const numbers = inside.split(/[\s,]+/).flatMap((one) => (one ? [Number(one)] : []));
    const [a = 0, b, c = 0, d = 0, e = 0, f = 0] = numbers;
    if (name === 'translate') [x, y] = [x + a, y + (b ?? 0)];
    else if (name === 'rotate') {
      const [cos, sin] = [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)];
      const [dx, dy] = [x - (b ?? 0), y - c];
      [x, y] = [(b ?? 0) + dx * cos - dy * sin, c + dx * sin + dy * cos];
    } else if (name === 'matrix') {
      [x, y] = [a * x + c * y + e, (b ?? 0) * x + d * y + f];
    } else return undefined;
  }
  return [x, y];
}

/** How far the points of a line are from each other, at most. */
const STEP = 30;
export const spaced = (line: Line, step = STEP): Line =>
  line.flatMap((point, i) => {
    const from = line[i - 1];
    if (!from) return [point];
    const far = Math.hypot(point[0] - from[0], point[1] - from[1]);
    const pieces = Math.max(1, Math.ceil(far / step));
    return Array.from({ length: pieces }, (_, k) => between(from, point, (k + 1) / pieces));
  });

export function inside([x, y]: Point, lines: Line[]): boolean {
  let crossed = false;
  for (const line of lines) {
    for (const [i, a] of line.entries()) {
      const b = line[i + 1] ?? line[0] ?? a;
      if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) {
        crossed = !crossed;
      }
    }
  }
  return crossed;
}

/** Whether a point is on a line of this width, by the spaced points of the line. */
export const onLine = ([x, y]: Point, lines: Line[], width: number) =>
  lines
    .flat()
    .some((point) => Math.hypot(point[0] - x, point[1] - y) <= Math.hypot(width / 2, STEP / 2));

/** How far a point is from the nearest piece of these lines. */
export const distance = ([x, y]: Point, lines: Line[]) =>
  lines.reduce(
    (least, line) =>
      line.reduce((near, to, i) => {
        const [ax, ay] = line[i - 1] ?? to;
        const [dx, dy] = [to[0] - ax, to[1] - ay];
        const along = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1);
        const share = Math.max(0, Math.min(1, along));
        return Math.min(near, Math.hypot(x - ax - share * dx, y - ay - share * dy));
      }, least),
    Infinity,
  );

/** The box around these lines; empty when they have no point. */
export function edgesOf(lines: Line[]): string {
  const points = lines.flat();
  if (points.length === 0) return '';
  const range = (all: number[]) =>
    `${String(Math.round(Math.min(...all)))} to ${String(Math.round(Math.max(...all)))}`;
  return `x ${range(points.map(([x]) => x))}, y ${range(points.map(([, y]) => y))}`;
}
