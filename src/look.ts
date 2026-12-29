import { readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { askJson, gaveUp } from './ask.ts';
import { momentsOf, STAGE } from './check.ts';
import { guide } from './guide.ts';
import { hyperframes } from './hyperframes.ts';
import type { LookFinding, Run } from './job.ts';
import type { ContentBlock, Model } from './model.ts';
import { FRAME, type Plan, type Scene } from './plan.ts';

/**
 * Half the frame's size, 540 x 960: a label of 56 px is still 28 px tall. Two stills of each scene,
 * at about 700 input tokens each by the usual count of width x height / 750.
 */
const SCALE = 0.5;

const list = z.array(z.object({ scene: z.string(), problem: z.string().min(1) }));

/** PNG files in base64, by the second of the reel they show. */
type Stills = Map<string, string>;

/** A scene that looks different after the fixes, and what the writers who changed it were told. */
export interface Changed {
  scene: string;
  sent: string[];
}

/** The moments of a scene's hold that are looked at. */
const holdOf = (scene: Scene) => momentsOf(scene, [0.6]);

async function takeStills(dir: string, scenes: Scene[], cli?: string): Promise<Stills> {
  const moments = scenes.flatMap(holdOf);
  // `--describe false`: HyperFrames would send the stills to another service when it finds a key.
  const args = `--describe false --no-end --zoom 0,0,${String(FRAME.width)},${String(FRAME.height)}`;
  await hyperframes(
    ['snapshot', '--at', moments.join(','), ...args.split(' '), '--zoom-scale', String(SCALE)],
    dir,
    cli,
  );
  return new Map(
    moments.map((at, i) => {
      const name = `frame-${String(i).padStart(2, '0')}-at-${at}s.png`;
      return [at, readFileSync(path.join(dir, 'snapshots', name)).toString('base64')];
    }),
  );
}

const still = (label: string, data: string | undefined): ContentBlock[] =>
  data === undefined
    ? []
    : [
        { type: 'text', text: `${label}:` },
        { type: 'image', source: { type: 'base64', media_type: 'image/png', data } },
      ];

/**
 * Has the model look at every scene in its hold and list what is wrong; with `again`, only at the
 * scenes that changed since, beside their stills from before. The list is empty, with a note in
 * the log, when no answer can be read: the page has passed its check without it.
 */
export async function lookAtPage(options: {
  model: Model;
  run: Run;
  plan: Plan;
  again?: { changed: Changed[]; before: Stills };
  cli?: string | undefined;
}): Promise<{ problems: LookFinding[]; stills: Stills }> {
  const { model, run, plan, again, cli } = options;
  const sentOf = (id: string) => again?.changed.find(({ scene }) => scene === id)?.sent;
  const shown = plan.scenes.filter(({ id }) => !again || sentOf(id));
  // HyperFrames empties its folder first, so what is needed of the stills is kept in memory.
  const stills = await takeStills(run.dir, shown, cli);

  const pictures = shown.flatMap((scene): ContentBlock[] => {
    const { id } = scene;
    const sent = sentOf(id);
    return [
      ...(sent
        ? [{ type: 'text' as const, text: `${id} was changed for:\n${sent.join('\n')}` }]
        : []),
      ...holdOf(scene).flatMap((at) => [
        ...still(`${id} at ${at} s, before`, again?.before.get(at)),
        ...still(`${id} at ${at} s${again ? ', after' : ''}`, stills.get(at)),
      ]),
    ];
  });

  // A stage drawn after the second look would lie under every scene, and nobody would see it.
  const known = [...shown.map(({ id }) => id), ...(again ? [] : [STAGE])];
  try {
    const problems = await askJson({
      model,
      request: {
        step: again ? 'look after the fixes' : 'look',
        system: guide(again ? 'look-again' : 'look', { ...FRAME }),
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: `The plan:\n${JSON.stringify(plan, null, 1)}\n\nThe stills:` },
              ...pictures,
            ],
          },
        ],
      },
      schema: list,
      check: (answer) =>
        answer.flatMap(({ scene }, i) => {
          if (!known.includes(scene)) return [`"${scene}" is not one of ${known.join(', ')}`];
          const twice = again && answer.findIndex((one) => one.scene === scene) < i;
          return twice ? [`"${scene}" is listed twice: give only its worst problem`] : [];
        }),
      onCheck: run.addCheck,
    });
    run.setLook(problems, again ? 'secondLook' : 'look');
    return { problems, stills };
  } catch (e) {
    if (!gaveUp(e)) throw e;
    run.addNote(`nobody looked at the page${again ? ' after the fixes' : ''}: ${e.message}`);
    return { problems: [], stills };
  }
}
