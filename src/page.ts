import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { placeNames, placesFor } from './names.ts';
import { FPS, FRAME, show, VIEW_BOX, type Plan } from './plan.ts';
import { readTweens } from './refusals.ts';
import { roomShape, type Room } from './room.ts';
import type { Sides } from './states.ts';

const colour = z.string().regex(/^#[\da-f]{6}$/);
const letters = z.object({ size: z.number(), weight: z.number() });
const move = z.object({ seconds: z.number(), ease: z.string() });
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
  grounds: z.record(z.string(), z.array(colour)),
  type: z.object({ family: z.string(), headline: letters, label: letters, formula: letters }),
  /** Widths in px. */
  line: z.object({
    outline: z.number(),
    arrow: z.number(),
    thick: z.number(),
    panel: z.number(),
    background: z.number(),
  }),
  backgroundOpacity: z.number(),
  radius: z.number(),
  /** In px from the frame's edges; tops and bottoms from its top. */
  spacing: z.object({
    side: z.number(),
    textTop: z.number(),
    textBottom: z.number(),
    stageTop: z.number(),
    /** Of the line for a scene's formula, which ends at `stageBottom`. */
    formulaTop: z.number(),
    stageBottom: z.number(),
  }),
  room: roomShape,
  motion: z.object({
    arrive: move,
    change: move,
    travel: move,
    leave: move,
    /** In px a second, eases aside: along a path, and of the far end of what turns. */
    fastest: z.object({ path: z.number(), turn: z.number() }),
    stagger: z.number(),
  }),
});
export type Look = z.infer<typeof lookShape>;

/** Flat ink is the one look so far (design D5). */
export function readLook(): Look {
  const file = path.join(import.meta.dirname, '../looks/flat-ink.json');
  return lookShape.parse(JSON.parse(readFileSync(file, 'utf8')));
}

/** The shared stage as it was drawn, the inside of one svg per drawing, all in px of the frame. */
export interface Stage {
  /** The place behind every scene. */
  backdrop: string;
  /** The plan's stage things, back to front. */
  things: { id: string; svg: string }[];
}

const sceneCode = z.object({
  id: z.string(),
  /** What its writer said, before the code, that it would do. */
  notes: z.string().default(''),
  html: z.string(),
  css: z.string(),
  js: z.string(),
});
/** What a scene's writer made: what goes inside its section, that section's rules, its tweens. */
export type SceneCode = z.infer<typeof sceneCode>;

export function saveScene(dir: string, code: SceneCode): void {
  mkdirSync(path.join(dir, 'scenes'), { recursive: true });
  const file = path.join(dir, 'scenes', `${code.id}.json`);
  writeFileSync(file, `${JSON.stringify(code, null, 2)}\n`);
}

/** The colours a model may use, by the variable that holds each. */
export function colours(look: Look): { palette: [string, string][]; grounds: [string, string][] } {
  return {
    palette: Object.entries(look.palette).map(([name, value]) => [`--${name}`, value]),
    grounds: Object.entries(look.grounds).flatMap(([name, values]) =>
      values.map((value, i): [string, string] => [`--${name}-${String(i + 1)}`, value]),
    ),
  };
}

/**
 * The stage as one scene shows it. The page holds the same drawing once per scene, its ids
 * starting with the scene's: whatever a scene does to it, the next one finds it as drawn.
 */
export function stageIn(sceneId: string, plan: Plan, stage: Stage): string {
  return stage.things
    .filter(({ id }) => plan.stage.find((one) => one.id === id)?.scenes.includes(sceneId))
    .map(({ id, svg }) => {
      const inside = svg.replace(
        new RegExp(`((?<![\\w-])id\\s*=\\s*["']?|#)${id}-`, 'g'),
        `$1${sceneId}-${id}-`,
      );
      return `<g id="${sceneId}-${id}">${inside}</g>`;
    })
    .join('\n');
}

/** A text as html shows it. */
export const plain = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    // HyperFrames takes it for a comment that shows, and ends its check there.
    .replace(/\/\*/g, '/&#42;');

const px = (n: number) => `${String(Math.round(n * 100) / 100)}px`;

/** The class for a scene's words: the large type when they fit two lines of their box. */
export function wordsClass(text: string, look: Look): string {
  // In the frames of Nunito 900 a letter was 0.49 to 0.53 of the type size wide.
  const letter = 0.53 * look.type.headline.size;
  const line = FRAME.width - 2 * look.spacing.side - 2 * BOARD_PADDING;
  const longest = Math.max(...text.split(/\s+/).map((word) => word.length));
  // 1.65, not 2: a wrapped line is seldom full.
  const large = text.length * letter <= 1.65 * line && longest * letter <= line;
  return large ? 'words headline' : 'words label';
}

const BOARD_PADDING = 30;

/** Where the words, the formula and the names of a scene lie. */
export type Texts = Pick<Room, 'words' | 'formula' | 'names'>;

function textsIn({ spacing }: Look): Texts {
  const { side, textTop, textBottom, formulaTop, stageBottom } = spacing;
  const sides = { left: side, right: FRAME.width - side };
  return {
    words: { ...sides, top: textTop, bottom: textBottom },
    formula: { ...sides, top: formulaTop, bottom: stageBottom },
    names: { ...sides, top: textTop, bottom: stageBottom },
  };
}

/**
 * The head of every `.arrow` line, in the line's colour. Its unit is the line's width: it is 4
 * wide, and its tip is the round end of the line.
 */
const ARROW_HEAD =
  '<defs><marker id="arrow-head" orient="auto" overflow="visible"><path d="M-3 -1.5L0 0L-3 1.5Z" fill="context-stroke" stroke="context-stroke" stroke-linejoin="round"/></marker></defs>';

function style(look: Look, texts: Texts): string {
  const { type, line } = look;
  const { palette, grounds } = colours(look);
  const variables = [...palette, ...grounds].map(([name, value]) => `${name}: ${value};`);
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
  const undashed = ':where(:not(.draw, [stroke-dasharray], [style*="stroke-dasharray"]))';
  return `:root { ${variables.join(' ')} }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body, #root { width: ${px(FRAME.width)}; height: ${px(FRAME.height)}; overflow: hidden; }
#root { position: relative; background: var(--paper); color: var(--ink); font-family: "${type.family}", sans-serif; }
#backdrop, .clip, .frame { position: absolute; inset: 0; width: 100%; height: 100%; }
#pulse { position: absolute; width: 1px; height: 1px; }
svg { display: block; overflow: visible; }
.words { ${board} }
.words span { display: inline-block; }
.tag, .formula { ${board} }
.ink, .arrow, .thick { stroke-linejoin: round; stroke-linecap: round; }
.ink${without('stroke')}, .arrow${without('stroke')} { stroke: var(--ink); }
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
${fixed(look, texts)}`;
}

/**
 * What no scene can change: in a layer `!important` wins over every rule of a scene, its own
 * `!important` too, and over what a tween sets.
 *
 * What a scene writes lies in the order it wrote it, and the words and names on top of it all.
 * HyperFrames cannot find words that a drawing covers: it takes only html boxes for covers, and
 * measures contrast with what is behind the words. The words have the place, size and type of the
 * look, and of them only `transform` is left to the scene. The names have its type, a box as wide as
 * they are and the place that `placeNames` gives them, with a line to their part when it is far: a
 * scene only shows and hides them. A formula is the page's own: no rule or tween of a scene reaches
 * it, and it lies on top of all.
 */
function fixed({ type, line }: Look, { words, formula }: Texts): string {
  const letters = ({ size, weight }: Look['type']['label'], height: number) =>
    `font-size: ${px(size)}; font-weight: ${String(weight)}; line-height: ${String(height)}; letter-spacing: normal;`;
  const lying = ({ left, right, bottom }: Sides) =>
    `inset: auto ${px(FRAME.width - right)} ${px(FRAME.height - bottom)} ${px(left)};`;
  const rules = `.clip, .clip > * { z-index: auto; isolation: isolate; }
.clip > .words, .clip > .tag, .clip > .formula { position: absolute; z-index: 1; ${letters(type.label, 1.15)} }
.clip > .headline { ${letters(type.headline, 1.05)} }
.clip > .words { display: block; ${lying(words)} width: auto; min-width: 0; max-width: none; height: auto; min-height: ${px(words.bottom - words.top)}; max-height: none; margin: 0; padding: 10px ${px(BOARD_PADDING)}; align-content: center; text-align: center; translate: none; rotate: none; scale: none; }
.clip > .tag { display: var(--shown, none); inset: 0 auto auto 0; width: var(--wide, max-content); min-width: 0; max-width: none; height: auto; min-height: 0; max-height: none; margin: 0; padding: 6px 26px; text-align: center; white-space: normal; transform: none; translate: var(--x, 0) var(--y, 0); rotate: none; scale: none; }
.clip > .tag::before { content: ""; position: absolute; left: 50%; top: 50%; width: var(--long, 0); height: ${px(line.background)}; margin-top: ${px(-line.background / 2)}; background: var(--ink); transform-origin: 0 50%; transform: rotate(var(--turn, 0)) translateX(var(--from, 0)); }
.clip > .formula { ${letters(type.formula, 1.15)} ${lying(formula)} width: fit-content; min-height: ${px(formula.bottom - formula.top)}; margin: 0 auto; padding: 10px ${px(BOARD_PADDING)}; align-content: center; text-align: center; }
.clip > .words *, .clip > .tag * { position: static; width: auto; height: auto; margin: 0; padding: 0; font: inherit; }
.clip > .tag * { display: inline; }`;
  return `@layer fixed {\n${rules.replace(/;/g, ' !important;')}\n}`;
}

/** In a style attribute it would win even over the rules that no scene can change. */
const IMPORTANT = /(?<=\sstyle=(?:"[^"]*|'[^']*))!\s*important/gi;

/**
 * Makes `#pulse`, a point that paints nothing, jump once in every scene, between two moments of a
 * check. HyperFrames calls a timeline broken when no box differs between its moments, and plain
 * cards, or scenes that have landed, all stand still. No tween: a video frame is drawn anew
 * wherever one runs.
 */
const pulse = (plan: Plan) =>
  plan.scenes
    .map(
      ({ start, duration }, i) =>
        `tl.set("#pulse", { x: ${String(i + 1)} }, ${show(start + 0.6 * duration)});`,
    )
    .join('\n');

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

/** The names get their places in the page itself, since only a browser knows how wide a text is. */
const places = (plan: Plan, names: Sides, lowest: number) => {
  const scenes = plan.scenes.map(({ id, start, duration }) => ({ id, start, duration }));
  const frame = { ...FRAME, ...names, lowest, fps: FPS };
  return `placeNames(tl, ${JSON.stringify(scenes)}, ${JSON.stringify(frame)});`;
};

/** The page runs its timeline through to see where things go, and an overwritten call stays gone. */
const unspoilt = (js: string) =>
  js.trim().replace(/\boverwrite\b(["']?\s*:\s*)(?:true|"auto"|'auto')/g, 'overwrite$1false');

/**
 * Joins the stage and the run's saved scenes into index.html and returns it. With `texts`, words,
 * formula and names lie there and nowhere else; without it in the bands of the look's spacing, and
 * the name of what is below them goes down with it.
 */
export function joinPage(dir: string, plan: Plan, look: Look, stage: Stage, texts?: Texts): string {
  const room = texts ?? textsIn(look);
  const lowest = texts ? room.names.bottom : FRAME.height - look.spacing.side;
  const scenes = plan.scenes.map((scene) => {
    const file = path.join(dir, 'scenes', `${scene.id}.json`);
    return { scene, code: sceneCode.parse(JSON.parse(readFileSync(file, 'utf8'))) };
  });
  const seconds = Math.max(...plan.scenes.map(({ start, duration }) => start + duration));
  const size = `data-width="${String(FRAME.width)}" data-height="${String(FRAME.height)}"`;
  const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${plain(plan.title)}</title>
<style>
${style(look, room)}
${scenes
  // The stage and the formula are out of reach of a scene's rules.
  .map(({ scene, code }) => `@scope (#${scene.id}) to (.stage, .formula) {\n${code.css.trim()}\n}`)
  .join('\n')}
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${show(seconds)}" ${size}>
<div id="backdrop" data-layout-ignore><svg viewBox="${VIEW_BOX}">${ARROW_HEAD}${stage.backdrop}</svg></div>
<div id="pulse"></div>
${scenes
  .map(
    ({ scene, code }) =>
      `<section class="clip" id="${scene.id}" data-start="${show(scene.start)}" data-duration="${show(scene.duration)}" data-track-index="0">
<div class="stage"><svg class="frame" viewBox="${VIEW_BOX}">
${stageIn(scene.id, plan, stage)}
</svg></div>
${code.html.trim().replace(IMPORTANT, '')}${scene.formula ? `\n<p class="formula">${plain(scene.formula)}</p>` : ''}
</section>`,
  )
  .join('\n')}
</div>
<script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>
<script>
${String(placesFor)}
${String(placeNames)}
</script>
<script>
window.__timelines = window.__timelines || {};
const tl = gsap.timeline({ paused: true });
${scenes.map(({ scene, code }) => `// ${scene.id}\n${origins(code.js)}${unspoilt(code.js)}`).join('\n')}
${pulse(plan)}
// The names are measured in their own type, which loads once something is laid out in it.
document.body.getBoundingClientRect();
document.fonts.ready.then(() => {
  try {
    ${places(plan, room.names, lowest)}
  } finally {
    window.__timelines["main"] = tl;
  }
});
</script>
</body>
</html>
`;
  writeFileSync(path.join(dir, 'index.html'), page);
  return page;
}
