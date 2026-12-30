import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { inChrome, type OpenPage } from './chrome.ts';
import { FRAME, show } from './frame.ts';
import { pageOf, plain, wordsClass, type Look } from './page.ts';
import type { Finding } from './script-check.ts';
import type { Script, ScriptScene, Step } from './script.ts';
import {
  after,
  boxOf,
  formOf,
  pathOf,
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
/** What an object is, inside its outline; a small one has it across this many px at least. */
const LEAST_TEXT = 240;
const SAYS = 'font-size: 36px; line-height: 1.05; text-align: center; color: var(--ink)';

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

/** A thing in flat colours: how it looks in the end is its builder's work. */
function shapeOf(state: State, id: string, colour: string): string {
  const { kind, look } = standing(state, id).thing;
  const ink = (fill: string) => `class="ink" fill="${fill}"`;
  const how = () => {
    switch (kind) {
      case 'line':
      case 'curve':
        return /\bthin\b/.test(look) ? ink('none') : `class="thick" stroke="var(--${colour})"`;
      // With no colour named any would mislead; what is behind it has to be seen.
      case 'shape':
        return COLOUR_WORD.test(look)
          ? `${ink(`var(--${colour})`)} fill-opacity="0.6"`
          : `${ink('var(--ink)')} fill-opacity="0.1"`;
      case 'angle':
      case 'object':
        return ink('none');
      // A small one is a dot, and what lies in a large one has to be seen.
      case 'circle':
        return ink(sizeOf(state, id)[0] < 60 ? `var(--${colour})` : 'none');
    }
  };
  return `${how()} d="${formOf(state, id)}"`;
}

function drawing(
  state: State,
  colours: Map<string, string>,
  { of, faded: rest }: { of?: string[] | undefined; faded: number } = { faded: 1 },
): string {
  return [...state.things.keys()]
    .filter((id) => state.seen.has(id))
    .map((id) => {
      const faded = of && !of.includes(id) ? ` opacity="${String(rest)}"` : '';
      const colour = colours.get(standing(state, id).thing.look) ?? 'strong';
      const path = `<path id="ID-${id}-shape" ${shapeOf(state, id, colour)}${faded}/>`;
      const { kind, look: says } = standing(state, id).thing;
      if (kind !== 'object') return path;
      // At the top of its box: so two of them with one middle can both be read.
      const { left, right, top } = boxOf(state, [id]);
      const wide = Math.max(LEAST_TEXT, right - left - 20);
      return `${path}<foreignObject x="${show((left + right - wide) / 2)}" y="${show(top + 8)}" width="${show(wide)}" height="1" overflow="visible"${faded}><p style="${SAYS}">${plain(says)}</p></foreignObject>`;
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
      found.push({
        scene,
        drawing: drawing(state, colours, { of: pointed, faded: look.motion.faded }),
        names,
        caption,
      });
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

/** A page of the reel's own kind in which each moment is a scene of one second that stands still. */
function sketchPage(title: string, moments: Moment[], look: Look): string {
  const backdrop = `<rect width="${String(FRAME.width)}" height="${String(FRAME.height)}" fill="var(--plain-1)"/>${roomLine(look)}`;
  const parts = moments.map(({ scene: { text, formula }, drawing, names }, i) => {
    const id = `s${String(i + 1)}`;
    const tags = names.map(
      (name, k) =>
        `<p id="name-${id}-${String(k)}" class="tag" data-part="${id}-${name.of}-shape">${plain(name.text)}</p>`,
    );
    return {
      scene: { id, start: i, duration: 1, formula },
      own: {
        stage: drawing.replaceAll('"ID-', `"${id}-`),
        names: tags.join(''),
        calls: '',
        follow: undefined,
      },
      code: {
        html: `<p id="${id}-words" class="${wordsClass(text, look)}">${plain(text)}</p>`,
        css: '',
        js: '',
      },
    };
  });
  return pageOf(title, look, backdrop, parts);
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
    writeFileSync(path.join(own, 'index.html'), sketchPage(script.title, moments, look));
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
