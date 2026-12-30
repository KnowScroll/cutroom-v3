// What a viewer would not see of a scene, would see twice or in the wrong place, as far as its code
// says so for certain. What is not certain is not refused.
import {
  attribute,
  edgesOf,
  distance,
  inside,
  onLine,
  outlineOf,
  spaced,
  transformed,
  type Line,
  type Point,
} from './outline.ts';
import { readLook, type Stage } from './page.ts';
import { FRAME, show, VIEW_BOX } from './frame.ts';
import {
  onceOf,
  readMarkup,
  readStyles,
  readTweens,
  stepsOf,
  type Rule,
  type Tag,
  type Tween,
  type Values,
} from './refusals.ts';
import type { ScriptScene } from './script.ts';
import { rangeOf, type Sides } from './states.ts';

const classesOf = (tag: Tag) => (attribute(tag, 'class') ?? '').split(/\s+/);
/** The element and all that holds it, from the inside out. */
const chain = (tag: Tag): Tag[] => [tag, ...(tag.parent ? chain(tag.parent) : [])];
/** A thing of the stage. The page may hold it in a group, which has no id. */
const isThing = (tag: Tag) =>
  attribute(tag, 'id') !== undefined &&
  !chain(tag)
    .slice(1)
    .some((one) => attribute(one, 'id'));
const nameOf = (tag: Tag) => {
  const id = attribute(tag, 'id');
  const written = tag.attributes.map(([key, value]) => `${key}="${value}"`).join(' ');
  return id ? `"#${id}"` : `<${tag.name} ${written.slice(0, 50)}>`;
};

/** Every value a tween gives one of these; of a tl.from that is where it starts, not its end. */
const valuesIn = ({ vars }: Tween, keys: string[]) =>
  vars
    .flatMap((one) => [...new Set([one, ...stepsOf(one)])])
    .flatMap((one) => keys.flatMap((key) => one[key] ?? []));
const amount = (value: unknown) =>
  typeof value === 'string' ? Number.parseFloat(value) : Number(value);

/** Where a thing is that has not been moved. */
const REST: Record<string, number> = {
  x: 0,
  y: 0,
  xPercent: 0,
  yPercent: 0,
  rotation: 0,
  skewX: 0,
  skewY: 0,
  scale: 1,
  scaleX: 1,
  scaleY: 1,
};
const ALPHA = ['opacity', 'autoAlpha'];
const SEEN_THROUGH = ['fill-opacity', 'clip-path', 'mask'];
const REPAINTS = ['fill', 'stroke', 'strokeWidth', 'attr', 'clipPath', 'filter', 'width', 'height'];

/** One part of a selector: names of a tag, ids and classes, and no more. */
function fits(tag: Tag, compound: string): boolean {
  const parts = compound.match(/[#.]?[\w-]+|\*/g) ?? [];
  return (
    compound !== '' &&
    parts.join('') === compound &&
    parts.every((part) => {
      if (part.startsWith('#')) return attribute(tag, 'id') === part.slice(1);
      if (part.startsWith('.')) return classesOf(tag).includes(part.slice(1));
      return part === '*' || tag.name === part;
    })
  );
}

/** By the last part of each selector; which elements must hold it is not looked at. */
const reaches = ({ selector }: Rule, tag: Tag) =>
  selector.split(',').some((one) => fits(tag, /[^\s>]*$/.exec(one.trim())?.[0] ?? ''));

interface Shape {
  tag: Tag;
  /** Its outline in px of the frame; undefined when it is not known. */
  lines: Line[] | undefined;
  /** The same for two shapes that run the same way, from whichever end each is drawn. */
  run: string;
  fill: string;
  stroke: string;
  width: number;
  /** Its outline is known, and it is solid. */
  sure: boolean;
}

const { line: LINE, palette: PALETTE, motion: MOTION } = readLook();
const SHAPES = new Set(['path', 'line', 'polyline', 'polygon', 'circle', 'ellipse', 'rect']);
const UNDRAWN = new Set(['defs', 'clipPath', 'mask', 'marker', 'pattern', 'symbol']);

/** Reads a piece of markup with the rules and tweens that reach it. */
function reader(html: string, rules: Rule[] = [], tweens: Tween[] = []) {
  const { tags } = readMarkup(html);
  const inTime = tweens.toSorted((a, b) => a.at - b.at);

  /** What the style attribute or the last rule says. */
  function styled(tag: Tag, property: string): string | undefined {
    const own = new RegExp(`(?:^|;)\\s*${property}\\s*:([^;]*)`).exec(
      attribute(tag, 'style') ?? '',
    );
    if (own?.[1]) return own[1].trim();
    return rules
      .filter((rule) => reaches(rule, tag))
      .flatMap(({ declarations }) => declarations)
      .findLast(([name]) => name === property)?.[1];
  }
  const said = (tag: Tag, property: string) => styled(tag, property) ?? attribute(tag, property);

  const tweensOn = (tag: Tag) =>
    inTime.filter(({ targets }) =>
      targets.flatMap((one) => one.split(',')).some((one) => fits(tag, one.trim())),
    );
  const given = (tag: Tag, keys: string[]) =>
    tweensOn(tag).flatMap((tween) => valuesIn(tween, keys));
  /** One that swings back leaves everything as it was. */
  const swings = ({ vars }: Tween) => {
    const { yoyo, repeat } = vars.at(-1) ?? {};
    return yoyo === true && Number(repeat) % 2 === 1;
  };
  /** What the tweens leave it at. */
  const last = (tag: Tag, keys: string[], natural: number) =>
    amount(
      tweensOn(tag)
        .filter((tween) => !tween.call.startsWith('tl.from(') && !swings(tween))
        .flatMap((tween) => valuesIn(tween, keys).slice(-1))
        .at(-1) ?? natural,
    );
  /** Its opacity before any tween, and after all of them. */
  const opacity = (tag: Tag) =>
    classesOf(tag).includes('quiet') ? 0.5 : amount(said(tag, 'opacity') ?? 1);
  const endOpacity = (tag: Tag) => last(tag, ALPHA, opacity(tag));
  /** It ends in its place, in its colours, and nothing shows through. */
  const solid = (tag: Tag) =>
    chain(tag).every(
      (one) =>
        SEEN_THROUGH.every((name) => said(one, name) === undefined) &&
        offRest(one).length === 0 &&
        given(one, REPAINTS).length === 0 &&
        endOpacity(one) === 1,
    );
  const offRest = (tag: Tag) =>
    Object.entries(REST).flatMap(([key, rest]) => {
      const end = last(tag, [key], rest);
      const off = key === 'rotation' ? end % 360 : end - rest;
      return Math.abs(off) < 0.001 ? [] : [{ key, end, rest }];
    });

  function placed(tag: Tag): Line[] | undefined {
    let lines = outlineOf(tag);
    for (const one of chain(tag)) {
      if (one !== tag && !/^(svg|g)$/.test(one.name)) return undefined;
      if (one.name === 'svg' && attribute(one, 'viewBox') !== VIEW_BOX) return undefined;
      if (['transform', 'translate', 'rotate', 'scale'].some((name) => styled(one, name))) {
        return undefined;
      }
      const transform = attribute(one, 'transform');
      if (transform === undefined) continue;
      const moved = lines?.map((line) => line.map((point) => transformed(point, transform)));
      if (moved?.some((line) => line.includes(undefined))) return undefined;
      lines = moved?.map((line) => line.filter((point) => point !== undefined));
    }
    return lines?.flat().every((point) => point.every(Number.isFinite))
      ? lines.map((line) => spaced(line))
      : undefined;
  }

  function shapeOf(tag: Tag): Shape {
    const all = chain(tag);
    /** Of the nearest element that says it; the page's classes for lines say `ofLines`. */
    const inherited = (property: string, ofLines?: string) => {
      for (const one of all) {
        const isLine = classesOf(one).some((name) => name === 'arrow' || name === 'thick');
        const found = styled(one, property) ?? ((isLine && ofLines) || attribute(one, property));
        if (found && found !== 'inherit') return found;
      }
      return undefined;
    };
    const has = (name: string) => all.some((one) => classesOf(one).includes(name));
    let [stroke, width] = ['none', 1];
    if (has('thick')) [stroke, width] = ['var(--follow)', LINE.thick];
    else if (has('arrow')) [stroke, width] = ['var(--ink)', LINE.arrow];
    else if (has('ink')) [stroke, width] = ['var(--ink)', LINE.outline];
    const lines = placed(tag);
    const points = (lines ?? []).flat().map((point) => point.map(Math.round).join());
    return {
      tag,
      lines,
      run: points.sort().join(' '),
      fill: inherited('fill', 'none') ?? 'black',
      stroke: inherited('stroke') ?? stroke,
      width: amount(inherited('stroke-width') ?? width),
      sure: lines !== undefined && solid(tag),
    };
  }

  const shapes = tags
    .filter((tag) => SHAPES.has(tag.name) && !chain(tag).some(({ name }) => UNDRAWN.has(name)))
    .map(shapeOf);
  /** Html boxes that fill the frame with a colour. */
  const sheets = tags.filter((tag) => {
    const is = (name: string, value: RegExp) => value.test(styled(tag, name) ?? '');
    const whole =
      classesOf(tag).includes('frame') ||
      is('inset', /^0(px)?$/) ||
      (is('width', /^(100%|1080px)$/) && is('height', /^(100%|1920px)$/));
    const painted = ['background', 'background-color'].some((name) => is(name, /^var\([^()]*\)$/));
    return !tag.parent && whole && painted && solid(tag);
  });
  return { tags, shapes, sheets, styled, tweensOn, given, opacity, endOpacity, offRest };
}
type Reader = ReturnType<typeof reader>;

/** A drawing is the inside of an svg of the page. */
const drawing = (svg: string, tweens: Tween[] = []) =>
  reader(`<svg viewBox="${VIEW_BOX}">${svg}</svg>`, [], tweens);

/** The colour that a point of a shape lies on; undefined when that is not certain. */
function under(point: Point, width: number, layers: Shape[]): string | undefined {
  for (const { lines, fill, stroke, width: wide, sure } of layers.toReversed()) {
    if (!lines) return undefined;
    // A line is a ground only for what it shows on both sides of, and only where that lies wholly
    // on it.
    if (stroke !== 'none' && wide > width + 5 && distance(point, lines) <= (wide - width) / 2) {
      return sure ? stroke : undefined;
    }
    // At its very edge a point is half on it.
    if (fill !== 'none' && onLine(point, lines, 0)) return undefined;
    if (fill !== 'none' && inside(point, lines)) return sure ? fill : undefined;
  }
  return undefined;
}

const share = (points: Line, test: (point: Point) => boolean) =>
  points.filter(test).length / Math.max(1, points.length);
const listed = (names: string[]) =>
  names.length > 6 ? `${names.slice(0, 6).join(', ')} and more` : names.join(', ');

/** The shape of the stage that a scene's shape draws once more, in the same place and colour. */
const twinOf = (shape: Shape, stage: Reader) =>
  stage.shapes.find(
    (one) =>
      shape.sure &&
      one.run === shape.run &&
      ((shape.fill !== 'none' && one.fill === shape.fill) ||
        (shape.stroke !== 'none' && one.stroke === shape.stroke)),
  );

function drawnAgain(own: Reader, stage: Reader): string[] {
  return own.shapes.flatMap((shape) => {
    const twin = twinOf(shape, stage);
    return twin
      ? [
          `${nameOf(shape.tag)} is ${nameOf(twin.tag)} of the stage drawn again: take it out; the stage's own is on the page, to be shown and moved by its id`,
        ]
      : [];
  });
}

/** Points all over the frame, none on its edge. */
const ALL_OVER: Line = Array.from({ length: 21 * 12 }, (_, i) => [
  ((i % 12) + 0.5) * (FRAME.width / 12),
  (Math.floor(i / 12) + 0.5) * (FRAME.height / 21),
]);
const WHOLE: Line = [
  [0, 0],
  [FRAME.width, 0],
  [FRAME.width, FRAME.height],
  [0, FRAME.height],
];

/** What solid things that never move lie over: things of the stage, or the place itself. */
function covers(own: Reader, stage: Reader) {
  const walls = [
    ...own.sheets.map((tag) => ({ tag, lines: [WHOLE] })),
    ...own.shapes
      .filter((shape) => shape.sure && shape.fill.startsWith('var(') && !twinOf(shape, stage))
      .map(({ tag, lines = [] }) => ({ tag, lines })),
  ].filter(({ tag }) => chain(tag).every((one) => own.given(one, Object.keys(REST)).length === 0));
  const things = stage.tags.flatMap((thing) => {
    if (!isThing(thing)) return [];
    const parts = stage.shapes.filter(({ tag }) => chain(tag).includes(thing));
    // The scene itself fades it or takes it away.
    const leaves = parts.some(({ tag, lines }) =>
      chain(tag).some(
        (one) =>
          !lines ||
          stage.endOpacity(one) === 0 ||
          stage.offRest(one).some(({ key }) => key !== 'rotation'),
      ),
    );
    const points = parts.flatMap(({ lines }) => lines?.flat() ?? []);
    return leaves ? [] : [{ name: nameOf(thing), points, most: 0.7 }];
  });
  return [{ name: 'the place', points: ALL_OVER, most: 0.9 }, ...things].flatMap(
    ({ name, points, most }) => {
      const over = walls.filter(({ lines }) => share(points, (one) => inside(one, lines)) > 0.1);
      const hidden = share(points, (one) => over.some(({ lines }) => inside(one, lines)));
      return hidden < most ? [] : [{ name, by: listed(over.map(({ tag }) => nameOf(tag))) }];
    },
  );
}

function hidden(own: Reader, stage: Reader): string[] {
  const all = covers(own, stage);
  return [...new Set(all.map(({ by }) => by))].map((by) => {
    const names = all.filter((one) => one.by === by).map(({ name }) => name);
    return `${by} hides ${listed(names)}: take it out; the place and the stage are the ground of your picture, and what you draw lies on top of them`;
  });
}

/** Shapes in the very colour of what is under most of their outline, other than their own scene's. */
function lost(own: Reader, stage: Reader, ground: Reader): string[] {
  const found = new Map<string, string[]>();
  for (const [i, { tag, lines, fill, stroke, width }] of own.shapes.entries()) {
    const colours = [...new Set([fill, stroke])].filter((one) => one !== 'none');
    const colour = colours[0];
    const moved = chain(tag).some((one) => own.offRest(one).length > 0);
    if (!lines || moved || colours.length !== 1 || !colour?.startsWith('var(')) continue;
    // Several shapes of one colour can be one silhouette.
    const before = own.shapes.slice(0, i).map((one) => ({ ...one, sure: false }));
    const layers = [...ground.shapes, ...stage.shapes, ...before];
    // Finely: a small sign that only ends on a line has most of its length beside it.
    const points = lines.flatMap((line) => spaced(line, 3));
    if (share(points, (point) => under(point, width, layers) === colour) > 0.5) {
      found.set(colour, [...(found.get(colour) ?? []), nameOf(tag)]);
    }
  }
  return [...found].map(
    ([colour, names]) =>
      `${listed(names)}: ${colour} on ${colour}, so nobody can see it. Take another colour, or draw the same shape under it first, wider and in var(--paper)`,
  );
}

function neverShown(own: Reader): string[] {
  return own.tags
    .filter(
      (tag) => own.opacity(tag) === 0 && !own.given(tag, ALPHA).some((one) => amount(one) > 0),
    )
    .map(
      (tag) =>
        `${nameOf(tag)} is at opacity 0 and no call shows it, so all that is in it stays hidden: show it by its own id, or take the opacity 0 out`,
    );
}

/** Lines that `draw` hides and no call draws: its rule beats what is set on a group around them. */
function neverDrawn(own: Reader): string[] {
  const names = own.shapes
    .filter(
      ({ tag }) =>
        classesOf(tag).includes('draw') &&
        // From 100 on nothing of the line shows.
        own.given(tag, ['strokeDashoffset']).every((one) => amount(one) >= 100) &&
        own.given(tag, ['strokeDasharray']).length === 0 &&
        !['stroke-dashoffset', 'stroke-dasharray'].some((name) => own.styled(tag, name)),
    )
    .map(({ tag }) => nameOf(tag));
  return names.length > 0
    ? [
        `${listed(names)}: class="draw" hides a line until a call brings its own strokeDashoffset to 0, and none does; a call on the group around it changes nothing. Give the call the line's own id or class`,
      ]
    : [];
}

/** Lines drawn with a dash of 100 that are not 100 long. */
function inPieces(own: Reader): string[] {
  const names = own.shapes
    .filter(({ tag }) => {
      const dashes = [
        own.styled(tag, 'stroke-dasharray') ?? attribute(tag, 'stroke-dasharray'),
        ...own.given(tag, ['strokeDasharray']),
      ].map(String);
      const whole = dashes.some((dash) => /^100(px)?([\s,]+[1-9]\d\d.*)?$/.test(dash));
      return !attribute(tag, 'pathLength') && (whole || classesOf(tag).includes('draw'));
    })
    .map(({ tag }) => nameOf(tag));
  return names.length > 0
    ? [
        `${listed(names)}: a dash of 100 shows only pieces of the line: put pathLength="100" on it in the html`,
      ]
    : [];
}

/** The outline of a thing with all that is in it, and the box around it; undefined when not known. */
function boxOf(on: Reader, tag: Tag) {
  const parts = on.shapes.filter((one) => chain(one.tag).includes(tag));
  const points = parts.flatMap(({ lines }) => lines?.flat() ?? []);
  if (points.length === 0 || parts.some(({ lines }) => !lines)) return undefined;
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  return { points, left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
}

/** How far the end of a thing is from the point that a tween turns it around; NaN when not certain. */
function reachOf(on: Reader, tag: Tag, tween: Tween): number {
  const box = boxOf(on, tag);
  if (!box) return NaN;
  const said = (key: string) =>
    [...valuesIn(tween, [key]), ...on.given(tag, [key])].find((one) => typeof one === 'string');
  const ofFrame = said('svgOrigin');
  // Without one GSAP turns an svg thing around the corner of its box.
  const [x = NaN, y = NaN] = (ofFrame ?? said('transformOrigin') ?? '0% 0%')
    .trim()
    .split(/\s+/)
    .map((one, i) => {
      if (ofFrame) return amount(one);
      const [from, size] = i === 0 ? [box.left, box.width] : [box.top, box.height];
      if (one === 'center') return from + size / 2;
      // In px it is often a point of the frame, which is told as a fault of its own.
      return one.endsWith('%') ? from + (amount(one) / 100) * size : NaN;
    });
  return Math.max(...box.points.map((point) => Math.hypot(point[0] - x, point[1] - y)));
}

/** Where a tween has a thing, step by step. */
interface Place {
  x: number;
  y: number;
  rotation: number;
  opacity: number;
  scale: number;
}
const next = (at: Place, vars: Values): Place => {
  const to = (was: number, value: unknown) => {
    if (value === undefined) return was;
    const by = typeof value === 'string' && /^[+-]=/.test(value);
    return by ? was + amount(value.replace('=', '')) : amount(value);
  };
  return {
    x: to(at.x, vars['x']),
    y: to(at.y, vars['y']),
    rotation: to(at.rotation, vars['rotation']),
    opacity: to(at.opacity, vars['autoAlpha'] ?? vars['opacity']),
    scale: to(at.scale, vars['scale']),
  };
};

/**
 * What moves or turns faster than an eye follows, of all that does so in the same time the fastest.
 * What arrives or leaves may, and words never move but to arrive. How fast the things of the script
 * go is the script's: only their parts are looked at.
 */
function tooFast(own: Reader, stage: Reader): string[] {
  const found = new Map<string, { over: number; text: string }>();
  for (const { on, tag } of [stage, own].flatMap((on) => on.tags.map((tag) => ({ on, tag })))) {
    if (inWords(tag) || (on === stage && isThing(tag))) continue;
    const box = boxOf(on, tag);
    const away = ({ x, y, opacity, scale }: Place) =>
      opacity === 0 ||
      scale === 0 ||
      (box !== undefined &&
        (box.left + x > FRAME.width ||
          box.left + box.width + x < 0 ||
          box.top + y > FRAME.height ||
          box.top + box.height + y < 0));
    let at: Place = { x: 0, y: 0, rotation: 0, opacity: on.opacity(tag), scale: 1 };
    let comes = -1;
    for (const tween of on.tweensOn(tag)) {
      const { call, vars } = tween;
      const places = [at];
      for (const step of vars.flatMap(stepsOf)) places.push(next(places.at(-1) ?? at, step));
      if (call.startsWith('tl.fromTo(')) places.shift();
      if (call.startsWith('tl.from(')) places.reverse();
      at = places.at(-1) ?? at;
      const seconds = call.startsWith('tl.set(') ? 0 : onceOf(vars.at(-1) ?? {});
      // What brings it in may be a call of its own.
      if (places.some(away)) comes = tween.at;
      if (seconds === 0 || tween.at === comes) continue;

      const sum = (of: (a: Place, b: Place) => number) =>
        places.slice(1).reduce((all, to, i) => all + of(places[i] ?? to, to), 0);
      const way = sum((a, b) => Math.hypot(b.x - a.x, b.y - a.y));
      const angle = sum((a, b) => Math.abs(b.rotation - a.rotation));
      const swept = angle > 0 ? ((angle * Math.PI) / 180) * reachOf(on, tag, tween) : 0;
      const { path, turn } = MOTION.fastest;
      const moves = { px: way, over: way / seconds / path, how: 'moves it' };
      const turns = {
        px: swept,
        over: swept / seconds / turn,
        how: `turns it ${show(angle)} degrees, its far end`,
      };
      const { px, over, how } = turns.over > moves.over ? turns : moves;
      const together = `${String(tween.at)} ${String(seconds)}`;
      if (!(over > Math.max(1, found.get(together)?.over ?? 0))) continue;
      const enough = show(Math.ceil(seconds * over * 10) / 10);
      const text = `${call} ${how} ${String(Math.round(px))} px in ${show(seconds)} s, too fast to follow: give it, and all that moves with it, ${enough} s or more, or make its way shorter`;
      found.set(together, { over, text });
    }
  }
  return [...found.values()].map(({ text }) => text);
}

/** GSAP counts a transformOrigin from the corner of the thing's box: one outside it is of the frame. */
function wrongTurns(on: Reader): string[] {
  return on.tags.flatMap((tag) => {
    if (on.given(tag, ['svgOrigin']).length > 0) return [];
    const origin = on.given(tag, ['transformOrigin']).map(String).join();
    const [px, x, y] = /^\s*([\d.]+)px\s+([\d.]+)px/.exec(origin) ?? [];
    const { width, height } = boxOf(on, tag) ?? { width: Infinity, height: Infinity };
    return px && (Number(x) > width + 1 || Number(y) > height + 1)
      ? [
          `${nameOf(tag)}: transformOrigin "${px.trim()}" counts from the corner of the thing itself. For that point of the frame write svgOrigin: "${String(x)} ${String(y)}"`,
        ]
      : [];
  });
}

interface Code {
  html: string;
  css: string;
  js: string;
}
const tight = (text: string) => text.replace(/\s+/g, '');
/** Text as a viewer reads it, without its spaces. */
const bare = (html: string) =>
  html
    .replace(/<[^>]*>|\s+/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&#42;/g, '*')
    .replace(/&amp;/g, '&');

/** The words are there as given. */
export function wordsFindings(
  { id, text }: Pick<ScriptScene, 'id' | 'text'>,
  html: string,
): string[] {
  const line = new RegExp(`<p\\b[^>]*\\bid="${id}-words"[^>]*>([\\s\\S]*?)</p>`).exec(html)?.[1];
  return line === undefined || bare(line) !== tight(text)
    ? [`${id}: the html has not the words as they were given, <p id="${id}-words" ...>`]
    : [];
}

const inWords = (tag: Tag) => chain(tag).some((one) => classesOf(one).includes('words'));

/** Where tweens leave the words: all else about their place and size is out of a scene's reach. */
function misplaced({ tags, offRest }: Reader): string[] {
  return tags.filter(inWords).flatMap((tag) =>
    offRest(tag)
      .filter(({ end }) => !Number.isNaN(end))
      .map(
        ({ key, end, rest }) =>
          `${nameOf(tag)} is left at ${key} ${String(end)}: words may come from anywhere, but they end where the page puts them, at ${key} ${String(rest)}`,
      ),
  );
}

/** Parts of things that are seen as the scene ends, and not as they are drawn: a jump at the cut. */
function leftMoved({ tags, offRest, endOpacity }: Reader): string[] {
  return tags.flatMap((tag) => {
    const [, ...around] = chain(tag);
    if (!around.some(isThing) || chain(tag).some((one) => endOpacity(one) === 0)) return [];
    const moved = offRest(tag).filter(({ end }) => !Number.isNaN(end));
    return moved.map(
      ({ key, end, rest }) =>
        `${nameOf(tag)} is left at ${key} ${String(end)}, and the next scene has it as it is drawn: end at ${key} ${String(rest)}${key === 'rotation' ? ' or a whole turn' : ''}`,
    );
  });
}

/** What is on the page before a scene draws anything. */
interface Shared {
  stage: string;
  backdrop: string;
}

/** Whether a scene that has a stage lies over it. */
export function hidesStage({ html, css, js }: Code, shared: Shared): boolean {
  const { tweens } = readTweens(js);
  const own = reader(html, readStyles(css).rules, tweens);
  return shared.stage !== '' && covers(own, drawing(shared.stage, tweens)).length > 0;
}

/**
 * What the code of a scene hides, repeats or puts in the wrong place. None of this makes a scene
 * unusable: it is worth one more call, never a plain card.
 */
export function pictureFindings(id: string, { html, css, js }: Code, shared: Shared): string[] {
  const { tweens } = readTweens(js);
  const own = reader(html, readStyles(css).rules, tweens);
  const stage = drawing(shared.stage, tweens);
  const drawn = own.tags.filter((tag) => chain(tag).some(({ name }) => name === 'svg'));
  const found = [
    ...misplaced(own),
    ...leftMoved(stage),
    ...drawnAgain(own, stage),
    ...hidden(own, stage),
    ...lost(own, stage, drawing(shared.backdrop)),
    ...neverShown(own),
    ...neverDrawn(own),
    ...inPieces(own),
    ...wrongTurns(stage),
    ...wrongTurns({ ...own, tags: drawn }),
    ...tooFast(own, stage),
    ...(own.tags.some(({ name }) => name === 'text')
      ? ['<text> has not the look of the page, and the script has no other text: take it out']
      : []),
  ];
  return [...new Set(found.map((one) => `${id}: ${one}`))];
}

/** How much of the frame a shape paints: its fill, or its line when it has none. */
function painted({ lines = [], fill, width }: Shape): number {
  const pairs = lines.flatMap((line) => line.slice(1).map((to, i) => [line[i] ?? to, to] as const));
  const sum = (of: (a: Point, b: Point) => number) =>
    pairs.reduce((all, [a, b]) => all + of(a, b), 0);
  return fill === 'none'
    ? width * sum((a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]))
    : Math.abs(sum((a, b) => a[0] * b[1] - b[0] * a[1])) / 2;
}

/** The colour that paints the most of a thing. */
function mainColour(svg: string): string | undefined {
  const all = new Map<string, number>();
  for (const shape of drawing(svg).shapes) {
    const colour = shape.fill === 'none' ? shape.stroke : shape.fill;
    all.set(colour, (all.get(colour) ?? 0) + painted(shape));
  }
  return [...all].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** The colours for a second thing and those after it, in the order the stage's guide gives them. */
const SECOND = ['other', 'hero2', 'strong'].map((name) => `var(--${name})`);

/**
 * Things of a stage in one colour while another is left; ink and paper are for all of them. Only for
 * its first drawing: later the scenes are written on its colours.
 */
export function colourFindings({ backdrop, things }: Stage): string[] {
  const drawn = [backdrop, ...things.map(({ svg }) => svg)].join();
  const left = SECOND.filter((colour) => !drawn.includes(colour));
  if (left.length === 0) return [];
  const names = Object.keys(PALETTE).filter((name) => !/^(ink|paper)$/.test(name));
  return names.flatMap((name) => {
    const colour = `var(--${name})`;
    const same = things.filter(({ svg }) => mainColour(svg) === colour).map(({ id }) => id);
    return same.length > 1
      ? [
          `${listed(same)}: all in ${colour}, while nothing has ${left.join(' or ')}. Those that a viewer has to tell apart or compare take a colour each; what belongs together may share one, and a colour that the script names stays`,
        ]
      : [];
  });
}

/** Objects of a stage that are not drawn in the boxes that the script has for them. */
export function boxFindings({ things }: Stage, boxes: Map<string, Sides>): string[] {
  return things.flatMap(({ id, svg }) => {
    const [box, on] = [boxes.get(id), drawing(svg)];
    const whole = on.tags[0];
    const drawn = whole && boxOf(on, whole);
    if (!box || !drawn) return [];
    const { left, top, width, height } = drawn;
    const is: Sides = { left, right: left + width, top, bottom: top + height };
    // A tenth of its longer side is what an eye forgives.
    const most = 0.1 * Math.max(box.right - box.left, box.bottom - box.top);
    const sides = ['left', 'right', 'top', 'bottom'] as const;
    if (sides.every((side) => Math.abs(is[side] - box[side]) <= most)) return [];
    return [
      `${id}: it is drawn over ${rangeOf(is)}, and its place is ${rangeOf(box)}: fill that and no more`,
    ];
  });
}

/** Lines of a stage that nobody can see or tell apart. */
export function drawingFindings({ backdrop, things }: Stage): string[] {
  const how = 'draw the stage in a position where every part has a length and a place of its own';
  const lines = [{ id: 'backdrop', svg: backdrop }, ...things].flatMap(({ id, svg }) =>
    drawing(svg)
      .shapes.filter(({ fill, run }) => fill === 'none' && run !== '')
      .map((shape) => ({ id, shape, name: nameOf(shape.tag) })),
  );
  return lines.flatMap(({ id, shape, name }, i) => {
    if (shape.stroke === 'none' || shape.width === 0) {
      return [
        `${id}: ${name} has no fill and no line, so nobody can see it: leave stroke-width out`,
      ];
    }
    if (new Set(shape.run.split(' ')).size === 1) {
      return [`${id}: ${name} has no length, so nobody can see it: ${how}`];
    }
    const twin = lines.slice(0, i).find((one) => one.id !== id && one.shape.run === shape.run);
    return twin ? [`${id}: ${name} lies exactly on ${twin.name} of ${twin.id}: ${how}`] : [];
  });
}

const paint = ({ fill, stroke }: Shape) =>
  [fill !== 'none' && `fill ${fill}`, stroke !== 'none' && `stroke ${stroke}`]
    .filter(Boolean)
    .join(', ');

/** The colours of a drawing's first shape. */
export const paintOf = (svg: string) => drawing(svg).shapes.slice(0, 1).map(paint).join('');

/** The parts of a scene's stage told in lines. Given as markup, a writer copies them into its html. */
export function partsOf(stage: string): string[] {
  const { tags, shapes } = drawing(stage);
  return tags.slice(1).flatMap((tag) => {
    const id = attribute(tag, 'id');
    const indent = '  '.repeat(
      chain(tag)
        .slice(1)
        .filter((one) => attribute(one, 'id')).length,
    );
    const shape = shapes.find((one) => one.tag === tag);
    if (!shape) {
      const parts = shapes.filter((one) => chain(one.tag).includes(tag));
      return id ? [`${indent}#${id}: ${edgesOf(parts.flatMap(({ lines = [] }) => lines))}`] : [];
    }
    const numbers = tag.attributes
      .filter(([key]) => /^(d|points|[cr]?[xy][12]?|r|width|height|transform)$/.test(key))
      .map(([key, value]) => `${key} ${value}`)
      .join(', ');
    const where = numbers.length > 80 ? edgesOf(shape.lines ?? []) : numbers;
    return [`${indent}${id ? `#${id}` : 'without an id'}: ${tag.name}, ${where}; ${paint(shape)}`];
  });
}

/** The colours of a drawing and their places, back to front. */
export const groundsOf = (svg: string): string[] => [
  ...new Set(drawing(svg).shapes.map((shape) => `${paint(shape)}: ${edgesOf(shape.lines ?? [])}`)),
];
