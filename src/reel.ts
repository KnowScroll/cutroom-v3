import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { ask } from './ask.ts';
import type { Piece } from './catalog.ts';
import { WHOLE_REEL_TOKENS } from './config.ts';
import { guide } from './guide.ts';
import type { Run } from './job.ts';
import { ModelError, type ContentBlock, type Model } from './model.ts';
import { recipesFor } from './moves.ts';
import type { Look, SceneCode, Stage } from './page.ts';
import { explained, presentIn, stillTold, task, values, writeScenes } from './scene.ts';
import type { Script } from './script.ts';
import { statesOf } from './states.ts';

/** How the rules for a scene name what differs from scene to scene; guide/reel.md says so. */
const ANY_SCENE = { id: 'sN', start: 'S', end: 'E' };

/** The parts of the answer by their headings, the ids of the scenes. */
function partsIn(text: string): Record<string, string> {
  const [, ...cut] = text.split(/^##+[ \t]*(?:scene[ \t]+)?(s\d+)\b.*$/im);
  const parts: Record<string, string> = {};
  for (let i = 0; i < cut.length; i += 2) {
    const [name = '', part = ''] = cut.slice(i, i + 2);
    if (part.trim()) parts[name.toLowerCase()] = part.trim();
  }
  return parts;
}

/** The script of all scenes, and what they have in common once: the stage and how things move. */
function request(options: {
  script: Script;
  look: Look;
  stage: Stage;
  pieces: Map<string, Piece>;
  stills?: Map<string, string> | undefined;
}): string | ContentBlock[] {
  const { script, look, stage, pieces, stills } = options;
  const states = statesOf(script);
  const text = [
    explained(script),
    presentIn(ANY_SCENE.id, script, stage),
    recipesFor(states, look),
    ...states.map((one) => task(one, script, look, undefined, pieces.get(one.scene.id))),
  ].join('\n\n');
  return stills
    ? [{ type: 'text', text }, ...[...stills].flatMap(([id, still]) => stillTold(id, still))]
    : text;
}

/**
 * Has one model call write every scene on the finished stage (version B of design §3). Each scene is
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
  stage: Stage;
  pieces: Map<string, Piece>;
  /** A still of each scene, by its id, for a model that reads pictures. */
  stills?: Map<string, string> | undefined;
  maxTokens?: number | null;
}): Promise<{ scenes: Map<string, SceneCode>; cards: Set<string> }> {
  const { model, run, script, look } = options;
  const maxTokens = options.maxTokens ?? WHOLE_REEL_TOKENS;
  const answers = await ask({
    model,
    request: {
      step: 'scene all',
      system: guide('reel', { ...values(look), ...ANY_SCENE }),
      messages: [{ role: 'user', content: request(options) }],
      maxTokens,
    },
    read: (text) => {
      writeFileSync(path.join(run.dir, 'reel.txt'), text);
      return partsIn(text);
    },
    schema: z.record(z.string(), z.string()),
    check: (parts) =>
      script.scenes.some(({ id }) => parts[id])
        ? []
        : ['the answer has no scene under a heading such as "## s1"'],
    onCheck: run.addCheck,
  }).catch((e: unknown) => {
    if (!(e instanceof ModelError)) throw e;
    throw new Error(
      `the one call for the whole reel, with max_tokens ${String(maxTokens)}, failed: ${e.message}`,
    );
  });

  for (const { id } of script.scenes) {
    if (!answers[id]) {
      run.addNote(`${id} was not in the answer for the whole reel: it is asked for alone`);
    }
  }
  return writeScenes({ ...options, answers });
}
