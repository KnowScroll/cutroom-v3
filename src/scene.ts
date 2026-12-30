import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { ask, fenced, gaveUp, sentBack } from './ask.ts';
import type { Piece } from './catalog.ts';
import { boxesOf, followed } from './follow.ts';
import { FRAME, show } from './frame.ts';
import { guide } from './guide.ts';
import type { Run } from './job.ts';
import type { Message, Model } from './model.ts';
import { callsOf, movesFindings, recipesFor, timelineOf, written } from './moves.ts';
import {
  colours,
  plain,
  renamed,
  saveScene,
  stagesOf,
  wordsClass,
  type Look,
  type SceneCode,
  type Stage,
} from './page.ts';
import {
  boxFindings,
  colourFindings,
  drawingFindings,
  groundsOf,
  paintOf,
  partsOf,
  pictureFindings,
  wordsFindings,
} from './picture.ts';
import { drawingsOf, readTweens, sceneFindings, stageFindings } from './refusals.ts';
import { limitsOf } from './script-check.ts';
import type { Script, ScriptScene } from './script.ts';
import { boxOf, rangeOf, statesOf, type SceneStates, type Sides } from './states.ts';

export function values(look: Look): Record<string, string | number> {
  const { palette, grounds } = colours(look);
  const list = (all: [string, string][]) =>
    all.map(([name, value]) => `${name} ${value}`).join(', ');
  const { arrive, leave, fastest, stagger } = look.motion;
  const move = ({ seconds, ease }: typeof arrive) => `${String(seconds)} s with "${ease}"`;
  return {
    ...FRAME,
    ...limitsOf(look),
    palette: list(palette),
    grounds: list(grounds),
    arrive: move(arrive),
    arriveSeconds: arrive.seconds,
    arriveEase: arrive.ease,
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

/** The box of each object, and of what else is seen the first that it has. */
function boxesIn(script: Script, states: SceneStates[]): Map<string, Sides> {
  const objects = boxesOf(script, states);
  const all = states.flatMap(({ moments }) => moments.map(({ state }) => state));
  return new Map(
    script.things.flatMap(({ id }): [string, Sides][] => {
      const box = objects.get(id);
      if (box) {
        const [[x, y], [width, height]] = [box.middle, box.size];
        const sides = { left: x - width / 2, right: x + width / 2 };
        return [[id, { ...sides, top: y - height / 2, bottom: y + height / 2 }]];
      }
      const state = all.find(({ seen }) => seen.has(id));
      return state ? [[id, boxOf(state, [id])]] : [];
    }),
  );
}

/** What is asked of the writer of the stage: every thing with its look and its box. */
export function stageTask(script: Script): string {
  const states = statesOf(script);
  const boxes = boxesIn(script, states);
  const things = script.things.map(({ id, kind, look }) => {
    const box = boxes.get(id);
    const how =
      kind === 'object'
        ? 'an object, drawn whole and only inside'
        : `made of points (${kind}), <path id="${id}-shape" ... />, for now over`;
    return `${id}: ${look}. It is ${how} ${box ? rangeOf(box) : 'no place yet'}.`;
  });
  /** Whose drawing a thing shows: a copy has none of its own. */
  const drawn = new Map(
    script.scenes.flatMap(({ steps }) =>
      steps.flatMap((step) => (step.do === 'copy' ? [[step.as, step.what] as const] : [])),
    ),
  );
  const compared = script.scenes.flatMap(({ main }) => {
    const all = [...new Set(main.map((id) => drawn.get(id) ?? id))];
    return all.length > 1 ? [all.join(' and ')] : [];
  });
  const scenes = script.scenes.map(
    ({ id, text, steps }) => `${id}, "${text}": ${steps.map(({ reads }) => reads).join('; ')}`,
  );
  return [
    explained(script),
    `The place behind every scene: ${script.place}`,
    `The things, back to front:\n${things.join('\n')}`,
    compared.length > 0 && `Compared with each other: ${[...new Set(compared)].join('; ')}.`,
    `What becomes of them, scene by scene:\n${scenes.join('\n')}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/**
 * Draws the things of the script and the place behind them in one model call; saves that as
 * stage.json. With `fix`, its writer gets that earlier stage back with what was found wrong with it;
 * the scenes already written must still fit the new one.
 */
export async function drawStage(options: {
  model: Model;
  run: Run;
  script: Script;
  look: Look;
  /** Its answer, when a call for the whole reel gave it. */
  first?: string | undefined;
  fix?: { stage: Stage; findings: string[]; scenes: Map<string, SceneCode> };
}): Promise<Stage> {
  const { model, run, script, look, first, fix } = options;
  const messages: Message[] = [{ role: 'user', content: stageTask(script) }];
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
  const unfit = (stage: Stage) => {
    const stages = stagesOf(script, look, stage);
    return script.scenes.flatMap((scene) => {
      const code = fix?.scenes.get(scene.id);
      const found = code ? sceneFindings(scene, code, stages.get(scene.id) ?? '') : [];
      return found.map((one) => `${one}. This scene is already written: keep the ids it uses`);
    });
  };
  const boxes = boxesIn(script, statesOf(script));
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
      ...stageFindings(answer.html, script.things),
      ...unfit(stageOf(answer.html)),
    ],
    wish: (answer) => {
      const made = stageOf(answer.html);
      return [
        ...drawingFindings(made),
        ...boxFindings(made, boxes),
        ...(fix ? [] : colourFindings(made)),
      ];
    },
    onCheck: run.addCheck,
  });
  const stage = stageOf(html);
  saveStage(run.dir, stage);
  return stage;
}

const answered = z.object({
  notes: z.string(),
  html: z.string('the answer has no html block'),
  css: z.string().default(''),
  js: z.string('the answer has no js block'),
});

/** The parts of a scene's answer. Its first fence is often missing: then the html follows the notes. */
function partsOfAnswer(text: string): Record<string, string | undefined> {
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

/** A scene's words as the page shows them. */
const wordsLine = ({ id, text }: ScriptScene, look: Look) =>
  `<p id="${id}-words" class="${wordsClass(text, look)}">${plain(text)}</p>`;

/**
 * The scene that takes the place of one its writer could not make: its words, the stage, and the
 * script's own calls, without which the things that come later would never be seen.
 */
export function plainCard(states: SceneStates, look: Look): SceneCode {
  const { scene } = states;
  const js = [...callsOf(states, look).values()].flat().map(written).join('\n');
  return { id: scene.id, notes: '', html: wordsLine(scene, look), css: '', js };
}

/** Told that a thing cannot be seen, a writer draws it once more, on top of what hides it. */
const ON_STAGE =
  'What is on the stage is drawn already. If it cannot be seen, something of yours lies over it or has faded it: take that away, and do not draw the thing again.';

/** What the pictures of a reel must agree with. */
const explained = ({ explanation }: Script) =>
  `What the reel explains; no picture says otherwise:\n${explanation.map((one, i) => `${String(i + 1)}. ${one}`).join('\n')}`;

/** What is on the page before a scene's writer adds anything, told in lines. */
function present(id: string, script: Script, look: Look, stage: Stage): string {
  const shown = followed(script, look).find(({ states }) => states.scene.id === id)?.things ?? [];
  const things = shown.map(({ id: name, kind, drawing }) => {
    const own = `${id}-${name}`;
    const its = script.things.find((one) => one.id === drawing)?.look ?? '';
    const is = name === drawing ? its : `a copy of ${drawing}, ${its}`;
    const svg = renamed(stage.things.find((one) => one.id === drawing)?.svg ?? '', drawing, own);
    return kind === 'object'
      ? `#${own}: ${is}. Its parts, in px as drawn:\n${partsOf(svg).join('\n')}`
      : `#${own}: ${is}; ${paintOf(svg)}`;
  });
  return `The place behind it: ${script.place}\nIts colours, back to front:\n${groundsOf(stage.backdrop).join('\n')}\n\nThe things on top of it, back to front:\n${things.join('\n')}`;
}

/** What is asked of one scene. Without `stage` it leaves out what all scenes have in common. */
export function task(
  states: SceneStates,
  script: Script,
  look: Look,
  stage: Stage | undefined,
  piece?: Piece,
): string {
  const { scene } = states;
  const { id, start, duration, says, names, formula, main } = scene;
  const place = script.scenes.indexOf(scene);
  const sentence = script.explanation[says - 1];
  const pages = [names.length > 0 && 'its names', formula && 'its formula'].filter(Boolean);
  return [
    `Scene ${id}, ${String(place + 1)} of ${String(script.scenes.length)}. It runs from ${show(start)} s to ${show(start + duration)} s.`,
    place === 0 &&
      'It opens the reel: its first frame is what a viewer sees before playing. The words are there from the start and do not arrive.',
    sentence && `It lets the viewer see this: ${sentence}`,
    `Its words:\n${wordsLine(scene, look)}`,
    `What it is about: ${main.join(', ')}.${pages.length > 0 ? ` The page writes ${pages.join(' and ')}.` : ''}`,
    stage && present(id, script, look, stage),
    `The scene, second by second:\n${timelineOf(states, look)}`,
    stage && recipesFor([states]),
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
  states: SceneStates;
  script: Script;
  look: Look;
  stage: Stage;
  piece?: Piece | undefined;
  /** Its answer, when a call for the whole reel gave it. */
  first?: string | undefined;
  fix?: { code: SceneCode; findings: string[] };
}): Promise<SceneCode> {
  const { model, run, states, script, look, stage, piece, first, fix } = options;
  const { scene } = states;
  const { id } = scene;
  const messages: Message[] = [{ role: 'user', content: task(states, script, look, stage, piece) }];
  if (fix) {
    const { notes, html, css, js } = fix.code;
    const blocks = Object.entries({ html, css, js }).map(
      ([label, code]) => `\`\`\`${label}\n${code}\n\`\`\``,
    );
    const before = [notes, ...blocks].filter(Boolean).join('\n\n');
    messages.push({ role: 'assistant', content: before }, sentBack([...fix.findings, ON_STAGE]));
  }
  const shared = { stage: stagesOf(script, look, stage).get(id) ?? '', backdrop: stage.backdrop };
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
    },
    first,
    read: partsOfAnswer,
    schema: answered,
    check: (answer) => [
      ...sceneFindings(scene, answer, shared.stage),
      ...movesFindings(states, look, readTweens(answer.js).tweens),
      ...wordsFindings(scene, answer.html),
    ],
    // What a fix was told and still has is not worth another call.
    wish: (answer) =>
      pictureFindings(id, answer, shared).filter((one) => !fix?.findings.includes(one)),
    // But it counts when the better of two answers is kept.
    weigh: (answer) => pictureFindings(id, answer, shared).length,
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
  script: Script;
  look: Look;
  stage: Stage;
  pieces: Map<string, Piece>;
  /** The answers that a call for the whole reel gave, by scene id. */
  answers?: Record<string, string>;
}): Promise<{ scenes: Map<string, SceneCode>; cards: Set<string> }> {
  const { run, script, look, pieces, answers } = options;
  const scenes = new Map<string, SceneCode>();
  const failed = new Map<string, string>();
  await Promise.all(
    statesOf(script).map(async (states) => {
      const { id } = states.scene;
      try {
        const own = { states, piece: pieces.get(id), first: answers?.[id] };
        scenes.set(id, await writeScene({ ...options, ...own }));
        run.setEnd(id, 'as written');
      } catch (e) {
        if (!gaveUp(e)) throw e;
        failed.set(id, e.message);
        scenes.set(id, useCard(run, states, look, `it could not be written: ${e.message}`));
      }
    }),
  );
  if (failed.size === script.scenes.length) throw new Error([...failed.values()].join('\n'));
  return { scenes, cards: new Set(failed.keys()) };
}

/** Puts a plain card in the scene's place, with a note in the log that says why. */
export function useCard(run: Run, states: SceneStates, look: Look, why: string): SceneCode {
  const { id } = states.scene;
  const card = plainCard(states, look);
  saveScene(run.dir, card);
  run.setEnd(id, 'plain card');
  run.addNote(`${id} is a plain card: ${why}`);
  return card;
}
