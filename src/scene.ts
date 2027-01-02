import { z } from 'zod';
import { ask, fenced, gaveUp, RefusedError, sentBack } from './ask.ts';
import type { Piece } from './catalog.ts';
import { effectFindings, effectTold, standFrom } from './effect.ts';
import { followed } from './follow.ts';
import { FRAME, show } from './frame.ts';
import { guide } from './guide.ts';
import type { Run } from './job.ts';
import { lightTold } from './light.ts';
import type { ContentBlock, Message, Model } from './model.ts';
import { callsOf, movesFindings, recipesFor, timelineOf, written } from './moves.ts';
import {
  actsFindings,
  colours,
  inMood,
  placeOf,
  renamed,
  saveScene,
  stagesOf,
  wordsLine,
  type Look,
  type SceneCode,
  type Stage,
} from './page.ts';
import { groundsOf, paintOf, partsOf, pictureFindings } from './picture.ts';
import { readTweens, sceneFindings } from './refusals.ts';
import { roomOf } from './room.ts';
import { limitsOf, sentenceOf } from './script-check.ts';
import type { Script, ScriptScene } from './script.ts';
import { stateAt, statesOf, type SceneStates } from './states.ts';
import { landsAt } from './ways.ts';

export function values(look: Look): Record<string, string | number> {
  const { palette, grounds } = colours(look);
  const list = (all: [string, string][]) =>
    all.map(([name, value]) => `${name} ${value}`).join(', ');
  const { arrive, leave, fastest, stagger } = look.motion;
  const { words } = roomOf(look);
  const move = ({ seconds, ease }: typeof arrive) => `${String(seconds)} s with "${ease}"`;
  return {
    ...FRAME,
    ...limitsOf(look),
    ...{ wordsTop: words.top, wordsBottom: words.bottom },
    palette: list(palette),
    grounds: list(grounds),
    arrive: move(arrive),
    leave: move(leave),
    fastestPath: fastest.path,
    fastestTurn: fastest.turn,
    stagger,
  };
}

/** The page around the scenes is ours; an answer that has one of its own is read without it. */
const unwrapped = (html: string) =>
  html.replace(/<!doctype html>|<\/?(?:html|body)\b[^<>]*>/gi, '').trim();

const answered = z.object({
  notes: z.string(),
  html: z.string().default(''),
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

/**
 * The scene that takes the place of one its writer could not make: nothing but the
 * script's own calls, without which the things that come later would never be seen.
 */
export function plainCard(states: SceneStates, look: Look): SceneCode {
  const { scene } = states;
  const js = [...callsOf(states, look).values()].flat().map(written).join('\n');
  return { id: scene.id, notes: '', html: '', css: '', js };
}

/** Told that a thing cannot be seen, a writer draws it once more, on top of what hides it. */
const ON_STAGE =
  'What is on the stage is drawn already. If it cannot be seen, something of yours lies over it or has faded it: take that away, and do not draw the thing again.';

/** What the pictures of a reel must agree with. */
export const explained = ({ explanation }: Script) =>
  `What the reel explains; no picture says otherwise:\n${explanation.map((one, i) => `${String(i + 1)}. ${one}`).join('\n')}`;

/** The place and its large areas, on which a scene lays what is its own. */
function groundTold(script: Script, stage: Stage, scene: Pick<ScriptScene, 'in'>): string {
  const is = script.places?.find((one) => one.id === scene.in)?.look ?? script.place;
  return `The place behind it: ${is}\nIts large areas and their colours, back to front:\n${groundsOf(placeOf(stage, scene).svg).join('\n')}`;
}

/** A thing as it is drawn, or as a mood has it, told in lines: `own` is its id on the page. */
function thingTold(
  own: string,
  id: string,
  script: Script,
  stage: Stage,
  { mood, isCopy = false }: { mood?: string | undefined; isCopy?: boolean } = {},
): string {
  const thing = script.things.find((one) => one.id === id);
  const drawing = stage.things.find((one) => one.id === id);
  if (!thing || !drawing) return `#${own}`;
  const made = inMood(drawing, mood);
  const is = `#${own}: ${isCopy ? `a copy of ${id}, ` : ''}${thing.look}`;
  if (thing.kind !== 'object') return `${is}; ${paintOf(made.svg)}`;
  const parts = partsOf(made).map((one) => renamed(one, id, own));
  const [, , width, height] = made.view ?? [];
  const size = width && height ? `, ${show(width, 0)} by ${show(height, 0)} px as drawn` : '';
  return parts.length > 0
    ? `${is}${size}. What can move in it, in px as drawn:\n${parts.join('\n')}`
    : `${is}${size}. It is all one piece.`;
}

/** What is on the page before a scene's writer adds anything. */
function present(scene: ScriptScene, script: Script, look: Look, stage: Stage): string {
  const { id } = scene;
  const now = followed(script, look).find(({ states }) => states.scene.id === id);
  const things = now?.things.map(({ id: name, drawing }) => {
    const mood = stateAt(now.states, 0).things.get(name)?.mood;
    return thingTold(`${id}-${name}`, drawing, script, stage, { mood, isCopy: name !== drawing });
  });
  return `${groundTold(script, stage, scene)}\n\nThe things on top of it, back to front:\n${things?.join('\n') ?? ''}`;
}

/** The same for a call that writes all scenes: each thing once, its id as in a scene of that name. */
export function presentIn(scene: string, script: Script, stage: Stage): string {
  const places = [...new Set(script.scenes.map((one) => one.in))];
  const grounds = places.map((place) => {
    const there = script.scenes.filter((one) => one.in === place).map(({ id }) => id);
    const which = places.length > 1 ? `In ${there.join(', ')}. ` : '';
    return which + groundTold(script, stage, { in: place });
  });
  const things = script.things.map(({ id }) => thingTold(`${scene}-${id}`, id, script, stage));
  return `${grounds.join('\n\n')}\n\nThe things on top of it, back to front:\n${things.join('\n')}`;
}

/** What is asked of one scene. Without `stage` it leaves out what all scenes have in common. */
export function task(
  states: SceneStates,
  script: Script,
  look: Look,
  stage: Stage | undefined,
  pieces: Piece[] = [],
): string {
  const { scene } = states;
  const { id, start, duration, says, names, formula, main } = scene;
  const place = script.scenes.indexOf(scene);
  const sentence = sentenceOf(script.explanation, says);
  const pages = ['its words', names.length > 0 && 'its names', formula && 'its formula'].filter(
    Boolean,
  );
  return [
    `Scene ${id}, ${String(place + 1)} of ${String(script.scenes.length)}. It runs from ${show(start + landsAt(scene, look))} s to ${show(start + duration)} s.`,
    place === 0 && 'It opens the reel: its first frame is what a viewer sees before playing.',
    sentence && `It lets the viewer see this: ${sentence}`,
    `Its words: ${scene.text}`,
    `What it is about: ${main.join(', ')}. The page writes ${pages.join(' and ')}.`,
    stage && present(scene, script, look, stage),
    lightTold(scene, look),
    `The scene, second by second:\n${timelineOf(states, look)}`,
    stage && recipesFor([states], look),
    ...pieces.map((piece) =>
      piece.on
        ? effectTold(piece, piece.on, scene, standFrom(scene, script, look), look)
        : `A ready-made piece to start from, "${piece.name}":\n${piece.source}`,
    ),
  ]
    .filter(Boolean)
    .join('\n\n');
}

const text = (words: string): ContentBlock => ({ type: 'text', text: words });
const pictured = (words: string, data: string): ContentBlock[] => [
  text(words),
  { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } },
];
/** A scene's still with what it shows. */
export const stillTold = (id: string, data: string) =>
  pictured(`${id} at its fullest, as the page has it without anything of yours:`, data);

/** What is on the page before a scene draws anything. */
export const laidUnder = (script: Script, look: Look, stage: Stage, id: string) => ({
  stage: stagesOf(script, look, stage).get(id) ?? '',
  backdrop: placeOf(stage, script.scenes.find((scene) => scene.id === id) ?? {}).svg,
});

/** A scene as its writer answered it. */
const answerOf = ({ notes, html, css, js }: SceneCode): string => {
  const blocks = Object.entries({ html, css, js }).map(
    ([label, code]) => `\`\`\`${label}\n${code}\n\`\`\``,
  );
  return [notes, ...blocks].filter(Boolean).join('\n\n');
};

/** Something that was found, and the frame there, a JPEG in base64. */
export interface Crop {
  text: string;
  crop: string;
}

/** How one of several tries of the same thing is named. */
export const letterOf = (i: number) => String.fromCharCode(97 + i);

/** The scenes of a reel as they were written. */
export interface Written {
  scenes: Map<string, SceneCode>;
  /** Those that are plain cards. */
  cards: Set<string>;
  versions: Map<string, SceneCode[]>;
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
  pieces?: Piece[] | undefined;
  /** A still of it at its fullest, a JPEG in base64, for a model that reads pictures. */
  still?: string | undefined;
  /** Its answer, when a call for the whole reel gave it. */
  first?: string | undefined;
  fix?: { code: SceneCode; findings: string[]; crops: Crop[] };
  /** Its letter, when it is one of several that are asked for at once: then none goes back. */
  version?: string | undefined;
}): Promise<SceneCode> {
  const { model, run, states, script, look, stage, pieces, still, first, fix, version } = options;
  const { scene } = states;
  const { id } = scene;
  const asked = task(states, script, look, stage, pieces);
  const messages: Message[] = [
    { role: 'user', content: still ? [text(asked), ...stillTold(id, still)] : asked },
  ];
  if (fix) {
    const crops = fix.crops.flatMap(({ text: found, crop }) => {
      // Between the scene and what is wrong it says which thing, and when; its text may have a colon.
      const [, what = ''] = /: (.*? at [\d. to]+ s): /s.exec(found) ?? [];
      return pictured(`A part of the frame, enlarged, with the ${what}:`, crop);
    });
    const told = sentBack([...fix.findings, ON_STAGE], crops);
    messages.push({ role: 'assistant', content: answerOf(fix.code) }, told);
  }
  const shared = laidUnder(script, look, stage, id);
  const effect = pieces?.find(({ on }) => on)?.on;
  const line = effect ? wordsLine(scene, look, effect) : '';
  const until = standFrom(scene, script, look);
  const code = await ask({
    model,
    request: {
      step: `${fix ? 'fix' : 'scene'} ${id}${version ? ` ${version}` : ''}`,
      system: guide('scene', {
        ...values(look),
        id,
        start: show(scene.start + landsAt(scene, look)),
        end: show(scene.start + scene.duration),
      }),
      messages,
    },
    first,
    read: partsOfAnswer,
    schema: answered,
    check: (answer) => [
      ...sceneFindings(scene, answer, shared.stage + line),
      ...(effect
        ? effectFindings(scene, effect, shared.stage + line + answer.html, answer.js, until)
        : []),
      ...movesFindings(states, look, readTweens(answer.js).tweens),
      ...actsFindings(script, look, stage, id, answer.js),
    ],
    // What a fix was told and still has is not worth another call.
    wish: (answer) =>
      pictureFindings(id, answer, shared).filter((one) => !fix?.findings.includes(one)),
    // But it counts when the better of two answers is kept.
    weigh: (answer) => pictureFindings(id, answer, shared).length,
    ...(version ? { returns: 0 } : {}),
    onCheck: run.addCheck,
  });
  const made = { id, ...code, ...(effect ? { effect } : {}) };
  saveScene(run.dir, made);
  return made;
}

/**
 * The versions of a scene that can be used, as many as are asked for and all at once. None goes back,
 * for whoever picks sees them; but where fewer than two are left nobody picks, so then an answer goes
 * back as it does when one version is asked for.
 */
async function versionsOf(
  options: Parameters<typeof writeScene>[0],
  count: number,
): Promise<SceneCode[]> {
  if (count === 1) return [await writeScene(options)];
  const failed: Error[] = [];
  const made = await Promise.all(
    Array.from({ length: count }, async (_, i) => {
      try {
        return [await writeScene({ ...options, version: letterOf(i) })];
      } catch (e) {
        if (!gaveUp(e)) throw e;
        failed.push(e);
        return [];
      }
    }),
  );
  const usable = made.flat();
  const [only, ...others] = usable;
  if (others.length > 0) return usable;
  const refused = failed.find((e) => e instanceof RefusedError);
  if (!only && !refused) throw failed[0] ?? new Error('no version was asked for');
  return [await writeScene({ ...options, first: only ? answerOf(only) : refused?.answer })];
}

/**
 * Writes every scene, all started together. One that cannot be used after its answer went back, or
 * whose call fails for good, becomes a plain card with a note; when that is all of them, there is no
 * reel to go on with. `versions` has those of which there are several: the first is in `scenes`.
 */
export async function writeScenes(options: {
  model: Model;
  run: Run;
  script: Script;
  look: Look;
  stage: Stage;
  pieces: Map<string, Piece[]>;
  /** A still of each scene, by its id, for a model that reads pictures. */
  stills?: Map<string, string> | undefined;
  /** The answers that a call for the whole reel gave, by scene id. */
  answers?: Record<string, string>;
}): Promise<Written> {
  const { model, run, script, look, pieces, stills, answers } = options;
  // One call for the whole reel gives one version, and so does what it left out.
  const count = answers ? 1 : (model.tries?.('scene') ?? 1);
  const scenes = new Map<string, SceneCode>();
  const versions = new Map<string, SceneCode[]>();
  const failed = new Map<string, string>();
  await Promise.all(
    statesOf(script).map(async (states) => {
      const { id } = states.scene;
      try {
        const own = {
          states,
          pieces: pieces.get(id),
          still: stills?.get(id),
          first: answers?.[id],
        };
        const made = await versionsOf({ ...options, ...own }, count);
        const [first] = made;
        if (first) scenes.set(id, first);
        if (made.length > 1) versions.set(id, made);
        run.setEnd(id, 'as written');
      } catch (e) {
        if (!gaveUp(e)) throw e;
        failed.set(id, e.message);
        scenes.set(id, useCard(run, states, look, `it could not be written: ${e.message}`));
      }
    }),
  );
  if (failed.size === script.scenes.length) throw new Error([...failed.values()].join('\n'));
  return { scenes, cards: new Set(failed.keys()), versions };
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
