import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { ask } from './ask.ts';
import type { Piece } from './catalog.ts';
import { guide } from './guide.ts';
import type { Run } from './job.ts';
import { ModelError, type Model } from './model.ts';
import { recipesFor } from './moves.ts';
import type { Look, SceneCode, Stage } from './page.ts';
import { drawStage, stageTask, task, values, writeScenes } from './scene.ts';
import type { Script } from './script.ts';
import { statesOf } from './states.ts';

/**
 * For the whole reel and all the thinking before it: with 64,000 one scene of real run 10 was cut
 * off. MiniMax gives M3 at most 512K (platform.minimax.io/docs/guides/text-models-matrix).
 */
const MAX_TOKENS = 128_000;

/** How the rules for a scene name what differs from scene to scene; guide/reel.md says so. */
const ANY_SCENE = { id: 'sN', start: 'S', end: 'E' };

/** The parts of the answer by their headings, "stage" and the ids of the scenes. */
function partsIn(text: string): Record<string, string> {
  const [, ...cut] = text.split(/^##+[ \t]*(?:scene[ \t]+)?(stage|s\d+)\b.*$/im);
  const parts: Record<string, string> = {};
  for (let i = 0; i < cut.length; i += 2) {
    const [name = '', part = ''] = cut.slice(i, i + 2);
    if (part.trim()) parts[name.toLowerCase()] = part.trim();
  }
  return parts;
}

/** The script of all scenes, and what is told about its movements once. */
function request(script: Script, look: Look, pieces: Map<string, Piece>): string {
  const states = statesOf(script);
  return [
    stageTask(script),
    recipesFor(states),
    ...states.map((one) => task(one, script, look, undefined, pieces.get(one.scene.id))),
  ].join('\n\n');
}

/**
 * Has one model call draw the stage and write every scene (version B of design §3). Each part is
 * then read as if a call of its own had given it, so what is wrong or missing is written again
 * alone. When the call itself fails, so does the run: it never turns into version A.
 *
 * reel.txt keeps the answer as it came: fixes write over the files of the scenes, and only there
 * can be seen what the one call wrote. An answer that goes back whole is under refused/ like any
 * other, and reel.txt has the one after it.
 */
export async function writeReel(options: {
  model: Model;
  run: Run;
  script: Script;
  look: Look;
  pieces: Map<string, Piece>;
}): Promise<{ stage: Stage; scenes: Map<string, SceneCode>; cards: Set<string> }> {
  const { model, run, script, look, pieces } = options;
  const answers = await ask({
    model,
    request: {
      step: 'scene all',
      system: guide('reel', { ...values(look), ...ANY_SCENE }),
      messages: [{ role: 'user', content: request(script, look, pieces) }],
      maxTokens: MAX_TOKENS,
    },
    read: (text) => {
      writeFileSync(path.join(run.dir, 'reel.txt'), text);
      return partsIn(text);
    },
    schema: z.record(z.string(), z.string()),
    check: (parts) => [
      ...(parts['stage'] ? [] : ['the answer has no stage under a heading "## stage"']),
      ...(script.scenes.some(({ id }) => parts[id])
        ? []
        : ['the answer has no scene under a heading such as "## s1"']),
    ],
    onCheck: run.addCheck,
  }).catch((e: unknown) => {
    if (!(e instanceof ModelError)) throw e;
    throw new Error(
      `the one call for the whole reel, with max_tokens ${String(MAX_TOKENS)}, failed: ${e.message}`,
    );
  });

  for (const { id } of script.scenes) {
    if (!answers[id]) {
      run.addNote(`${id} was not in the answer for the whole reel: it is asked for alone`);
    }
  }
  const stage = await drawStage({ ...options, first: answers['stage'] });
  return { stage, ...(await writeScenes({ ...options, stage, answers })) };
}
