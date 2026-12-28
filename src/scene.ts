import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { ask, fenced, sentBack } from './ask.ts';
import type { Piece } from './catalog.ts';
import { guide } from './guide.ts';
import type { Run } from './job.ts';
import type { Message, Model } from './model.ts';
import {
  colours,
  saveScene,
  stageIn,
  wordsClass,
  type Look,
  type SceneCode,
  type Stage,
} from './page.ts';
import { FRAME, MAIN_WIDTH, show, type Plan, type Scene } from './plan.ts';
import { drawingsOf, sceneFindings, stageFindings } from './refusals.ts';

/**
 * In characters, about 12,000 tokens. Of the 344 pieces that can run 14 are longer, most of them
 * maps and copies of apps that carry their data with them.
 */
const LONGEST_PIECE = 40_000;

function values(look: Look): Record<string, string | number> {
  const { palette, grounds } = colours(look);
  const list = (all: [string, string][]) =>
    all.map(([name, value]) => `${name} ${value}`).join(', ');
  const { arrive, change, travel, leave, stagger } = look.motion;
  const move = ({ seconds, ease }: typeof arrive) => `${String(seconds)} s with "${ease}"`;
  return {
    ...FRAME,
    ...look.spacing,
    right: FRAME.width - look.spacing.side,
    mainWidth: MAIN_WIDTH,
    palette: list(palette),
    grounds: list(grounds),
    arrive: move(arrive),
    arriveSeconds: arrive.seconds,
    arriveEase: arrive.ease,
    change: move(change),
    travel: move(travel),
    leave: move(leave),
    stagger,
  };
}

const drawn = z.object({ html: z.string('the answer has no html block') });

/** Draws the shared stage and the place behind it in one model call; saves it as stage.json. */
export async function drawStage(options: {
  model: Model;
  run: Run;
  plan: Plan;
  look: Look;
}): Promise<Stage> {
  const { model, run, plan, look } = options;
  const { html } = await ask({
    model,
    request: {
      step: 'stage',
      system: guide('stage', values(look)),
      messages: [{ role: 'user', content: `The plan:\n${JSON.stringify(plan, null, 1)}` }],
      effort: 'medium',
    },
    read: (text) => ({ html: fenced(text, 'html') }),
    schema: drawn,
    check: (answer) => stageFindings(answer.html, plan.stage),
    onCheck: run.addCheck,
  });
  const all = drawingsOf(html);
  const stage: Stage = {
    backdrop: all.find(({ id }) => id === 'backdrop')?.svg ?? '',
    things: all.filter(({ id }) => id !== 'backdrop'),
  };
  writeFileSync(path.join(run.dir, 'stage.json'), `${JSON.stringify(stage, null, 2)}\n`);
  return stage;
}

const written = z.object({
  html: z.string('the answer has no html block'),
  css: z.string().default(''),
  js: z.string('the answer has no js block'),
});

function task(scene: Scene, plan: Plan, look: Look, stage: Stage, piece?: Piece): string {
  const { id, start, duration, text, visual, motion } = scene;
  const place = plan.scenes.indexOf(scene);
  const words = text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const things = stageIn(id, plan, stage);
  return [
    `Scene ${id}, ${String(place + 1)} of ${String(plan.scenes.length)}. It runs from ${show(start)} s to ${show(start + duration)} s.`,
    place === 0 &&
      'It opens the reel: its first frame is what a viewer sees before playing. The words and the main thing are there from the start; neither arrives.',
    place === plan.scenes.length - 1 &&
      'It ends the reel: everything has landed well before the end, and the words can be read.',
    `Shows: ${visual}\nMoves: ${motion}`,
    text.trim()
      ? `Its words:\n<p id="${id}-words" class="${wordsClass(text, look)}">${words}</p>`
      : 'It has no words.',
    things
      ? `The stage in this scene. Each div is a box in the frame; the shapes in it are in px of that box:\n${things}`
      : 'Nothing of the stage is in this scene: draw all of it yourself.',
    piece && `A ready-made piece to start from, "${piece.name}":\n${piece.source}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/**
 * Writes one scene in one model call and saves it as scenes/<id>.json. With `fix`, the writer gets
 * that earlier code of the scene back with what was found wrong with it.
 */
export async function writeScene(options: {
  model: Model;
  run: Run;
  scene: Scene;
  plan: Plan;
  look: Look;
  stage: Stage;
  piece?: Piece | undefined;
  fix?: { code: SceneCode; findings: string[] };
}): Promise<SceneCode> {
  const { model, run, scene, plan, look, stage, fix } = options;
  const { id } = scene;
  let { piece } = options;
  if (piece && piece.source.length > LONGEST_PIECE) {
    const finding = `${id}: the piece ${piece.name} is ${String(piece.source.length)} characters, more than ${String(LONGEST_PIECE)}, so the scene is written without it`;
    run.addCheck({ step: `scene ${id} piece`, seconds: 0, ok: false, findings: [finding] });
    piece = undefined;
  }

  const messages: Message[] = [{ role: 'user', content: task(scene, plan, look, stage, piece) }];
  if (fix) {
    const { html, css, js } = fix.code;
    const before = Object.entries({ html, css, js })
      .map(([label, code]) => `\`\`\`${label}\n${code}\n\`\`\``)
      .join('\n\n');
    messages.push({ role: 'assistant', content: before }, sentBack(fix.findings));
  }
  const code = await ask({
    model,
    request: {
      step: `${fix ? 'fix' : 'scene'} ${id}`,
      system: guide('scene', {
        ...values(look),
        id,
        start: show(scene.start),
        end: show(scene.start + scene.duration),
      }),
      messages,
      effort: 'medium',
    },
    read: (text) => ({
      html: fenced(text, 'html'),
      css: fenced(text, 'css'),
      js: fenced(text, 'js|javascript'),
    }),
    schema: written,
    check: (answer) => sceneFindings(scene, answer, stageIn(id, plan, stage)),
    onCheck: run.addCheck,
  });
  const made = { id, ...code };
  saveScene(run.dir, made);
  return made;
}

/** Writes every scene, all started together. The scenes that worked are saved even if one fails. */
export async function writeScenes(options: {
  model: Model;
  run: Run;
  plan: Plan;
  look: Look;
  stage: Stage;
  pieces: Map<string, Piece>;
}): Promise<void> {
  const { plan, pieces } = options;
  const results = await Promise.allSettled(
    plan.scenes.map((scene) => writeScene({ ...options, scene, piece: pieces.get(scene.id) })),
  );
  const failed = results.flatMap((result) =>
    result.status === 'rejected' ? [String(result.reason)] : [],
  );
  if (failed.length > 0) throw new Error(failed.join('\n'));
}
