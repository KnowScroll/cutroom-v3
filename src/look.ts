import { readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { askJson, gaveUp } from './ask.ts';
import { momentsOf, STAGE } from './check.ts';
import { guide } from './guide.ts';
import { hyperframes } from './hyperframes.ts';
import type { LookFinding, Run } from './job.ts';
import type { ContentBlock, Model } from './model.ts';
import { FRAME, type Plan } from './plan.ts';

/**
 * Half the frame's size, 540 x 960: a label of 56 px is still 28 px tall. Two stills of each scene,
 * at about 700 input tokens each by the usual count of width x height / 750.
 */
const SCALE = 0.5;

const list = z.array(z.object({ scene: z.string(), problem: z.string().min(1) }));

/**
 * Has the model look at every scene in its hold and list what is wrong. The list is empty, with a
 * note in the log, when no answer can be read: the page has passed its check without it.
 */
export async function lookAtPage(options: {
  model: Model;
  run: Run;
  plan: Plan;
  cli?: string | undefined;
}): Promise<LookFinding[]> {
  const { model, run, plan, cli } = options;
  const moments = plan.scenes.flatMap((scene) =>
    momentsOf(scene, [0.6]).map((at) => ({ id: scene.id, at })),
  );
  // `--describe false`: HyperFrames would send the stills to another service when it finds a key.
  const args = `--describe false --no-end --zoom 0,0,${String(FRAME.width)},${String(FRAME.height)}`;
  const at = moments.map((one) => one.at).join(',');
  await hyperframes(
    ['snapshot', '--at', at, ...args.split(' '), '--zoom-scale', String(SCALE)],
    run.dir,
    cli,
  );
  const stills = moments.flatMap((one, i): ContentBlock[] => {
    const name = `frame-${String(i).padStart(2, '0')}-at-${one.at}s.png`;
    const data = readFileSync(path.join(run.dir, 'snapshots', name)).toString('base64');
    return [
      { type: 'text', text: `${one.id} at ${one.at} s:` },
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data } },
    ];
  });

  const known = [...plan.scenes.map(({ id }) => id), STAGE];
  try {
    const found = await askJson({
      model,
      request: {
        step: 'look',
        system: guide('look', { ...FRAME }),
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: `The plan:\n${JSON.stringify(plan, null, 1)}\n\nThe stills:` },
              ...stills,
            ],
          },
        ],
        effort: 'medium',
      },
      schema: list,
      check: (answer) =>
        answer
          .filter(({ scene }) => !known.includes(scene))
          .map(({ scene }) => `"${scene}" is not one of ${known.join(', ')}`),
      onCheck: run.addCheck,
    });
    run.setLook(found);
    return found;
  } catch (e) {
    if (!gaveUp(e)) throw e;
    run.addNote(`nobody looked at the page: ${e.message}`);
    return [];
  }
}
