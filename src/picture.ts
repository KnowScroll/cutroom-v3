// What a viewer would not see of a scene, would see twice or in the wrong place, as far as its code
// says so for certain. What is not certain is not refused.
import {
  attribute,
  boundsOf,
  edgesOf,
  distance,
  inside,
  onLine,
  outlineOf,
  spaced,
  transformed,
  type Bounds,
  type Line,
  type Point,
} from './outline.ts';
import { readLook, type Drawing, type Look, type Stage } from './page.ts';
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

const classesOf = (tag: Tag) => (attribute(tag, 'class') ?? '').split(/\s+/);
/** The element and all that holds it, from the inside out. */
export const chain = (tag: Tag): Tag[] => [tag, ...(tag.parent ? chain(tag.parent) : [])];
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

let known: Look | undefined;
/** Not at once: the page reads drawings by this file, and has the look. */
const ours = () => (known ??= readLook());
const SHAPES = new Set(['path', 'line', 'polyline', 'polygon', 'circle', 'ellipse', 'rect']);
const UNDRAWN = new Set(['defs', 'clipPath', 'mask', 'marker', 'pattern', 'symbol']);

/** Reads a piece of markup with the rules and tweens that reach it; `step` is that of `spaced`. */
function reader(html: string, rules: Rule[] = [], tweens: Tween[] = [], step?: number) {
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
  /** A point in the numbers that a tag is moved in, in px of the frame. */
  const onFrame = (tag: Tag, point: Point): Point =>
    chain(tag)
      .slice(1)
      .reduce((at, one) => transformed(at, attribute(one, 'transform') ?? '') ?? at, point);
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
      ? lines.map((line) => spaced(line, step))
      : undefined;
  }

  function shapeOf(tag: Tag): Shape {
    const all = chain(tag);
    /** Of the nearest element that says it; the page's classes for lines say `ofLines`. */
    const inherited = (property: string, ofLines?: string) => {
      for (const one of all) {
        const isLine = classesOf(one).some((name) => /^(arrow|thick|fine)$/.test(name));
        const found = styled(one, property) ?? ((isLine && ofLines) || attribute(one, property));
        if (found && found !== 'inherit') return found;
      }
      return undefined;
    };
    const has = (name: string) => all.some((one) => classesOf(one).includes(name));
    let [stroke, width] = ['none', 1];
    if (has('thick')) [stroke, width] = ['var(--follow)', ours().line.thick];
    else if (has('arrow')) [stroke, width] = ['var(--ink)', ours().line.arrow];
    else if (has('ink')) [stroke, width] = ['var(--ink)', ours().line.outline];
    else if (has('fine')) [stroke, width] = ['var(--ink)', ours().line.fine];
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
  return {
    ...{ tags, shapes, sheets, styled, tweensOn, given, opacity, endOpacity, offRest, onFrame },
  };
}
type Reader = ReturnType<typeof reader>;

/** A drawing is the inside of an svg of the page. */
const drawing = (svg: string, tweens: Tween[] = [], step?: number) =>
  reader(`<svg viewBox="${VIEW_BOX}">${svg}</svg>`, [], tweens, step);

/** Of a drawing with several moods, what is seen in the one it is in. */
function seenIn(svg: string, step?: number) {
  const { opacity, tags, shapes } = drawing(svg, [], step);
  const isSeen = (tag: Tag) => chain(tag).every((one) => opacity(one) > 0);
  return {
    all: tags.slice(1),
    tags: tags.filter(isSeen),
    shapes: shapes.filter(({ tag }) => isSeen(tag)),
  };
}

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
export const listed = (names: string[]) =>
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

/** Points all over a box, none on its edge. */
const allOver = ([left, top, right, bottom]: Bounds, across: number, down: number): Line =>
  Array.from({ length: across * down }, (_, i) => [
    left + ((i % across) + 0.5) * ((right - left) / across),
    top + (Math.floor(i / across) + 0.5) * ((bottom - top) / down),
  ]);
const ALL_OVER = allOver([0, 0, FRAME.width, FRAME.height], 12, 21);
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
  const bounds = boundsOf([points]);
  if (!bounds || parts.some(({ lines }) => !lines)) return undefined;
  const [left, top, right, bottom] = bounds;
  return { points, left, top, width: right - left, height: bottom - top };
}

/** The point that a tween turns a thing around, in px of the frame; NaN when not certain. */
function pivotOf(on: Reader, tag: Tag, tween: Tween): Point {
  const box = boxOf(on, tag);
  if (!box) return [NaN, NaN];
  const said = (key: string) =>
    [...valuesIn(tween, [key]), ...on.given(tag, [key])].find((one) => typeof one === 'string');
  const asDrawn = said('svgOrigin');
  // Without one GSAP turns an svg thing around the corner of its box.
  const [x = NaN, y = NaN] = (asDrawn ?? said('transformOrigin') ?? '0% 0%')
    .trim()
    .split(/\s+/)
    .map((one, i) => {
      if (asDrawn) return amount(one);
      const [from, size] = i === 0 ? [box.left, box.width] : [box.top, box.height];
      if (one === 'center') return from + size / 2;
      // In px it is often a point of the frame, which is told as a fault of its own.
      return one.endsWith('%') ? from + (amount(one) / 100) * size : NaN;
    });
  return asDrawn ? on.onFrame(tag, [x, y]) : [x, y];
}

/** How far the end of a thing is from the point that a tween turns it around; NaN when not certain. */
function reachOf(on: Reader, tag: Tag, tween: Tween): number {
  const middle = pivotOf(on, tag, tween);
  const { points } = boxOf(on, tag) ?? { points: [middle] };
  return Math.max(...points.map((point) => Math.hypot(...subtract(point, middle))));
}

const subtract = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];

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
 * What arrives or leaves may. How fast the things of the script go is the script's: only their parts
 * are looked at.
 */
function tooFast(own: Reader, stage: Reader): string[] {
  const found = new Map<string, { over: number; text: string }>();
  for (const { on, tag } of [stage, own].flatMap((on) => on.tags.map((tag) => ({ on, tag })))) {
    if (on === stage && isThing(tag)) continue;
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
      const way = sum((a, b) =>
        Math.hypot(...subtract(on.onFrame(tag, [b.x, b.y]), on.onFrame(tag, [a.x, a.y]))),
      );
      const angle = sum((a, b) => Math.abs(b.rotation - a.rotation));
      const swept = angle > 0 ? ((angle * Math.PI) / 180) * reachOf(on, tag, tween) : 0;
      const { path, turn } = ours().motion.fastest;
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

/**
 * In px, or a tenth of its size where that is more: a part whose joint goes further than this comes
 * off. This and the turn from which it is asked, in degrees, are HyperFrames' (`rotation_pivot_drift`).
 */
export const OFF_JOINT = 0.02 * FRAME.width;
export const LEAST_TURN = 20;

/** GSAP counts a transformOrigin from the corner of the thing's box: one outside it is of the frame. */
function wrongTurns(on: Reader): string[] {
  return on.tags.flatMap((tag) => {
    const joint = attribute(tag, 'data-joint');
    const { width, height } = boxOf(on, tag) ?? { width: Infinity, height: Infinity };
    const isOff = (tween: Tween) => {
      const [right = NaN, down = NaN] = joint?.split(' ').map(Number) ?? [];
      const turns = valuesIn(tween, ['rotation']).map((turn) => Math.abs(amount(turn)));
      const turn = Math.min(180, Math.max(0, ...turns));
      const away = subtract(pivotOf(on, tag, tween), on.onFrame(tag, [right, down]));
      const drift = 2 * Math.sin((turn * Math.PI) / 360) * Math.hypot(...away);
      return turn >= LEAST_TURN && drift > Math.max(OFF_JOINT, 0.1 * width, 0.1 * height);
    };
    if (joint && on.tweensOn(tag).some(isOff)) {
      return [
        `${nameOf(tag)} turns, and not around its joint. For that write svgOrigin: "${joint}"`,
      ];
    }
    if (on.given(tag, ['svgOrigin']).length > 0) return [];
    const origin = on.given(tag, ['transformOrigin']).map(String).join();
    const [px, x, y] = /^\s*([\d.]+)px\s+([\d.]+)px/.exec(origin) ?? [];
    return px && (Number(x) > width + 1 || Number(y) > height + 1)
      ? [
          `${nameOf(tag)}: transformOrigin "${px.trim()}" counts from the corner of the thing itself. For that point write svgOrigin: "${String(x)} ${String(y)}"`,
        ]
      : [];
  });
}

interface Code {
  html: string;
  css: string;
  js: string;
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

/** The box around each shape of a drawing, in its own numbers; none when its place is not known. */
export const boundsIn = (svg: string) =>
  // Only the points as written: the way to a stray one would be cut into millions.
  drawing(svg, [], Infinity).shapes.map(({ tag, lines = [] }) => ({
    name: nameOf(tag),
    bounds: boundsOf(lines),
  }));

/** The elements of a drawing in their order, and those of its shapes of which something is seen. */
export function seenShapes(svg: string) {
  const { all, shapes } = seenIn(svg, Infinity);
  const isPainted = ({ run, fill, stroke, width }: Shape) =>
    (fill !== 'none' || (stroke !== 'none' && width > 0)) && new Set(run.split(' ')).size > 1;
  const painted = shapes.filter(isPainted);
  return { tags: all, painted, seen: painted.map(({ tag }) => tag) };
}

/**
 * A thing without the ground it was drawn on: a pale shape without an outline that has all four
 * corners of the file, and the pale bands across it. It stays where it could be the thing itself:
 * where lines run along all corners, as of a window, and where what is left is small in the file.
 */
export function withoutGround(svg: string, [wide, high]: Point): string {
  const { tags, painted } = seenShapes(svg);
  const corners = WHOLE.map(([x, y]): Point => [x && wide, y && high]);
  // As near as a frame with round corners comes, and nearer than a ball that fills the file.
  const isAt = (corner: Point, { lines = [] }: Shape) =>
    distance(corner, lines) < 0.1 * Math.min(wide, high);
  const lined = painted.filter(({ stroke }) => stroke !== 'none');
  if (corners.every((corner) => lined.some((one) => isAt(corner, one)))) return svg;
  const gone = new Set<Tag | undefined>();
  let isBehind = false;
  for (const shape of painted) {
    const { tag, fill, stroke, lines = [] } = shape;
    const isPale =
      /^var\(--(?!skin-)[a-z]+-\d+\)$/.test(fill) ||
      chain(tag).some((one) => classesOf(one).includes('quiet'));
    const [left, top, right, bottom] = boundsOf(lines) ?? [NaN, NaN, NaN, NaN];
    const isAcross = (left <= 1 && right >= wide - 1) || (top <= 1 && bottom >= high - 1);
    const isWhole = corners.every((corner) => isAt(corner, shape));
    isBehind = stroke === 'none' && isPale && (isWhole || (isBehind && isAcross));
    if (isBehind) gone.add(tag);
  }
  const rest = painted.flatMap(({ tag, lines = [] }) => (gone.has(tag) ? [] : lines));
  const [left, top, right, bottom] = boundsOf(rest) ?? [0, 0, 0, 0];
  // The things of the saved runs reach 0.9 of their file and more.
  const isSmall = Math.max((right - left) / wide, (bottom - top) / high) < 0.85;
  return isSmall ? svg : without(svg, tags, gone);
}

/** A drawing without these of its tags, and without the groups that are empty then. */
function without(svg: string, tags: Tag[], gone: Set<Tag | undefined>): string {
  const each = /<(\w+)\b[^<>]*>(?:\s*<\/\1>)?/g;
  // With a tag that nobody could read the others are not known by their number.
  if (gone.size === 0 || svg.match(each)?.length !== tags.length) return svg;
  let i = 0;
  let [left, before] = [svg.replace(each, (text) => (gone.has(tags[i++]) ? '' : text)), svg];
  while (left !== before) [before, left] = [left, left.replace(/<g\b[^<>]*>\s*<\/g>/g, '')];
  return left;
}

/** What has no fill and no line; of a thing it is told, for it could be a mouth without its class. */
const isUnseen = ({ fill, stroke, width }: Shape) =>
  fill === 'none' && (stroke === 'none' || width === 0);

function withoutThose(svg: string, areGone: (shape: Shape) => boolean): string {
  const { tags, shapes } = drawing(svg, [], Infinity);
  return without(svg, tags.slice(1), new Set(shapes.filter(areGone).map(({ tag }) => tag)));
}
/** A place without the shapes that nobody could see. */
export const withoutUnseen = (svg: string) => withoutThose(svg, isUnseen);
/** A drawing without the shapes of which this is true, by the box around them. */
export const withoutStray = (svg: string, isStray: (box: Bounds | undefined) => boolean) =>
  withoutThose(svg, ({ lines = [] }) => isStray(boundsOf(lines)));

/** The lines of what is seen in a part of a drawing, by its id. */
export function seenLines(svg: string): (id: string) => Line[] {
  const { painted } = seenShapes(svg);
  return (id) =>
    painted
      .filter(({ tag }) => chain(tag).some((one) => attribute(one, 'id') === id))
      .flatMap(({ lines = [] }) => lines);
}

/** Points all along what is drawn. */
export const pointsIn = (svg: string): Point[] =>
  seenIn(svg).shapes.flatMap(({ lines = [] }) => lines.flat());

/** The parts with a joint of which something is seen, by their ids, and the end of each: what is farthest from its joint. */
export function tipsOf({ svg, joints = {} }: Drawing): Record<string, Point> {
  const { tags, shapes } = seenIn(svg);
  return Object.fromEntries(
    Object.entries(joints).flatMap(([id, joint]) => {
      const part = tags.find((tag) => attribute(tag, 'id') === id);
      const points = shapes
        .filter(({ tag }) => part && chain(tag).includes(part))
        .flatMap(({ lines = [] }) => lines.flat());
      const off = ([x, y]: Point) => Math.hypot(x - joint[0], y - joint[1]);
      const [tip] = points.toSorted((a, b) => off(b) - off(a));
      return tip ? [[id, tip]] : [];
    }),
  );
}

/** Joints that are further than `most` from their own part, or from all else it could be fixed to. */
export function looseJoints({ id: name, svg, joints = {} }: Drawing, most: number): string[] {
  const { tags, shapes } = seenIn(svg);
  return Object.entries(joints).flatMap(([id, joint]) => {
    const part = tags.find((tag) => attribute(tag, 'id') === id);
    if (!part) return [];
    const isNear = ({ lines = [], width }: Shape) =>
      inside(joint, lines) || distance(joint, lines) <= most + width / 2;
    const own = shapes.filter(({ tag }) => chain(tag).includes(part));
    const others = shapes.filter(({ tag }) => !chain(tag).includes(part));
    const at = joint.map((one) => show(one, 0)).join(' ');
    // Two eyes have theirs between them.
    const box = /-eyes(-|$)/.test(id)
      ? boundsOf(own.flatMap(({ lines = [] }) => lines))
      : undefined;
    const [x, y] = joint;
    const isBetween = box && x >= box[0] && y >= box[1] && x <= box[2] && y <= box[3];
    if (!own.some(isNear) && !isBetween) {
      return [`${name}: "${id}" is not at its joint, ${at}: its end has to lie on that point`];
    }
    return others.length === 0 || others.some(isNear)
      ? []
      : [
          `${name}: "${id}" has nothing else at its joint, ${at}: the joint is where it lies on the next part, and it may not hang in the air`,
        ];
  });
}

/** Of what one sees of a drawing the part that is the outline of its shapes, not their colours. */
export function outlined(svg: string): number {
  const painted = seenShapes(svg).painted.map(({ fill, lines = [], ...one }) => {
    // A shape without a `fill` has a black one, and a line has nothing to fill.
    const isFilled = lines.some((line) => line.length > 2);
    return { ...one, lines, fill: isFilled ? fill : 'none' };
  });
  const isLine = (point: Point, { lines, stroke, width }: (typeof painted)[number]) =>
    stroke !== 'none' && distance(point, lines) <= width / 2;
  const box = boundsOf(painted.flatMap(({ lines }) => lines)) ?? [0, 0, 0, 0];
  const seen = allOver(box, 30, 30).flatMap((point) => {
    const top = painted.findLast(
      (one) => isLine(point, one) || (one.fill !== 'none' && inside(point, one.lines)),
    );
    // A line without a fill is what it shows, and so is ink around ink.
    const isInk = top?.stroke === 'var(--ink)' && !['none', top.stroke].includes(top.fill);
    return top ? [isInk && isLine(point, top)] : [];
  });
  return seen.filter(Boolean).length / Math.max(1, seen.length);
}

/** Lines of a stage that nobody can see. */
export function drawingFindings({ backdrop, things }: Stage): string[] {
  return [{ id: 'backdrop', svg: backdrop }, ...things].flatMap(({ id, svg }) =>
    drawing(svg)
      .shapes.filter(({ fill, run }) => fill === 'none' && run !== '')
      .flatMap((shape) => {
        const name = nameOf(shape.tag);
        if (isUnseen(shape)) {
          return [
            `${id}: ${name} has no fill and no line, so nobody can see it: give it a fill or a stroke, or take it out`,
          ];
        }
        return new Set(shape.run.split(' ')).size === 1
          ? [`${id}: ${name} has no length, so nobody can see it`]
          : [];
      }),
  );
}

const paint = ({ fill, stroke }: Shape) =>
  [fill !== 'none' && `fill ${fill}`, stroke !== 'none' && `stroke ${stroke}`]
    .filter(Boolean)
    .join(', ');

/** The colours of a drawing's first shape. */
export const paintOf = (svg: string) => drawing(svg).shapes.slice(0, 1).map(paint).join('');

/** What of an object can move by itself, told in lines: where it lies and what it turns around. */
export function partsOf({ svg, joints = {} }: Drawing): string[] {
  const { tags, shapes } = seenIn(svg);
  return tags.slice(1).flatMap((tag) => {
    const id = attribute(tag, 'id');
    if (!id) return [];
    const depth = chain(tag)
      .slice(1)
      .filter((one) => attribute(one, 'id')).length;
    const own = shapes.filter((one) => chain(one.tag).includes(tag));
    const joint = joints[id]?.map((one) => show(one, 1)).join(' ');
    const turns = joint === undefined ? '' : `, turns around "${joint}"`;
    return `${'  '.repeat(depth)}#${id}: ${edgesOf(own.flatMap(({ lines = [] }) => lines))}${turns}`;
  });
}

/** The large areas of the place with their colours, back to front. */
export const groundsOf = (svg: string): string[] => [
  ...new Set(
    drawing(svg)
      .shapes.filter((one) => painted(one) > ours().drawing.ground * FRAME.width * FRAME.height)
      .map((shape) => `${paint(shape)}: ${edgesOf(shape.lines ?? [])}`),
  ),
];
