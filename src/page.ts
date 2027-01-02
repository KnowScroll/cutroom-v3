import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  cameraCalls,
  cameraShape,
  camerasOf,
  isCamera,
  isPast,
  isStill,
  viewAt,
  WHOLE,
  type Camera,
} from './camera.ts';
import { actedOut, holdsOf, livingIn } from './cast.ts';
import { actingShape, layered } from './acting.ts';
import { boxesOf, followed, followPoints, type Box, type Follow, type Shown } from './follow.ts';
import { lightsShape, litIn } from './light.ts';
import { placeNames, placesFor } from './names.ts';
import { FPS, FRAME, show, VIEW_BOX } from './frame.ts';
import { fadeOf, faintIn } from './moves.ts';
import { readTweens } from './refusals.ts';
import { bare, linesOf, roomOf, roomShape } from './room.ts';
import type { Place, Script, ScriptScene, Step } from './script.ts';
import { actsShape } from './acts.ts';
import { figuresShape } from './stand.ts';
import {
  afterAll,
  endOf,
  standing,
  stateAt,
  statesOf,
  thingsIn,
  type SceneStates,
  type Sides,
} from './states.ts';
import { changeTo, landsAt, wayOf, waysShape, type Change } from './ways.ts';

const colour = z.string().regex(/^#[\da-f]{6}$/);
const letters = z.object({ size: z.number(), weight: z.number() });
const values = z.record(z.string(), z.union([z.number(), z.string()]));
/** How the words of a scene come in. */
const entrance = z.object({
  /** `box`: the panel with all of them; `words`: into a panel that is there, one after another. */
  of: z.enum(['box', 'words']),
  from: values,
  to: values,
  seconds: z.number(),
  ease: z.string(),
  /** Seconds from one word to the next. */
  apart: z.number(),
});
const move = z.object({ seconds: z.number(), ease: z.string() });
const ofPeople = z.record(z.string(), z.tuple([colour, colour]));
const lookShape = z.object({
  palette: z.object({
    hero: colour,
    hero2: colour,
    follow: colour,
    other: colour,
    strong: colour,
    ink: colour,
    paper: colour,
  }),
  /** The colours of the palette and the grounds in plain words, for whoever draws or plans. */
  called: z.record(z.string(), z.string()),
  /** Of people alone, each with its shade; "old" is the hair of an old one. */
  people: z.object({ skin: ofPeople, hair: ofPeople, old: ofPeople }),
  /** For light and shade: "light" and "dark" of a colour of the palette, where it has them. */
  tones: z.record(z.string(), z.record(z.string(), colour)),
  grounds: z.record(z.string(), z.array(colour)),
  type: z.object({ family: z.string(), headline: letters, label: letters, formula: letters }),
  /** What lies on a place in each light but its own. */
  lights: lightsShape,
  /** Of a number, as parts of its height: its letters, the words below, what is between, its rim. */
  number: z.object({ size: z.number(), below: z.number(), gap: z.number(), rim: z.number() }),
  /** Widths in px. */
  line: z.object({
    outline: z.number(),
    arrow: z.number(),
    thick: z.number(),
    panel: z.number(),
    /** Inside a drawing, such as a fold or a mouth. */
    fine: z.number(),
    background: z.number(),
  }),
  backgroundOpacity: z.number(),
  drawing: z.object({
    /** How many times as large, or as small, code may make a drawing so that it fills its box. */
    enlarge: z.number(),
    /** Of the longer side of its box: what may stay empty on each side, as beside a slim figure. */
    gap: z.number(),
    /** Of the same side: how far a joint may be from the parts that meet in it. */
    joint: z.number(),
    /** Of the longer side of its viewBox: what lies further outside is a slip of the pen. */
    far: z.number(),
    /**
     * In px of the reel, from the outer edge of one eye to that of the other: with less nobody sees
     * a face on a phone. In the owner's reels they have 41 in the smallest figure and up to 164.
     */
    eyes: z.number(),
    /** In px: a circle narrower than this is a filled dot; in a larger one things may lie. */
    dot: z.number(),
    /** Of the frame: what of the place is large enough to be told as a ground. */
    ground: z.number(),
    /** How much nearer a tone has to be to stand for a colour word: "blue" is no dark tone. */
    tone: z.number(),
    /** Of the frame: how large the stills are that a model is shown, about 700 tokens at a half. */
    still: z.number(),
    /** In px, width and height of each try on the sheets a model chooses from, and their scale. */
    cell: z.tuple([z.number(), z.number()]),
    sheet: z.number(),
    /** So many moods of a thing are drawn; it is never seen in any more. */
    moods: z.number().int().min(1),
  }),
  radius: z.number(),
  room: roomShape,
  figures: figuresShape,
  motion: z.object({
    /** Taken in turn by the scenes after the first: of a reel in one place, and of one in several. */
    words: z.object({ drawing: z.array(entrance).min(1), story: z.array(entrance).min(1) }),
    arrive: move,
    change: move,
    travel: move,
    leave: move,
    ways: waysShape,
    /** In px a second, eases aside: along a path, and of the far end of what turns. */
    fastest: z.object({ path: z.number(), turn: z.number() }),
    stagger: z.number(),
    acts: actsShape,
    /** What is left of all else while something is pointed out. */
    faded: z.number(),
    camera: cameraShape,
    acting: actingShape,
    /** Of the light of a place. */
    light: move,
    /** Of a number of a story that goes from one to another (count.ts). */
    count: z.object({
      seconds: z.number(),
      ease: z.string(),
      /** What it does when it is there: one of `acting.deeds`. */
      lands: z.string(),
    }),
  }),
});
export type Look = z.infer<typeof lookShape>;

/** Flat ink is the one look so far (design D5). */
export function readLook(): Look {
  const file = path.join(import.meta.dirname, '../looks/flat-ink.json');
  return lookShape.parse(JSON.parse(readFileSync(file, 'utf8')));
}

/** Left, top, width and height. */
export type View = [number, number, number, number];

/** A drawing: the inside of its svg. */
export interface Drawing {
  id: string;
  svg: string;
  /**
   * Of an object, which is drawn in numbers of its own: the part of the drawing that fills the box
   * the script has for it. Without one it is drawn in px of the frame.
   */
  view?: View | undefined;
  /** Where its parts turn, by their ids, in the same numbers. */
  joints?: Record<string, Place> | undefined;
  /**
   * By their names, the first as it is drawn. In the svg `data-mood` names the moods in which a part
   * is seen, and `data-lent` those that borrow it. All but the first are hidden: wherever it is used,
   * it has one face.
   */
  moods?: Record<string, Mood> | undefined;
}

export interface Mood {
  /** The parts, by their names in the file, that nobody drew in it: another mood lends them. */
  lacks: string[];
  /** How far parts with a joint are turned from how they are drawn, in degrees, clockwise. */
  turns: Record<string, number>;
}

/** What stays on screen: the drawings that all scenes share. */
export interface Stage {
  /** The place behind every scene that is in none of `places`, in px of the frame. */
  backdrop: string;
  /** Where the script has several places: each of them, its ids beginning with its own. */
  places?: { id: string; svg: string }[] | undefined;
  /** The things of the script, back to front. */
  things: Drawing[];
  /** The ids of those that nobody could draw: a plain shape stands for each. */
  plain?: string[] | undefined;
}

const sceneCode = z.object({
  id: z.string(),
  /** What its writer said, before the code, that it would do. */
  notes: z.string().default(''),
  html: z.string(),
  css: z.string(),
  js: z.string(),
  /** What its calls move of its words, where it has the text effect of the reel. */
  effect: z.enum(['words', 'letters', 'markers']).optional(),
});
/** What a scene's writer made: what goes inside its section, that section's rules, its tweens. */
export type SceneCode = z.infer<typeof sceneCode>;
export type EffectOn = NonNullable<SceneCode['effect']>;

export function saveScene(dir: string, code: SceneCode): void {
  mkdirSync(path.join(dir, 'scenes'), { recursive: true });
  const file = path.join(dir, 'scenes', `${code.id}.json`);
  writeFileSync(file, `${JSON.stringify(code, null, 2)}\n`);
}

/** The place that a scene is in. Its id is what the ids in its drawing begin with. */
export function placeOf(
  { backdrop, places }: Pick<Stage, 'backdrop' | 'places'>,
  { in: id }: Pick<ScriptScene, 'in'>,
) {
  if (!places || !id) return { id: 'backdrop', svg: backdrop };
  const place = places.find((one) => one.id === id);
  if (!place) throw new Error(`nobody has drawn the place "${id}"`);
  return place;
}

/** The colours a model may use, by the variable that holds each. */
export function colours(look: Look): Record<'palette' | 'people' | 'grounds', [string, string][]> {
  return {
    people: Object.values(look.people).flatMap((all) =>
      Object.entries(all).flatMap(([name, [is, shade]]): [string, string][] => [
        [`--${name}`, is],
        [`--${name}-dark`, shade],
      ]),
    ),
    palette: Object.entries(look.palette).flatMap(([name, value]): [string, string][] => [
      [`--${name}`, value],
      ...Object.entries(look.tones[name] ?? {}).map(([tone, is]): [string, string] => [
        `--${name}-${tone}`,
        is,
      ]),
    ]),
    grounds: Object.entries(look.grounds).flatMap(([name, values]) =>
      values.map((value, i): [string, string] => [`--${name}-${String(i + 1)}`, value]),
    ),
  };
}

/** A drawing whose ids start with something else. */
export const renamed = (svg: string, from: string, to: string) =>
  svg.replace(new RegExp(`((?<![\\w-])id\\s*=\\s*["']?|#)${from}-`, 'g'), `$1${to}-`);

/** A drawing with numbers of its own laid into the box that its thing is drawn in. */
export function fitted({ svg: bare, view, joints = {} }: Drawing, box: Box | undefined): string {
  // The checks go by them: a part turns around its joint.
  const svg = bare.replace(/<g\b[^>]*?\sid="([^"]*)"/g, (tag, id: string) =>
    joints[id] ? `${tag} data-joint="${joints[id].join(' ')}"` : tag,
  );
  if (!view || !box) return svg;
  const [left, top, width, height] = view;
  const [x, y] = [box.middle[0] - box.size[0] / 2, box.middle[1] - box.size[1] / 2];
  const [wide, high] = [box.size[0] / width, box.size[1] / height];
  const numbers = [wide, 0, 0, high, x - wide * left, y - high * top].map((one) => show(one, 5));
  return `<g class="drawing" transform="matrix(${numbers.join(' ')})">${svg}</g>`;
}

export const ID = /\sid\s*=\s*["']([^"']*)["']/;
/** The moods in which something is seen, as code writes them, and that it is hidden now. */
const MOODS = /((?: data-(?:mood|lent)="[^"]*")+)(?: opacity="0")?/;
/** A drawing as it is in one mood; in one that it does not have it stays as in the first. */
export function inMood(drawing: Drawing, mood: string | null | undefined): Drawing {
  const { svg, moods = {}, joints = {} } = drawing;
  const is = moods[mood ?? ''];
  if (!is) return drawing;
  const ends: string[] = [];
  const own = svg.replace(/<\/?\w[^>]*>/g, (tag) => {
    if (tag.startsWith('</')) return tag === '</g>' ? `${ends.pop() ?? ''}${tag}` : tag;
    const id = ID.exec(tag)?.[1] ?? '';
    const [turn, joint] = [is.turns[id], joints[id]];
    const isGroup = /^<g\b/.test(tag) && !tag.endsWith('/>');
    // On a group inside: a call that moves the part would take a transform of its own for a start.
    const turned =
      isGroup && turn && joint ? `<g transform="rotate(${show(turn)} ${joint.join(' ')})">` : '';
    if (isGroup) ends.push(turned && '</g>');
    const shown = tag.replace(MOODS, (_, all: string) =>
      all.split(/[\s"=]+/).includes(mood ?? '') ? all : `${all} opacity="0"`,
    );
    return `${shown}${turned}`;
  });
  return { ...drawing, svg: own };
}

const VALUE = `\\s*=\\s*(?:"[^"]*"|'[^']*')`;
/** What says how a shape runs. */
const RUN = `d|points|x|y|[xy][12]|[cr][xy]|r|width|height|pathLength`;

/** Gives the one element that a thing of points is made of its path, whatever shape it was drawn as. */
export function shaped(
  svg: string,
  id: string,
  { kind, times, d = '', comes }: Pick<Shown, 'kind' | 'times' | 'd' | 'comes'>,
): string {
  const isOpen = kind === 'line' || kind === 'curve' || kind === 'angle';
  const isDrawn = comes?.do === 'draw';
  const own = new RegExp(
    `<\\w+(\\s[^>]*\\bid\\s*=\\s*["']${id}-shape["'][^>]*?)(?:/>|>\\s*</\\w+>)`,
  );
  return svg.replace(own, (_, written: string) => {
    const kept = written.replace(
      new RegExp(`\\s(?:${isOpen ? 'fill|' : ''}${RUN})${VALUE}`, 'g'),
      '',
    );
    const has = /\sclass\s*=\s*["']/;
    const named = has.test(kept) ? kept.replace(has, '$&draw ') : `${kept} class="draw"`;
    // What is drawn is filled when its outline is there.
    const fill = isOpen ? ' fill="none"' : isDrawn ? ' fill-opacity="0"' : '';
    const all = `${(isDrawn ? named : kept).trimEnd()}${fill}`;
    // A path has one head, at its last point. So each of many arrows is a path of its own, and has
    // from the group around them what is written there and what a call sets.
    if (times > 1 && /\sclass\s*=\s*["'][^"']*\barrow\b/.test(all)) {
      const each = d.split(/(?=M)/).map((one) => `<path pathLength="100" d="${one}"/>`);
      return `<g${all}>${each.join('')}</g>`;
    }
    // The dashes begin anew with each of many, which are all as long, so they are drawn together.
    return `<path${all} pathLength="${String(100 * times)}" d="${d}"/>`;
  });
}

/** What the page itself brings to a scene. */
interface Brought {
  /** From the back to the front; what is carried into the scene is free of the edge of its picture. */
  stage: { svg: string; isFree: boolean }[];
  words: string;
  names: string;
  calls: string;
  follow: Follow | undefined;
}

const comesAt = (step: Step, id: string) =>
  step.at + ('stagger' in step ? (step.stagger ?? 0) * Math.max(0, thingsIn(step).indexOf(id)) : 0);

/**
 * When a name is seen: with its thing, but not where the camera has left that behind. It goes as
 * its thing begins to go, and comes with it, or once it has come back into the picture.
 */
function showsOf(states: SceneStates, camera: Camera, of: string, look: Look) {
  const { arrive, leave } = look.motion;
  const order = states.scene.steps
    .map((step) => ({ step, at: comesAt(step, of) }))
    .toSorted((a, b) => a.at - b.at || Number(isCamera(a.step)) - Number(isCamera(b.step)));
  /** How it is once so many steps are over. */
  const once = (count: number) => {
    const begun = order.slice(0, count).map(({ step }) => step);
    const state = afterAll(states, begun);
    const moves = begun.filter((step) => isCamera(step) && step.seconds > 0).length;
    const view = camera.moves[moves - 1]?.to ?? camera.from;
    const isThere = state.seen.has(of);
    return { isThere, isShown: isThere && !isPast(view, state, of, look) };
  };
  const first = once(0);
  let was = first;
  const changes: { at: number; opacity: number; duration: number; ease: string }[] = [];
  for (const [i, { step, at }] of order.entries()) {
    const now = once(i + 1);
    if (now.isShown !== was.isShown) {
      const { seconds, ease } = now.isThere && !was.isThere ? arrive : leave;
      const duration = Math.min(seconds, step.seconds);
      const isBack = now.isShown && was.isThere;
      const from = isBack ? endOf(step) - duration : at;
      // Gone again before it has come back: it stays away.
      if (from <= (changes.at(-1)?.at ?? -1)) changes.pop();
      else changes.push({ at: from, opacity: Number(now.isShown), duration, ease });
    }
    was = now;
  }
  return { first: first.isShown, changes };
}

/**
 * Of a scene of a script the page brings all that is known before it is written: where everything
 * stands at its start, the copies and the names. The calls of its writer move the outer group of a
 * thing, from no movement at all; how it stands by then is on the group inside, which is the page's.
 */
function broughtTo(
  states: SceneStates,
  { things, follow }: { things: Shown[]; follow: Follow | undefined },
  camera: Camera,
  /** What is carried into it, and out of it into the next, first whom the change names. */
  [into = [], out = []]: (string[] | undefined)[],
  stage: Stage,
  boxes: Map<string, Box>,
  look: Look,
): Omit<Brought, 'words'> {
  const { scene } = states;
  const { motion } = look;
  const { leave } = motion;
  const idOf = (id: string) => `${scene.id}-${id}`;
  const call = (how: 'set' | 'to', id: string, at: number, vars: object) =>
    `tl.${how}("#${id}", ${JSON.stringify(vars)}, ${show(scene.start + at, 3)});`;

  const drawn = things.map((one) => {
    const { id, kind, drawing, comes, transform, carried } = one;
    const made = stage.things.find((other) => other.id === drawing) ?? { id: drawing, svg: '' };
    const isHidden = comes && (comes.do !== 'draw' || kind === 'object');
    const mood = stateAt(states, 0).things.get(id)?.mood;
    const own = renamed(fitted(inMood(made, mood), boxes.get(drawing)), drawing, idOf(id));
    const { thing } = standing(stateAt(states, 0), drawing);
    const isCast = 'figure' in thing && thing.figure !== undefined;
    const drawnIn = isCast ? layered(idOf(id), own, holdsOf(states, id)) : own;
    const inside = kind === 'object' ? drawnIn : shaped(own, idOf(id), one);
    const whole = `<g id="${idOf(id)}"${isHidden ? ' opacity="0"' : ''}><g transform="${transform}">${inside}</g></g>`;
    const outer = carried ? `<g>${whole}</g>` : whole;
    const [by] = into.includes(id) ? into : out.includes(id) ? out : [];
    return by === undefined ? outer : `<g data-way="${wayOf(scene.id, by)}">${outer}</g>`;
  });
  const layers: Brought['stage'] = [{ svg: '', isFree: false }];
  for (const [i, svg] of drawn.entries()) {
    const [last, isFree] = [layers.at(-1), into.includes(things[i]?.id ?? '')];
    if (last?.isFree === isFree) last.svg += (last.svg && '\n') + svg;
    else layers.push({ svg, isFree });
  }
  // What the scene's writer adds lies over all that, and ends at the edge.
  if (layers.at(-1)?.isFree) layers.push({ svg: '', isFree: false });
  const calls = things.flatMap(({ id, kind, comes }) => {
    if (comes?.do === 'copy') return [call('set', idOf(id), comes.at, { opacity: 1 })];
    if (comes?.do !== 'draw' || (kind !== 'shape' && kind !== 'circle')) return [];
    const { seconds: duration, ease } = leave;
    const there = comesAt(comes, id) + comes.seconds;
    return [call('to', `${idOf(id)}-shape`, there, { fillOpacity: 1, duration, ease })];
  });
  const names = scene.names.map(({ text, of }, i) => {
    // No id of a scene's own starts like this, so its writer cannot reach it.
    const id = `name-${scene.id}-${String(i + 1)}`;
    const { first, changes } = showsOf(states, camera, of, look);
    for (const [i, { at, ...vars }] of changes.entries()) {
      // Of two calls that overlap the one that ends last would win.
      const next = changes[i + 1]?.at ?? Infinity;
      const duration = Number(show(Math.min(vars.duration, next - at), 3));
      calls.push(call('to', id, at, { ...vars, duration }));
    }
    for (const step of scene.steps) {
      if (step.do !== 'point-out' || !faintIn(states, step).includes(of)) continue;
      const isShown = changes.findLast(({ at }) => at <= step.at)?.opacity ?? Number(first);
      const changesMeanwhile = changes.some(({ at }) => at > step.at && at < endOf(step));
      // It ends with the name in full sight.
      if (isShown === 1 && !changesMeanwhile) {
        calls.push(call('to', id, step.at, fadeOf(step, motion)));
      }
    }
    return `\n<p id="${id}" class="tag" data-part="${idOf(of)}"${first ? '' : ' style="opacity: 0"'}>${plain(text)}</p>`;
  });
  if (!isStill(camera)) {
    const all = layers.map((_, i) => `#${cameraOf(scene.id, i)}`);
    const near = [...all, `#place-${scene.id} > svg`].join(', ');
    calls.push(...cameraCalls(camera, near, scene.start, look));
  }
  return {
    ...{ stage: layers, names: names.join(''), calls: calls.join('\n'), follow },
  };
}

/** The layer of a scene that its camera moves; there are several where something is carried in. */
const cameraOf = (scene: string, nth: number) =>
  `camera-${scene}${nth > 0 ? `-${String(nth + 1)}` : ''}`;

function broughtBy(
  script: Script,
  look: Look,
  stage: Stage,
  /** Once they are written: one of them may have the text effect. */
  codes?: Map<string, SceneCode>,
) {
  const all = followed(script, look);
  const living = livingIn(script, stage);
  const boxes = boxesOf(script, statesOf(script));
  const cameras = camerasOf(
    all.map(({ states }) => states),
    look,
  );
  const changes = all.map(({ states }, i) => {
    const [old, now] = [cameras[i - 1], cameras[i]];
    const views = { old: old ? viewAt(old, Infinity) : WHOLE, now: now?.from ?? WHOLE };
    return changeTo(states, all[i - 1]?.states, views, look);
  });
  return all.map(({ states, ...one }, i) => {
    const camera = cameras[i] ?? { from: WHOLE, near: undefined, moves: [] };
    const { words, call } = wordsOf(
      script,
      i,
      states.scene,
      look,
      codes?.get(states.scene.id)?.effect,
    );
    const carried = [changes[i]?.carried, changes[i + 1]?.carried];
    const own = broughtTo(states, one, camera, carried, stage, boxes, look);
    return {
      scene: states.scene,
      own: { ...own, words, calls: call + own.calls },
      change: changes[i],
      near: !isStill(camera),
      /** What becomes of the js of its writer. */
      acted: (js: string) =>
        actedOut({ states, next: all[i + 1]?.states, stage, boxes, camera, living }, js, look),
    };
  });
}

/**
 * Of a marker behind a word, where it is drawn and where it is not: it is the left half of a picture
 * twice as wide as the word. At 100% a hair of it is still seen.
 */
export const MARKER = { drawn: '0% 80%', not: '110% 80%' };
const marker = `background: linear-gradient(90deg, var(--follow) 50%, transparent 50%) ${MARKER.not} / 200% 45% no-repeat`;

/** A text in its letters; an accent stays on its own. */
const lettersOf = (text: string) =>
  Array.from(new Intl.Segmenter('en').segment(text), ({ segment }) => segment);

/**
 * The words of a scene in their panel, each in an element of its own where `apart`. For a text effect
 * these, the letters in them and the whole line have names for the calls of the scene's writer.
 */
export function wordsLine(
  { id, text, strong }: Pick<ScriptScene, 'id' | 'text' | 'strong'>,
  look: Look,
  apart: boolean | EffectOn = false,
) {
  const each = text.trim().split(/\s+/);
  const stressed = strong ? each.findIndex((one) => bare(one) === bare(strong)) : -1;
  const spans = each.map((one, i) => {
    const isStrong = i === stressed;
    if (typeof apart === 'string') {
      const letters = lettersOf(one).map(
        (letter) => `<span class="${id}-words-letter">${plain(letter)}</span>`,
      );
      const inside = apart === 'letters' ? letters.join('') : plain(one);
      const has = `class="${id}-words-word${isStrong ? ' strong' : ''}"${apart === 'markers' ? ` style="${marker}"` : ''}`;
      return `<span id="${id}-words-${String(i + 1)}" ${has}>${inside}</span>`;
    }
    if (isStrong) return `<span class="strong">${plain(one)}</span>`;
    return apart ? `<span>${plain(one)}</span>` : plain(one);
  });
  // What is larger than the box on its way in is seen in the box only, not across its edge.
  const [named, held] =
    typeof apart === 'string' ? [` id="${id}-words-line"`, ' style="overflow: clip"'] : ['', ''];
  const words = apart || stressed >= 0 ? `<span${named}>${spans.join(' ')}</span>` : plain(text);
  return `<p id="${id}-words" class="${wordsClass(text, look)}"${held}>${words}</p>`;
}

/**
 * The words of a scene and the call that brings them in. Those of the first are there at once, and
 * those with a text effect are moved by the scene's writer.
 */
function wordsOf(
  script: Script,
  i: number,
  scene: ScriptScene,
  look: Look,
  effect: EffectOn | undefined,
) {
  if (effect) return { words: wordsLine(scene, look, effect), call: '' };
  const { drawing, story } = look.motion.words;
  const all = script.places?.length ? story : drawing;
  const how = i > 0 ? all[(i - 1) % all.length] : undefined;
  if (!how) return { words: wordsLine(scene, look), call: '' };
  const { of, from, to, seconds: duration, ease, apart } = how;
  const target = `#${scene.id}-words${of === 'words' ? ' span span' : ''}`;
  const end = { ...to, duration, ease, ...(apart > 0 ? { stagger: apart } : {}) };
  const at = show(scene.start + landsAt(scene, look));
  return {
    words: wordsLine(scene, look, of === 'words'),
    call: `tl.fromTo("${target}", ${JSON.stringify(from)}, ${JSON.stringify(end)}, ${at});\n`,
  };
}

/** What each scene has on the page before its writer adds anything, by its id. */
export const stagesOf = (script: Script, look: Look, stage: Stage): Map<string, string> =>
  new Map(
    broughtBy(script, look, stage).map(({ scene, own }) => [
      scene.id,
      own.stage.map(({ svg }) => svg).join('\n'),
    ]),
  );
/** What is wrong with the lines on deeds in a scene's js. */
export const actsFindings = (script: Script, look: Look, stage: Stage, id: string, js: string) =>
  broughtBy(script, look, stage)
    .find(({ scene }) => scene.id === id)
    ?.acted(js).findings ?? [];

/** A text as html shows it. */
export const plain = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    // HyperFrames takes it for a comment that shows, and ends its check there.
    .replace(/\/\*/g, '/&#42;');

const px = (n: number) => `${String(Math.round(n * 100) / 100)}px`;

const BOARD_PADDING = 30;

/** The class for a scene's words: the large type when they then take two lines of their box or fewer. */
export function wordsClass(text: string, look: Look): string {
  const { left, right } = roomOf(look).words;
  const inside = right - left - 2 * (BOARD_PADDING + look.line.panel);
  const lines = linesOf(text, look.type.headline.size, inside);
  return lines.length <= 2 && Math.max(...lines) <= inside ? 'words headline' : 'words label';
}

/**
 * The head of every `.arrow` line, in the line's colour. Its unit is the line's width: it is 4
 * wide, and its tip is the round end of the line.
 */
const ARROW_HEAD =
  '<defs><marker id="arrow-head" orient="auto" overflow="visible"><path d="M-3 -1.5L0 0L-3 1.5Z" fill="context-stroke" stroke="context-stroke" stroke-linejoin="round"/></marker></defs>';

/** The rules of every page: the colours by their names and the classes. */
export function style(look: Look): string {
  const { type, line } = look;
  const all = Object.values(colours(look)).flat();
  const variables = all.map(([name, value]) => `${name}: ${value};`);
  const board = `background: var(--paper); border: ${px(line.panel)} solid var(--ink); border-radius: ${px(look.radius)};`;
  // An attribute loses to any rule. So a line drawn in a colour and width of its own is left alone.
  const without = (attribute: string) => `:where(:not([${attribute}], [${attribute}] *))`;
  // A head knows nothing of its line's dash. How far a line is drawn stands in its style attribute.
  // Where a call sets only the offset, the dashes are the line's own and travel along it.
  const drawn = '[style*="stroke-dashoffset: 0"]';
  const begun = `[style*="stroke-dasharray"][style*="stroke-dashoffset"]:not(${drawn})`;
  // Chrome counts the dashes of a line that keeps its width on the screen, not along `pathLength`,
  // so a scaled one would be drawn in part: dashed lines are left out. So are arrows: the head of
  // one scaled to almost nothing would stay at full size.
  // And so are the lines inside a drawing: they grow and shrink with it.
  const undashed =
    ':where(:not(.draw, .drawing *, [stroke-dasharray], [style*="stroke-dasharray"]))';
  return `:root { ${variables.join(' ')} }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body, #root { width: ${px(FRAME.width)}; height: ${px(FRAME.height)}; overflow: hidden; }
#root { position: relative; background: var(--paper); color: var(--ink); font-family: "${type.family}", sans-serif; }
#backdrop, .clip, .frame { position: absolute; inset: 0; width: 100%; height: 100%; }
svg { display: block; overflow: visible; }
.words { ${board} }
.words span { display: inline-block; }
.tag, .formula { ${board} }
.ink, .arrow, .thick, .fine { stroke-linejoin: round; stroke-linecap: round; }
.ink${without('stroke')}, .arrow${without('stroke')}, .fine${without('stroke')} { stroke: var(--ink); }
.fine { fill: none; }
.fine${without('stroke-width')} { stroke-width: ${px(line.fine)}; }
.ink${without('stroke-width')} { stroke-width: ${px(line.outline)}; }
.arrow${without('stroke-width')} { stroke-width: ${px(line.arrow)}; }
.ink[fill="none"]${undashed}, .thick${undashed} { vector-effect: non-scaling-stroke; }
.arrow, .thick { fill: none; }
.arrow { marker-end: url(#arrow-head); }
.draw:not(${drawn}), ${begun}, ${begun} .arrow { marker-end: none; }
.thick${without('stroke')} { stroke: var(--follow); }
.thick${without('stroke-width')} { stroke-width: ${px(line.thick)}; }
.quiet { opacity: ${String(look.backgroundOpacity)}; stroke-width: ${px(line.background)}; }
.draw { stroke-dasharray: 100 120; stroke-dashoffset: 110; }
${fixed(look)}`;
}

/**
 * What no scene can change: in a layer `!important` wins over every rule of a scene, its own
 * `!important` too, and over what a tween sets.
 *
 * The words are a grid with one line of text in it: HyperFrames takes single words on two lines for
 * texts that collide, unless a grid or a flex box lays them out.
 *
 * What a scene writes lies in the order it wrote it, and the words and names on top of it all.
 * HyperFrames cannot find words that a drawing covers: it takes only html boxes for covers, and
 * measures contrast with what is behind the words. The words have the place, size and type of the
 * look. The names have its type, a box as wide as they are and the place that `placeNames` gives
 * them, with a line to their part when it is far. All of these and the formula are the page's own: no
 * rule or tween of a scene reaches them, and they lie on top of all.
 */
function fixed(look: Look): string {
  const { type, line } = look;
  const { words, formula } = roomOf(look);
  const letters = ({ size, weight }: Look['type']['label'], height: number) =>
    `font-size: ${px(size)}; font-weight: ${String(weight)}; line-height: ${String(height)}; letter-spacing: normal;`;
  const lying = ({ left, right, bottom }: Sides) =>
    `inset: auto ${px(FRAME.width - right)} ${px(FRAME.height - bottom)} ${px(left)};`;
  const rules = `.clip, .clip > * { z-index: auto; isolation: isolate; }
.clip > .words, .clip > .tag, .clip > .formula { position: absolute; z-index: 1; ${letters(type.label, 1.15)} }
.clip > .headline { ${letters(type.headline, 1.05)} }
.clip > .words { display: grid; ${lying(words)} width: auto; min-width: 0; max-width: none; height: auto; min-height: ${px(words.bottom - words.top)}; max-height: none; margin: 0; padding: 10px ${px(BOARD_PADDING)}; align-content: center; text-align: center; translate: none; rotate: none; scale: none; }
.clip > .tag { display: var(--shown, none); inset: 0 auto auto 0; width: var(--wide, max-content); min-width: 0; max-width: none; height: auto; min-height: 0; max-height: none; margin: 0; padding: 6px 26px; text-align: center; white-space: normal; transform: none; translate: var(--x, 0) var(--y, 0); rotate: none; scale: none; }
.clip > .tag::before { content: ""; position: absolute; left: 50%; top: 50%; width: var(--long, 0); height: ${px(line.background)}; margin-top: ${px(-line.background / 2)}; background: var(--ink); transform-origin: 0 50%; transform: rotate(var(--turn, 0)) translateX(var(--from, 0)); }
.clip > .formula { ${letters(type.formula, 1.15)} ${lying(formula)} width: fit-content; min-height: ${px(formula.bottom - formula.top)}; margin: 0 auto; padding: 10px ${px(BOARD_PADDING)}; align-content: center; text-align: center; }
.clip > .words *, .clip > .tag * { position: static; width: auto; height: auto; margin: 0; padding: 0; font: inherit; }
.clip > .words .strong { color: var(--strong); }
.clip > .tag * { display: inline; }`;
  return `@layer fixed {\n${rules.replace(/;/g, ' !important;')}\n}`;
}

/** In a style attribute it would win even over the rules that no scene can change. */
const IMPORTANT = /(?<=\sstyle=(?:"[^"]*|'[^']*))!\s*important/gi;

/**
 * Gives each thing the point it grows or turns around before any call moves it. When a later call
 * brings that point, GSAP leaves an svg thing where it then stands, and one that was shrunk to
 * nothing grows back beside its place. (GSAP's `smoothOrigin: false` moves things that have a
 * `transform` attribute.)
 */
function origins(js: string): string {
  const first = new Map<string, string>();
  for (const { targets, vars } of readTweens(js).tweens.toSorted((a, b) => a.at - b.at)) {
    for (const { svgOrigin, transformOrigin } of vars) {
      // GSAP fails on any other value, and here it would take the whole page with it.
      if (typeof (svgOrigin ?? transformOrigin) !== 'string') continue;
      const origin = JSON.stringify(svgOrigin ? { svgOrigin } : { transformOrigin });
      for (const target of targets) if (!first.has(target)) first.set(target, origin);
    }
  }
  // Of an id and a class of the same thing the first one counts, so it comes last.
  return [...first]
    .reverse()
    .map(([target, origin]) => `gsap.set(${JSON.stringify(target)}, ${origin});\n`)
    .join('');
}

/** The page runs its timeline through to see where things go, and an overwritten call stays gone. */
const unspoilt = (js: string) =>
  js.trim().replace(/\boverwrite\b(["']?\s*:\s*)(?:true|"auto"|'auto')/g, 'overwrite$1false');

/**
 * A scene is seen before its picture has landed: what its writer sets as it lands holds till then. No
 * step of the script is among it: their calls are never a `tl.set` (moves.ts).
 */
function early(js: string, start: number, lands = 0): string {
  if (lands === 0) return '';
  return readTweens(js)
    .tweens.filter(
      ({ call, at }) => call.startsWith('tl.set') && Math.abs(at - start - lands) < 0.02,
    )
    .map(
      ({ targets, vars }) =>
        `tl.set(${JSON.stringify(targets)}, ${JSON.stringify(vars[0])}, ${show(start)});\n`,
    )
    .join('');
}

/** A scene as the page has it: what is known of it, what the page brings, what its writer wrote. */
interface Part {
  scene: Shot;
  own: Brought;
  code: Pick<SceneCode, 'html' | 'css' | 'js'>;
  /** Behind this scene alone, and moved with it. Without one it stands before the reel's backdrop. */
  place?: string | undefined;
  change?: Change | undefined;
  /** All of it but the words, the names and the formula is in a layer that the camera moves. */
  near?: boolean;
}
type Shot = Pick<ScriptScene, 'id' | 'start' | 'duration' | 'formula'>;

/** The whole page. Words, names and formula lie in the look's room and nowhere else. */
export function pageOf(title: string, look: Look, backdrop: string, parts: Part[]): string {
  const shots = parts.map(({ scene }) => scene);
  const seconds = Math.max(...shots.map(({ start, duration }) => start + duration));
  const size = `data-width="${String(FRAME.width)}" data-height="${String(FRAME.height)}"`;
  const timed = shots.map(({ id, start, duration }) => ({ id, start, duration }));
  const frame = { ...FRAME, ...roomOf(look).names, fps: FPS };
  const changes = parts.flatMap(({ change }) => change?.calls ?? []);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${plain(title)}</title>
<style>
${style(look)}
${parts
  // What the page itself brings is out of reach of a scene's rules.
  .map(
    ({ scene, code }) =>
      `@scope (#${scene.id}) to (.stage, .words, .tag, .formula) {\n${code.css.trim()}\n}`,
  )
  .join('\n')}
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${show(seconds)}" ${size}>
<div id="backdrop" data-layout-ignore><svg viewBox="${VIEW_BOX}">${ARROW_HEAD}${backdrop}</svg></div>
${parts
  .map(({ scene, code, own, place, near, change }, i) => {
    const { from = 0 } = change ?? {};
    const until = scene.duration + (parts[i + 1]?.change?.until ?? 0);
    const seen = `data-start="${show(scene.start + from)}" data-duration="${show(until - from)}"`;
    const behind =
      place === undefined
        ? ''
        : // No id of a scene's own starts like this one, so its writer cannot reach it.
          `<div class="frame" id="place-${scene.id}" ${seen} data-layout-ignore style="overflow: hidden"><svg class="frame" viewBox="${VIEW_BOX}">${place}</svg></div>\n`;
    const layers = own.stage.map(({ svg, isFree }, k, { length }) => {
      const drawn = `<div class="stage"><svg class="frame" viewBox="${VIEW_BOX}">
${svg}
</svg></div>`;
      const html = k === length - 1 ? code.html.trim().replace(IMPORTANT, '') : '';
      const picture = [drawn, html].filter(Boolean).join('\n');
      const all = near
        ? `<div class="frame" id="${cameraOf(scene.id, k)}" data-layout-allow-overflow>\n${picture}\n</div>`
        : picture;
      const free = isFree
        ? ` data-free="${scene.id}" style="overflow: visible"`
        : ' style="overflow: clip"';
      return length > 1 ? `<div class="frame"${free}>\n${all}\n</div>` : all;
    });
    // Beside another scene, what sticks out of one would lie on the other; what is carried has to.
    const isCut = place !== undefined && layers.length === 1;
    const cut = isCut ? ' style="overflow: clip"' : '';
    return `${behind}<section class="clip" id="${scene.id}" ${seen} data-track-index="0"${cut}>
${[...layers, own.words].filter(Boolean).join('\n')}${own.names}${scene.formula ? `\n<p class="formula">${plain(scene.formula)}</p>` : ''}
</section>`;
  })
  .join('\n')}
</div>
<script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>
<script>
${String(placesFor)}
${String(placeNames)}
${String(followPoints)}
const follows = ${JSON.stringify(parts.flatMap(({ own }) => own.follow ?? []))};
</script>
<script>
window.__timelines = window.__timelines || {};
const tl = gsap.timeline({ paused: true });
${parts.map(({ scene, code, own, change }) => `// ${scene.id}\n${own.calls}\n${origins(code.js)}${early(code.js, scene.start, change?.lands)}${unspoilt(code.js)}`).join('\n')}
// It is as long as the reel, also when nothing moves: who waits for it waits for a length.
tl.set({}, {}, ${show(seconds)});
const formed = followPoints(tl, follows, ${String(FPS)});
// The names are measured in their own type, which loads once something is laid out in it.
document.body.getBoundingClientRect();
document.fonts.ready.then(() => {
  try {
    // Only a browser knows how wide a text is.
    window.__places = placeNames(tl, ${JSON.stringify(timed)}, ${JSON.stringify(frame)}, formed, window.__places);
  } finally {
${
  // Last, so that the names were placed with every scene where it stands.
  changes.map((one) => `    ${one}\n`).join('')
}    window.__timelines["main"] = tl;
  }
});
</script>
</body>
</html>
`;
}

/** Joins the stage and the run's saved scenes into index.html and returns it. */
export function joinPage(dir: string, script: Script, look: Look, stage: Stage): string {
  const codes = new Map(
    script.scenes.map(({ id }) => {
      const file = path.join(dir, 'scenes', `${id}.json`);
      return [id, sceneCode.parse(JSON.parse(readFileSync(file, 'utf8')))];
    }),
  );
  const parts = broughtBy(script, look, stage, codes).map(({ acted, ...own }, i, all): Part => {
    const { id } = own.scene;
    const saved = codes.get(id);
    if (!saved) throw new Error(`nobody has written the scene "${id}"`);
    const { js, sets, calls } = acted(saved.js);
    const lit = litIn(own.scene, look);
    const brought = [own.own.calls, lit.calls, origins(calls).trim(), sets, calls]
      .filter(Boolean)
      .join('\n');
    const [code, one] = [
      { ...saved, js },
      { ...own, own: { ...own.own, calls: brought } },
    ];
    if (!one.scene.in && !one.near && !one.change && !all[i + 1]?.change) return { ...one, code };
    const place = placeOf(stage, one.scene);
    return { ...one, code, place: renamed(place.svg, place.id, `place-${id}`) + lit.svg };
  });
  const page = pageOf(script.title, look, stage.backdrop, parts);
  writeFileSync(path.join(dir, 'index.html'), page);
  return page;
}
