import { joined, type Script, type Step } from '../../src/script.ts';

type Scene = Partial<Script['scenes'][number]>;

/** So many scenes of 3 s, all of one object that stands still, unless a scene is given more. */
export const scriptOf = (count: number, more: Record<string, Scene> = {}): Script => {
  const scenes = Array.from({ length: count }, (_, i) => more[`s${String(i + 1)}`] ?? {});
  const hasBar = JSON.stringify(scenes).includes('"bar"');
  return joined(
    {
      title: 'A title',
      explanation: ['One', 'So two'],
      scenes: scenes.map((one) => ({ says: [1], text: 'Words', duration: 3, ...one })),
    },
    {
      place: 'A field',
      points: { middle: [440, 860], end: [740, 860] },
      things: [
        { id: 'thing', kind: 'object', points: ['middle'], size: [600, 600], look: 'a shape' },
        ...(hasBar
          ? [{ id: 'bar', kind: 'line' as const, points: ['middle', 'end'], look: 'a bar' }]
          : []),
      ],
      scenes: scenes.map(({ first, steps = [], names = [] }, i) => ({
        first: first ?? (i === 0 ? ['thing'] : undefined),
        main: ['thing'],
        steps,
        names,
      })),
    },
  );
};

/** A step of the third scene and what it reads as, which no other scene's writer is told. */
export const turn: Step = {
  ...{ at: 0.5, seconds: 1.5, do: 'turn', what: ['thing'], around: 'middle', by: 90 },
  reads: 'it falls on its side',
};
