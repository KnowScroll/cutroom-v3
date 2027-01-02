// What stays on screen: every object and the place behind them is drawn by calls of its own. One
// says what it is to look like, several draw it at the same time, code refuses what cannot be used,
// one look at all of them takes the better one of each, and what is wrong with it goes back once.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { askJson, gaveUp } from './ask.ts';
import { boxesOf, originalsOf } from './follow.ts';
import { FRAME, show } from './frame.ts';
import { inForm, type File } from './form.ts';
import { guide } from './guide.ts';
import type { PickEntry, Run } from './job.ts';
import type { ContentBlock, Message, Model, ModelRequest } from './model.ts';
import {
  ID,
  colours,
  inMood,
  renamed,
  type Drawing,
  type Look,
  type Mood,
  type Stage,
  type View,
} from './page.ts';
import { keptInside, sorted, suffix } from './moods.ts';
import { coloursOf, inNames, inOwnColours, strokesOf } from './paint.ts';
import { attribute, boundsOf, type Bounds } from './outline.ts';
import { drawnNumber, isNumber } from './count.ts';
import {
  boundsIn,
  chain,
  drawingFindings,
  listed,
  looseJoints,
  outlined,
  seenLines,
  withoutGround,
  withoutStray,
  withoutUnseen,
} from './picture.ts';
import { readMarkup, TYPED, valuesOf } from './refusals.ts';
import { explained, letterOf, values } from './scene.ts';
import type { Place, Script } from './script.ts';
import { pictureTries } from './sketch.ts';
import { boxOf, rangeOf, sizeOf, statesOf, type SceneStates } from './states.ts';

/** The place behind every scene that is in none of `places`; no thing of a script has that name. */
export const BACKDROP = 'backdrop';

/** What is drawn by one hand: a file, with the box it fills. */
export interface Subject {
  id: string;
  /** What the script says of it. */
  look: string;
  /** Of its viewBox, whose numbers are px at its largest. */
  size: Place;
  /** What none of its parts may be called: the page has that id, or one that begins with it. */
  taken: string[];
  /** It lies behind a scene and covers the frame. */
  isPlace?: boolean;
  /** Where the ground of such a place begins, from the top down. */
  ground?: number | undefined;
  /** One of a cast: how large it is says the kind it is of, and how wide its look. */
  isFigure?: boolean;
  /** The page writes it: no model draws it. */
  isNumber?: boolean;
  /** What is different in each of its moods, by their names: one file has them all. */
  moods?: Record<string, string> | undefined;
}

/** The places and the objects of a script. All else is made of points, and the page draws that. */
export function subjectsOf(script: Script, { drawing }: Look): Subject[] {
  const boxes = boxesOf(script, statesOf(script));
  const behind = script.places ?? [];
  const isInEach = behind.length > 0 && script.scenes.every((scene) => scene.in);
  const each: typeof behind = isInEach ? behind : [{ id: BACKDROP, look: script.place }, ...behind];
  const places = each.map(({ id, look, ground }) => ({
    ...{ id, look, size: [FRAME.width, FRAME.height] as Place, isPlace: true },
    ground: typeof ground === 'number' ? Math.round(ground) : undefined,
  }));
  const objects = script.things.flatMap((thing): Omit<Subject, 'taken'>[] => {
    const { id, look } = thing;
    const box = boxes.get(id);
    if (!box) return [];
    const size = box.size.map((one) => Math.max(1, Math.round(one))) as Place;
    const all = thing.kind === 'object' ? Object.entries(thing.moods ?? {}) : [];
    const moods = all.length > 0 ? Object.fromEntries(all.slice(0, drawing.moods)) : undefined;
    const isFigure = thing.kind === 'object' && thing.figure !== undefined;
    return [{ id, look, size, moods, isFigure, isNumber: isNumber(thing) }];
  });
  const all = [...places, ...objects];
  const originals = originalsOf(script);
  const names = [...script.things.map(({ id }) => id), ...originals.keys()];
  return all.map((one) => {
    if (one.isPlace) return { ...one, taken: [] };
    // The page has its parts under the name of each that shows it: "pot-lid" is one of a "pot" too.
    const shows = names.filter((name) => {
      const other = all.find(({ id }) => id === (originals.get(name) ?? name));
      return other && drawnFor(other, all) === drawnFor(one, all);
    });
    const taken = [one.id, ...shows].flatMap((name) =>
      names
        .filter((other) => other.startsWith(`${name}-`))
        .map((other) => one.id + other.slice(name.length)),
    );
    return { ...one, taken: [...new Set(taken)] };
  });
}

type Seen = Pick<Subject, 'look' | 'size' | 'moods' | 'ground'>;
const looksLike = (a: Seen, b: Seen) =>
  a.look === b.look &&
  a.ground === b.ground &&
  String(a.size) === String(b.size) &&
  JSON.stringify(a.moods) === JSON.stringify(b.moods);
/** The first of those that look the same, in all moods, and are as large: they share one drawing. */
export const drawnFor = <T extends Seen>(subject: T, all: T[]): T =>
  all.find((one) => looksLike(one, subject)) ?? subject;

/** A drawing under the name of another thing. */
export function named({ id, svg, joints = {}, moods, ...rest }: Drawing, to: string): Drawing {
  const own = (part: string) => part.replace(id, to);
  const ownIn = <T>(parts: Record<string, T>) =>
    Object.fromEntries(Object.entries(parts).map(([part, is]) => [own(part), is]));
  const inMoods = Object.entries(moods ?? {}).map(([mood, is]): [string, Mood] => [
    mood,
    { lacks: is.lacks, turns: ownIn(is.turns) },
  ]);
  return {
    ...rest,
    ...{ id: to, svg: renamed(svg, id, to), joints: ownIn(joints) },
    moods: moods && Object.fromEntries(inMoods),
  };
}

/** The numbers of a file; (0, 0) is its top left. */
const viewBox = ({ size }: Subject) => `0 0 ${size.map((one) => show(one)).join(' ')}`;

/**
 * Of what one sees of a thing: with more outline than this its colours are gone. In the saved runs the
 * drawings that are right have up to 0.53, and those that became dark blocks 0.67 and more.
 */
const MOST_OUTLINE = 0.6;
/** A mood and how far a part is turned in it. */
const TURN = /([a-z][\w-]*)[\s:]+([-+]?\d+(?:\.\d+)?)(?:deg|°)?/gi;
const SHAPES = /^(?:g|path|circle|ellipse|rect|line|polygon|polyline)$/;
/** Of the svg's own tag: what says how the shapes in it are painted. */
const PAINTS = /^(?:fill|stroke|opacity|color)(?:-[a-z]+)*$/;

/** Every line of a drawing is 100 long, so a scene can draw it with one dash of 100. */
const measured = (svg: string) =>
  svg.replace(
    /<(?:path|line|polyline|polygon|circle|ellipse|rect)\b(?![^>]*(?:pathLength|dasharray))/g,
    '$& pathLength="100"',
  );

/** An answer that holds a drawing, or why it cannot be used. */
interface Attempt {
  drawing?: Drawing;
  /** What is wrong with it: why it is refused, or, of one that can be used, what could be better. */
  faults: string[];
  /** Why it was refused before code put its form right, for the log. */
  mended?: string[];
  /** The answer, when it is refused. */
  text?: string;
}

/** The svg of this name in an answer; one that has no name is the one that was asked for. */
function fileIn(text: string, id: string): File | undefined {
  const files = [
    ...text.matchAll(/(?:file:\s*([\w-]+)\.svg\s*-->\s*)?(<svg\b[^>]*>)([\s\S]*?)<\/svg>/g),
  ];
  const own = files.find(([, name]) => name === id) ?? (files.length === 1 ? files[0] : undefined);
  const [, , tag, inside] = own ?? [];
  if (tag === undefined || inside === undefined) return undefined;
  const bare = inside.replace(/<!--[\s\S]*?-->|<(title|desc)\b[\s\S]*?<\/\1>/g, '');
  // An element that says nothing and holds nothing draws nothing, whatever its name.
  return { tag, inside: bare.replace(/<(\w+)\s*(?:\/>|>\s*<\/\1\s*>)/g, '').trim() };
}

/**
 * The part of a drawing that is laid into its box: all that is drawn, with the box's proportions, as
 * large as it goes. What is empty beside it is shared out as it was drawn, so what stands on the
 * bottom edge goes on standing there.
 */
function viewOf([left, top, width, height]: View, [wide, high]: Place) {
  const enlarged = Math.min(wide / width, high / height);
  const [across, down] = [wide / enlarged, high / enlarged];
  const from = (start: number, length: number, all: number, size: number) => {
    const [before, after] = [Math.max(0, start), Math.max(0, all - start - length)];
    return start - (size - length) * (before + after > 0 ? before / (before + after) : 0.5);
  };
  const view: View = [from(left, width, wide, across), from(top, height, high, down), across, down];
  const empty = (Math.max(across - width, down - height) * enlarged) / 2;
  return { view, enlarged, empty };
}

/**
 * Reads the drawing in an answer and says what is wrong with it. One that is refused for its form is
 * read once more with that put right by code; as the `last` resort without all that is refused. No
 * answer can end the run.
 */
export function readDrawing(text: string, subject: Subject, look: Look, isLast = false): Attempt {
  const { id } = subject;
  try {
    const file = fileIn(inNames(text, look), id);
    if (!file) return { faults: [`${id}: the answer has no <svg> for ${id}.svg`] };
    const asItIs = read(file, subject, look);
    if (asItIs.drawing) return asItIs;
    const inOrder = read(inForm(file, subject, look, isLast), subject, look, isLast);
    if (!inOrder.drawing) return asItIs;
    return { ...inOrder, mended: asItIs.faults };
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    return { faults: [`${id}: it cannot be read: ${why}`] };
  }
}

const extentOf = (shapes: ReturnType<typeof boundsIn>) =>
  boundsOf(
    shapes.map(({ bounds: [left, top, right, bottom] = [0, 0, 0, 0] }): Place[] => [
      [left, top],
      [right, bottom],
    ]),
  );

function read(file: File, subject: Subject, look: Look, isLast = false): Attempt {
  const may = look.drawing;
  const { id, size, taken, isPlace } = subject;
  const asked = Object.keys(subject.moods ?? {});
  const longer = Math.max(...size);
  const isFar = ([left, top, right, bottom]: Bounds = [0, 0, 0, 0]) =>
    Math.max(-left, -top, right - size[0], bottom - size[1]) > may.far * longer;
  const placed = isLast ? withoutStray(file.inside, (box) => !box || isFar(box)) : file.inside;
  const drawnIn = isPlace ? placed : withoutGround(placed, size);
  const groups = file.only
    ? { svg: drawnIn, lacks: new Map<string, string[]>(), faults: file.only }
    : asked.length > 1
      ? sorted(drawnIn, subject)
      : undefined;
  if (groups && groups.svg === undefined) return { faults: [...groups.faults] };
  const joints: Record<string, Place> = {};
  const turned: { part: string; mood: string; by: number }[] = [];
  const unread: string[] = [];
  const unjointed = (groups?.svg ?? drawnIn).replace(/<\w+\b[^<>]*>/g, (tag) => {
    const [, x, y] = /\sdata-joint\s*=\s*["']\s*(-?[\d.]+)[\s,]+(-?[\d.]+)\s*["']/.exec(tag) ?? [];
    const part = ID.exec(tag)?.[1] ?? '';
    if (x && y && part) joints[part] = [Number(x), Number(y)];
    const said = /\sdata-turn\s*=\s*["']([^"']*)["']/.exec(tag)?.[1];
    const rest = said?.replace(TURN, (_, to: string, by: string) => {
      const mood = asked.find((one) => one.toLowerCase() === to.toLowerCase());
      if (mood !== undefined && mood !== asked[0]) turned.push({ part, mood, by: Number(by) });
      return mood === undefined ? to : '';
    });
    if (rest !== undefined && (rest === said || /[^\s,;]/.test(rest))) unread.push(said ?? '');
    return tag.replace(/\sdata-(?:joint|turn)\s*=\s*(?:"[^"]*"|'[^']*')/g, '');
  });
  const paints = [...file.tag.matchAll(/\s([\w-]+)\s*=\s*("[^"]*"|'[^']*')/g)]
    .filter(([, name = '']) => PAINTS.test(name))
    .map(([all]) => all);
  const bare = paints.length > 0 ? `<g${paints.join('')}>${unjointed}</g>` : unjointed;
  const svg = measured(bare);

  // Judged whole, as it is written. The page alone uses these two, so no rule for markup knows them.
  const { tags, findings } = readMarkup(`<svg>${svg}</svg>`);
  // Whoever draws types colours by their numbers: only what can be seen through is still refused.
  const refused = findings
    .filter((one) => !/^data-(?:mood|lent)="/.test(one))
    .map((one) => one.replace(TYPED, 'write a solid colour, as one of the numbers you were given'));
  // The page finds its own attributes by their text: in a value one would open the tag.
  if (tags.some(({ attributes }) => attributes.some(([, value]) => value.includes('=')))) {
    refused.push('no value of an attribute may have a = in it');
  }
  const odd = new Set(tags.slice(1).flatMap(({ name }) => (SHAPES.test(name) ? [] : [name])));
  if (odd.size > 0) refused.push(`<${[...odd].join('>, <')}> is not one of the plain shapes`);
  const ids = valuesOf(tags, 'id');
  for (const [i, one] of ids.entries()) {
    if (!one.startsWith(`${id}-`) || !/^[\w-]+$/.test(one)) {
      refused.push(`the id "${one}" does not start with "${id}-"`);
    } else if (ids.indexOf(one) < i) refused.push(`two parts have the id "${one}"`);
    else if (taken.some((other) => one === other || one.startsWith(`${other}-`))) {
      refused.push(`the id "${one}" is taken by another thing: give this part another name`);
    }
  }
  if (svg.includes('url(')) refused.push('url(...) leads to nothing: write a colour as its number');
  if (/(?:display|visibility)\s*:/.test(svg))
    refused.push('it hides a part of itself: only the page does');

  const shapes = boundsIn(bare);
  const unmeasured = shapes.flatMap(({ name, bounds }) => (bounds ? [] : [name]));
  if (unmeasured.length > 0) {
    refused.push(
      `${listed(unmeasured)} cannot be measured: a path begins with M and has only M L H V C Q A Z, a transform is rotate(degrees x y) or translate(x y), and every number is plain, without a unit or a %`,
    );
  }
  const far = shapes.flatMap(({ name, bounds }) => (isFar(bounds) ? [name] : []));
  if (far.length > 0) {
    refused.push(
      `${listed(far)} reaches far outside the viewBox, ${viewBox(subject)}: is there a space missing between two numbers?`,
    );
  }
  // Not before what is refused above is known: its tags could not be told from each other.
  const clean = isPlace && refused.length === 0 ? withoutUnseen(bare) : bare;
  const extent = extentOf(clean === bare ? shapes : boundsIn(clean));
  if (!extent) refused.push('nothing is drawn in it');
  if (refused.length > 0 || !extent) {
    return { faults: [...new Set(refused)].map((one) => `${id}: ${one}`) };
  }

  const [left, top, right, bottom] = extent;
  const over = `x ${show(left, 0)} to ${show(right, 0)}, y ${show(top, 0)} to ${show(bottom, 0)}`;
  const seen = (stage: Partial<Stage>) => drawingFindings({ backdrop: '', things: [], ...stage });
  if (isPlace) {
    const isWhole = left <= 1 && top <= 1 && right >= size[0] - 1 && bottom >= size[1] - 1;
    const gap = `${id}: it covers only ${over}: it has to reach every edge of its viewBox`;
    return {
      drawing: { id, svg: measured(clean) },
      faults: [...(isWhole ? [] : [gap]), ...seen({ backdrop: clean })],
    };
  }
  const { view, enlarged, empty } = viewOf([left, top, right - left, bottom - top], size);
  const filled = `${id}: it is drawn over ${over}, and its viewBox is ${viewBox(subject)}: fill that from edge to edge and no more`;
  const isFilled = enlarged <= may.enlarge && enlarged >= 1 / may.enlarge;
  const canTurn = ({ part }: { part: string }) => {
    const tag = tags.find((one) => attribute(one, 'id') === part);
    const isFree = tag && chain(tag).every((one) => attribute(one, 'transform') === undefined);
    return joints[part] && tag?.name === 'g' && isFree;
  };
  const stiff = turned.filter((one) => !canTurn(one)).map(({ part }) => part);
  const faults = [...(groups?.faults ?? [])];
  if (stiff.length > 0) {
    faults.push(
      `${id}: ${listed(stiff)} cannot turn: that takes a <g> with an id, a data-joint and no transform on it or around it`,
    );
  }
  if (unread.length > 0) {
    faults.push(
      `${id}: data-turn="${unread.join('", "')}" cannot be read: it is the name of a mood and its degrees, as in data-turn="${asked.at(-1) ?? ''} 20"`,
    );
  }
  const moods = asked.map((mood, i): [string, Mood] => {
    const turns = turned.filter((one) => one.mood === mood && canTurn(one));
    const lacks = groups?.lacks.get(mood) ?? [];
    const isOwn = svg.match(/ data-mood="[^"]*/g)?.some((one) => one.split(/["\s]/).includes(mood));
    if (i > 0 && !isOwn && turns.length === 0) {
      faults.push(
        `${id}: nothing in it is different in the mood "${mood}", ${subject.moods?.[mood] ?? ''}: what differs stands in <g data-mood="${mood}">`,
      );
      return [mood, { lacks: [id], turns: {} }];
    }
    if (lacks.length > 0) {
      faults.push(`${id}: the mood "${mood}" has no ${listed(lacks)}, and another one has`);
    }
    return [mood, { lacks, turns: Object.fromEntries(turns.map(({ part, by }) => [part, by])) }];
  });
  // Eyes and a mouth turn around nothing: they open and close around their own middle.
  const [linesOf, near] = [seenLines(svg), may.joint * longer];
  for (const [part, [x, y]] of Object.entries(joints)) {
    const box = /-(?:eyes|mouth)(?:-|$)/.test(part) ? boundsOf(linesOf(part)) : undefined;
    if (box && Math.max(box[0] - x, box[1] - y, x - box[2], y - box[3]) > near) {
      joints[part] = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
    }
  }
  const scale = Math.min(size[0] / view[2], size[1] / view[3]);
  const spans = [`${id}-eyes`, ...asked.map((mood) => `${id}-eyes-${mood}`)].flatMap((part) => {
    const lines = linesOf(part);
    const [left, , right] = boundsOf(lines) ?? [0, 0, 0];
    const middle = (left + right) / 2;
    // What lies over the middle is an eye of its own, as a face from the side has it: narrower.
    const areTwo = lines.every(
      (one) => one.every(([x]) => x < middle) || one.every(([x]) => x > middle),
    );
    return lines.length > 0 && areTwo ? [(right - left) * scale] : [];
  });
  const span = Math.min(...spans);
  const tiny = `${id}: its eyes are ${show(span, 0)} px wide in the reel, both together, and under ${show(may.eyes)} px nobody sees them on a phone: make the face larger, and the eyes in it`;
  const drawn: Drawing = { id, svg, view, joints };
  if (groups) drawn.moods = Object.fromEntries(moods);
  const drawing = inMood(drawn, asked[0]);
  const inEach = asked.length > 1 ? asked.map((mood) => inMood(drawing, mood)) : [drawing];
  const dark = Math.max(...inEach.map((one) => outlined(one.svg)));
  const hidden =
    dark > MOST_OUTLINE
      ? [
          `${id}: its outline, var(--ink), covers ${show(100 * dark, 0)}% of it, so its colours are not seen: take it off what is light itself or hardly wider than the outline, and make what keeps one larger`,
        ]
      : [];
  if (!isFilled && !isLast) return { faults: [filled, ...hidden] };
  const loose = inEach.flatMap((one) => looseJoints(one, may.joint * longer));
  // Nobody says of a thing in a diagram that it is a person, but the rules give only those a head.
  const isFigure = subject.isFigure || ids.includes(`${id}-head`);
  return {
    drawing,
    faults: [
      ...(!isFilled || (empty > may.gap * longer && !isFigure) ? [filled] : []),
      ...(span < may.eyes ? [tiny] : []),
      ...hidden,
      ...faults,
      ...keptInside(drawing, subject, look).faults,
      ...new Set(loose),
      ...seen({ things: [{ id, svg: bare }] }),
    ],
  };
}

/** A drawing as a file again, for the hand that made it. */
function fileOf(subject: Subject, { svg, joints = {}, moods = {} }: Drawing): string {
  const turnsOf = (id: string) =>
    Object.entries(moods).flatMap(([mood, { turns }]) => {
      return turns[id] === undefined ? [] : [`${mood} ${show(turns[id])}`];
    });
  const ends = suffix(Object.keys(moods));
  const jointed = svg
    .replaceAll(' pathLength="100"', '')
    .replace(/( data-mood="[^"]*")(?: data-lent="[^"]*")?(?: opacity="0")?/g, '$1')
    .replace(/\sid="([^"]*)"/g, (_, id: string) => {
      const turns = turnsOf(id).join(', ');
      const joint = joints[id] ? ` data-joint="${joints[id].join(' ')}"` : '';
      return ` id="${id.replace(ends, '')}"${joint}${turns && ` data-turn="${turns}"`}`;
    });
  return `<!-- file: ${subject.id}.svg -->\n<svg viewBox="${viewBox(subject)}">\n${jointed}\n</svg>`;
}

/** What whoever draws has to know beside the description: names, moods, and the rules of a place. */
function partsTold({ id, taken, moods = {}, isPlace, ground }: Subject): string {
  if (isPlace) {
    const from = `Its ground begins at y ${show(ground ?? 0, 0)}, over the whole width, and reaches to the bottom edge: level, seen a little from above, nothing standing on it.`;
    return [guide('draw-place', {}).trim(), ...(ground === undefined ? [] : [from])].join(' ');
  }
  const [first, second] = Object.keys(moods);
  const names =
    taken.length > 0
      ? `Ids that are taken, so none of yours is one of them or begins with one: ${taken.join(', ')}.`
      : '';
  if (!first || !second) return names;
  const all = Object.entries(moods).map(([mood, is]) => `"${mood}" (${is})`);
  const told = { name: id, first, second, moods: all.join(', ') };
  return [names, guide('draw-moods', told).trim()].filter(Boolean).join('\n\n');
}

/** "light teal" for "--other-light", as a person says it. */
const inWords = (name: string, { called }: Look) =>
  name.replace(/^--(\w+)(?:-(light|dark))?$/, (_, base: string, tone?: string) =>
    [tone, called[base] ?? base].filter(Boolean).join(' '),
  );
/** What the guides of the drawings are told of the look: its colours by plain words and numbers. */
const lookTold = (look: Look) => ({
  ...values(look),
  ...{ outline: look.line.outline, ink: look.palette.ink },
  colours: colours(look)
    .palette.map(([name, is]) => `${inWords(name, look)} ${is}`)
    .join(', '),
  grounds: Object.entries(look.grounds)
    .map(([name, all]) => `${name} ${all.join(' ')}`)
    .join(', '),
});

/** What each of these calls needs. */
interface Hand {
  model: Model;
  run: Run;
  look: Look;
}

/** One call for one drawing. One that failed for good is an answer that cannot be used. */
async function drawnBy(
  { model, run, look }: Hand,
  subject: Subject,
  step: ModelRequest['step'],
  { system, asked }: { system: string; asked: string },
): Promise<Attempt> {
  const messages: Message[] = [{ role: 'user', content: asked }];
  let text: string;
  try {
    ({ text } = await model({ step, system, messages }));
  } catch (e) {
    if (!gaveUp(e)) throw e;
    return { faults: [`${subject.id}: ${e.message}`] };
  }
  const made = readDrawing(text, subject, look);
  const { faults, mended = [] } = made;
  run.addCheck(
    { step, seconds: 0, ok: faults.length === 0, findings: faults },
    made.drawing && mended.length === 0 ? undefined : text,
  );
  if (mended.length > 0) run.addNote(`code put ${step.slice(5)} right:\n${mended.join('\n')}`);
  if (made.drawing)
    keep(
      run,
      `${step.replace(/^draw /, '').replaceAll(' ', '-')}.svg`,
      fileOf(subject, made.drawing),
    );
  return made.drawing ? made : { ...made, text };
}

/** What a run was told and drew on the way to its stage, for a person to read. */
function keep(run: Run, name: string, data: string | Buffer): void {
  mkdirSync(path.join(run.dir, 'drawings'), { recursive: true });
  writeFileSync(path.join(run.dir, 'drawings', name), data);
}

/** Has a drawing that is nearly right changed where the notes say, and nowhere else. */
export async function mend(
  hand: Hand,
  subject: Subject,
  drawing: Drawing,
  notes: string[],
): Promise<Attempt> {
  const file = fileOf(subject, drawing);
  const names = Object.values(colours(hand.look))
    .flat()
    .flatMap(([name, is]) => (file.includes(`var(${name})`) ? [`${name} ${is}`] : []));
  const made = await drawnBy(hand, subject, `draw ${subject.id} mended`, {
    system: guide('draw-fix', { ...lookTold(hand.look), names: names.join(', ') }),
    asked: [notes.map((one, i) => `${String(i + 1)}. ${one}`).join('\n'), partsTold(subject), file]
      .filter(Boolean)
      .join('\n\n'),
  });
  if (!made.drawing) return made;
  const { svg, back } = inOwnColours(drawing.svg, made.drawing.svg, notes, hand.look);
  if (back.size > 0) {
    const all = [...back].map(([is, was]) => `${was} for ${is}`).join(', ');
    hand.run.addNote(`${subject.id} was mended in colours that no note asked for: again ${all}`);
  }
  return { ...made, drawing: { ...made.drawing, svg } };
}

/** What becomes of a thing, scene by scene: from that is known which of its parts have to move. */
function doneWith(id: string, script: Script, states: SceneStates[]): string {
  const lines = states.flatMap(({ scene, moments }) => {
    const seen = moments.filter(({ state }) => state.seen.has(id));
    if (seen.length === 0) return [];
    const steps = scene.steps.filter((step) => 'what' in step && [step.what].flat().includes(id));
    const [first] = seen;
    const at = first ? ` It stands at ${rangeOf(boxOf(first.state, [id]))} of the frame.` : '';
    const does = scene.happens ?? steps.map(({ reads }) => reads).join('; ');
    return [`${scene.id}, "${scene.text}".${at} ${does}`.trim()];
  });
  return lines.length > 0 ? lines.join('\n') : 'no scene shows it';
}

/**
 * What one of a cast is told beside its look. The tones of skin and hair go round by turns, so that
 * none belongs to a good or a bad role; where they begin goes by the title.
 */
function figureTold(
  { title, things, scenes }: Script,
  { id, look: says, size }: Subject,
  look: Look,
) {
  const cast = things.filter((one) => one.kind === 'object' && one.figure);
  const own = cast.find((one) => one.id === id);
  if (own?.kind !== 'object' || !own.figure) return '';
  const { skin, hair, old } = look.people;
  const turn = title.length + cast.indexOf(own);
  const oneOf = (all: Look['people']['skin'], at: number) =>
    Object.values(all)[at % Object.keys(all).length]?.join(', its shade ') ?? '';
  const { figures } = look;
  const [wide, high] = size;
  const [, down] = figures.sizes[own.figure].face;
  const [out, low] = figures.hand;
  const at = (part: number) => show(wide * (0.5 + part), 0);
  const holds = scenes.some((scene) =>
    scene.holds?.some(({ by }) => things.some((one) => one.id === by && one.look === says)),
  );
  return [
    `If it is a person, its head is round and about ${show(wide * figures.head, 0)} wide, at the top in the middle, and if nothing above says otherwise, it has skin ${oneOf(skin, turn)}; hair ${oneOf(hair, turn)}, of somebody old ${oneOf(old, 0)}.`,
    ...(down < 1 ? [`Any other face lies above y ${show(high * down, 0)}.`] : []),
    ...(holds
      ? [
          `Where it holds something, which is not drawn, that hand is at x ${at(-out)} or ${at(out)}, y ${show(high * low, 0)}.`,
        ]
      : []),
  ].join(' ');
}

/** What every description is told, and what it is asked for one. */
function questionsFor(script: Script, look: Look): (subject: Subject) => string {
  const states = statesOf(script);
  const main = coloursOf(script, look);
  const { title, place, places, things } = script;
  const list = (ones: { id: string; look: string }[]) =>
    ones.map((one) => `${one.id}: ${one.look}`).join('\n');
  const colourOf = (says: string) => inWords(`--${main.get(says) ?? 'hero'}`, look);
  const inColour = things.map(({ id, look: says }) => `${id}: ${says}; mainly ${colourOf(says)}`);
  const all = [
    `The film: "${title}"`,
    places ? `Where it is:\n${list(places)}` : `Where it is: ${place}`,
    `All who are in it:\n${inColour.join('\n')}`,
  ].join('\n\n');
  /** Where the things stand in a place at the end of its scenes. */
  const boxesIn = (id: string) =>
    states
      .filter(({ scene }) => (scene.in ?? BACKDROP) === id)
      .flatMap(({ moments }) => moments.slice(-1))
      .flatMap(({ state }) => [...state.seen].map((one) => rangeOf(boxOf(state, [one]))));
  return (subject) => {
    const { id, look: says, isPlace, isFigure, ground, moods = {} } = subject;
    const asked = `${all}\n\nDescribe ${id}, viewBox ${viewBox(subject)}: ${says}.`;
    if (!isPlace) {
      const each = Object.entries(moods).map(([mood, is]) => `${mood}: ${is}`);
      return [
        `${asked} Mainly ${colourOf(says)}, unless these words or nature say otherwise.`,
        figureTold(script, subject, look),
        each.length > 0 && `Its moods:\n${each.join('\n')}`,
        // Which of its parts have to move is known from this; of a figure they are always the same.
        !isFigure && `What becomes of it in the film:\n${doneWith(id, script, states)}`,
      ]
        .filter(Boolean)
        .join('\n\n');
    }
    const told = [
      asked,
      `It is ${id === BACKDROP ? 'the place behind every scene' : 'one of the places'}.`,
      `The things stand on it at: ${[...new Set(boxesIn(id))].join('; ')}.`,
      ground &&
        `Its ground reaches from y ${String(ground)} to the bottom edge, over the whole width: level, seen a little from above and with nothing standing on it, so that somebody can stand anywhere.`,
    ];
    return told.filter(Boolean).join(' ');
  };
}

export const picks = z.array(
  z.object({
    ...{ id: z.string(), seen: z.string().min(1), take: z.string() },
    change: z.array(z.string().min(1)).default([]),
    why: z.string().optional(),
  }),
);

const NONE = 'none';

/**
 * One look at what there is of each beside what was asked: all tries, and the first of each in its
 * place; or a drawing and its repair, and nobody says which is which.
 */
export async function choose(options: {
  step: 'pick drawings' | 'pick repairs';
  model: Model;
  run: Run;
  script: Script;
  look: Look;
  /** With what has no choice in it, such as drawings that were there before. */
  stage: Stage;
  shown: { subject: Subject; tries: Attempt[] }[];
  chrome?: string | undefined;
}): Promise<PickEntry[] | undefined> {
  const { step, model, run, script, shown } = options;
  const isRepair = step === 'pick repairs';
  const rows = shown.map(({ subject: { size, moods = { '': '' } }, tries }) => ({
    size,
    drawings: tries.flatMap(({ drawing }, i) =>
      drawing
        ? [
            {
              name: letterOf(i),
              svgs: Object.keys(moods).map((mood) => inMood(drawing, mood).svg),
            },
          ]
        : [],
    ),
  }));
  const { sheets, stills } = await run.timed(
    isRepair ? 'picture the repairs' : 'picture the tries',
    () => pictureTries({ ...options, rows, inPlace: !isRepair }),
  );
  const image = (data: string): ContentBlock => ({
    type: 'image',
    source: { type: 'base64', media_type: 'image/jpeg', data },
  });
  const content = shown.flatMap(
    ({ subject: { id, look: says, moods }, tries }, i): ContentBlock[] => {
      const [names, sheet] = [rows[i]?.drawings.map(({ name }) => name) ?? [], sheets[i]];
      if (sheet === undefined) return [];
      keep(run, `${id}${isRepair ? '-repaired' : ''}.jpg`, Buffer.from(sheet, 'base64'));
      const all = Object.entries(moods ?? {}).map(([mood, is]) => `${mood} (${is})`);
      const each = all.length > 0 ? `\nUnder each letter its moods: ${all.join(', ')}` : '';
      const found = tries.flatMap(({ faults }, i) =>
        isRepair && faults.length > 0
          ? [`\nCode found in ${letterOf(i)}: ${faults.join('; ')}`]
          : [],
      );
      const text = `${id}: ${says}\nFrom the left: ${names.join(', ')}${each}${found.join('')}`;
      return [{ type: 'text', text }, image(sheet)];
    },
  );
  for (const [i, still] of stills.entries()) {
    keep(run, `stage-${String(i + 1)}.jpg`, Buffer.from(still, 'base64'));
    content.push({ type: 'text', text: 'The first of each, in their places:' }, image(still));
  }
  try {
    return await askJson({
      model,
      request: {
        step,
        system: guide(step.replace(' ', '-'), { ...FRAME }),
        messages: [
          { role: 'user', content: [{ type: 'text', text: explained(script) }, ...content] },
        ],
      },
      schema: picks,
      check: (answer) =>
        shown.flatMap(({ subject: { id } }, i) => {
          const own = answer.filter((one) => one.id === id);
          const letters = rows[i]?.drawings.map(({ name }) => name) ?? [];
          const can = isRepair ? letters : [...letters, NONE];
          if (own.length !== 1) return [`"${id}" has to be in the list once`];
          return own.flatMap(({ take, change, why }) => {
            if (!can.includes(take)) return [`${id}: "take" is one of ${can.join(', ')}`];
            if (isRepair && !why) return [`${id}: say in "why" what decided it`];
            const isTold = take !== NONE || change.length > 0;
            return isTold ? [] : [`${id}: say in "change" what is wrong with all of them`];
          });
        }),
      onCheck: run.addCheck,
    });
  } catch (e) {
    if (!gaveUp(e)) throw e;
    const what = isRepair ? 'a drawing and its repair' : 'the drawings';
    run.addNote(`nobody chose between ${what}: ${e.message}`);
    return undefined;
  }
}

/** Of answers that are all refused the one with the fewest faults in which something is drawn. */
const leastWrong = (refused: Attempt[], subject: Subject, look: Look): Attempt | undefined =>
  refused
    .toSorted((a, b) => a.faults.length - b.faults.length)
    .map(({ text = '' }) => readDrawing(text, subject, look, true))
    .find(({ drawing }) => drawing);

/** What stands for something that nobody could draw. */
function plainDrawing({ id, size, isPlace }: Subject, colour: string, look: Look): Drawing {
  const [wide, high] = size;
  const box = `width="${show(wide)}" height="${show(high)}"`;
  if (isPlace) return { id, svg: `<rect ${box} fill="var(--plain-1)"/>` };
  const round = show(Math.min(look.radius, wide / 2, high / 2));
  const svg = `<rect class="ink" ${box} rx="${round}" fill="var(--${colour})"/>`;
  return { id, svg: measured(svg), view: [0, 0, wide, high] };
}

/** The stage of a script with these drawings; what is made of points has its paint from its look. */
function stageWith(script: Script, look: Look, drawings: Map<string, Drawing>): Stage {
  const colours = coloursOf(script, look);
  const penned = new Set(
    script.scenes.flatMap(({ steps }) =>
      steps.flatMap((one) => (one.do === 'draw' ? one.what : [])),
    ),
  );
  const states = statesOf(script);
  const things = script.things.flatMap((thing): Drawing[] => {
    const { id, kind, look: says } = thing;
    const made = drawings.get(id);
    if (made) return [made];
    const first = states
      .flatMap(({ moments }) => moments.map(({ state }) => state))
      .find(({ seen }) => seen.has(id));
    const paint = strokesOf(thing, colours.get(says) ?? 'ink', look, {
      wide: first && kind === 'circle' ? sizeOf(first, id)[0] : 0,
      isPenned: penned.has(id),
    });
    return [{ id, svg: `<path id="${id}-shape" ${paint}/>` }];
  });
  const places = script.places?.flatMap(({ id }) => drawings.get(id) ?? []);
  return { backdrop: drawings.get(BACKDROP)?.svg ?? '', places, things };
}

/** The drawing on a stage for one of the subjects. */
export const drawnOn = ({ backdrop, places = [], things }: Stage, id: string) =>
  id === BACKDROP ? { id, svg: backdrop } : [...places, ...things].find((one) => one.id === id);

const place = z.tuple([z.number(), z.number()]);
const saved = z.object({
  drawings: z.array(
    z.object({
      id: z.string(),
      look: z.string(),
      size: place,
      moods: z.record(z.string(), z.string()).optional(),
      ground: z.number().optional(),
      /** Nobody could draw it: a plain shape stands for it. */
      plain: z.boolean().optional(),
      file: z.string(),
    }),
  ),
});
type Saved = z.infer<typeof saved>;

/** Writes the drawings of a run as drawings.json, each a whole file with what it was asked to be. */
export function saveStage(dir: string, script: Script, look: Look, stage: Stage): void {
  const { plain = [] } = stage;
  const drawings = subjectsOf(script, look).flatMap((subject): Saved['drawings'] => {
    const { id, look: says, size, moods, ground } = subject;
    const own = drawnOn(stage, id);
    const isPlain = plain.includes(id) ? { plain: true } : {};
    const file = own && fileOf(subject, own);
    return file ? [{ id, look: says, size, moods, ground, ...isPlain, file }] : [];
  });
  const all: Saved = { drawings };
  writeFileSync(path.join(dir, 'drawings.json'), `${JSON.stringify(all, null, 2)}\n`);
}

/** Reads a drawings.json that is there already. */
export function readDrawings(file: string): Saved {
  if (!existsSync(file)) throw new Error(`there is no ${file}`);
  return saved.parse(JSON.parse(readFileSync(file, 'utf8')));
}

/**
 * Draws the place and every object of the script. All descriptions are asked for at once, and the
 * tries of a drawing as soon as its own is there. Then come one look at them all and, at once
 * again, what goes back. What `given` has for the same look and size is taken over. The run fails
 * only when there is nothing at all to be seen.
 */
export async function drawStage(options: {
  model: Model;
  run: Run;
  script: Script;
  look: Look;
  given?: Saved | undefined;
  /** For tests only: a script that stands in for Chrome. */
  chrome?: string | undefined;
}): Promise<{ stage: Stage; returned: Map<string, number> }> {
  const { model, run, script, look, given } = options;
  const [count, returns] = [model.tries?.('draw') ?? 1, model.returns?.('draw') ?? 1];
  const subjects = subjectsOf(script, look);
  const colours = coloursOf(script, look);
  /** What there is so far, of those that look the same under the name of the first. */
  const drawings = new Map<string, Drawing>();
  const firsts = subjects.filter((one) => drawnFor(one, subjects) === one);
  for (const subject of firsts) {
    if (subject.isNumber) {
      drawings.set(subject.id, drawnNumber(subject, look));
      continue;
    }
    const same = (given?.drawings ?? []).filter((one) => !one.plain && looksLike(one, subject));
    const before = same.find(({ id }) => id === subject.id) ?? same[0];
    const file = before && renamed(before.file, before.id, subject.id);
    const { drawing } = file ? readDrawing(file, subject, look) : {};
    if (drawing) drawings.set(subject.id, drawing);
  }
  const open = firsts.filter(({ id }) => !drawings.has(id));
  /** With the drawings of those that look like one that is drawn. */
  const forAll = (made: Map<string, Drawing>) =>
    new Map(
      subjects.flatMap((one): [string, Drawing][] => {
        const own = made.get(drawnFor(one, subjects).id);
        return own ? [[one.id, named(own, one.id)]] : [];
      }),
    );
  if (given) {
    run.addNote(`drawings taken over: ${[...forAll(drawings).keys()].join(', ') || 'none'}`);
  }

  const [question, about] = [questionsFor(script, look), lookTold(look)];
  const ofPlace = script.places ? 'place-of-story' : 'place';
  const describe = async (subject: Subject): Promise<string> => {
    const { id, isPlace } = subject;
    const asked = guide(isPlace ? ofPlace : 'thing', about).trim();
    try {
      const { text } = await model({
        step: `describe ${id}`,
        system: guide('describe', { ...about, asked }),
        messages: [{ role: 'user', content: question(subject) }],
      });
      keep(run, `${id}.txt`, text);
      return text.trim();
    } catch (e) {
      if (!gaveUp(e)) throw e;
      run.addNote(
        `${id} was drawn from the script's own words, without a description: ${e.message}`,
      );
      return subject.look;
    }
  };
  const system = guide('draw', about);
  /** The stage of what there is, saved at once: whatever comes later, that is not paid for again. */
  const stageNow = (): Stage => {
    const all = forAll(drawings);
    const plain = subjects.filter(({ id }) => !all.has(id));
    for (const one of plain) {
      all.set(one.id, plainDrawing(one, colours.get(one.look) ?? 'hero', look));
    }
    const stage: Stage = { ...stageWith(script, look, all), plain: plain.map(({ id }) => id) };
    saveStage(run.dir, script, look, stage);
    return stage;
  };
  const drawn = await Promise.all(
    open.map(async (subject) => {
      const told = `${subject.id}.svg, viewBox ${viewBox(subject)}: ${await describe(subject)}`;
      const asked = [told, partsTold(subject)].filter(Boolean).join('\n\n');
      const tries = await Promise.all(
        Array.from({ length: count }, (_, i) =>
          drawnBy(options, subject, `draw ${subject.id} ${letterOf(i)}`, { system, asked }),
        ),
      );
      const [drawing] = tries.flatMap((one) => one.drawing ?? []);
      if (drawing) {
        drawings.set(subject.id, drawing);
        stageNow();
      }
      return { subject, asked, tries };
    }),
  );

  const usable = ({ tries }: { tries: Attempt[] }) =>
    tries.filter(({ drawing }) => drawing).toSorted((a, b) => a.faults.length - b.faults.length)[0];
  const shown = drawn.filter(usable);
  const chosen =
    shown.length > 0
      ? await choose({ ...options, step: 'pick drawings', stage: stageNow(), shown })
      : [];
  if (chosen) run.addPicks(chosen);

  const returned = new Map<string, number>();
  const failed: string[] = [];
  const all = await Promise.all(
    drawn.map(async (one) => {
      const { subject, asked, tries } = one;
      const { id } = subject;
      const pick = chosen?.find((found) => found.id === id);
      const isRefused = pick?.take === NONE;
      const taken = pick && !isRefused ? tries[pick.take.charCodeAt(0) - 97] : undefined;
      let best = isRefused ? undefined : (taken ?? usable(one));
      const before = best ?? usable(one);
      let after: Attempt | undefined;
      const refused = tries.filter(({ drawing }) => !drawing);
      const faults = best ? best.faults : tries.flatMap((attempt) => attempt.faults);
      let notes = [...(pick?.change ?? []), ...faults];
      let times = 0;
      for (; times < returns && (!best || notes.length > 0); times += 1) {
        const made = best?.drawing
          ? await mend(options, subject, best.drawing, notes)
          : await drawnBy(options, subject, `draw ${id} simpler`, {
              system,
              asked: `${asked}\n\n${guide('draw-simpler', { wrong: notes.join('\n') })}`,
            });
        // The next return begins with the one in which code finds less.
        const isNext = made.drawing && made.faults.length <= (best?.faults.length ?? Infinity);
        if (made.drawing && (isNext || !after)) after = made;
        if (!made.drawing) refused.push(made);
        if (isNext) best = made;
        notes = isNext ? made.faults : [...notes, ...made.faults];
      }
      returned.set(id, times);
      if (before?.drawing) drawings.set(id, before.drawing);
      return { subject, before, after, isRefused, notes, refused };
    }),
  );

  const repairs = all
    .flatMap(({ subject, before, after }) => {
      // How far an arm turns, and around what, is not in the svg.
      const isSame = JSON.stringify(before?.drawing) === JSON.stringify(after?.drawing);
      return before && after && !isSame ? [{ subject, before, after }] : [];
    })
    // By turns the first and the second, so that a liking for one letter does not decide.
    .map(({ subject, before, after }, i) => ({
      ...{ subject, after },
      tries: i % 2 === 0 ? [before, after] : [after, before],
    }));
  const compared =
    repairs.length > 0
      ? await choose({
          ...options,
          ...{ step: 'pick repairs' as const, stage: stageNow(), shown: repairs },
        })
      : [];
  const verdicts = repairs.flatMap(({ subject: { id }, after, tries }): PickEntry[] => {
    const own = compared?.find((one) => one.id === id);
    return own ? [{ ...own, repaired: letterOf(tries.indexOf(after)) }] : [];
  });
  run.addPicks(verdicts);

  for (const { subject, before, after, isRefused, notes, refused } of all) {
    const { id } = subject;
    const verdict = verdicts.find((one) => one.id === id);
    // Without a verdict the one in which code finds less; the repair only where that is certain.
    const isBetter = verdict
      ? verdict.take === verdict.repaired
      : isRefused || (after?.faults.length ?? Infinity) < (before?.faults.length ?? Infinity);
    const best =
      (after && isBetter ? after : (before ?? after)) ?? leastWrong(refused, subject, look);
    if (best && !before && !after) {
      run.addNote(
        `${id} is the best of what was refused, without what cannot be used:\n${(best.mended ?? []).join('\n')}`,
      );
    }
    if (verdict && !isBetter) {
      run.addNote(
        `${id} is the drawing before its repair, the better of the two: ${verdict.why ?? ''}`,
      );
    }
    if (isRefused && !after && best) {
      run.addNote(
        `${id} is a drawing that the look would not take, for no simpler one could be used:\n${notes.join('\n')}`,
      );
    }
    if (best?.drawing) {
      const { drawing, faults: turns } = keptInside(best.drawing, subject, look);
      for (const one of turns) run.addNote(one);
      drawings.set(id, drawing);
    } else {
      failed.push(...notes);
      run.addNote(`${id} is a plain shape, for nobody could draw it:\n${notes.join('\n')}`);
    }
  }
  // What is made of points the page draws, whoever failed.
  if (drawings.size === 0 && script.things.every(({ kind }) => kind === 'object')) {
    throw new Error(`nothing could be drawn:\n${failed.join('\n')}`);
  }
  for (const { id } of firsts) {
    for (const [mood, { lacks }] of Object.entries(drawings.get(id)?.moods ?? {})) {
      if (lacks.length > 0) {
        run.addNote(`nobody drew ${listed(lacks)} in the mood ${mood}: it is as in another one`);
      }
    }
  }
  return { stage: stageNow(), returned };
}

/** The drawing that a finding is about, by the name it begins with or an id in it. */
export const drawingIn = (finding: string, ids: string[]): string | undefined =>
  ids
    .toSorted((a, b) => b.length - a.length)
    .find(
      (id) => finding.startsWith(`${id}: `) || new RegExp(`#${id}(?![a-z\\d_])`, 'i').test(finding),
    );
