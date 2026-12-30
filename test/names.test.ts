import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placesFor, type Drawn, type Name } from '../src/names.ts';
import { readLook } from '../src/page.ts';

const { names: off } = readLook().room;

/** A line from a point, 256 px long unless it is said, at some angle in each moment. */
const line = (degrees: number[], [x, y] = [540, 900], long = 256): Drawn => ({
  points: degrees.map((angle) =>
    Array.from({ length: 11 }, (_, i) => [
      x + (long / 10) * i * Math.cos((angle * Math.PI) / 180),
      y + (long / 10) * i * Math.sin((angle * Math.PI) / 180),
    ]).flat(),
  ),
  weights: Array.from({ length: 11 }, () => 25),
  shown: degrees.map(() => true),
  half: 7,
  edges: [],
});
const named = (part: number, degrees: number[]): Name => ({
  sizes: [
    [370, 87],
    [230, 151],
  ],
  part: [part],
  turns: degrees.map((angle) => (angle * Math.PI) / 180),
  shown: degrees.map(() => true),
});

void test('names keep clear of each other, of their parts and of the edges while a part turns', () => {
  const still = Array.from({ length: 31 }, () => 0);
  const turning = still.map((_, i) => -20 - 4 * i);
  // An empty shape has no points: its name stands free.
  const empty = { ...line(still), points: still.map(() => []), weights: [] };
  const drawn = [line(still), line(turning), empty];
  const names = [named(0, still), named(1, turning), named(2, still)];
  const lasts = still.map((_, i) => (i === 0 || i === 30 ? 30 : 1));
  const room = { ...off, left: 60, right: 1020, top: 576, bottom: 1274 };
  const places = placesFor(names, drawn, lasts, 6, room, room);
  assert.equal(places.length, 3);
  assert.equal(places[2]?.line, false, 'no line leads to what is not drawn');

  for (const moment of still.keys()) {
    const boxes = places.map(({ size: [width, height], at }) => {
      const [x, y] = at[moment]?.name ?? [NaN, NaN];
      return {
        left: x - width / 2,
        right: x + width / 2,
        top: y - height / 2,
        bottom: y + height / 2,
      };
    });
    for (const [i, { left, right, top, bottom }] of boxes.entries()) {
      assert.ok(left >= 60 && right <= 1020 && top >= 576 && bottom <= 1274, 'it is in the room');
      const points = drawn[i]?.points[moment] ?? [];
      const covered = points.some(
        (x, k) => k % 2 === 0 && x > left && x < right && between(points[k + 1], top, bottom),
      );
      assert.equal(covered, false, 'it does not cover its part');
    }
    const [a, b] = boxes;
    assert.ok(a && b);
    const apart = a.right < b.left || b.right < a.left || a.bottom < b.top || b.bottom < a.top;
    assert.ok(apart, 'the names do not touch');
  }
  const ways = places.map(({ at }) =>
    at.slice(1).map(({ name: [x, y] }, i) => {
      const [fromX, fromY] = at[i]?.name ?? [NaN, NaN];
      return Math.hypot(x - fromX, y - fromY);
    }),
  );
  assert.equal(Math.max(...(ways[0] ?? [NaN])), 0, 'what stands still has a name that does');
  assert.ok(Math.max(...(ways[1] ?? [NaN])) < 60, 'a name does not jump');
});

void test('a name stays where the scene before has left it, unless that is a bad place now', () => {
  const room = { ...off, left: 60, right: 1020, top: 576, bottom: 1274 };
  const drawn = [line([0])];
  const place = (was: [number, number]) => {
    const name: Name = { ...named(0, [0]), was: { size: [370, 87], name: was, part: [668, 900] } };
    return placesFor([name], drawn, [30], 6, room, room)[0]?.at[0]?.name;
  };
  const free = placesFor([named(0, [0])], drawn, [30], 6, room, room)[0]?.at[0]?.name ?? [NaN, NaN];
  const other: [number, number] = [free[0], 1800 - free[1]];
  assert.deepEqual(place(other), other);
  assert.deepEqual(place([668, 900]), free, 'on its own part it cannot stay');
});

void test('a name with a line to its part is no nearer to the part of another name', () => {
  // The three sides of a triangle with a right angle.
  const drawn = [
    line([0], [480, 815], 100),
    line([-90], [580, 815], 150),
    line([-56.3], [480, 815], 180),
  ];
  const names = drawn.map((_, i): Name => ({ ...named(i, [0]), sizes: [[130, 86]] }));
  const room = { ...off, left: 300, right: 760, top: 536, bottom: 900 };
  const places = placesFor(names, drawn, [30], 6, room, room);
  const offs = places.map(({ size: [width, height], at }) =>
    drawn.map(({ points: [points = []] }) => {
      const [x, y] = at[0]?.name ?? [NaN, NaN];
      const off = (px = NaN, py = NaN) =>
        Math.hypot(
          Math.max(0, Math.abs(px - x) - width / 2),
          Math.max(0, Math.abs(py - y) - height / 2),
        );
      return Math.min(...points.flatMap((px, i) => (i % 2 === 0 ? [off(px, points[i + 1])] : [])));
    }),
  );
  assert.ok(places.some(({ line }) => line));
  for (const [i, off] of offs.entries()) assert.ok((off[i] ?? NaN) <= Math.min(...off) + 1);
});

const between = (value: number | undefined, low: number, high: number) =>
  value !== undefined && value > low && value < high;
