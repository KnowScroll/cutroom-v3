import { z } from 'zod';
import { throughOf } from './acts.ts';
import type { Look } from './page.ts';
import { roomOf } from './room.ts';
import type { Plan, PlanScene, Standings } from './tale.ts';
import type { Sides } from './states.ts';

export const SIZES = ['tall', 'middle', 'small', 'number'] as const;
export const SPOTS = [
  ...(['left', 'middle', 'right'] as const),
  ...(['behind left', 'behind middle', 'behind right'] as const),
  ...(['high left', 'high middle', 'high right'] as const),
];
type Spot = (typeof SPOTS)[number];
const [FRONT, BEHIND, HIGH] = [/^(left|middle|right)$/, /^behind/, /^high/];

const sizeShape = z.object({
  /** Of its box, as parts of the height of a tall one beside it. */
  wide: z.number(),
  high: z.number(),
  /** How much of its box, across the middle and from the top down, is its face. */
  face: z.tuple([z.number(), z.number()]),
  /** How much of it, from the top down, stays clear of what the apps cover: face, hands, what it does. */
  clear: z.number(),
});
/** How large figures are and where they stand, in px of the frame where nothing else is said. */
export const figuresShape = z.object({
  /**
   * Where the feet of the nearest are. Below the clear part of the frame only legs and ground go
   * there (D25); set to the end of that part, nothing of a figure leaves it.
   */
  ground: z.number(),
  /** So far above the highest feet in a place its ground begins. */
  over: z.number(),
  /** How high one alone is at most. */
  alone: z.number(),
  /** How wide all in the front row are together, at most, */
  together: z.number(),
  /** and to which part of that they are pushed over each other when they are many. */
  overlap: z.number(),
  /** To leave every face free, all may be less large: until a tall one is only so high. */
  least: z.number(),
  /** All of a picture are down to this part as large where then nobody has to step aside in it. */
  steady: z.number(),
  /** In the biggest scene its main one is so much larger than anybody else in the reel. */
  nearest: z.number(),
  /** The row behind: how large it is, and how much higher it stands. */
  behind: z.object({ size: z.number(), up: z.number() }),
  /**
   * Where hands are, and what they hold: from the middle, as a part of the width, and from the top.
   * What lies farther out is air: it hides nobody.
   */
  hand: z.tuple([z.number(), z.number()]),
  /** As much of a face may lie behind others: only edges that touch. */
  hidden: z.number(),
  /** How wide the head of a person is drawn, as a part of its box: 190 of 500 in the owner's reels. */
  head: z.number(),
  sizes: z.object({ tall: sizeShape, middle: sizeShape, small: sizeShape, number: sizeShape }),
});

/** One of the cast at one moment. */
export interface Stand {
  id: string;
  /** Whose drawing it has: several alike share one. */
  of: string;
  mood: string | undefined;
  box: Sides;
  /** Its box without the air at its sides: what is behind this is not seen. */
  body: Sides;
  /** What has to be seen of it: its face, or the whole of a small thing. */
  face: Sides;
}

/** The names in the scenes of one of the cast: "cook-1" and "cook-2" when there are two. */
export const namesOf = ({ id, times }: Plan['cast'][number]): string[] =>
  times ? Array.from({ length: times }, (_, i) => `${id}-${String(i + 1)}`) : [id];
/** The one of the cast that a name in a scene means. */
export const memberOf = ({ cast }: Pick<Plan, 'cast'>, name: string) =>
  cast.find((one) => namesOf(one).includes(name));

/** Everybody at the start of each scene: as it says, or as the scene before has left them. */
export const startsOf = (scenes: PlanScene[]): Standings[] =>
  scenes.map(({ first }, i) => first ?? scenes[i - 1]?.last ?? {});

const areaOf = ({ left, right, top, bottom }: Sides) =>
  Math.max(0, right - left) * Math.max(0, bottom - top);
/** Of a face, how much lies under those in front of it. */
export function hiddenPart({ face }: Pick<Stand, 'face'>, inFront: Pick<Stand, 'body'>[]): number {
  const covered = inFront.map(({ body }) =>
    areaOf({
      left: Math.max(face.left, body.left),
      right: Math.min(face.right, body.right),
      top: Math.max(face.top, body.top),
      bottom: Math.min(face.bottom, body.bottom),
    }),
  );
  return Math.max(0, ...covered) / areaOf(face);
}

/** How large somebody is seen, whatever the form of his box: as the side of a square. */
export const bulkOf = ({ box }: Stand) => Math.sqrt(areaOf(box));
/** Who is seen as large as a scene makes its main one: he, or the one who holds him. */
export const actorOf = ({ main, last }: PlanScene) => {
  const at = last[main]?.at ?? '';
  return at in last ? at : main;
};

/** The start of a scene, or the end of one of its steps. */
interface Moment {
  scene: PlanScene;
  all: Standings;
}
/** Who comes nearer at one moment, how high a tall one would be there, and how far the others go back. */
interface Near {
  moment: Moment;
  id: string;
  tall: number;
  back: number;
}
/** Somebody at a place that was found for him. */
interface Placed extends Stand {
  /** Its face, its hands and what it does: what has to stay in the free part. */
  seen: Sides;
}
/** Somebody at one place, at all moments of a picture at which he is there. */
interface Piece {
  key: string;
  id: string;
  /** Empty when somebody holds it. */
  spot: Spot | '';
  /** The key of the one who holds it. */
  holder: string | undefined;
  /** The larger number is in front. */
  row: number;
  /** How high a tall one is there, and how much higher than the nearest he stands. */
  tall: number;
  up: number;
  moments: Moment[];
}

/** Whether the same ones are at the same spots of one scene. */
const isAlike = (a: Moment, b: Moment) => {
  const [one, other] = [a, b].map(({ all }) => Object.entries(all).map(([id, { at }]) => id + at));
  return a.scene === b.scene && String(one?.toSorted()) === String(other?.toSorted());
};

/** From left to right: behind the one at a side is nearer to the middle than he. */
const ORDER = [/^(high )?left/, /^behind left/, /middle/, /^behind right/, /^(high )?right/];
/** What is tried: places across for each, heights, and places in all before a height is given up. */
const [PLACES, HEIGHTS, TRIES] = [17, 16, 200];
/** Heights to try, the largest first. */
const heights = (from: number, to: number) =>
  Array.from({ length: HEIGHTS }, (_, i) => from * Math.min(1, to / from) ** (i / (HEIGHTS - 1)));

/**
 * Where everybody stands at the start of every scene and after each of its steps, back to front,
 * worked out from names alone: as large as all of a picture can be with every face and hand seen,
 * and as near to their spots.
 */
export function stillsOf(plan: Plan, look: Look): Stand[][][] {
  const { ground, alone, together, overlap, least, nearest, behind, hand, hidden, steady, sizes } =
    look.figures;
  const { names: clear, ...room } = roomOf(look);
  const [upper] = room.picture(false);
  const { top } = upper;
  const rightOf = (bottom: number) => (bottom <= upper.bottom ? upper.right : clear.right);
  const sizeOf = (id: string) => sizes[memberOf(plan, id)?.size ?? 'middle'];
  const bulk = (id: string) => Math.sqrt(sizeOf(id).wide * sizeOf(id).high);
  const spotOf = ({ scene, all }: Moment, id: string): Spot | undefined =>
    plan.places.find((place) => place.id === scene.in)?.spots[all[id]?.at ?? ''];
  const rowOf = (moment: Moment, row: RegExp) =>
    Object.keys(moment.all).filter((id) => row.test(spotOf(moment, id) ?? ''));

  // The scenes in which one picture goes on: what is seen first, and after each of their steps.
  const pictures: Moment[][] = [];
  for (const [i, start] of startsOf(plan.scenes).entries()) {
    const scene = plan.scenes[i];
    if (!scene) continue;
    if (scene.first || pictures.length === 0) pictures.push([{ scene, all: start }]);
    pictures.at(-1)?.push(...throughOf(scene, start).map((all) => ({ scene, all })));
  }

  /** The front spots that a place ever uses: one alone is in the middle, two are at the sides. */
  const front = new Map(
    plan.places.map(({ id }) => {
      const used = pictures
        .flat()
        .filter(({ scene }) => scene.in === id)
        .flatMap((moment) => rowOf(moment, FRONT).map((one) => spotOf(moment, one)));
      return [id, SPOTS.filter((spot) => used.includes(spot))];
    }),
  );
  /** Where a spot is, from 0 at the left to 1 at the right. */
  const across = (place: string, spot: Spot): number => {
    const used = front.get(place) ?? [];
    if (FRONT.test(spot)) return used.length < 2 ? 0.5 : used.indexOf(spot) / (used.length - 1);
    return spot.endsWith('left') ? 0 : spot.endsWith('right') ? 1 : 0.5;
  };

  function piecesOf(picture: Moment[], tall: number, near?: Near): Piece[] {
    const pieces = new Map<string, Piece>();
    const add = (moment: Moment, id: string): Piece => {
      const { scene, all } = moment;
      const nearer = near && isAlike(near.moment, moment) ? near : undefined;
      const [isNear, spot = '', at = ''] = [nearer?.id === id, spotOf(moment, id), all[id]?.at];
      // Only who stands somewhere holds something: so this ends, whoever is at whom.
      const holder = spot === '' && spotOf(moment, at) ? add(moment, at) : undefined;
      const isBehind = BEHIND.test(spot);
      const back = isNear || HIGH.test(spot) ? 0 : (nearer?.back ?? 0) + Number(isBehind);
      const key = [id, at, holder?.key, isNear, back].join(' ');
      // Hung, behind, in front and nearest; the main one last in its row; what is held or read over all.
      let row = (HIGH.test(spot) ? 0 : isBehind ? 1 : 2) + (id === scene.main ? 0.5 : 0);
      if (isNear) row = 3;
      if (holder || memberOf(plan, id)?.size === 'number') row = 4;
      const own = isNear && nearer ? nearer.tall : tall * behind.size ** back;
      const made = pieces.get(key) ?? {
        ...{ key, id, spot, holder: holder?.key, row, up: behind.up * back, moments: [] },
        tall: holder?.tall ?? own,
      };
      if (!made.moments.includes(moment)) made.moments.push(moment);
      pieces.set(key, made);
      return made;
    };
    // The fullest moment has the first choice, in it who is nearest, and what he holds goes with him.
    const full = ({ all }: Moment) => Object.keys(all).length;
    const byNeed = picture.toSorted(
      (a, b) => Number(b === near?.moment) - Number(a === near?.moment) || full(b) - full(a),
    );
    for (const moment of byNeed) for (const id of Object.keys(moment.all)) add(moment, id);
    const all = [...pieces.values()];
    const first = ({ moments }: Piece) => byNeed.findIndex((moment) => moment === moments[0]);
    return all
      .filter(({ holder }) => holder === undefined)
      .toSorted((a, b) => first(a) - first(b) || b.row - a.row)
      .flatMap((one) => [one, ...all.filter(({ holder }) => holder === one.key)]);
  }

  /** Somebody with his middle and his top there, `tall` being the height of a tall one beside him. */
  function standAt(id: string, tall: number, x: number, from: number): Placed {
    const { wide, high, face, clear: seen } = sizeOf(id);
    const sides = (aside: number, down: number): Sides => ({
      ...{ left: x - aside * wide * tall, right: x + aside * wide * tall },
      ...{ top: from, bottom: from + down * high * tall },
    });
    return {
      ...{ id, of: memberOf(plan, id)?.id ?? id, mood: undefined },
      ...{ box: sides(0.5, 1), body: sides(hand[0], 1), face: sides(face[0] / 2, face[1]) },
      seen: sides(Math.max(face[0] / 2, hand[0]), seen),
    };
  }
  /** What somebody holds: in one hand, the other or both, below his face, or beside him if he is all face. */
  function heldBy({ box, face }: Stand, id: string, tall: number): Placed[] {
    const [wide, high] = [sizeOf(id).wide * tall, sizeOf(id).high * tall];
    const isAllFace = face.bottom === box.bottom;
    const from = isAllFace ? box.top : face.bottom;
    const part = Math.min(1, (box.bottom - from) / high);
    const middle = (box.left + box.right) / 2;
    const aside = isAllFace
      ? (box.right - box.left + part * wide) / 2
      : hand[0] * (box.right - box.left);
    // First the hand that is nearer to the others.
    const side = middle > (clear.left + clear.right) / 2 ? -aside : aside;
    const low = box.bottom - part * high;
    const inHand = box.top + hand[1] * (box.bottom - box.top) - (part * high) / 2;
    return [side, -side, 0].map((off) =>
      standAt(
        id,
        part * tall,
        middle + off,
        isAllFace ? low : Math.min(low, Math.max(from, inHand)),
      ),
    );
  }

  const isInside = ({ box, seen }: Placed) =>
    box.bottom < ground + 1 &&
    seen.left > clear.left - 1 &&
    seen.right < rightOf(seen.bottom) + 1 &&
    seen.top > top - 1 &&
    seen.bottom < clear.bottom + 1;
  /** What is wrong between two at one moment: what one hides of the other's face, and who is where. */
  function wrongWith([a, at]: [Piece, Placed], [b, there]: [Piece, Placed]): number {
    if (!a.moments.some((moment) => b.moments.includes(moment))) return 0;
    const isBehind = a.row - b.row || at.box.bottom - there.box.bottom;
    const covered = isBehind < 0 ? hiddenPart(at, [there]) : hiddenPart(there, [at]);
    const [one, other] = [a.spot, b.spot].map((spot) => ORDER.findIndex((one) => one.test(spot)));
    const isOneRow = a.spot && b.spot && HIGH.test(a.spot) === HIGH.test(b.spot);
    const order = isOneRow ? Math.sign((one ?? 0) - (other ?? 0)) : 0;
    const isAcross =
      order !== 0 &&
      order !== Math.sign(at.box.left + at.box.right - there.box.left - there.box.right);
    // Worse than all of a face, so where not everything can be right a face is hidden, and that is told.
    return (covered > hidden ? covered : 0) + 2 * Number(isAcross);
  }

  /** The places of one who stands or hangs, the nearest to his spot first, in the frame or not. */
  function placesOf({ id, spot, tall, moments }: Piece, foot: number): Placed[] {
    const [moment] = moments;
    if (!spot || !moment) return [];
    const place = moment.scene.in;
    const low = Math.max(top, foot - sizeOf(id).high * tall);
    // What is small hangs halfway up over its spot where there is no room for it on the ground, but
    // not what falls there or flies up: that has to be seen.
    const falls = pictures
      .find((picture) => picture.includes(moment))
      ?.some((one) => HIGH.test(spotOf(one, id) ?? ''));
    const over = sizeOf(id) === sizes.small && !falls ? [(top + low) / 2] : [];
    return (HIGH.test(spot) ? [top] : [low, ...over]).flatMap((from) => {
      const { seen } = standAt(id, tall, 0, from);
      const [left, right] = [clear.left + seen.right, rightOf(seen.bottom) - seen.right];
      const wanted = left + across(place, spot) * (right - left);
      return [
        wanted,
        ...Array.from({ length: PLACES }, (_, i) => left + (i / (PLACES - 1)) * (right - left)),
      ]
        .toSorted((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted))
        .map((x) => standAt(id, tall, x, from));
    });
  }

  /** A place for each, as near to his spot as it can be with nothing wrong; forced, the least bad ones. */
  function placeAll(
    pieces: Piece[],
    footOf: (piece: Piece) => number,
    isForced: boolean,
  ): Map<Piece, Placed> | undefined {
    const placed = new Map<Piece, Placed>();
    const wrong = (piece: Piece, one: Placed) =>
      2 * Number(!isInside(one)) +
      [...placed].reduce((sum, other) => sum + wrongWith([piece, one], other), 0);
    const heldNow = ({ id, tall, holder }: Piece) => {
      const by = [...placed].find(([{ key }]) => key === holder)?.[1];
      return by && heldBy(by, id, tall);
    };
    const all = pieces.map((piece) => ({
      piece,
      places: piece.holder === undefined ? placesOf(piece, footOf(piece)) : undefined,
    }));
    if (isForced) {
      for (const { piece, places } of all) {
        const [best] = (places ?? heldNow(piece) ?? []).toSorted(
          (a, b) => wrong(piece, a) - wrong(piece, b),
        );
        if (best) placed.set(piece, best);
      }
      return placed;
    }
    let tries = 0;
    /** Gives the first a place, and goes on only if each of the others still has one, too. */
    const next = ([first, ...rest]: { piece: Piece; places: Placed[] | undefined }[]): boolean => {
      if (!first) return true;
      for (const one of first.places ?? []) {
        tries += 1;
        if (tries > TRIES) return false;
        placed.set(first.piece, one);
        const others = rest.map(({ piece, places }) => ({
          piece,
          places: places
            ? places.filter((other) => wrongWith([piece, other], [first.piece, one]) === 0)
            : heldNow(piece)?.filter((other) => wrong(piece, other) === 0),
        }));
        if (others.every(({ places }) => places?.length !== 0) && next(others)) return true;
        placed.delete(first.piece);
      }
      return false;
    };
    const start = all.map(({ piece, places }) => ({ piece, places: places?.filter(isInside) }));
    return next(start) ? placed : undefined;
  }

  /**
   * Everybody at each moment of one picture, back to front, or nothing if somebody cannot be seen
   * well. Nobody moves aside while the picture goes on, if there are places in which nobody has to.
   */
  function layOut(
    picture: Moment[],
    tall: number,
    {
      near,
      isForced = false,
      calm = false,
    }: { near?: Near; isForced?: boolean; calm?: boolean } = {},
  ): Stand[][] | undefined {
    // One ground for all of a size: so high that what any of them holds stays in the free part, too.
    const parts = new Map(Object.values(sizes).map((size) => [size, size.clear]));
    for (const { all } of picture) {
      for (const [id, { at }] of Object.entries(all)) {
        if (!(at in all)) continue;
        const holder = standAt(at, 1, 0, 0);
        const size = sizeOf(at);
        const held = heldBy(holder, id, 1).map(({ seen }) => seen.bottom / size.high);
        parts.set(size, Math.max(parts.get(size) ?? 0, ...held));
      }
    }
    const footOf = ({ id, tall: own, up }: Piece) => {
      const size = sizeOf(id);
      return Math.min(ground - up, clear.bottom + (1 - (parts.get(size) ?? 1)) * size.high * own);
    };
    const place = (moments: Moment[], force: boolean) =>
      placeAll(piecesOf(moments, tall, near), footOf, force);
    const always = place(picture, false);
    if (calm && !always) return undefined;
    const stills = picture.map((moment) => {
      const placed =
        always ?? place([moment], false) ?? (isForced ? place([moment], true) : undefined);
      return (
        placed &&
        [...placed]
          .filter(([{ moments }]) => moments.includes(moment))
          .toSorted(([a, one], [b, other]) => a.row - b.row || one.box.bottom - other.box.bottom)
          .map(([{ id }, { box, body, face, of }]): Stand => {
            return { ...{ id, of, box, body, face }, mood: moment.all[id]?.mood ?? undefined };
          })
      );
    });
    const found = stills.flatMap((one) => (one ? [one] : []));
    return found.length === stills.length ? found : undefined;
  }

  /** The heights a tall one may have in a picture, by its fullest moment, and how large that makes the largest. */
  const layouts = pictures.map((picture) => {
    const full = picture.map((moment) => {
      // What is small lies wherever there is room for it: nobody is less large to stand beside it.
      const row = rowOf(moment, FRONT)
        .map(sizeOf)
        .filter((size) => size !== sizes.small);
      const wide = row.reduce((sum, one) => sum + one.wide, 0);
      const crowd = wide > 1 ? Math.min(together, together / (wide * overlap)) : together / wide;
      const back = rowOf(moment, BEHIND).map((id) => behind.size * sizeOf(id).high);
      if (row.length + back.length === 0) return 0;
      return Math.min(crowd, alone / Math.max(...row.map(({ high }) => high), ...back));
    });
    // Where nobody stands on the ground nothing says how large they are.
    const said = full.filter((one) => one > 0);
    const all = heights(said.length > 0 ? Math.min(...said) : alone, least);
    const largest = Math.max(
      ...picture.flatMap((moment) =>
        Object.keys(moment.all).map(
          (id) => bulk(id) * (BEHIND.test(spotOf(moment, id) ?? '') ? behind.size : 1),
        ),
      ),
    );
    const made = new Map<string, Stand[][] | undefined>();
    /** As large as it can be, nobody over `most`; a little smaller where then nobody has to step aside. */
    const within = (most: number) => {
      const first = (calm: boolean, from: number) => {
        for (const tall of all) {
          if (tall * largest > most * 1.0001 || tall < from) continue;
          const key = [tall, calm].join(' ');
          if (!made.has(key)) made.set(key, layOut(picture, tall, { calm }));
          const stands = made.get(key);
          if (stands) return { tall, stands };
        }
        return undefined;
      };
      const large = first(false, 0);
      return large && (first(true, steady * large.tall) ?? large);
    };
    return { picture, within, all };
  });
  type Layout = (typeof layouts)[number];
  const plainly = ({ picture, within, all }: Layout) =>
    within(Infinity)?.stands ?? layOut(picture, all.at(-1) ?? least, { isForced: true }) ?? [];

  /**
   * In the biggest scene who acts comes nearer: larger than anybody else in the reel. The others make
   * room for him, one row back and then two; only then he is less large, and with him the reel.
   */
  function comeNearer(layout: Layout, moment: Moment, most: number) {
    const id = actorOf(moment.scene);
    for (const tall of heights((nearest * most) / bulk(id), nearest * least)) {
      const others = (tall * bulk(id)) / nearest;
      const plain = layout.within(others);
      for (const back of plain ? [0, 1, 2] : []) {
        const near = { moment, id, tall, back };
        const stands = layOut(layout.picture, plain?.tall ?? least, { near });
        if (stands) return { stands, others };
      }
    }
    return undefined;
  }

  let made = layouts.map(plainly);
  for (const [i, layout] of layouts.entries()) {
    const moment = layout.picture.findLast(({ scene }) => scene.biggest);
    const way = moment && comeNearer(layout, moment, Math.max(...made.flat(2).map(bulkOf)));
    if (!way) continue;
    made = layouts.map((one, k) =>
      k === i ? way.stands : (one.within(way.others)?.stands ?? plainly(one)),
    );
  }
  return plan.scenes.map((scene, i) => {
    const which = pictures.findIndex((one) => one.some((other) => other.scene === scene));
    const all = pictures[which] ?? [];
    const own = all.flatMap((one, k) => (one.scene === scene ? [k] : []));
    // Where the picture goes on, it starts as the scene before has ended.
    if (!scene.first && i > 0) own.unshift((own[0] ?? 1) - 1);
    return own.map((k) => made[which]?.[k] ?? []);
  });
}

/** Where the ground of a place begins, so that nobody who stands there hangs in the air. */
export function groundOf(
  { scenes }: Plan,
  { id, spots }: Plan['places'][number],
  stills: Stand[][][],
  look: Look,
): number | undefined {
  const starts = startsOf(scenes);
  const { bottom } = roomOf(look).names;
  const feet = scenes.flatMap((scene, i) => {
    const start = starts[i] ?? {};
    const all = scene.in === id ? [start, ...throughOf(scene, start)] : [];
    return all.flatMap((now, k) =>
      (stills[i]?.[k] ?? []).flatMap((one) => {
        const spot = spots[now[one.id]?.at ?? ''];
        const isUp = !spot || HIGH.test(spot) || one.box.bottom < bottom - 1;
        return isUp ? [] : [one.box.bottom];
      }),
    );
  });
  return feet.length > 0 ? Math.min(...feet) - look.figures.over : undefined;
}
