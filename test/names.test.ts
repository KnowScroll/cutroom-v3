import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placesFor, type Drawn, type Name } from '../src/names.ts';

/** A line from (540, 900), 256 px long, at some angle in each moment. */
const line = (degrees: number[]): Drawn => ({
  points: degrees.map((angle) =>
    Array.from({ length: 11 }, (_, i) => [
      540 + 25.6 * i * Math.cos((angle * Math.PI) / 180),
      900 + 25.6 * i * Math.sin((angle * Math.PI) / 180),
    ]).flat(),
  ),
  weights: Array.from({ length: 11 }, () => 25),
  shown: degrees.map(() => true),
  half: 7,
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
  const room = { left: 60, right: 1020, top: 576, bottom: 1274 };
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

const between = (value: number | undefined, low: number, high: number) =>
  value !== undefined && value > low && value < high;
