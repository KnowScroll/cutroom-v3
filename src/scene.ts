import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { ask, fenced, gaveUp, sentBack } from './ask.ts';
import type { Piece } from './catalog.ts';
import { guide } from './guide.ts';
import type { Run } from './job.ts';
import type { Message, Model } from './model.ts';
import {
  colours,
  plain,
  saveScene,
  stageIn,
  wordsClass,
  type Look,
  type SceneCode,
  type Stage,
} from './page.ts';
import { edges, FRAME, show, type Plan, type Scene } from './plan.ts';
import { drawingsOf, namedApart, sceneFindings, stageFindings } from './refusals.ts';
import {
  colourFindings,
  drawingFindings,
  groundsOf,
  partlessFindings,
  partsOf,
  pictureFindings,
  wordsFindings,
} from './picture.ts';

export function values(look: Look): Record<string, string | number> {
  const { palette, grounds } = colours(look);
  const list = (all: [string, string][]) =>
    all.map(([name, value]) => `${name} ${value}`).join(', ');
  const { arrive, change, travel, leave, fastest, stagger } = look.motion;
  const move = ({ seconds, ease }: typeof arrive) => `${String(seconds)} s with "${ease}"`;
  return {
    ...FRAME,
    ...look.spacing,
    right: FRAME.width - look.spacing.side,
    palette: list(palette),
    grounds: list(grounds),
    arrive: move(arrive),
    arriveSeconds: arrive.seconds,
    arriveEase: arrive.ease,
    change: move(change),
    travel: move(travel),
    leave: move(leave),
    fastestPath: fastest.path,
    fastestTurn: fastest.turn,
    stagger,
  };
}

const drawn = z.object({ html: z.string() });

/** The page around the scenes is ours; an answer that has one of its own is read without it. */
const unwrapped = (html: string) =>
  html.replace(/<!doctype html>|<\/?(?:html|body)\b[^<>]*>/gi, '').trim();

/** Every line of a drawing is 100 long, so a scene can draw it with one dash of 100. */
const measured = (svg: string) =>
  svg.replace(
    /<(?:path|line|polyline|polygon|circle|ellipse|rect)\b(?![^>]*(?:pathLength|dasharray))/g,
    '$& pathLength="100"',
  );

function stageOf(html: string): Stage {
  const all = drawingsOf(html);
  return {
    backdrop: all.find(({ id }) => id === 'backdrop')?.svg ?? '',
    things: all
      .filter(({ id }) => id !== 'backdrop')
      .map(({ id, svg }) => ({ id, svg: measured(svg) })),
  };
}

export function saveStage(dir: string, stage: Stage): void {
  writeFileSync(path.join(dir, 'stage.json'), `${JSON.stringify(stage, null, 2)}\n`);
}

/**
 * Draws the shared stage and the place behind it in one model call; saves it as stage.json. With
 * `fix`, its writer gets that earlier stage back with what was found wrong with it; the scenes
 * already written must still fit the new one.
 */
export async function drawStage(options: {
  model: Model;
  run: Run;
  plan: Plan;
  look: Look;
  /** Its answer, when a call for the whole reel gave it. */
  first?: string | undefined;
  fix?: { stage: Stage; findings: string[]; scenes: Map<string, SceneCode> };
}): Promise<Stage> {
  const { model, run, plan, look, first, fix } = options;
  const messages: Message[] = [
    {
      role: 'user',
      content: `The plan:\n${JSON.stringify(plan, null, 1)}\n\nThe edges of each thing in the frame:\n${edges(plan.stage)}`,
    },
  ];
  if (fix) {
    const { backdrop, things } = fix.stage;
    const before = [{ id: 'backdrop', svg: backdrop }, ...things]
      .map(({ id, svg }) => `<svg id="${id}">${svg}</svg>`)
      .join('\n');
    messages.push(
      { role: 'assistant', content: `\`\`\`html\n${before}\n\`\`\`` },
      sentBack(fix.findings),
    );
  }
  /** What a stage does to the scenes already written. */
  const unfit = (stage: Stage, look: (scene: Scene, code: SceneCode, stage: string) => string[]) =>
    plan.scenes.flatMap((scene) => {
      const code = fix?.scenes.get(scene.id);
      const found = code ? look(scene, code, stageIn(scene.id, plan, stage)) : [];
      return found.map((one) => `${one}. This scene is already written: keep the ids it uses`);
    });
  const partless = (stage: Stage) =>
    unfit(stage, ({ id }, { html }, drawn) => partlessFindings(id, html, drawn));
  // A part that was not there before is for the scene's writer.
  const before = new Set(fix && partless(fix.stage));
  const { html } = await ask({
    model,
    request: {
      step: fix ? 'fix stage' : 'stage',
      system: guide('stage', values(look)),
      messages,
    },
    first,
    // Whatever its block is called: what is wrong with the drawing itself is found below.
    read: (text) => ({
      html: unwrapped(fenced(text, 'html|svg|xml') ?? text.replace(/```/g, '')),
    }),
    schema: drawn,
    check: (answer) => [
      ...stageFindings(answer.html, plan.stage),
      ...unfit(stageOf(answer.html), sceneFindings),
    ],
    wish: (answer) => {
      const made = stageOf(answer.html);
      return [
        ...drawingFindings(made),
        ...(fix ? [] : colourFindings(made)),
        ...partless(made).filter((one) => !before.has(one)),
      ];
    },
    onCheck: run.addCheck,
  });
  const stage = stageOf(html);
  saveStage(run.dir, stage);
  return stage;
}

const written = z.object({
  notes: z.string(),
  html: z.string('the answer has no html block'),
  css: z.string().default(''),
  js: z.string('the answer has no js block'),
});

/** The parts of a scene's answer. Its first fence is often missing: then the html follows the notes. */
export function partsOfAnswer(text: string): Record<string, string | undefined> {
  const [head = ''] = text.split(/```(?:html|svg|xml|css|js|javascript)\b/i);
  const html = fenced(text, 'html|svg|xml') ?? /^[ \t]*<[\s\S]*/m.exec(head)?.[0];
  return {
    notes: head
      .replace(/^[ \t]*<[\s\S]*/m, '')
      .replace(/```\w*/g, '')
      .trim(),
    html: html && unwrapped(html.replace(/```\w*/g, '')),
    css: fenced(text, 'css'),
    js: fenced(text, 'js|javascript'),
  };
}

/** A scene's words as the page shows them; empty when it has none. */
function wordsLine({ id, text }: Scene, look: Look): string {
  return text.trim()
    ? `<p id="${id}-words" class="${wordsClass(text, look)}">${plain(text)}</p>`
    : '';
}

/** The scene that takes the place of one its writer could not make: its words, the stage, no movement. */
export function plainCard(scene: Scene, look: Look): SceneCode {
  return { id: scene.id, notes: '', html: wordsLine(scene, look), css: '', js: '' };
}

/** Told that a thing cannot be seen, a writer draws it once more, on top of what hides it. */
const ON_STAGE =
  'What is on the stage is drawn already. If it cannot be seen, something of yours lies over it or has faded it: take that away, and do not draw the thing again.';

const BOTH_SIDES =
  'Both sides of a cut show the same state. Where the plan does not say otherwise, your scene begins with the picture that the scene before leaves and ends with the one that the scene after begins with. What those two draw themselves is not on the page in yours.';

/** The points of the frame that things turn around, as GSAP's svgOrigin, by their ids in a scene. */
const pivotsIn = (id: string, plan: Plan) =>
  new Map(
    plan.stage.flatMap((one): [string, string][] =>
      one.pivot ? [[`${id}-${one.id}`, `${show(one.pivot.x)} ${show(one.pivot.y)}`]] : [],
    ),
  );

/** What each scene draws on. */
export const sharedWith = (id: string, plan: Plan, stage: Stage) => ({
  stage: stageIn(id, plan, stage),
  backdrop: stage.backdrop,
  pivots: pivotsIn(id, plan),
});

/** What is on the page before a scene draws anything, told in lines. */
function present(id: string, plan: Plan, stage: Stage): string {
  const things = plan.stage.filter((one) => one.scenes.includes(id));
  const pivots = pivotsIn(id, plan);
  const place = `The place behind it: ${plan.place}\nIts colours, back to front:\n${groundsOf(stage.backdrop).join('\n')}`;
  if (things.length === 0) {
    return `${place}\n\nNothing of the stage is in this scene: draw all else yourself.`;
  }
  const what = things.map((one) => {
    const pivot = pivots.get(`${id}-${one.id}`);
    return `#${id}-${one.id}: ${one.what}${pivot ? ` It turns with svgOrigin: "${pivot}".` : ''}`;
  });
  return `${place}\n\nThe stage on top of it:\n${what.join('\n')}\nIts parts as drawn:\n${partsOf(stageIn(id, plan, stage)).join('\n')}`;
}

/** What the pictures of a reel must agree with. */
export const explained = ({ explanation, example }: Plan) =>
  `What the reel explains; no picture says otherwise:\n${explanation.map((one, i) => `${String(i + 1)}. ${one}`).join('\n')}\nIts example: ${example}`;

/** When a scene's main movement starts: in the middle of it. */
const middleOf = ({ start, duration }: Scene, look: Look) =>
  show(start + (duration - look.motion.change.seconds) / 2);

/** The code on both sides of a scene, so that one written again still meets it at the cuts. */
function around(scene: Scene, plan: Plan, scenes: Map<string, SceneCode>): string[] {
  const place = plan.scenes.indexOf(scene);
  const sides = Object.entries({ before: place - 1, after: place + 1 }).flatMap(([side, at]) => {
    const code = scenes.get(plan.scenes[at]?.id ?? '');
    return code ? [`The scene ${side} yours:\n${code.html}\n${code.js}`] : [];
  });
  return sides.length > 0 ? [BOTH_SIDES, ...sides] : [];
}

/** What is asked of one scene. Without `stage` it leaves out what all scenes have in common. */
export function task(
  scene: Scene,
  plan: Plan,
  look: Look,
  stage: Stage | undefined,
  piece?: Piece,
): string {
  const { id, start, duration, visual, motion, says, names, formula, apart } = scene;
  const shown = plan.stage.filter((one) => one.scenes.includes(id));
  const place = plan.scenes.indexOf(scene);
  const before = plan.scenes[place - 1];
  const sentence = plan.explanation[says - 1];
  const words = wordsLine(scene, look);
  return [
    `Scene ${id}, ${String(place + 1)} of ${String(plan.scenes.length)}. It runs from ${show(start)} s to ${show(start + duration)} s.`,
    place === 0 &&
      'It opens the reel: its first frame is what a viewer sees before playing. The words and the main thing are there from the start; neither arrives.',
    place === plan.scenes.length - 1 &&
      'It ends the reel: everything has landed well before the end, and the words can be read.',
    stage && explained(plan),
    stage && before && `The scene before yours ended after this: ${before.motion}`,
    `${sentence ? `Your scene lets the viewer see sentence ${String(says)}: ${sentence}\n` : ''}The whole picture: ${visual}\nWhat moves in it: ${motion}`,
    stage
      ? `Of that picture this is on the page already. Your html has none of it, only what is missing.\n${present(id, plan, stage)}`
      : `Its main movement starts at ${middleOf(scene, look)} s.\nOf the stage it has ${shown.map((one) => `#${id}-${one.id}`).join(', ') || 'nothing'}.`,
    words ? `Its words:\n${words}` : 'It has no words.',
    names.length > 0
      ? `Its names, and what each stands beside:\n${names.map(({ text, beside }) => `"${text}": ${beside}`).join('\n')}`
      : 'It has no names.',
    formula &&
      `Its formula, "${formula}", is written by the page at y ${show(look.spacing.formulaTop)} to ${show(look.spacing.stageBottom)}: write it nowhere, and keep that strip clear.`,
    apart &&
      `What it builds anew stands apart, in a box of its own: ${edges([apart])}. Draw it there, with copies of the stage things it needs, in their colours and as large as they are, or all smaller by the same share. The stage's own stay where they are. Things one over the other have their middles on one vertical line: the x that the plan gives, or else x ${show(apart.x)}.`,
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
  /** Its answer, when a call for the whole reel gave it. */
  first?: string | undefined;
  /** Where one call wrote the whole reel: its scenes. The writer is told how those beside this one are. */
  among?: Map<string, SceneCode> | undefined;
  fix?: { code: SceneCode; findings: string[] };
}): Promise<SceneCode> {
  const { model, run, scene, plan, look, stage, piece, first, among, fix } = options;
  const { id } = scene;
  const asked = [
    task(scene, plan, look, stage, piece),
    ...(among ? around(scene, plan, among) : []),
  ];
  const messages: Message[] = [{ role: 'user', content: asked.join('\n\n') }];
  if (fix) {
    const { notes, html, css, js } = fix.code;
    const blocks = Object.entries({ html, css, js }).map(
      ([label, code]) => `\`\`\`${label}\n${code}\n\`\`\``,
    );
    const before = [notes, ...blocks].filter(Boolean).join('\n\n');
    messages.push({ role: 'assistant', content: before }, sentBack([...fix.findings, ON_STAGE]));
  }
  const shared = sharedWith(id, plan, stage);
  const code = await ask({
    model,
    request: {
      step: `${fix ? 'fix' : 'scene'} ${id}`,
      system: guide('scene', {
        ...values(look),
        id,
        start: show(scene.start),
        end: show(scene.start + scene.duration),
        middle: middleOf(scene, look),
      }),
      messages,
    },
    first,
    read: (text) => {
      const { html, css = '', js, ...rest } = partsOfAnswer(text);
      // What is missing is the schema's to tell.
      if (html === undefined || js === undefined) return { ...rest, html, css, js };
      return { ...rest, ...namedApart(id, { html, css, js }, shared.stage) };
    },
    schema: written,
    check: (answer) => [
      ...sceneFindings(scene, answer, shared.stage),
      ...wordsFindings(scene, answer.html),
    ],
    // What a fix was told and still has is not worth another call.
    wish: (answer) =>
      pictureFindings(scene, answer, shared).filter((one) => !fix?.findings.includes(one)),
    // But it counts when the better of two answers is kept.
    weigh: (answer) => pictureFindings(scene, answer, shared).length,
    onCheck: run.addCheck,
  });
  const made = { id, ...code };
  saveScene(run.dir, made);
  return made;
}

/**
 * Writes every scene, all started together. One that is refused twice, or whose call fails for
 * good, becomes a plain card with a note; when that is all of them, there is no reel to go on with.
 */
export async function writeScenes(options: {
  model: Model;
  run: Run;
  plan: Plan;
  look: Look;
  stage: Stage;
  pieces: Map<string, Piece>;
  /** The answers that a call for the whole reel gave, by scene id. */
  answers?: Record<string, string>;
  among?: Map<string, SceneCode>;
}): Promise<{ scenes: Map<string, SceneCode>; cards: Set<string> }> {
  const { run, plan, look, pieces, answers } = options;
  const scenes = new Map<string, SceneCode>();
  const failed = new Map<string, string>();
  await Promise.all(
    plan.scenes.map(async (scene) => {
      const { id } = scene;
      try {
        const own = { scene, piece: pieces.get(id), first: answers?.[id] };
        scenes.set(id, await writeScene({ ...options, ...own }));
        run.setEnd(id, 'as written');
      } catch (e) {
        if (!gaveUp(e)) throw e;
        failed.set(id, e.message);
        scenes.set(id, useCard(run, scene, look, `it could not be written: ${e.message}`));
      }
    }),
  );
  if (failed.size === plan.scenes.length) throw new Error([...failed.values()].join('\n'));
  return { scenes, cards: new Set(failed.keys()) };
}

/** Puts a plain card in the scene's place, with a note in the log that says why. */
export function useCard(run: Run, scene: Scene, look: Look, why: string): SceneCode {
  const card = plainCard(scene, look);
  saveScene(run.dir, card);
  run.setEnd(scene.id, 'plain card');
  run.addNote(`${scene.id} is a plain card: ${why}`);
  return card;
}
