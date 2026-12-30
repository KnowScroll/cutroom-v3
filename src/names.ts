/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
// Where the names of a scene stand. Its writer says only which part each one belongs to. The two
// functions run in the page, which gets their text: they use nothing from outside themselves.

type Point = [number, number];

/**
 * What is drawn, over the moments of a scene: each frame in which something moves is one, and each
 * time that all stands still.
 */
export interface Drawn {
  /** Points all over it in px of the frame, x and y in turn, at each moment; none if it is empty. */
  points: number[][];
  /** How much of a line or a surface each point stands for, in px. */
  weights: number[];
  /** Whether it can be seen, at each moment. */
  shown: boolean[];
  /** Half the width of its line. */
  half: number;
  /** The edge of its surface: which of its points are joined by it. None of a mere line. */
  edges: [number, number][];
}
export interface Name {
  /** Its width and height on one line and, when it has more than one word, on two. */
  sizes: Point[];
  /** Which of the drawn things its part is made of; none when there is no such part. */
  part: number[];
  /** How far its part is turned at each moment, in radians. */
  turns: number[];
  shown: boolean[];
  /** How it stood as the scene before ended, when it was there then and is there at the start of this. */
  was?: { size: Point; name: Point; part: Point } | undefined;
}
export interface Edges {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
/** Where names may stand, and how far from their parts and from each other (src/room.ts). */
export interface NameRoom extends Edges {
  gap: number;
  apart: number;
  line: Point;
}
export interface Place {
  size: Point;
  /** The middle of the name, and the point of its part that it belongs to, at each moment. */
  at: { name: Point; part: Point }[];
  /** How far from the middle of the name its line ends, at each moment. */
  ends: number[];
  /** It stands so far off that a line has to lead to its part. */
  line: boolean;
}
/** The places of a scene's names; `moments` says for each of its frames which one of `at` it is. */
export interface Placed {
  moments: number[];
  places: Place[];
}

/**
 * A place is a point of the part, a direction and a distance, one for the whole scene, so a name never
 * changes sides. `lasts`: frames of each moment; `calm`: moments of one frame around a movement; no
 * line leads out of `open`. A page has 10 s to load: the more there is to look at, the fewer places
 * are tried, by count and never by the clock, so that the page is the same every time.
 */
export function placesFor(
  names: Name[],
  drawn: Drawn[],
  lasts: number[],
  calm: number,
  room: NameRoom,
  open: Edges,
): Place[] {
  const { gap, apart } = room;
  const [bareBelow, lineAbove] = room.line;
  /** In px: how much further off a name may be. */
  const FURTHER = [0, 40, 90, 150, 220, 300];
  /** What a place costs, in px of distance. */
  const COST = {
    /** Lying on its part, or on another name. */
    covers: 5000,
    /** Standing as near to the part of another name as to its own; with a line, nearer to it. */
    mistaken: 400,
    /** Its line running over the part of another name. */
    tangled: 200,
    /** Standing nearer to anything else than to its part. */
    unclear: 60,
    /** Each px of what it lies on. */
    crosses: 1,
    /** Each px from the middle of its part. */
    aside: 0.4,
    line: 40,
    twoLines: 30,
    /** Each px of its way. */
    moves: 0.1,
    /** Standing elsewhere than the scene before has left it, and as much again on the other side. */
    jumps: 150,
  };

  interface Try {
    size: Point;
    /** The point of its part, by its thing and its place in the list of points. */
    from: [number, number] | undefined;
    angle: number;
    turns: boolean;
    further: number;
    /** How far that point is from the middle of its part. */
    aside: number;
    cost: number;
    /** Whether a line may lead to that point. */
    leads: boolean;
    line: boolean;
    /** Where the name is at every moment. */
    way?: Point[];
  }
  // A place is judged whenever something has moved this far, in px: less than gap / 2 between two.
  const STEP = 3;
  const looked: number[] = [];
  /** For how many frames what is seen at a moment holds. */
  const holds = lasts.map(() => 0);
  for (const [moment, frames] of lasts.entries()) {
    const last = looked[looked.length - 1];
    const same = (one: { shown: boolean[] }) => one.shown[moment] === one.shown[last ?? 0];
    // A name starts before its part and stops after it.
    const still = ({ points }: Drawn) =>
      [-calm, 0, calm].every((by) => {
        const [now = [], then = []] = [moment, last ?? 0].map(
          (at) => points[Math.max(0, Math.min(lasts.length - 1, at + by))],
        );
        return now.every((value, i) => Math.abs(value - (then[i] ?? 0)) < STEP);
      });
    if (
      last === undefined ||
      !names.every(same) ||
      !drawn.every((one) => same(one) && still(one))
    ) {
      looked.push(moment);
    }
    const at = looked[looked.length - 1] ?? 0;
    holds[at] = (holds[at] ?? 0) + frames;
  }
  const many = names.length * drawn.reduce((sum, { weights }) => sum + weights.length, 0);
  const isNamed = drawn.map((_, i) => names.some(({ part }) => part.includes(i)));
  const timeOf = (moments: number[]) => moments.reduce((sum, i) => sum + (holds[i] ?? 0), 0);
  /** The share of the time that some moments take, and more for there being one at all. */
  const share = (some: number[], all: number[]) =>
    some.length > 0 ? 0.2 + timeOf(some) / timeOf(all) : 0;
  const held = (value: number, low: number, high: number) =>
    low > high ? (low + high) / 2 : Math.min(high, Math.max(low, value));

  const partAt = ({ from }: Try, moment: number): Point => {
    const points = from && drawn[from[0]]?.points[moment];
    const at = 2 * (from?.[1] ?? 0);
    return [
      points?.[at] ?? (room.left + room.right) / 2,
      points?.[at + 1] ?? (room.top + room.bottom) / 2,
    ];
  };
  const besideAt = (name: Name, one: Try, moment: number): Point => {
    const [x, y] = partAt(one, moment);
    const [width, height] = one.size;
    const angle = one.angle + (one.turns ? (name.turns[moment] ?? 0) : 0);
    const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
    const half = one.from ? (drawn[one.from[0]]?.half ?? 0) : 0;
    const off = (Math.abs(dx) * width + Math.abs(dy) * height) / 2 + half + gap + one.further;
    return [
      held(x + dx * off, room.left + width / 2, room.right - width / 2),
      held(y + dy * off, room.top + height / 2, room.bottom - height / 2),
    ];
  };

  /** Where a name is at every moment: beside its part, its turns and stops made round. */
  const wayOf = (name: Name, one: Try): Point[] => {
    const raw = lasts.map((_, moment) => besideAt(name, one, moment));
    // The sum of all before each moment: the mean of any stretch is then one step away.
    const sums: Point[] = [[0, 0]];
    for (const [x, y] of raw) {
      const [a, b] = sums[sums.length - 1] ?? [0, 0];
      sums.push([a + x, b + y]);
    }
    return raw.map((middle, moment) => {
      if (lasts[moment] !== 1) return middle;
      const [from, to] = [Math.max(0, moment - calm), Math.min(raw.length, moment + calm + 1)];
      const [[a, b], [c, d]] = [sums[from] ?? middle, sums[to] ?? middle];
      return [(c - a) / (to - from), (d - b) / (to - from)];
    });
  };

  /**
   * Gives a try its cost over some moments, and a line when that is cheaper or it stands far off.
   * `middle` is that of its part at the first of them.
   */
  const judge = (name: Name, one: Try, moments: number[], middle: number[]) => {
    const [width, height] = [one.size[0] / 2, one.size[1] / 2];
    const cost = (each: number, some: number[]) => each * share(some, moments);
    const middles = moments.map((moment) => one.way?.[moment] ?? besideAt(name, one, moment));
    /** How far it is from its part. */
    const nears = moments.map((moment, i) => {
      const [x, y] = middles[i] ?? [0, 0];
      let near = Infinity;
      for (const thing of name.part) {
        const { points = [], half = 0 } = drawn[thing] ?? {};
        const at = points[moment] ?? [];
        // Once it covers its part, how far is of no matter.
        for (let k = 0; k < at.length && near >= gap / 2; k += 2) {
          const dx = Math.max(0, Math.abs((at[k] ?? 0) - x) - width);
          const dy = Math.max(0, Math.abs((at[k + 1] ?? 0) - y) - height);
          near = Math.min(near, Math.sqrt(dx * dx + dy * dy) - half);
        }
      }
      return near;
    });
    const covers = moments.filter((_, i) => (nears[i] ?? 0) < gap / 2);
    one.cost = cost(COST.covers, covers);
    // It is taken only if there is no other: what else is wrong with it need not be known.
    if (covers.length > 0) return;

    const mistaken: number[] = [];
    const unclear: number[] = [];
    const nearer: number[] = [];
    const tangled: number[] = [];
    let [crosses, away, most] = [0, 0, 0];
    for (const [step, moment] of moments.entries()) {
      const frames = holds[moment] ?? 0;
      const near = nears[step] ?? 0;
      const [x, y] = middles[step] ?? [0, 0];
      const [toX, toY] = partAt(one, moment);
      const [wayX, wayY] = [toX - x, toY - y];
      const reach = Math.hypot(wayX, wayY);
      const under = Math.min(width / Math.abs(wayX), height / Math.abs(wayY));
      // How far it is from the part of any other name, and from anything that is not its part.
      let [other, any] = [Infinity, Infinity];
      let tangle = reach * (1 - under) < 40;
      for (const [i, { points, weights, shown, half }] of drawn.entries()) {
        const own = name.part.includes(i);
        if (!own && !shown[moment]) continue;
        const named = own || (isNamed[i] ?? false);
        const at = points[moment] ?? [];
        for (let k = 0; k < at.length; k += 2) {
          const px = (at[k] ?? 0) - x;
          const py = (at[k + 1] ?? 0) - y;
          const dx = Math.max(0, Math.abs(px) - width);
          const dy = Math.max(0, Math.abs(py) - height);
          const off = Math.sqrt(dx * dx + dy * dy) - half;
          if (!own) {
            if (off < 4) crosses += frames * (weights[k / 2] ?? 0);
            if (named) other = Math.min(other, off);
            any = Math.min(any, off);
          }
          if (!named || tangle || off < 0) continue;
          // The line runs over it, or ends close to what is not its part.
          const along = (px * wayX + py * wayY) / reach;
          const beside = Math.abs(px * wayY - py * wayX) / reach;
          tangle =
            (along > 0 && along < reach - 25 - half && beside < 8 + half) ||
            (!own && Math.hypot(px - wayX, py - wayY) < 30 + half);
        }
      }
      if (other < near + gap) mistaken.push(moment);
      if (any < near) unclear.push(moment);
      if (tangle) tangled.push(moment);
      // Two parts that share a corner can be equally near.
      if (other < near - 1) nearer.push(moment);
      if (near === Infinity) continue;
      away += frames * Math.max(0, near - gap);
      most = Math.max(most, near);
    }
    const bare = cost(COST.mistaken, mistaken) + cost(COST.unclear, unclear);
    const led = COST.line + cost(COST.mistaken, nearer) + cost(COST.tangled, tangled);
    one.line = one.leads && (most > lineAbove || (most > bareBelow && led < bare));
    one.cost += (one.line ? led : bare) + (COST.crosses * crosses + away) / timeOf(moments);
    // A line says more when it leads to the middle.
    one.cost += COST.aside * one.aside * (one.line ? 2 : 1);
    if (one.size[1] > (name.sizes[0]?.[1] ?? 0)) one.cost += COST.twoLines;
    for (const [i, [x, y]] of middles.entries()) {
      const [toX, toY] = middles[i + 1] ?? [x, y];
      one.cost += COST.moves * Math.hypot(toX - x, toY - y);
    }
    if (name.was) {
      const [[x, y] = [0, 0], [wasX, wasY]] = [middles[0], name.was.name];
      const [midX = 0, midY = 0] = middle;
      const [dx, dy, wasDx, wasDy] = [x - midX, y - midY, wasX - midX, wasY - midY];
      // 1 on the same side of its part, -1 on the other. What stood in the middle was on none.
      const same =
        (dx * wasDx + dy * wasDy) / (Math.hypot(dx, dy) * Math.hypot(wasDx, wasDy) || Infinity);
      if (Math.hypot(x - wasX, y - wasY) > 2) one.cost += COST.jumps * (1.5 - same / 2);
    }
  };

  /** The places for a name with what each costs by itself, the cheapest first. */
  const triesFor = (name: Name): Try[] => {
    const moments = looked.filter((moment) => name.shown[moment]);
    const points = name.part.flatMap((thing) =>
      (drawn[thing]?.weights ?? []).map((_, i): [number, number] => [thing, i]),
    );
    const seen = points.filter(([thing, i]) =>
      moments.every((moment) => {
        const [x = 0, y = 0] = drawn[thing]?.points[moment]?.slice(2 * i, 2 * i + 2) ?? [];
        return x > open.left && x < open.right && y > open.top && y < open.bottom;
      }),
    );
    const leads = seen.length > 0;
    const all = leads ? seen : points;
    const long = all.reduce((sum, [thing, i]) => sum + (drawn[thing]?.weights[i] ?? 0), 0);
    // A small part has few points that differ.
    const some = Math.min(
      Math.max(3, Math.min(9, Math.floor(25_000 / many))),
      Math.ceil(long / 40),
      all.length,
    );
    const from = Array.from(
      { length: some },
      (_, i) => all[Math.floor(((i + 0.5) * all.length) / some)],
    );
    const first = name.part.flatMap((thing) => drawn[thing]?.points[moments[0] ?? 0] ?? []);
    const middle = [0, 1].map(
      (odd) =>
        first.reduce((sum, value, i) => sum + (i % 2 === odd ? value : 0), 0) / points.length,
    );
    const turning = name.turns.some((turn) => Math.abs(turn - (name.turns[0] ?? 0)) > 0.02);

    const tries: Try[] = [];
    // All are judged by a few moments, those at which much stands still among them, and by every one
    // only until enough are found that stay clear.
    const judged = Math.max(40, Math.min(1000, 10_000_000 / (many * moments.length)));
    const few = moments.filter(
      (moment, i) => i % Math.ceil(moments.length / 5) === 0 || (holds[moment] ?? 0) > 10,
    );
    const add = (one: Pick<Try, 'size' | 'from' | 'angle' | 'turns' | 'further'>) => {
      const added: Try = { ...one, aside: 0, cost: 0, leads, line: false };
      const [x, y] = partAt(added, moments[0] ?? 0);
      if (one.from) added.aside = Math.hypot(x - (middle[0] ?? 0), y - (middle[1] ?? 0));
      judge(name, added, few, middle);
      tries.push(added);
    };
    if (name.was) {
      const { size, name: at, part } = name.was;
      const start = moments[0] ?? 0;
      const from = (to: Point, [thing, i]: [number, number]) => {
        const [x = 0, y = 0] = drawn[thing]?.points[start]?.slice(2 * i, 2 * i + 2) ?? [];
        return [to[0] - x, to[1] - y] as const;
      };
      let [near, nearest]: [number, [number, number] | undefined] = [Infinity, undefined];
      for (const point of all) {
        const off = Math.hypot(...from(part, point));
        if (off < near) [near, nearest] = [off, point];
      }
      if (nearest) {
        const [dx, dy] = from(at, nearest);
        const long = Math.hypot(dx, dy) || 1;
        const under = (Math.abs(dx / long) * size[0] + Math.abs(dy / long) * size[1]) / 2;
        const further = long - under - (drawn[nearest[0]]?.half ?? 0) - gap;
        add({ size, from: nearest, angle: Math.atan2(dy, dx), turns: false, further });
      }
    }
    for (const point of from.length > 0 ? from : [undefined]) {
      for (const size of name.sizes) {
        for (let side = 0; side < 16; side += 1) {
          for (const turns of turning ? [false, true] : [false]) {
            for (const further of FURTHER) {
              add({ size, from: point, angle: (side * Math.PI) / 8, turns, further });
            }
          }
        }
      }
    }
    const best: Try[] = [];
    let clear = 0;
    for (const one of tries.sort((a, b) => a.cost - b.cost)) {
      one.way = wayOf(name, one);
      judge(name, one, moments, middle);
      best.push(one);
      if (one.cost < COST.covers / 5) clear += 1;
      if (clear === 100 || best.length > judged) break;
    }
    return best.sort((a, b) => a.cost - b.cost);
  };

  /**
   * How far the line of a name goes on its way to the point of its part: to the edge of the first
   * surface of the part that it meets. It never runs over a face.
   */
  const endOf = (name: Name, one: Try, moment: number): number => {
    const [x, y] = one.way?.[moment] ?? [0, 0];
    const [toX, toY] = partAt(one, moment);
    const [wayX, wayY] = [toX - x, toY - y];
    const reach = Math.hypot(wayX, wayY);
    const under =
      (reach * Math.min(one.size[0] / Math.abs(wayX), one.size[1] / Math.abs(wayY))) / 2;
    let end = reach;
    for (const thing of name.part) {
      const { points = [], half = 0, edges = [] } = drawn[thing] ?? {};
      const at = points[moment] ?? [];
      for (const edge of edges) {
        // How far along the way its two ends are, and how far beside it.
        const [[a, b], [c, d]] = edge.map((k): Point => {
          const [px, py] = [(at[2 * k] ?? 0) - x, (at[2 * k + 1] ?? 0) - y];
          return [(px * wayX + py * wayY) / reach, (px * wayY - py * wayX) / reach];
        }) as [Point, Point];
        if (b > 0 === d > 0) continue;
        const crossed = (a * d - c * b) / (d - b) - half;
        if (crossed > under) end = Math.min(end, crossed);
      }
    }
    return end;
  };

  /** Whether the straight way between two points runs through a name. */
  const through = (a: Point, b: Point, middle: Point, size: Point): boolean => {
    let [from, to] = [0, 1];
    for (const i of [0, 1] as const) {
      const edges = [-0.5, 0.5].map((half) => (middle[i] + half * size[i] - a[i]) / (b[i] - a[i]));
      [from, to] = [Math.max(from, Math.min(...edges)), Math.min(to, Math.max(...edges))];
    }
    return from < to;
  };

  /** For how much of their time two names lie on each other, or the line of one on the other. */
  const touching = (a: Name, one: Try, b: Name, other: Try): number => {
    const both = looked.filter((moment) => a.shown[moment] && b.shown[moment]);
    const wrong = both.filter((moment) => {
      const [p = [0, 0], q = [0, 0]] = [one.way?.[moment], other.way?.[moment]];
      return (
        (Math.abs(p[0] - q[0]) < (one.size[0] + other.size[0]) / 2 + apart &&
          Math.abs(p[1] - q[1]) < (one.size[1] + other.size[1]) / 2 + apart) ||
        (other.line && through(q, partAt(other, moment), p, one.size)) ||
        (one.line && through(p, partAt(one, moment), q, other.size))
      );
    });
    return share(wrong, both);
  };

  /** Every order in which the names can choose. */
  const orders = (left: number[]): number[][] =>
    left.length < 2
      ? [left]
      : left.flatMap((one) => orders(left.filter((i) => i !== one)).map((rest) => [one, ...rest]));
  const given = names.map((_, i) => i);
  const tries = names.map(triesFor);
  let best: { cost: number; chosen: Map<number, Try> } | undefined;
  // Each name in turn takes the best place that those before it leave.
  for (const order of names.length > 4 ? [given] : orders(given)) {
    const chosen = new Map<number, Try>();
    let sum = 0;
    for (const i of order) {
      const name = names[i];
      let [least, found]: [number, Try | undefined] = [Infinity, undefined];
      for (const one of (name && tries[i]) ?? []) {
        if (!name || one.cost >= least) break;
        let cost = one.cost;
        for (const [k, other] of chosen) {
          const taken = names[k];
          if (taken) cost += COST.covers * touching(name, one, taken, other);
        }
        if (cost < least) [least, found] = [cost, one];
      }
      if (found) chosen.set(i, found);
      sum += least;
    }
    if (!best || sum < best.cost) best = { cost: sum, chosen };
  }
  return names.flatMap((name, i) => {
    const one = best?.chosen.get(i);
    if (!one?.way) return [];
    // Rounded, so that what stands still is the same to the last digit.
    const hundredths = (value: number) => Math.round(value * 100) / 100;
    const round = ([x, y]: Point): Point => [hundredths(x), hundredths(y)];
    const at = one.way.map((middle, moment) => ({
      name: round(middle),
      part: round(partAt(one, moment)),
    }));
    // Where every place was taken, a line may still run over another name: then there is none.
    const over = [...(best?.chosen ?? [])].some(
      ([k, other]) =>
        k !== i &&
        at.some(({ name: from, part }, moment) => {
          const middle = other.way?.[moment];
          const both = name.shown[moment] && names[k]?.shown[moment];
          return both && middle && through(from, part, middle, other.size);
        }),
    );
    const line = one.line && !over;
    const ends = line ? at.map((_, moment) => hundredths(endOf(name, one, moment))) : [];
    return [{ size: one.size, at, ends, line }];
  });
}

/** What of GSAP's timeline is used here. */
interface Timeline {
  time: (seconds: number, quiet: boolean) => unknown;
  fromTo: (target: object, from: object, to: object, at: number) => unknown;
  getChildren: () => { vars: Record<string, unknown>; targets: () => unknown[] }[];
}

/**
 * Goes through each scene once, frame by frame, and then adds the names' movement to the timeline, so
 * the page shows the same at a moment whichever way it got there. A scene in which it fails keeps its
 * names hidden. What it returns, by scene, is `known` for the same page opened again.
 */
export function placeNames(
  tl: Timeline,
  scenes: { id: string; start: number; duration: number }[],
  /** The room, and the frame itself. */
  frame: NameRoom & { width: number; height: number; fps: number },
  /** What the page itself changes in form. */
  formed: Element[],
  known: Partial<Record<string, Placed>> = {},
): Record<string, Placed> {
  const found: Record<string, Placed> = {};
  const NOT_DRAWN = 'defs, clipPath, mask, marker, pattern, symbol';
  /** In frames: how long before a movement of its part a name starts, and stops after it. */
  const CALM = 6;
  /** What tweens change in form, not only in place: it is measured anew at every moment. */
  const changing = new Set<unknown>([
    ...formed,
    ...tl.getChildren().flatMap((tween) => {
      const steps = [tween.vars, tween.vars['keyframes']].flat();
      const forms = steps.some(
        (step) => step instanceof Object && ['attr', 'width', 'height'].some((key) => key in step),
      );
      return forms ? tween.targets() : [];
    }),
  ]);

  /** The names that are there as a scene ends, by their part and text. */
  let left = new Map<string, Name['was']>();
  const findPlaces = (
    scene: HTMLElement,
    tags: HTMLElement[],
    start: number,
    duration: number,
    before: typeof left,
  ): Placed => {
    /** Everything that holds an element, itself first, up to the scene. */
    const holders = (one: Element): Element[] =>
      one === scene || !one.parentElement ? [] : [one, ...holders(one.parentElement)];
    /** A style that is kept shows what holds at the moment it is read. */
    const seen = (one: Element) => {
      const styles = holders(one).map((holder) => getComputedStyle(holder));
      return () => styles.every(({ opacity }) => Number(opacity) > 0.01);
    };
    const parts = tags.map((tag) => {
      const part = document.getElementById(tag.dataset['part'] ?? '');
      const drawn = part && scene.contains(part) && !part.closest(`.tag, .words, ${NOT_DRAWN}`);
      return drawn ? part : undefined;
    });
    const isLine = (one: Element) => one instanceof SVGGeometryElement;
    const shapes = [...scene.querySelectorAll('svg *')].filter(
      (one) => (isLine(one) || one instanceof SVGUseElement) && !one.closest(NOT_DRAWN),
    );
    // A part without any, such as a piece of html, counts itself.
    for (const part of parts) {
      if (part && !shapes.some((one) => part.contains(one))) shapes.push(part);
    }
    // In px between two points of a line: more where there is much of it.
    const lengths = shapes.filter(isLine).map((shape) => Math.min(2000, shape.getTotalLength()));
    const apart = Math.max(25, Math.min(50, lengths.reduce((sum, one) => sum + one, 0) / 800));

    /** Points along a line and inside a filled shape; of one that changes always as many. */
    const measure = (shape: SVGGeometryElement, style: CSSStyleDeclaration, changes: boolean) => {
      const local: Point[] = [];
      const weights: number[] = [];
      const edges: Drawn['edges'] = [];
      const length = shape.getTotalLength();
      // A browser refuses to give a point of an empty line. Such a shape is not drawn.
      if (length === 0) return undefined;
      const pieces = changes ? 40 : Math.min(80, Math.ceil(length / apart));
      for (let i = 0; i <= pieces; i += 1) {
        const { x, y } = shape.getPointAtLength((length * i) / pieces);
        local.push([x, y]);
        weights.push(length / pieces);
      }
      if (style.fill === 'none') return { local, weights, edges };
      // Not from one piece of a path to the next one.
      for (const [i, [x, y]] of local.entries()) {
        const [nextX, nextY] = local[i + 1] ?? [Infinity, 0];
        if (Math.hypot(nextX - x, nextY - y) < (1.01 * length) / pieces) edges.push([i, i + 1]);
      }
      if (edges.length === pieces) edges.push([pieces, 0]);
      // Close enough that a name inside the shape has some of them under it.
      const { x, y, width, height } = shape.getBBox();
      const cell = Math.max(1.6 * apart, Math.sqrt((width * height) / 200));
      const [across, down] = changes ? [8, 8] : [width / cell, height / cell];
      for (let i = 0.5; i < across; i += 1) {
        for (let j = 0.5; j < down; j += 1) {
          const point = new DOMPoint(x + (i * width) / across, y + (j * height) / down);
          const inside = shape.isPointInFill(point);
          if (inside) local.push([point.x, point.y]);
          else if (changes) local.push(local[0] ?? [x, y]);
          if (inside || changes) weights.push(cell / 6);
        }
      }
      return { local, weights, edges };
    };
    const things = shapes.map((shape) => {
      const [style, changes] = [getComputedStyle(shape), changing.has(shape)];
      const form = isLine(shape) ? measure(shape, style, changes) : undefined;
      return { shape, style, changes, written: '', half: 0, form, seen: seen(shape) };
    });

    const names = tags.map((tag, i): Name => {
      const part = things.flatMap(({ shape }, k) => (parts[i]?.contains(shape) ? [k] : []));
      return { sizes: [[0, 0]], part, turns: [], shown: [] };
    });
    const visible = tags.map(seen);

    const frames: {
      places: number[][];
      shown: boolean[];
      seen: boolean[];
      forms: (ReturnType<typeof measure> | null)[];
    }[] = [];
    // GSAP does nothing when asked for the time it is at, so what is set at 0 would be missed.
    tl.time(start + 0.001, true);
    for (let i = 0; i < duration * frame.fps - 0.001; i += 1) {
      tl.time(start + i / frame.fps, true);
      const places = shapes.map((shape) => {
        if (!isLine(shape)) {
          const { x, y, width, height } = shape.getBoundingClientRect();
          return [width, 0, 0, height, x, y];
        }
        const { a, b, c, d, e, f } = shape.getScreenCTM() ?? new DOMMatrix();
        return [a, b, c, d, e, f];
      });
      for (const one of things) {
        const { stroke, strokeWidth } = one.style;
        if (stroke !== 'none') one.half = Math.max(one.half, Number.parseFloat(strokeWidth) / 2);
        // To measure is what takes the time here, and most of the time nothing has changed.
        const written = one.changes ? one.shape.outerHTML : '';
        if (written !== one.written && isLine(one.shape)) {
          one.form = measure(one.shape, one.style, true) ?? one.form;
        }
        one.written = written;
      }
      frames.push({
        places,
        shown: visible.map((one) => one()),
        seen: things.map((one) => one.seen()),
        forms: things.map(({ changes, form }) => (changes && form) || null),
      });
      for (const [k, tag] of tags.entries()) {
        const size = names[k]?.sizes[0];
        if (!size) continue;
        size[0] = Math.max(size[0], Math.ceil(tag.getBoundingClientRect().width));
        size[1] = Math.max(size[1], tag.offsetHeight);
      }
    }

    // What has no line of its own counts as its box, if it ever has a size.
    for (const [k, one] of things.entries()) {
      const size = Math.max(
        ...frames.map(({ places }) => Math.max(...(places[k] ?? []).slice(0, 4))),
      );
      if (isLine(one.shape) || size === 0) continue;
      const steps = Math.max(2, Math.min(12, Math.ceil(size / 90)));
      const at = Array.from({ length: steps + 1 }, (_, i) => i / steps);
      const local = at.flatMap((x) => at.map((y): Point => [x, y]));
      const [end, last] = [steps, local.length - 1];
      const edges: Drawn['edges'] = [
        [0, end],
        [end, last],
        [last, last - end],
        [last - end, 0],
      ];
      one.form = { local, weights: local.map(() => 20), edges };
    }
    // Before it has a form, a shape has the first that it gets.
    const locals = things.map(
      ({ form }, k) => frames.find(({ forms }) => forms[k])?.forms[k] ?? form,
    );
    const drawn = things.map(({ form, half }): Drawn => ({
      points: [],
      weights: form?.weights ?? [],
      shown: [],
      half,
      edges: form?.edges ?? [],
    }));

    // Scenes stand still for most of their time, and there one moment is enough.
    const said = frames.map((one) => JSON.stringify(one));
    const moments: number[] = [];
    const lasts: number[] = [];
    for (const [i, { places, shown, seen: drawnNow, forms }] of frames.entries()) {
      const around = said.slice(Math.max(0, i - CALM - 1), i + CALM + 1);
      if (i > 0 && around.every((one) => one === said[i])) {
        moments.push(lasts.length - 1);
        lasts.push((lasts.pop() ?? 0) + 1);
        continue;
      }
      moments.push(lasts.length);
      lasts.push(1);
      for (const [k, [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0]] of places.entries()) {
        drawn[k]?.shown.push(drawnNow[k] ?? true);
        const { local = [] } = forms[k] ?? locals[k] ?? {};
        drawn[k]?.points.push(local.flatMap(([x, y]) => [a * x + c * y + e, b * x + d * y + f]));
      }
      for (const [k, name] of names.entries()) {
        const [a = 1, b = 0, c = 0, d = 1] = places[name.part[0] ?? -1] ?? [];
        const last = name.turns.at(-1) ?? 0;
        // Only a thing that keeps its form is turned: one that is mirrored or squeezed is not.
        const whole = Math.hypot(a, b) > 0.05 && Math.hypot(a - d, b + c) < 0.01;
        const turn = whole ? Math.atan2(b, a) : last;
        name.turns.push(turn + 2 * Math.PI * Math.round((last - turn) / (2 * Math.PI)));
        name.shown.push(shown[k] ?? true);
      }
    }

    const words = scene.querySelector<HTMLElement>(':scope > .words');
    const formula = scene.querySelector<HTMLElement>(':scope > .formula');
    const open = {
      left: 0,
      right: frame.width,
      top: words ? words.offsetTop + words.offsetHeight : 0,
      bottom: formula ? formula.offsetTop : frame.height,
    };
    const room = {
      ...frame,
      top: Math.max(open.top, frame.top) + frame.apart,
      bottom: Math.min(open.bottom, frame.bottom) - frame.apart,
    };
    for (const [k, tag] of tags.entries()) {
      const name = names[k];
      const [wide, high] = name?.sizes[0] ?? [0, 0];
      const line = Number.parseFloat(getComputedStyle(tag).lineHeight);
      tag.style.setProperty('--wide', 'min-content');
      let width = tag.offsetWidth;
      while (width < wide && tag.offsetHeight > high + 1.5 * line) {
        width += 8;
        tag.style.setProperty('--wide', `${String(width)}px`);
      }
      if (width < wide) name?.sizes.push([width, tag.offsetHeight]);
      // One that never shows has no moment to look at.
      if (name && !name.shown.includes(true)) name.shown.fill(true);
    }

    const keyOf = (tag: HTMLElement | undefined) =>
      `${(tag?.dataset['part'] ?? '').slice(scene.id.length)} ${tag?.textContent ?? ''}`;
    for (const [k, name] of names.entries()) {
      if (name.shown[0]) name.was = before.get(keyOf(tags[k]));
    }
    const places = placesFor(names, drawn, lasts, CALM, room, open);
    left = new Map(
      places.flatMap(({ size, at }, k) => {
        const last = names[k]?.shown.at(-1) ? at.at(-1) : undefined;
        return last ? [[keyOf(tags[k]), { size, ...last }]] : [];
      }),
    );
    return { moments, places };
  };
  /** Lets the timeline move the names from place to place. */
  const moveNames = (tags: HTMLElement[], { moments, places }: Placed, start: number) => {
    const put = (moment: number) => {
      const [i, next] = [Math.floor(moment), Math.ceil(moment)].map((one) => moments[one] ?? 0);
      const between = ([x, y]: Point, [toX, toY]: Point): Point => [
        x + (toX - x) * (moment % 1),
        y + (toY - y) * (moment % 1),
      ];
      for (const [k, { size, at, ends, line }] of places.entries()) {
        const [a, b] = [at[i ?? 0], at[next ?? 0]];
        const style = tags[k]?.style;
        if (!a || !b || !style) continue;
        const [x, y] = between(a.name, b.name);
        style.setProperty('--wide', `${String(size[0])}px`);
        style.setProperty('--x', `${(x - size[0] / 2).toFixed(2)}px`);
        style.setProperty('--y', `${(y - size[1] / 2).toFixed(2)}px`);
        if (!line) continue;
        const [toX, toY] = between(a.part, b.part);
        const way = Math.hypot(toX - x, toY - y);
        // The share of the way that lies under the name.
        const under = Math.min(size[0] / Math.abs(toX - x), size[1] / Math.abs(toY - y)) / 2;
        style.setProperty('--turn', `${Math.atan2(toY - y, toX - x).toFixed(4)}rad`);
        style.setProperty('--from', `${(way * under).toFixed(2)}px`);
        const [end = way, then = end] = [ends[i ?? 0], ends[next ?? 0]];
        const long = end + (then - end) * (moment % 1) - way * under;
        style.setProperty('--long', `${Math.max(0, long).toFixed(2)}px`);
      }
    };
    put(0);
    const still = (moment: number, than: number) =>
      places.every(({ at }) => {
        const [a, b] = [at[moments[moment] ?? 0], at[moments[than] ?? 0]];
        return JSON.stringify(a) === JSON.stringify(b);
      });
    // A video frame is drawn anew wherever a tween runs, so it runs only while a name moves.
    const last = moments.length - 1;
    let [from, to] = [0, last];
    while (from < last && still(from + 1, 0)) from += 1;
    while (to > from && still(to - 1, last)) to -= 1;
    if (to === from) return;
    const mover = {
      get at() {
        return from;
      },
      set at(moment: number) {
        put(moment);
      },
    };
    tl.fromTo(
      mover,
      { at: from },
      { at: to, duration: (to - from) / frame.fps, ease: 'none', immediateRender: false },
      start + from / frame.fps,
    );
  };

  for (const { id, start, duration } of scenes) {
    const scene = document.getElementById(id);
    const tags = [...(scene?.querySelectorAll<HTMLElement>(':scope > .tag') ?? [])];
    const show = (how: string) => {
      for (const tag of tags) tag.style.setProperty('--shown', how);
    };
    const before = left;
    left = new Map();
    if (!scene || tags.length === 0) continue;
    try {
      show('block');
      const placed = known[id] ?? findPlaces(scene, tags, start, duration, before);
      moveNames(tags, placed, start);
      found[id] = placed;
    } catch (e) {
      show('none');
      console.warn(`The names of #${id} are left out, for they could not be placed: ${String(e)}`);
    }
  }
  tl.time(0, true);
  return found;
}
