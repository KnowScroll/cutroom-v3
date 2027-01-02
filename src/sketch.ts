import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { camerasOf, isCamera, viewAt } from './camera.ts';
import { lightAt } from './light.ts';
import { inChrome, type OpenPage } from './chrome.ts';
import { boxesOf, easeOf, originalsOf, standsAs } from './follow.ts';
import { FRAME, show } from './frame.ts';
import {
  fitted,
  inMood,
  pageOf,
  placeOf,
  plain,
  renamed,
  shaped,
  style,
  wordsLine,
  type Look,
  type Stage,
} from './page.ts';
import { boundsOf } from './outline.ts';
import { coloursOf, strokesOf } from './paint.ts';
import { boundsIn } from './picture.ts';
import { sentenceOf, type Finding } from './script-check.ts';
import type { Place, Script, ScriptScene, Step, Way } from './script.ts';
import { builtFrom, isTale, type Tale } from './tale.ts';
import {
  after,
  boxOf,
  distance,
  formOf,
  half,
  pathOf,
  sizeOf,
  standing,
  stateAt,
  statesOf,
  thingsIn,
  where,
  type Pose,
  type SceneStates,
  type Sides,
  type State,
} from './states.ts';

/** Of the frame's size: a label of 56 px is still 22 px tall. */
const SCALE = 0.4;
/** In seconds; 25 pictures take 4. */
const LIMIT = 120;
/** In px, the page with the pictures as it is sent, four of them side by side. */
const WIDTH = 1400;
/** What an object is, inside its outline; a small one has it across this many px at least. */
const LEAST_TEXT = 240;
const SAYS = 'font-size: 36px; line-height: 1.05; text-align: center; color: var(--ink)';

/** One picture of the script: a moment of a scene. */
interface Moment {
  scene: Pick<ScriptScene, 'id' | 'text' | 'strong' | 'formula' | 'in'>;
  drawing: string;
  names: ScriptScene['names'];
  /** Under it, in html. */
  caption: string;
}

/** Draws one thing as it stands in a state; `faded` is an attribute for all of it. */
type Hand = (state: State, id: string, faded: string) => string;

/** At the top of a box: so two of them with one middle can both be read. */
function saidIn({ left, right, top }: Sides, says: string, faded = ''): string {
  const wide = Math.max(LEAST_TEXT, right - left - 20);
  return `<foreignObject x="${show((left + right - wide) / 2)}" y="${show(top + 8)}" width="${show(wide)}" height="1" overflow="visible"${faded}><p style="${SAYS}">${plain(says)}</p></foreignObject>`;
}

/** With a stage the objects are as they are drawn there, else an outline with their look in it. */
function handOf(script: Script, look: Look, stage?: Stage): Hand {
  const colours = coloursOf(script, look);
  const originals = originalsOf(script);
  const boxes = boxesOf(script, statesOf(script));
  return (state, id, faded) => {
    const { thing, mood } = standing(state, id);
    const own = `ID-${id}`;
    if (thing.kind !== 'object') {
      const [wide] = sizeOf(state, id);
      const { kind, times = 1 } = thing;
      const paint = strokesOf(thing, colours.get(thing.look) ?? 'ink', look, { wide });
      // Among outlines, what is behind it has to be seen.
      const through = kind === 'shape' && !stage ? ' fill-opacity="0.6"' : '';
      const path = `<path id="${own}-shape" ${paint}${through}${faded}/>`;
      return shaped(path, own, { kind, times, d: formOf(state, id), comes: undefined });
    }
    const original = originals.get(id) ?? id;
    const [made, box] = [stage?.things.find((one) => one.id === original), boxes.get(original)];
    if (made) {
      const inside = renamed(fitted(inMood(made, mood), box), original, own);
      return `<g id="${own}-shape"${faded}><g transform="${standsAs(state, id, box)}">${inside}</g></g>`;
    }
    const around = boxOf(state, [id]);
    if (thing.figure) {
      const [across, down] = look.figures.sizes[thing.figure].face;
      const [wide, high] = [
        ((around.right - around.left) * across) / 2,
        ((around.bottom - around.top) * down) / 2,
      ];
      const face = `<ellipse cx="${show((around.left + around.right) / 2)}" cy="${show(around.top + high)}" rx="${show(wide)}" ry="${show(high)}" fill="var(--follow)" fill-opacity="0.35"/>`;
      return `<path id="${own}-shape" class="ink" fill="var(--paper)" fill-opacity="0.9" d="${formOf(state, id)}"${faded}/>${face}${saidIn(around, [id, mood ?? []].flat().join(', '), faded)}`;
    }
    return `<path id="${own}-shape" class="ink" fill="none" d="${formOf(state, id)}"${faded}/>${saidIn(around, thing.look, faded)}`;
  };
}

function drawing(
  state: State,
  hand: Hand,
  { of, faded }: { of?: string[] | undefined; faded: number } = { faded: 1 },
): string {
  return [...state.things.keys()]
    .filter((id) => state.seen.has(id))
    .map((id) => hand(state, id, of && !of.includes(id) ? ` opacity="${String(faded)}"` : ''))
    .join('');
}

/** The way of what a step moves, a dot for every tenth of a second: far apart where it is fast. */
function wayOfDots(one: SceneStates, step: Step, { motion }: Look): string {
  if (!['move', 'copy', 'turn', 'travel'].includes(step.do) || step.seconds === 0) return '';
  const before = stateAt(one, step.at);
  const ease = easeOf(step.do === 'travel' ? motion.travel.ease : motion.change.ease);
  const moved = step.do === 'travel' ? step.what : step.do === 'copy' ? [step.as] : thingsIn(step);
  const parts = Array.from({ length: Math.round(10 * step.seconds) + 1 }, (_, i) =>
    after(before, step, ease(Math.min(1, i / (10 * step.seconds)))),
  );
  return moved
    .map((name) => {
      const way = parts.map((state): Place =>
        step.do === 'travel' ? where(state, name) : half(boxOf(state, [name])),
      );
      if (way.every((at) => distance(at, way[0] ?? at) < 1)) return '';
      return way
        .map(([x, y]) => `<circle cx="${show(x)}" cy="${show(y)}" r="7" fill="var(--strong)"/>`)
        .join('');
    })
    .join('');
}

/** What the camera shows of the picture, when that is not all. */
function cameraLine([scale, , x, y]: Pose): string {
  if (scale === 1) return '';
  const [wide, high] = [FRAME.width / scale, FRAME.height / scale];
  return `<rect x="${show(-x / scale)}" y="${show(-y / scale)}" width="${show(wide)}" height="${show(high)}" fill="none" stroke="var(--strong)" stroke-width="6"/>`;
}

/** Every scene at its start and after each of its steps, worked out from the script alone. */
function momentsOf(script: Script, look: Look, stage?: Stage): Moment[] {
  const hand = handOf(script, look, stage);
  const all = statesOf(script);
  const cameras = camerasOf(all, look);
  return all.flatMap((one, i) => {
    const { scene, moments } = one;
    const camera = cameras[i];
    const found: Moment[] = [];
    const add = (at: number, state: State, caption: string, pointed?: string[], over = '') => {
      const names = scene.names.filter(({ of }) => state.seen.has(of));
      found.push({
        scene,
        drawing:
          lightAt(scene, at, look) +
          drawing(state, hand, { of: pointed, faded: look.motion.faded }) +
          over,
        names,
        caption,
      });
    };
    // What several do as one step is told once, with the picture in which all of them have done it.
    const said = ({ reads, ...step }: Step) => {
      const all = scene.steps.filter((one) => one.reads === reads && one.seconds > 0);
      const from = Math.min(...all.map(({ at }) => at));
      const to = Math.max(...all.map(({ at, seconds }) => at + seconds));
      const deed = step.do === 'act' ? `${step.what.join(', ')} ${step.how}: ` : '';
      return `<b>${show(from)} to ${show(to)} s</b> ${plain(deed + reads)}`;
    };
    let passed: Step[] = [];
    for (const [k, { at, state, steps }] of moments.entries()) {
      const next = moments[k + 1]?.steps ?? [];
      passed.push(...steps);
      if (at > 0 && steps.every(({ reads }) => next.some((one) => one.reads === reads))) continue;
      for (const step of steps) {
        const before = stateAt(one, step.at);
        const pointed = step.do === 'point-out' ? thingsIn(step) : undefined;
        // Where a step ends as it began, only its middle shows what it does.
        const now = drawing(before, hand);
        const middle = after(before, step, 0.5);
        const isBack = !isCamera(step) && drawing(after(before, step), hand) === now;
        if (step.seconds > 0 && isBack && (pointed || drawing(middle, hand) !== now)) {
          add(step.at, middle, `<b>In the middle of the next:</b>`, pointed);
        }
      }
      const captions = [...new Set(steps.filter(({ seconds }) => seconds > 0).map(said))];
      if (at === 0) captions.unshift('<b>At its start</b>');
      if (at === moments.at(-1)?.at) {
        captions.push(`<b>Then still for ${show(scene.duration - at)} s</b>`);
      }
      const ways = passed.map((step) => wayOfDots(one, step, look)).join('');
      passed = [];
      const seen = camera ? cameraLine(viewAt(camera, at)) : '';
      add(at, state, captions.join('<br>'), undefined, ways + seen);
    }
    return found;
  });
}

/** What the apps leave free, as a thin line. */
function roomLine({ room }: Look): string {
  const [upper, lower] = room.clear;
  const d = pathOf('shape', [
    [upper.left, upper.top],
    [upper.right, upper.top],
    [upper.right, upper.bottom],
    [lower.right, lower.top],
    [lower.right, lower.bottom],
    [lower.left, lower.bottom],
    [lower.left, lower.top],
    [upper.left, upper.bottom],
  ]);
  return `<path d="${d}" fill="none" stroke="var(--ink)" stroke-width="3" stroke-dasharray="14 12" opacity="0.5"/>`;
}

/** Each scene at the last moment at which most of its things are seen. */
function fullest(script: Script, look: Look, stage: Stage) {
  const hand = handOf(script, look, stage);
  return statesOf(script).map(({ scene, moments }) => {
    const { at, state } = moments.reduce((a, b) =>
      b.state.seen.size >= a.state.seen.size ? b : a,
    );
    const names = scene.names.filter(({ of }) => state.seen.has(of));
    const shown = lightAt(scene, at, look) + drawing(state, hand);
    return { scene, drawing: shown, names, caption: '', seen: state.seen };
  });
}

/** A page of the reel's own kind in which each moment is a scene of one second that stands still. */
function sketchPage(
  title: string,
  moments: Moment[],
  look: Look,
  stage: Pick<Stage, 'backdrop' | 'places'>,
): string {
  const parts = moments.map(({ scene, drawing, names }, i) => {
    const { text, strong, formula } = scene;
    const id = `s${String(i + 1)}`;
    const place = scene.in && stage.places ? placeOf(stage, scene) : undefined;
    const tags = names.map(
      (name, k) =>
        `<p id="name-${id}-${String(k)}" class="tag" data-part="${id}-${name.of}-shape">${plain(name.text)}</p>`,
    );
    return {
      scene: { id, start: i, duration: 1, formula },
      own: {
        stage: [{ svg: drawing.replaceAll('"ID-', `"${id}-`), isFree: false }],
        words: text && wordsLine({ id, text, strong }, look),
        names: tags.join(''),
        calls: '',
        follow: undefined,
      },
      code: { html: '', css: '', js: '' },
      place: place && renamed(place.svg, place.id, `place-${id}`),
    };
  });
  return pageOf(title, look, stage.backdrop, parts);
}

const STYLE = `body { margin: 32px; max-width: ${String(WIDTH - 64)}px; font: 20px/1.4 system-ui, sans-serif; background: #fff; color: #222; }
h1, h2 { line-height: 1.2; }
h2 { margin: 44px 0 4px; }
p { margin: 6px 0; }
.wrong { padding: 8px 14px; border-left: 6px solid #c8321f; background: #fdeeeb; color: #a02414; font-weight: 600; }
.note { padding: 8px 14px; border-left: 6px solid #bbb; background: #f4f4f4; }
small { display: block; font-size: 14px; font-weight: 400; color: #666; }
.row { display: flex; flex-wrap: wrap; gap: 20px; margin-top: 14px; }
figure { width: 300px; margin: 0; }
img { display: block; width: 300px; border: 1px solid #999; }
figcaption { margin-top: 6px; font-size: 17px; }`;

const inWords = (way: Way) =>
  way.kind === 'cut'
    ? 'A plain cut.'
    : `By "${way.kind}", ${'to' in way ? `with "${way.to}"` : `to the ${way.side}`}.`;

/** What is to be known before the first scene, and beside the pictures of each. */
function textsOf(script: Script | Tale) {
  const lines = (...all: string[]) => all.map((one) => `<p>${plain(one)}</p>`).join('\n');
  if (!isTale(script)) {
    return { before: lines(`Behind every scene: ${script.place}`), of: () => '' };
  }
  const cast = script.cast.map(({ id, is, never, look, moods, times }) => {
    const faces = Object.entries(moods ?? {}).map(([mood, how]) => `${mood}: ${how}.`);
    const many = times ? ` (${String(times)})` : '';
    return `"${id}"${many} is ${is}: ${look}. ${faces.join(' ')} It never ${never}.`;
  });
  return {
    before: lines(...cast, ...script.places.map(({ id, look }) => `Place "${id}": ${look}`)),
    of: (i: number) => {
      const scene = script.scenes[i];
      if (!scene) return '';
      const from = scene.way ? inWords(scene.way) : i > 0 ? 'The picture goes on.' : '';
      return lines(`In "${scene.in}". ${from}`, scene.happens);
    },
  };
}

function htmlOf(
  script: Script | Tale,
  told: string[],
  moments: Moment[],
  pictures: string[],
  findings: Finding[],
  stage?: Stage,
) {
  const about = stage
    ? 'The script with its things as they are drawn for the reel: what is seen, where and when. How they move comes later.'
    : 'A sketch of the script: what is seen, where and when. How things are drawn comes later. The dashed line holds what the apps leave free of their own buttons and texts.';
  const marks =
    ' Red dots are the way of what moves, one for every tenth of a second; a red frame is what the camera shows.';
  const undrawn = (stage?.plain ?? []).map(
    (id) => `<p class="wrong">Nobody could draw "${plain(id)}": a plain shape stands for it.</p>`,
  );
  for (const { moods = {} } of stage?.things ?? []) {
    for (const [mood, { lacks }] of Object.entries(moods)) {
      if (lacks.length === 0) continue;
      const told = `Nobody drew "${lacks.join('", "')}" in the mood "${mood}": it is as in another one.`;
      undrawn.push(`<p class="wrong">${plain(told)}</p>`);
    }
  }
  const texts = textsOf(script);
  const wrong = (id?: string) =>
    findings
      .filter(({ scene }) => scene === id)
      .map(
        ({ plain: said, exact, small }) =>
          `<p class="${small ? 'note' : 'wrong'}">${plain(said)}<small>${plain(exact)}</small></p>`,
      )
      .join('\n');
  const scenes = script.scenes.map((scene, i) => {
    const figures = moments.flatMap((one, k) =>
      one.scene.id === scene.id
        ? [
            `<figure><img alt="" src="data:image/jpeg;base64,${pictures[k] ?? ''}"><figcaption>${one.caption}</figcaption></figure>`,
          ]
        : [],
    );
    const sentence =
      sentenceOf(script.explanation, scene.says) ??
      (i === 0 ? 'It only asks the question.' : 'It has no sentence of its own.');
    return `<section>
<h2>Scene ${String(i + 1)}, ${show(scene.duration)} seconds</h2>
<p>${plain(sentence)}</p>
${texts.of(i)}
${wrong(scene.id)}
<div class="row">${figures.join('\n')}</div>
</section>`;
  });
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${plain(script.title)}</title>
<style>
${STYLE}
</style>
</head>
<body>
<h1>${plain(script.title)}</h1>
<p>${about}${marks}</p>
${told.map((one) => `<p class="note">${plain(one)}</p>`).join('\n')}
${texts.before}
${undrawn.join('\n')}
${wrong()}
${scenes.join('\n')}
</body>
</html>
`;
}

/** Shows a page of our own, no reel, and gives a way to take pictures of parts of it. */
async function showOwn({ page }: OpenPage, html: string, width: number) {
  await page.setViewport({ width, height: 900, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: 'domcontentloaded' });
  const height = await page.evaluate(async () => {
    await Promise.all([...document.images].map((one) => one.decode()));
    return document.documentElement.scrollHeight;
  });
  const client = await page.createCDPSession();
  return async (format: 'png' | 'jpeg', scale: number, top = 0, high = height) => {
    const { data } = await client.send('Page.captureScreenshot', {
      format,
      captureBeyondViewport: true,
      clip: { x: 0, y: top, width, height: high, scale },
    });
    return data;
  };
}

/** Opens a page of the reel's kind, apart from the run folder, where it would be taken for a reel's. */
async function withPage<T>(
  html: string,
  { scale, chrome }: { scale: number; chrome?: string | undefined },
  work: (opened: OpenPage) => Promise<T>,
): Promise<T> {
  const dir = mkdtempSync(path.join(tmpdir(), 'cutroom-sketch-'));
  try {
    writeFileSync(path.join(dir, 'index.html'), html);
    return await inChrome({ dir, limit: LIMIT, chrome }, async (open) => work(await open(scale)));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The pictures of a page of moments, one after another: JPEG in base64. */
async function picturesOf(opened: OpenPage, moments: Moment[]): Promise<string[]> {
  const pictures: string[] = [];
  for (const i of moments.keys()) {
    await opened.goTo(i + 0.5);
    pictures.push(await opened.picture('jpeg'));
  }
  return pictures;
}

/** A still of every scene at its fullest, on the finished stage, by the scene's id. */
export async function pictureScenes(options: {
  script: Script;
  look: Look;
  stage: Stage;
  chrome?: string | undefined;
}): Promise<Map<string, string>> {
  const { script, look, stage, chrome } = options;
  const moments = fullest(script, look, stage);
  const page = sketchPage(script.title, moments, look, stage);
  const pictures = await withPage(page, { scale: look.drawing.still, chrome }, (opened) =>
    picturesOf(opened, moments),
  );
  return new Map(moments.map(({ scene }, i) => [scene.id, pictures[i] ?? '']));
}

/** In px, on the sheet: how high the letter above a drawing is, and what is left around each. */
const LETTER = 50;
const GAP = 30;

/** The tries of one drawing beside each other, each as large as its cell allows. */
interface Row {
  size: Place;
  /** Each in all its moods. */
  drawings: { name: string; svgs: string[] }[];
}

function sheetPage(rows: Row[], look: Look): string {
  const [width, height] = look.drawing.cell;
  const cells = rows.map(({ size, drawings }) => {
    const moods = drawings[0]?.svgs.length ?? 1;
    // An arm that reaches out of its box in one mood lies on nobody in the next.
    const shapes = moods > 1 ? drawings.flatMap(({ svgs }) => svgs.flatMap(boundsIn)) : [];
    const corners = shapes.map(({ bounds: [left, top, right, bottom] = [0, 0, 0, 0] }): Place[] => [
      [left, top],
      [right, bottom],
    ]);
    const [left, top, right, bottom] = boundsOf([[[0, 0], size], ...corners]) ?? [0, 0, ...size];
    const [wide, high] = [right - left, bottom - top];
    /** The largest that all moods can be in so much height, in as many lines as that takes. */
    const largest = (room: number) =>
      Math.max(
        ...Array.from({ length: moods }, (_, i) =>
          Math.min(
            ((width - GAP) / (i + 1) - GAP) / wide,
            (room / Math.ceil(moods / (i + 1)) - GAP) / high,
          ),
        ),
      );
    // What is small in the reel is shown once more, on a line of its own, as small as in the stills;
    // not where that would keep all of it from being clearly larger.
    const inReel = look.drawing.still / look.drawing.sheet;
    const room = height - LETTER;
    const beside = largest(room - inReel * high - GAP);
    const own = Math.max(...size) < width / 2 && beside > 1.5 * inReel ? inReel : 0;
    const scale = own ? beside : largest(room);
    // Of the place the frame shows no more than this; of a thing it shows what lies outside too.
    const cut = wide === FRAME.width ? ' style="overflow: hidden"' : '';
    const viewBox = [left, top, wide, high].map((one) => show(one)).join(' ');
    const at = (by: number) => (svg: string) =>
      `<svg viewBox="${viewBox}" width="${show(wide * by)}" height="${show(high * by)}"${cut}><g class="drawing">${svg}</g></svg>`;
    const all = drawings.map(({ name, svgs }) => {
      const lines = [svgs.map(at(scale)), own ? svgs.slice(0, 1).map(at(own)) : []];
      return `<div><b>${name}</b>${lines.map((one) => `<p>${one.join('')}</p>`).join('')}</div>`;
    });
    return `<section>${all.join('')}</section>`;
  });
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Drawings</title><style>
${style(look)}
html, body { width: auto; height: auto; overflow: visible; background: var(--plain-1); }
section { display: flex; height: ${String(height)}px; overflow: hidden; }
section div { width: ${String(width)}px; padding: 0 ${String(GAP)}px; }
section p { display: flex; flex-wrap: wrap; gap: ${String(GAP)}px; margin: 0 -1px ${String(GAP)}px 0; }
section b { display: block; height: ${String(LETTER)}px; font: 700 36px/50px sans-serif; }
</style></head><body>${cells.join('')}</body></html>`;
}

/**
 * In one start of Chrome: a sheet for each row of tries and, with `inPlace`, stills of this stage,
 * without words and names, in which every place and every object is seen that a scene shows.
 */
export async function pictureTries(options: {
  script: Script;
  look: Look;
  stage: Stage;
  rows: Row[];
  inPlace: boolean;
  chrome?: string | undefined;
}): Promise<{ sheets: string[]; stills: string[] }> {
  const { script, look, stage, rows, inPlace, chrome } = options;
  const objects = script.things.filter(({ kind }) => kind === 'object');
  const left = new Set([...objects, ...(script.places ?? [])].map(({ id }) => id));
  const moments = fullest(script, look, stage)
    .toSorted((a, b) => b.seen.size - a.seen.size)
    .filter(({ scene, seen }, i) => {
      const all = [...seen, scene.in ?? ''];
      const isNew = all.some((id) => left.has(id));
      for (const id of all) left.delete(id);
      return isNew || i === 0;
    })
    .map((one): Moment => {
      return { ...one, names: [], scene: { ...one.scene, text: '', formula: undefined } };
    });
  const page = sketchPage(script.title, moments, look, stage);
  const { still, sheet, cell } = look.drawing;
  return withPage(page, { scale: still, chrome }, async (opened) => {
    const stills = inPlace ? await picturesOf(opened, moments) : [];
    const most = Math.max(...rows.map(({ drawings }) => drawings.length));
    const picture = await showOwn(opened, sheetPage(rows, look), most * cell[0]);
    const sheets: string[] = [];
    for (const i of rows.keys()) {
      sheets.push(await picture('jpeg', sheet, i * cell[1], cell[1]));
    }
    return { sheets, stills };
  });
}

/**
 * Draws the script without a model and before any scene is built: script.html, which needs nothing
 * beside it, script.png, the same as one picture, and sketch/, one picture for each moment. With a
 * stage its things are as they are drawn there, else in outlines.
 */
export async function sketchScript(options: {
  dir: string;
  script: Script | Tale;
  look: Look;
  findings: Finding[];
  stage?: Stage | undefined;
  /** What a reader should know of how the story was found, a line each. */
  told?: string[];
  /** For tests only: a script that stands in for Chrome. */
  chrome?: string | undefined;
}): Promise<{ page: string; pictures: number }> {
  const { dir, script, look, findings, stage, told = [], chrome } = options;
  const drawn = builtFrom(script, look);
  const moments = momentsOf(drawn, look, stage);
  const page = path.join(dir, 'script.html');
  const backdrop = `<rect width="${String(FRAME.width)}" height="${String(FRAME.height)}" fill="var(--plain-1)"/>${roomLine(look)}`;
  const places = drawn.places?.map(({ id, ground }) => {
    const band = `<path d="M0 ${show(ground ?? FRAME.height)}H${String(FRAME.width)}V${String(FRAME.height)}H0Z" fill="var(--ink)" fill-opacity="0.12"/>`;
    return { id, svg: `${backdrop}${band}` };
  });
  const own = sketchPage(script.title, moments, look, stage ?? { backdrop, places });
  mkdirSync(path.join(dir, 'sketch'));
  await withPage(own, { scale: SCALE, chrome }, async (opened) => {
    const pictures = await picturesOf(opened, moments);
    const count = new Map<string, number>();
    for (const [i, { scene }] of moments.entries()) {
      const nth = (count.get(scene.id) ?? 0) + 1;
      count.set(scene.id, nth);
      const file = `${scene.id}-${String(nth)}.jpg`;
      writeFileSync(path.join(dir, 'sketch', file), Buffer.from(pictures[i] ?? '', 'base64'));
    }
    const html = htmlOf(script, told, moments, pictures, findings, stage);
    writeFileSync(page, html);
    const picture = await showOwn(opened, html, WIDTH);
    writeFileSync(path.join(dir, 'script.png'), Buffer.from(await picture('png', 0.75), 'base64'));
  });
  return { page, pictures: moments.length };
}
