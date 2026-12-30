import { z } from 'zod';
import type { Sides } from './states.ts';

const sides = z.object({
  top: z.number(),
  bottom: z.number(),
  left: z.number(),
  right: z.number(),
});

/**
 * What the apps leave free of their own buttons and texts, in px of the frame: the part that TikTok,
 * Instagram Reels and YouTube Shorts all leave clear, as HyperFrames gives it
 * (docs/research/hyperframes-guide/hfg-types-vertical.md).
 */
export const roomShape = z.object({
  /** From the top down, one under the other. */
  clear: z.tuple([sides, sides]),
  /** The height of the box for a scene's words, at the top of the room. */
  words: z.number(),
  /** The height of the line for its formula, at the bottom. */
  formula: z.number(),
  /** Between these two and the picture, and between things that are compared. */
  gap: z.number(),
  names: z.object({
    /** From a part to its name. */
    gap: z.number(),
    /** Between two names, and from a name to the words and the formula. */
    apart: z.number(),
    /** A name nearer to its part than the first has no line to it, one beyond the second always. */
    line: z.tuple([z.number(), z.number()]),
  }),
});
type Shape = z.infer<typeof roomShape>;

interface Room {
  words: Sides;
  formula: Sides;
  /** Where names may stand: as wide as the room is all the way down. */
  names: Sides & Shape['names'];
  /** What is left for the picture, from the top down. */
  picture: (formula: boolean) => [Sides, Sides];
  gap: number;
}

export function roomOf({ room }: { room: Shape }): Room {
  const { clear, gap } = room;
  const [upper, lower] = clear;
  const words = { ...upper, bottom: upper.top + room.words };
  const formula = { ...lower, top: lower.bottom - room.formula };
  const top = words.bottom + gap;
  return {
    words,
    formula,
    names: {
      ...room.names,
      top: words.bottom,
      bottom: lower.bottom,
      left: Math.max(upper.left, lower.left),
      right: Math.min(upper.right, lower.right),
    },
    picture: (has) => [
      { ...upper, top },
      { ...lower, bottom: has ? formula.top - gap : lower.bottom },
    ],
    gap,
  };
}

/** How wide letters of the look's type are, as a part of its size, measured in Chrome. */
const WIDTHS: [RegExp, number][] = [
  [/[ .,;:!’'·/ijIl]/, 0.29],
  [/[ftrJ()²³°-]/, 0.4],
  [/[mwMW%]/, 0.93],
  [/[A-Z]/, 0.7],
];
export const wideOf = (text: string, size: number) =>
  size *
  Array.from(text, (one) => WIDTHS.find(([kind]) => kind.test(one))?.[1] ?? 0.58).reduce(
    (sum, one) => sum + one,
    0,
  );

/** A word of a line as it is said, without what stands around it. */
export const bare = (word: string) =>
  word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').toLowerCase();

/** The widths of the lines that a text takes in a box. */
export function linesOf(text: string, size: number, width: number): number[] {
  const lines: number[] = [];
  let line = '';
  for (const word of text.trim().split(/\s+/)) {
    const longer = line === '' ? word : `${line} ${word}`;
    if (line !== '' && wideOf(longer, size) > width) {
      lines.push(wideOf(line, size));
      line = word;
    } else line = longer;
  }
  return [...lines, wideOf(line, size)];
}
