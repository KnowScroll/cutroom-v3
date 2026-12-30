import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { inChrome, type OpenPage } from './chrome.ts';
import { joinPage, plain, saveScene, type Look } from './page.ts';
import { FRAME, VIEW_BOX, type Plan } from './plan.ts';
import { linesOf, roomOf } from './room.ts';
import type { Finding } from './script-check.ts';
import type { Script, ScriptScene, Step } from './script.ts';
import {
  after,
  cornersOf,
  pathOf,
  pointsOf,
  signOf,
  sizeOf,
  standing,
  stateAt,
  statesOf,
  thingsIn,
  type State,
} from './states.ts';

/** Of the frame's size: a label of 56 px is still 22 px tall. */
const SCALE = 0.4;
/** In seconds; 25 pictures take 4. */
const LIMIT = 120;
/** In px, the page with the pictures as it is sent, four of them side by side. */
const WIDTH = 1400;
/** What is left of all else while something is pointed out. */
const FADED = 0.35;

const COLOURS = ['strong', 'other', 'hero', 'follow', 'hero2'] as const;
/** What a colour word means, so that the nearest of these can stand for it. */
const MEANT = new Map([
  ['red', '#e02020'],
  ['orange', '#ff8c00'],
  ['amber', '#ffbf00'],
  ['gold', '#ffc800'],
  ['yellow', '#ffe000'],
  ['green', '#209040'],
  ['blue', '#2060e0'],
  ['violet', '#8020c0'],
  ['purple', '#8020c0'],
  ['pink', '#ff69b4'],
  ['brown', '#8b4513'],
]);
const COLOUR_WORD = new RegExp(`\\b(${[...MEANT.keys()].join('|')})\\b`, 'i');
const lightOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** The colour of the palette that a thing is said to have, else one that tells it from the others. */
function colourOf(says: string, nth: number, { palette }: Look): string {
  const meant = MEANT.get(COLOUR_WORD.exec(says)?.[1]?.toLowerCase() ?? '');
  if (!meant) return COLOURS[nth % COLOURS.length] ?? 'strong';
  const off = (name: (typeof COLOURS)[number]) => {
    const has = lightOf(palette[name]);
    return Math.hypot(...lightOf(meant).map((one, i) => one - (has[i] ?? 0)));
  };
  return COLOURS.toSorted((a, b) => off(a) - off(b))[0] ?? 'strong';
}

/** One picture of the script: a moment of a scene. */
interface Moment {
  scene: ScriptScene;
  drawing: string;
  names: ScriptScene['names'];
  /** Under it, in html. */
  caption: string;
}

const show = (n: number) => String(Math.round(n * 100) / 100);

/** A thing in flat colours: how it looks in the end is its builder's work. */
function shapeOf(state: State, id: string, colour: string): string {
  const { thing } = standing(state, id);
  const points = pointsOf(state, id);
  const [[x, y] = [0, 0]] = points;
  switch (thing.kind) {
    case 'line':
    case 'curve': {
      const d = pathOf(thing.kind, points);
      return /\bthin\b/.test(thing.look)
        ? `class="ink" fill="none" d="${d}"`
        : `class="thick" stroke="var(--${colour})" d="${d}"`;
    }
    case 'shape':
      return `class="ink" fill="var(--${colour})" fill-opacity="0.6" d="${pathOf('shape', points)}"`;
    case 'angle':
      return `class="ink" fill="none" d="${signOf(points, sizeOf(state, id))}"`;
    case 'object':
      return `class="ink" fill="var(--paper)" d="${pathOf('shape', cornersOf(state, id))}"`;
    case 'circle': {
      const [width, height] = sizeOf(state, id);
      // A small one is a dot, and what lies in a large one has to be seen.
      const fill = width < 60 ? `var(--${colour})` : 'none';
      const arc = `a${show(width / 2)} ${show(height / 2)} 0 1 0`;
      return `class="ink" fill="${fill}" d="M${show(x - width / 2)} ${show(y)}${arc} ${show(width)} 0${arc} ${show(-width)} 0Z"`;
    }
  }
}

function drawing(state: State, colours: Map<string, string>, pointed?: string[]): string {
  return [...state.things.keys()]
    .filter((id) => state.seen.has(id))
    .map((id) => {
      const faded = pointed && !pointed.includes(id) ? ` opacity="${String(FADED)}"` : '';
      const colour = colours.get(standing(state, id).thing.look) ?? 'strong';
      const path = `<path id="ID-${id}-shape" ${shapeOf(state, id, colour)}${faded}/>`;
      if (standing(state, id).thing.kind !== 'object') return path;
      const [[x, y] = [0, 0]] = pointsOf(state, id);
      return `${path}<text x="${show(x)}" y="${show(y)}" text-anchor="middle" dominant-baseline="middle" font-size="32" fill="var(--ink)"${faded}>${id}</text>`;
    })
    .join('');
}

/** Every scene at its start and after each of its steps, worked out from the script alone. */
function momentsOf(script: Script, look: Look): Moment[] {
  const colours = new Map(
    script.things.map((thing, i) => [thing.look, colourOf(thing.look, i, look)]),
  );
  return statesOf(script).flatMap((one) => {
    const { scene, moments } = one;
    const found: Moment[] = [];
    const add = (state: State, caption: string, pointed?: string[]) => {
      const names = scene.names.filter(({ of }) => state.seen.has(of));
      found.push({ scene, drawing: drawing(state, colours, pointed), names, caption });
    };
    const said = (step: Step) =>
      `<b>${show(step.at)} to ${show(step.at + step.seconds)} s</b> ${plain(step.reads)}`;
    for (const { at, state, steps } of moments) {
      for (const step of steps) {
        const before = stateAt(one, step.at);
        const pointed = step.do === 'point-out' ? thingsIn(step) : undefined;
        // Where a step ends as it began, only its middle shows what it does.
        const same = drawing(after(before, step), colours) === drawing(before, colours);
        if (step.seconds > 0 && same) {
          add(after(before, step, 0.5), `<b>In the middle of the next:</b>`, pointed);
        }
      }
      const captions = steps.filter(({ seconds }) => seconds > 0).map(said);
      if (at === 0) captions.unshift('<b>At its start</b>');
      if (at === moments.at(-1)?.at) {
        captions.push(`<b>Then still for ${show(scene.duration - at)} s</b>`);
      }
      add(state, captions.join('<br>'));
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

/** The large type where the words then take two lines of their box or fewer. */
function wordsClass(text: string, look: Look): string {
  const { left, right } = roomOf(look).words;
  const inside = right - left - 70;
  const lines = linesOf(text, look.type.headline.size, inside);
  return lines.length <= 2 && Math.max(...lines) <= inside ? 'words headline' : 'words label';
}

/** A page of the reel's own kind in which each moment is a scene of one second that stands still. */
function writePage(dir: string, title: string, moments: Moment[], look: Look): void {
  const scenes = moments.map(({ scene, drawing, names }, i): Plan['scenes'][number] => {
    const id = `s${String(i + 1)}`;
    const { text, formula } = scene;
    const tags = names.map(
      (name, k) =>
        `<p id="${id}-name-${String(k)}" class="tag" data-part="${id}-${name.of}-shape">${plain(name.text)}</p>`,
    );
    const html = `<h1 id="${id}-words" class="${wordsClass(text, look)}">${plain(text)}</h1><svg class="frame" viewBox="${VIEW_BOX}">${drawing.replaceAll('"ID-', `"${id}-`)}</svg>${tags.join('')}`;
    saveScene(dir, { id, notes: '', html, css: '', js: '' });
    return { id, start: i, duration: 1, text, formula, visual: '', motion: '', says: 0, names: [] };
  });
  const backdrop = `<rect width="${String(FRAME.width)}" height="${String(FRAME.height)}" fill="var(--plain-1)"/>${roomLine(look)}`;
  const plan: Plan = { title, explanation: [], example: '', place: '', stage: [], scenes };
  joinPage(dir, plan, look, { backdrop, things: [] }, roomOf(look));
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

function htmlOf(script: Script, moments: Moment[], pictures: string[], findings: Finding[]) {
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
    const sentence = script.explanation[scene.says - 1] ?? 'It only asks the question.';
    return `<section>
<h2>Scene ${String(i + 1)}, ${show(scene.duration)} seconds</h2>
<p>${plain(sentence)}</p>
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
<p>A sketch of the script: what is seen, where and when. How things are drawn comes later. The dashed line holds what the apps leave free of their own buttons and texts.</p>
<p>Behind every scene: ${plain(script.place)}</p>
${wrong()}
${scenes.join('\n')}
</body>
</html>
`;
}

/** The whole page as one picture. */
async function pictureOf({ page }: OpenPage, html: string): Promise<Buffer> {
  await page.setViewport({ width: WIDTH, height: 900, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: 'domcontentloaded' });
  const height = await page.evaluate(async () => {
    await Promise.all([...document.images].map((one) => one.decode()));
    return document.documentElement.scrollHeight;
  });
  const client = await page.createCDPSession();
  const { data } = await client.send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: true,
    clip: { x: 0, y: 0, width: WIDTH, height, scale: 0.75 },
  });
  return Buffer.from(data, 'base64');
}

/**
 * Draws the script without a model and before anything is built: script.html, which needs nothing
 * beside it, script.png, the same as one picture, and sketch/, one picture for each moment.
 */
export async function sketchScript(options: {
  dir: string;
  script: Script;
  look: Look;
  findings: Finding[];
  /** For tests only: a script that stands in for Chrome. */
  chrome?: string | undefined;
}): Promise<{ page: string; pictures: number }> {
  const { dir, script, look, findings, chrome } = options;
  const moments = momentsOf(script, look);
  // Apart from the run folder, where its index.html would be taken for a reel's.
  const own = mkdtempSync(path.join(tmpdir(), 'cutroom-sketch-'));
  const page = path.join(dir, 'script.html');
  try {
    writePage(own, script.title, moments, look);
    mkdirSync(path.join(dir, 'sketch'));
    await inChrome({ dir: own, limit: LIMIT, chrome }, async (open) => {
      const opened = await open(SCALE);
      const pictures: string[] = [];
      const count = new Map<string, number>();
      for (const [i, { scene }] of moments.entries()) {
        await opened.goTo(i + 0.5);
        const picture = await opened.picture('jpeg');
        pictures.push(picture);
        const nth = (count.get(scene.id) ?? 0) + 1;
        count.set(scene.id, nth);
        const file = `${scene.id}-${String(nth)}.jpg`;
        writeFileSync(path.join(dir, 'sketch', file), Buffer.from(picture, 'base64'));
      }
      const html = htmlOf(script, moments, pictures, findings);
      writeFileSync(page, html);
      writeFileSync(path.join(dir, 'script.png'), await pictureOf(opened, html));
    });
  } finally {
    rmSync(own, { recursive: true, force: true });
  }
  return { page, pictures: moments.length };
}
