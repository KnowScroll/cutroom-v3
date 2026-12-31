import { aimOf, camerasOf, isCamera, isPast, viewAt, WHOLE } from './camera.ts';
import type { ReelSettings } from './config.ts';
import type { Look } from './page.ts';
import { FRAME, SIDES } from './frame.ts';
import { bare, linesOf, roomOf, wideOf } from './room.ts';
import type { Picture, Place, Script, ScriptScene, Step, Story, Thing } from './script.ts';
import {
  after,
  boxOf,
  cornersOf,
  distance,
  eachBox,
  eachOf,
  endOf,
  inOrder,
  pointsOf,
  put,
  radians,
  scaleOf,
  sizeOf,
  standing,
  startsAnew,
  stateAt,
  statesOf,
  thingsIn,
  wayOf,
  where,
  type Pose,
  type SceneStates,
  type Standing,
  type Sides,
  type State,
} from './states.ts';
import { landsAt, wrongWays } from './ways.ts';

/** Something that a viewer would miss or stumble over in a script that can be built as it is. */
export interface Finding {
  /** The scene's id; none for what is wrong with the script as a whole. */
  scene: string | undefined;
  /** What is wrong, for someone who is no engineer. */
  plain: string;
  /** The same for the script's writer, with the numbers and what would be right. */
  exact: string;
  /** So little that it does not send a script back by itself. */
  small: boolean;
  /** It breaks the scene: what is said first when a script goes back (hf-review.md, P0). */
  most: boolean;
}
type Say = (
  scene: string | undefined,
  plain: string,
  exact: string,
  weight?: 'most' | 'small',
) => void;

/** Of the shorter side of the room for the picture: a guess. It was 620 of 820 px before. */
const MAIN = 0.75;
/** Of the frame's width, HyperFrames' least for the main thing (hfg-spec.md): up to the room. */
const SUBJECT = 0.4;
/**
 * Of the width of the room, the smallest of the things that are compared: a guess. 50 px could not
 * be read in run 18; 160 px in run 15 and 192 px in run 17 could.
 */
const COMPARED = 0.22;
/** In px. A point this near to a line or a rim is meant to be on it: a guess. */
const ON_LINE = 3;
/** In px. Ends this far apart are seen to be apart: a guess. */
const LOOSE = 2;
/** Of the size of a type, an ordinary letter (room.ts), and one of a formula with its spaces. */
const [LETTER, WITH_SPACES] = [0.58, 0.55];
/** Steps of a scene, as its writer is told. */
const STEPS = 3;
/** A guess: run 17, which the owner liked, has 3 at most; the first real scripts had up to 6. */
const MOST_STEPS = 4;
/** How often a thing may turn back in a scene: there and back is 1, there again 2. A guess. */
const MOST_TURNS = 2;
/**
 * Of the reel's length: a guess. Something moves in 34% of run 17 and in over half of the first real
 * scripts. HyperFrames takes a third of the motion out of a film that feels busy (hf-review.md).
 */
const MOVING = 0.45;
/**
 * What an object's look says when it is no one thing: a guess, and only for English. In the first
 * real scripts the explanation itself was hidden in such an object.
 */
const MANY = /\b(burst|swarm|cloud|fan|stream|spray|shower)s? of (?!(an?|the)\b)/i;
/** Of the scenes, those that may start another picture: a guess. The first script had 5 of 8. */
const NEW_PICTURES = 0.5;
/** In px: a guess. Nobody saw the 37 px that run 18 began with; the least in run 17 was 206. */
const SEEN_MOVE = 100;
/** In seconds: the time to read a scene's words, and more for each of them (hfg-story.md). */
export const [TO_READ, A_WORD] = [0.5, 0.3];
/**
 * In seconds: how long a scene stands still at its end (svg-icon-enrichment.md, v0.8.34), and the
 * last one of the reel (hfg-story.md).
 */
export const [SCENE_STILL, LAST_STILL] = [1, 2];
/**
 * In seconds: how long nothing may change, in a script (hf-review.md), in its page (craftAudit.ts of
 * 0.10.79, `dead_stretch`) and in the video.
 */
export const LONGEST_STILL = 3;
/**
 * In seconds: what is short by no more does not send a script back. That costs minutes, and nobody
 * sees so little.
 */
export const LITTLE = 0.25;
/** In seconds: how soon a scene has something to see, when it begins with nothing. A guess. */
const FIRST_SIGHT = 0.5;
/** In the picture of a scene, besides its words: a guess. */
const MOST_NAMES = 3;
/** The padding and the border on both sides of a box with text, in px, as page.ts has them. */
const [BOARD, TAG] = [70, 62];

/**
 * The parts of a movement at which it is looked at, besides its two ends. 23 is a prime: so however
 * many whole turns a thing makes, it is seen all the way round, at every 16 degrees.
 */
const WAY = Array.from({ length: 22 }, (_, i) => (i + 1) / 23);

const px = (n: number) => String(Math.round(n));
const sec = (n: number) => String(Math.round(n * 100) / 100);
export const named = (ids: Iterable<string>) => Array.from(ids, (id) => `"${id}"`).join(', ');
const at = ([x, y]: Place) => `(${px(x)}, ${px(y)})`;
/** One alone as wide as the frame is a part of the place; many small ones in a row are not. */
const isPlace = (state: State, id: string) =>
  eachBox(state, id).every((one) => wideHigh(one)[0] >= FRAME.width);
/** The points that say where a thing is; of many also the one that they stand around. */
const hangsOn = ({ points, around }: Thing): string[] =>
  around === undefined ? points : [...points, around];
const wideHigh = ({ left, right, top, bottom }: Sides): Place => [right - left, bottom - top];
const range = ({ left, right, top, bottom }: Sides) =>
  `x ${px(left)} to ${px(right)}, y ${px(top)} to ${px(bottom)}`;
export const listOf = () => {
  const found: Finding[] = [];
  const say: Say = (scene, plain, what, weight) => {
    const exact = `${scene ? `${scene}: ` : ''}${what}`;
    // Steps that go back and forth have the same thing wrong with them each time.
    if (found.some((one) => one.exact === exact)) return;
    found.push({ scene, plain, exact, small: weight === 'small', most: weight === 'most' });
  };
  return { found, say };
};

/** The room in numbers, as the writers are told. */
export function limitsOf(look: Look) {
  const { picture, formula, gap } = roomOf(look);
  const [upper, whole] = picture(false);
  const [, { bottom: bottomFormula }] = picture(true);
  return {
    left: upper.left,
    right: upper.right,
    rightBelow: whole.right,
    top: upper.top,
    bend: whole.top,
    bottom: whole.bottom,
    bottomFormula,
    gap,
    formulaLetters: Math.floor(
      (formula.right - formula.left - BOARD) / (WITH_SPACES * look.type.formula.size),
    ),
    letter: Math.round(LETTER * look.type.label.size),
    border: TAG,
    path: look.motion.fastest.path,
  };
}

/** In px: how large the main thing is at least, without and with a formula, and what is compared. */
function sizesOf(look: Look) {
  const { left, right, rightBelow, top, bottom, bottomFormula } = limitsOf(look);
  const wide = Math.min(right, rightBelow) - left;
  const least = (bottom: number) => {
    // A thing that is as wide as high has no more.
    const most = Math.min(wide, bottom - top);
    return Math.round(Math.min(most, Math.max(MAIN * most, SUBJECT * FRAME.width)));
  };
  return {
    main: least(bottom),
    mainFormula: least(bottomFormula),
    compared: Math.round(COMPARED * wide),
  };
}

/** What the writers of a diagram are told in numbers, so that they are told what is checked. */
export const numbersOf = (look: Look) => ({
  ...limitsOf(look),
  ...sizesOf(look),
  ...{ steps: STEPS, mostNames: MOST_NAMES, mostTurns: MOST_TURNS, seenMove: SEEN_MOVE },
  ...{ moving: Math.round(100 * MOVING), toRead: TO_READ, aWord: A_WORD },
  ...{ sceneStill: SCENE_STILL, lastStill: LAST_STILL, longestStill: LONGEST_STILL },
});

/** So many of the scenes may start another picture. */
export const picturesIn = (scenes: number) => Math.floor(NEW_PICTURES * scenes);

/** How many scenes a reel may have, and how many sentences its explanation. */
export function sizeFor(
  seconds: number,
  { fewestScenes, mostScenes }: Pick<ReelSettings, 'fewestScenes' | 'mostScenes'>,
) {
  // The seconds of a script that is there are a sum, such as 10.499999999999998.
  const long = Math.round(1000 * seconds) / 1000;
  const between = (n: number) => Math.min(10, Math.max(2, Math.round(n)));
  const most = mostScenes ?? Math.max(between(long / 3), fewestScenes ?? 0);
  return {
    fewest: fewestScenes ?? Math.min(between(long / 5), most),
    most,
    // A scene for each, and one more for the question.
    sentences: Math.min(6, Math.max(2, most - 1)),
  };
}

/** Why a story cannot be used. */
export function storyFaults({ explanation, scenes }: Story, seconds: number): string[] {
  const long = scenes.reduce((sum, { duration }) => sum + duration, 0);
  const found = scenes.flatMap(({ says }, i) =>
    says
      .filter((one) => one > explanation.length)
      .map((one) => `s${String(i + 1)} says sentence ${String(one)}: there is none`),
  );
  if (Math.abs(long - seconds) > 0.01) {
    found.push(
      `the scenes are ${sec(long)} s long together, and the reel is ${sec(seconds)} s long`,
    );
  }
  return found;
}

/** Whether there are as many scenes as were asked for. */
export function countFindings(
  { scenes }: { scenes: unknown[] },
  { fewest, most }: { fewest: number; most: number },
): Finding[] {
  const { found, say } = listOf();
  if (scenes.length < fewest || scenes.length > most) {
    const exact = `there are ${String(scenes.length)} scenes: ${String(fewest)} to ${String(most)} are asked for`;
    say(undefined, 'The number of scenes is not the one asked for.', exact, 'most');
  }
  return found;
}

/** What a scene says in full; undefined for the question. */
export const sentenceOf = (explanation: string[], says: number[]): string | undefined =>
  says.flatMap((one) => explanation[one - 1] ?? []).join(' ') || undefined;

/** Whether every sentence of the explanation has its scene, in its order, the answer last. */
export function orderFindings(explanation: string[], scenes: { says: number[] }[]): Finding[] {
  const { found, say } = listOf();
  let told = 0;
  for (const [i, { says }] of scenes.entries()) {
    const early = says.find((one) => one < told);
    if (early !== undefined) {
      const exact = `it says sentence ${String(early)} after sentence ${String(told)}: tell them in their order`;
      say(`s${String(i + 1)}`, 'The explanation is told in the wrong order.', exact, 'most');
    }
    told = Math.max(told, ...says);
  }
  for (const [i, sentence] of explanation.entries()) {
    if (scenes.some(({ says }) => says.includes(i + 1))) continue;
    const exact = `no scene says sentence ${String(i + 1)} of the explanation, "${sentence}"`;
    say(undefined, `A step of the explanation is never shown: "${sentence}"`, exact, 'most');
  }
  if (!scenes.at(-1)?.says.includes(explanation.length)) {
    const exact = 'the last scene must say the last sentence of the explanation, the answer';
    say(undefined, 'The reel does not end with the answer.', exact, 'most');
  }
  return found;
}

/** How many lines of the smaller type the box of the words holds. */
export function linesFor(look: Look): number {
  const { words } = roomOf(look);
  return Math.floor((words.bottom - words.top - 30) / (1.15 * look.type.label.size));
}

/** Whether the words of each scene can be read, in its time and in their box. */
export function wordsFindings(
  scenes: Pick<ScriptScene, 'text' | 'strong' | 'duration'>[],
  look: Look,
): Finding[] {
  const { found, say } = listOf();
  const { words } = roomOf(look);
  const { label } = look.type;
  const lines = linesFor(look);
  for (const [i, { text, strong, duration }] of scenes.entries()) {
    const id = `s${String(i + 1)}`;
    if (strong && !text.split(/\s+/).some((word) => bare(word) === bare(strong))) {
      const exact = `"strong" is "${strong}", and that is no single word of its "text"`;
      say(id, 'The stressed word is not in its line.', exact, 'small');
    }
    const all = text.trim().split(/\s+/);
    const count = all.length;
    const need = TO_READ + A_WORD * count;
    if (duration < need - 0.001) {
      const exact = `${String(count)} words need ${sec(need)} s, and the scene has ${sec(duration)} s`;
      say(
        id,
        'There is too little time to read the words.',
        exact,
        need - duration <= LITTLE ? 'small' : 'most',
      );
    }
    const most = words.right - words.left - BOARD;
    const long = text.split(/\s+|(?<=-)/).find((word) => wideOf(word, label.size) > most);
    if (long) {
      const exact = `"${long}" is about ${px(wideOf(long, label.size))} px wide, and a line holds ${px(most)}: use a shorter word`;
      say(id, 'A word is too long for its line.', exact, 'most');
    }
    const linesIn = (some: string[]) => linesOf(some.join(' '), label.size, most).length;
    const taken = linesIn(all);
    if (taken > lines) {
      const fit = all.findLastIndex((_, k) => linesIn(all.slice(0, k + 1)) <= lines) + 1;
      const exact = `its ${String(count)} words take ${String(taken)} lines, and there is room for ${String(lines)}, which the first ${String(fit)} fill: use fewer`;
      say(id, 'The words do not fit into their box.', exact, 'most');
    }
  }
  return found;
}

/** What can be known of a story before there is a picture. */
export function storyFindings({ explanation, scenes }: Story, look: Look): Finding[] {
  const { found, say } = listOf();
  found.push(...orderFindings(explanation, scenes), ...wordsFindings(scenes, look));
  const { formula: line } = roomOf(look);
  const { formula: symbols } = look.type;
  for (const [i, { text, formula, says }] of scenes.entries()) {
    const id = `s${String(i + 1)}`;
    const [wide, most] = [wideOf(formula ?? '', symbols.size), line.right - line.left - BOARD];
    if (formula?.includes(';')) {
      const exact = `"${formula}" is more than one formula: keep one, the other gets its own scene`;
      say(id, 'Two formulas stand in one line.', exact);
    } else if (wide > most) {
      const exact = `"${formula ?? ''}" is about ${px(wide)} px wide, and its line holds ${px(most)}: write it shorter`;
      say(id, 'The formula is too long for its line.', exact, 'most');
    }
    if (text.includes('=')) {
      const exact = 'the equation belongs in "formula" only: "text" says it in words';
      say(id, 'The formula stands among the words instead of in its own line.', exact);
    }
    // "equals" is a guess for what states a formula, and only for English.
    if (!formula && /=|\bequals\b/i.test(`${text} ${sentenceOf(explanation, says) ?? ''}`)) {
      const exact = 'it says what equals what, so it needs a "formula"';
      say(id, 'The scene speaks of a formula and does not show it.', exact);
    }
  }
  return found;
}

/** What is named and is not there. As long as there is any, no state can be worked out. */
function missing({ points, things, scenes, places }: Picture): string[] {
  const found: string[] = [];
  const kinds = new Map<string, string>();
  for (const { id, kind } of things) {
    if (kinds.has(id)) found.push(`two things have the id "${id}"`);
    kinds.set(id, kind);
  }
  if (Object.hasOwn(points, 'home')) {
    found.push('no point can have the name "home": it says where a thing was drawn');
  }
  const needPoint = (one: string, by: string) => {
    if (!Object.hasOwn(points, one))
      found.push(`${by} names the point "${one}", which is not in "points"`);
  };
  const needThing = (one: string, by: string) => {
    if (!kinds.has(one)) found.push(`${by} names the thing "${one}", which is not in "things"`);
  };
  /** The points and the circles that each of them is worked out from. */
  const from = new Map<string, string[]>();
  for (const thing of things) {
    const sizes = 'size' in thing ? thing.size.filter((one) => Array.isArray(one)).flat() : [];
    const all = [...thing.points, ...sizes];
    from.set(`circle ${thing.id}`, all);
    const { id, kind, times, around, by } = thing;
    for (const one of around === undefined ? all : [...all, around]) needPoint(one, `"${id}"`);
    if (times && (kind === 'object' || kind === 'angle')) {
      found.push(
        `"${id}" is an "${kind}", and "times" is for a line, a curve, a shape or a circle`,
      );
    } else if ([around, by].filter(Boolean).length !== (times ? 1 : 0)) {
      found.push(`"${id}": "times" goes with either "around" or "by", and these only with "times"`);
    }
  }
  for (const [name, is] of Object.entries(points)) {
    if (Array.isArray(is)) continue;
    if ('x' in is) {
      from.set(name, [is.x, is.y]);
      for (const one of [is.x, is.y]) needPoint(one, `the point "${name}"`);
    } else {
      from.set(name, [`circle ${is.on}`]);
      if (kinds.get(is.on) !== 'circle') {
        found.push(`the point "${name}" is on "${is.on}", and no circle has that id`);
      }
    }
  }
  const round = (name: string, before: string[]): boolean =>
    before.includes(name) || (from.get(name) ?? []).some((one) => round(one, [...before, name]));
  for (const name of Object.keys(points)) {
    if (round(name, [])) found.push(`the point "${name}" is worked out from itself`);
  }

  for (const [i, { first, main, steps, names, in: place }] of scenes.entries()) {
    const id = `s${String(i + 1)}`;
    if (place && !places?.some((one) => one.id === place)) {
      found.push(`${id} is in "${place}", which is not in "places"`);
    }
    for (const one of first ?? []) needThing(one, `"first" of ${id}`);
    /** From when on the copies are there that this scene makes. */
    const there = new Map(
      steps.flatMap((step) => (step.do === 'copy' ? [[step.as, endOf(step)] as const] : [])),
    );
    // As the states are worked out: so whatever is there here is there then.
    for (const step of inOrder(steps)) {
      const by = `step ${String(steps.indexOf(step) + 1)} of ${id}`;
      for (const one of thingsIn(step)) {
        const from = there.get(one) ?? 0;
        if (step.at > from - 0.001) needThing(one, by);
        else {
          found.push(
            `${by} takes the copy "${one}" at ${sec(step.at)} s, and it is there at ${sec(from)} s`,
          );
        }
      }
      if (step.do === 'turn') needPoint(step.around, by);
      const isHome = step.do === 'move' && step.to === 'home';
      const sided = step.do === 'appear' ? step.from : step.do === 'leave' ? step.to : undefined;
      if (sided && !SIDES.includes(sided)) needThing(sided, by);
      if (step.do === 'push') needThing(step.to, by);
      else if ('to' in step && !sided && typeof step.to === 'string' && !isHome)
        needPoint(step.to, by);
      if (step.do === 'copy') {
        if (kinds.has(step.as)) found.push(`${by} makes a copy "${step.as}", an id that is taken`);
        kinds.set(step.as, 'copy');
      }
      if (step.do === 'move' && step.to === undefined && step.scale === undefined) {
        found.push(`${by} moves ${named(step.what)} nowhere: give it "to", "scale" or both`);
      }
      if (step.do !== 'travel') continue;
      for (const name of step.what) {
        needPoint(name, by);
        const is = Object.hasOwn(points, name) ? points[name] : undefined;
        if (is === undefined) continue;
        if (!Array.isArray(is) && 'x' in is) {
          const free = `"${is.x}" or "${is.y}"`;
          found.push(`${by} lets "${name}" travel, which follows others: let ${free} travel`);
        } else if (Array.isArray(is) === (typeof step.to === 'number')) {
          const to = Array.isArray(is)
            ? 'no circle: "to" is a place or a point'
            : 'a circle: "to" is in degrees';
          found.push(`${by}: "${name}" is on ${to}`);
        }
      }
    }
    for (const one of main) needThing(one, `"main" of ${id}`);
    for (const { of } of names) needThing(of, `a name in ${id}`);
  }
  return found;
}

/** Why a picture cannot be built; `script` is it with its story. */
export function pictureFaults(picture: Picture, script: () => Script): string[] {
  const found = missing(picture);
  if (found.length > 0) return found;
  /** What a step moves, so that no other can at the same time. */
  const held = (one: Step) => {
    if (isCamera(one)) return ['the camera'];
    if (one.do === 'point-out') return ['all else'];
    // A figure may do something, or change its mood, on its way.
    if (one.do === 'act' || one.do === 'become') return one.what.map((id) => `${id} (${one.do})`);
    return one.do === 'travel' ? one.what.map((name) => `${name} (a point)`) : thingsIn(one);
  };
  const all = statesOf(script());
  for (const [id, why] of wrongWays(all)) found.push(`${id}: its "way" cannot be taken: ${why}`);
  for (const one of all) {
    const { scene } = one;
    /** Whether a travel changes what a move at the same time starts from, or where it goes. */
    const pulls = (step: Step, other: Step) => {
      if (other.do !== 'travel' || (step.do !== 'move' && step.do !== 'copy')) return false;
      if (step.to === 'home') return false;
      const from = stateAt(one, Math.max(step.at, other.at));
      const [was, is] = [from, after(from, other)].map((state) => [
        ...thingsIn(step).map((id) => [eachOf(state, id), sizeOf(state, id)]),
        typeof step.to === 'string' ? where(state, step.to) : [],
      ]);
      return JSON.stringify(was) !== JSON.stringify(is);
    };
    for (const [k, step] of scene.steps.entries()) {
      const by = `${scene.id}: step ${String(k + 1)}`;
      if (endOf(step) > scene.duration + 0.001) {
        found.push(`${by} ends at ${sec(endOf(step))} s, the scene at ${sec(scene.duration)} s`);
      }
      if (step.seconds === 0) {
        if (step.at === 0 && ['move', 'turn', 'travel', 'push', 'become'].includes(step.do)) {
          continue;
        }
        found.push(
          `${by} takes 0 s: only a move, a turn, a travel or a push at 0 may, for where all starts`,
        );
      }
      const before = stateAt(one, step.at);
      const { seen } = before;
      const ovals = (step.do === 'turn' ? step.what : []).filter((id) => {
        const [width, height] = sizeOf(before, id);
        return standing(before, id).thing.kind === 'circle' && Math.abs(width - height) > 1;
      });
      if (ovals.length > 0) {
        found.push(
          `${by} turns ${named(ovals)}, a circle that is not round: make it an "object" or a "curve"`,
        );
      }
      const needed = step.do === 'push' ? [step.to] : thingsIn(step);
      const unseen = needed.filter((one) => !seen.has(one));
      if (unseen.length > 0 && step.do !== 'appear' && step.do !== 'draw') {
        found.push(
          `${by}, "${step.do}": ${named(unseen)} is not seen at ${sec(step.at)} s: let it appear before`,
        );
      }
      for (const other of scene.steps.slice(k + 1)) {
        const both = held(other).filter((one) => held(step).includes(one));
        const apart = other.at > endOf(step) - 0.001 || step.at > endOf(other) - 0.001;
        if (!apart && (pulls(step, other) || pulls(other, step))) {
          found.push(
            `${by} and "${other.do}" at ${sec(other.at)} s: a point travels while what is made of it, or goes to it, moves as one piece: one after the other`,
          );
        }
        if (apart || both.length === 0) continue;
        found.push(
          `${by} and "${other.do}" at ${sec(other.at)} s both move ${named(both)}: one after the other`,
        );
      }
    }
  }
  return found;
}

/** How far a point is from a straight piece of a line. */
function offPiece([x, y]: Place, [[a, b], [c, d]]: [Place, Place]): number {
  const long = (c - a) ** 2 + (d - b) ** 2;
  const along = long === 0 ? 0 : ((x - a) * (c - a) + (y - b) * (d - b)) / long;
  const held = Math.min(1, Math.max(0, along));
  return distance([x, y], [a + held * (c - a), b + held * (d - b)]);
}

/** Signs for an angle with no line along one of their sides. */
function openAngles({ scene, moments }: SceneStates, told: Set<string>, say: Say): void {
  for (const { state } of moments) {
    const seen = Array.from(state.seen, (id) => standing(state, id).thing);
    const pieces = seen.flatMap(({ id, kind }) => {
      if (kind !== 'line' && kind !== 'shape') return [];
      return eachOf(state, id).flatMap((points) => {
        const ends = points.slice(1);
        if (kind === 'shape') ends.push(...points.slice(0, 1));
        return ends.map((end, i): [Place, Place] => [points[i] ?? end, end]);
      });
    });
    // How an object is drawn is its builder's: whatever stands at one is taken to be right.
    const boxes = seen.flatMap(({ id, kind }) => (kind === 'object' ? [boxOf(state, [id])] : []));
    for (const { id, kind, points } of seen) {
      const [one, corner, other] = pointsOf(state, id);
      if (kind !== 'angle' || told.has(id) || !one || !corner || !other) continue;
      const [x, y] = corner;
      if (boxes.some((box) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom)) {
        continue;
      }
      const open = [one, other].find((end) => {
        const long = distance(corner, end);
        // A side that has shrunk to nothing has no direction.
        if (long < 2 * ON_LINE) return false;
        const part = Math.min(1, (2 * Math.max(...sizeOf(state, id))) / long);
        const beside: Place = [x + part * (end[0] - x), y + part * (end[1] - y)];
        return !pieces.some((piece) =>
          [corner, beside].every((point) => offPiece(point, piece) < ON_LINE),
        );
      });
      if (!open) continue;
      told.add(id);
      const exact = `the sign "${id}" stands at ${at(corner)}, and no line goes from there to "${points[open === one ? 0 : 2]}" ${at(open)}: its two lines share the point "${points[1]}"`;
      say(scene.id, `The sign "${id}" stands where no two lines meet.`, exact);
    }
  }
}

/** Points with a place of their own on a circle on which another point runs. */
function besideRim({ points, things }: Script, start: State, say: Say): void {
  const used = new Set<string>(things.flatMap((thing) => thing.points));
  for (const [name, is] of Object.entries(points)) {
    if (!Array.isArray(is) || !used.has(name)) continue;
    for (const [rider, on] of Object.entries(points)) {
      if (Array.isArray(on) || !('on' in on)) continue;
      const [middle] = pointsOf(start, on.on);
      const [wide, high] = sizeOf(start, on.on);
      if (!middle || wide === 0 || high === 0) continue;
      const turned = Math.atan2((middle[1] - is[1]) / high, (is[0] - middle[0]) / wide);
      const rim: Place = [
        middle[0] + (wide / 2) * Math.cos(turned),
        middle[1] - (high / 2) * Math.sin(turned),
      ];
      if (distance(is, rim) > ON_LINE) continue;
      const degrees = px((turned / radians(1) + 360) % 360);
      const plain = `Two parts, "${name}" and "${rider}", stand at different places on "${on.on}".`;
      const exact = `the point "${name}" ${at(is)} lies on "${on.on}" at ${degrees} degrees, and "${rider}" is at ${sec(on.at)}: use "${rider}" for both, or write "${name}" as { "on": "${on.on}", "at": ${degrees} }`;
      say(undefined, plain, exact);
      break;
    }
  }
}

/** What a turn as one piece tears apart: a corner that follows other points, or a thing that stays. */
function tornBy(step: Step, before: State, scene: string, say: Say): void {
  if (step.do !== 'turn') return;
  const own = step.what.map((id) => standing(before, id)).filter(({ kept }) => !kept);
  const turned = new Set<string>(own.flatMap(({ thing }) => hangsOn(thing)));
  const [x, y] = where(before, step.around);
  /** Where a point is after a part of the turn, if it goes along. */
  const then = (name: string, part: number): Place => {
    const [a, b] = where(before, name);
    if (!turned.has(name)) return [a, b];
    const angle = radians(-step.by * part);
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    return [x + cos * (a - x) - sin * (b - y), y + sin * (a - x) + cos * (b - y)];
  };
  // Halfway too, and never past one turn: a whole one ends where it began.
  const parts = [0.5, 1].map((part) => part * Math.min(1, 360 / Math.abs(step.by || 1)));
  const torn: { off: number; why: string; instead: string[] }[] = [];
  for (const name of turned) {
    const is = before.points[name];
    if (is && !Array.isArray(is) && 'x' in is) {
      const instead = [is.x, is.y].filter((one) => one !== step.around);
      const why = `"${name}" then stands beside its place, which follows from ${named([is.x, is.y])}`;
      for (const part of parts) {
        const right: Place = [then(is.x, part)[0], then(is.y, part)[1]];
        torn.push({ off: distance(then(name, part), right), why, instead });
      }
      continue;
    }
    const left = [...before.seen].filter((id) => {
      const { thing, kept } = standing(before, id);
      return !kept && !step.what.includes(id) && hangsOn(thing).includes(name);
    });
    if (left.length === 0) continue;
    const off = Math.max(...parts.map((part) => distance(then(name, part), where(before, name))));
    torn.push({ off, why: `${named(left)} stays behind at "${name}"`, instead: [name] });
  }
  const [worst] = torn.toSorted((a, b) => b.off - a.off);
  if (!worst || worst.off <= LOOSE) return;
  const plain = `Lines that belong together come apart, because this turns as one stiff piece: ${named(step.what)}.`;
  const exact = `it turns ${named(step.what)} as one piece, and ${worst.why}, by ${px(worst.off)} px: let ${named(worst.instead)} travel instead, and all that is made of it follows`;
  say(scene, plain, exact, 'most');
}

/** A travel that takes along what has been turned: that goes in the direction it is turned to. */
function aside(step: Step, before: State, scene: string, say: Say): void {
  if (step.do !== 'travel') return;
  const done = after(before, step);
  const off = [...before.seen].flatMap((id) => {
    const { thing, pose, kept } = standing(before, id);
    const ways = hangsOn(thing).map((name): number => {
      const [a, b] = [where(before, name), where(done, name)];
      const [c, d] = [put(pose, a), put(pose, b)];
      const large = scaleOf(pose);
      return distance([d[0] - c[0], d[1] - c[1]], [large * (b[0] - a[0]), large * (b[1] - a[1])]);
    });
    return !kept && Math.max(...ways) > LOOSE ? [id] : [];
  });
  if (off.length === 0) return;
  const plain = `This goes another way than it should, because it was turned before: ${named(off)}.`;
  const exact = `${named(step.what)} travels, and ${named(off)}, turned before as one piece, then goes another way: end the travel before the turn or with it, or let points on a circle travel in place of the turn`;
  say(scene, plain, exact, 'most');
}

/** The box around a line says little about where the line is, and how wide a name on it may be. */
const fillsItsBox = ({ thing: { kind } }: Standing) => ['circle', 'object', 'shape'].includes(kind);

/** A travel of several points that brings two of one thing to the same place. */
function folded(step: Step, before: State, scene: string, say: Say): void {
  if (step.do !== 'travel' || step.what.length < 2) return;
  const done = after(before, step);
  const flat = [...before.seen].filter((id) => {
    const { thing, kept } = standing(before, id);
    const sizes: unknown[] = 'size' in thing ? thing.size.flat() : [];
    const own = step.what.filter((name) => hangsOn(thing).includes(name) || sizes.includes(name));
    if (kept) return false;
    const apart = (state: State, a: string, b: string) =>
      distance(where(state, a), where(state, b));
    return own.some((a, i) =>
      own.slice(i + 1).some((b) => apart(done, a, b) <= LOOSE && apart(before, a, b) > LOOSE),
    );
  });
  if (flat.length === 0) return;
  const exact = `${named(step.what)} all travel to one and the same place, so ${named(flat)} folds up: let "move" take a whole thing somewhere, or give each point a travel of its own`;
  say(scene, `This shrinks to nothing: ${named(flat)}.`, exact, 'most');
}

/** Two shapes that have a corner in common, and not all of them: parts of one figure. */
function meet(state: State, one: string, other: string): boolean {
  if ([one, other].some((id) => standing(state, id).thing.kind !== 'shape')) return false;
  const corners = pointsOf(state, other);
  const common = pointsOf(state, one).map((a) => corners.some((b) => distance(a, b) <= LOOSE));
  return common.includes(true) && common.includes(false);
}

/** When nothing moves in a scene, in seconds from its start; the last one is its end. */
function stills({ scene: { steps, duration } }: SceneStates): { from: number; to: number }[] {
  let from = 0;
  const parts = steps.map((step) => ({ at: step.at, end: endOf(step) }));
  parts.sort((a, b) => a.at - b.at);
  return [...parts, { at: duration, end: duration }].map(({ at: to, end }) => {
    const still = { from, to };
    from = Math.max(from, end);
    return still;
  });
}

/** The main thing of a scene, and the things that it compares. */
function mainOf(one: SceneStates, view: Pose, look: Look, say: Say): void {
  const { scene, moments } = one;
  const { id, main, formula } = scene;
  const { gap } = look.room;
  const { compared, ...sizes } = sizesOf(look);
  const least = formula ? sizes.mainFormula : sizes.main;
  const last = stateAt(one, scene.duration);
  const seen = main.filter((one) => last.seen.has(one) && !isPast(view, last, one, look));
  if (seen.length === 0) {
    const exact = `its main thing, ${named(main)}, is not seen when the scene ends`;
    say(id, 'What the scene is about cannot be seen at its end.', exact, 'most');
    return;
  }
  const [width, height] = wideHigh(boxOf(last, seen)).map((one) => one * scaleOf(view)) as Place;
  if (Math.max(width, height) < least - 1) {
    const exact = `${named(seen)} ${seen.length > 1 ? 'together have' : 'has'} ${px(width)} by ${px(height)} px: the longer side is ${px(least)} at least. What is beside it can leave, shrink or move; a small part is not "main", but the whole that it belongs to`;
    say(id, 'What the scene is about is too small.', exact, 'most');
  }
  if (main.length > 1) {
    const long = (one: string) => scaleOf(view) * Math.max(...wideHigh(boxOf(last, [one])));
    const small = seen.filter((one) => long(one) < compared - 1);
    if (small.length > 0) {
      const sizes = small.map((one) => `"${one}" is ${px(long(one))} px`).join(', ');
      const exact = `${sizes}: ${px(compared)} at least for the smallest, and all at one scale`;
      say(id, 'The things to be compared are too small to compare.', exact);
    }
  }
  // Not on the way: it counts when there is time to look, when they are last seen together, and at the end.
  const [longest] = stills(one).toSorted((a, b) => b.to - b.from - (a.to - a.from));
  const together = moments.findLast(
    ({ state }) => main.filter((thing) => state.seen.has(thing)).length > 1,
  );
  const calm = [longest?.from ?? 0, together?.at ?? 0, scene.duration].map((now) => ({
    at: now,
    state: stateAt(one, now),
  }));
  const scaled = calm.find(({ state }) => {
    const shown = main.filter((one) => state.seen.has(one));
    const scales = shown.map((one) => scaleOf(standing(state, one).pose));
    return Math.max(...scales) > 1.01 * Math.min(...scales);
  });
  if (scaled) {
    const exact = `at ${sec(scaled.at)} s ${named(main)} are not at one scale: give them the same "scale"`;
    say(id, 'The things to be compared are not drawn at the same scale.', exact);
  }

  /**
   * Each pair of them where it is closest. What is not compared may lie on another thing: a copy on
   * the side of a figure does, and so does a mark inside of it.
   */
  const pairs = new Map<string, { apart: number; both: string[]; exact: string }>();
  for (const { at: now, state } of calm) {
    const all = main.filter(
      (one) => state.seen.has(one) && fillsItsBox(standing(state, one)) && !isPlace(state, one),
    );
    for (const [i, one] of all.entries()) {
      for (const other of all.slice(i + 1)) {
        if (meet(state, one, other)) continue;
        const both = [one, other];
        const key = both.join(' ');
        const boxes = eachBox(state, other);
        for (const [a, b] of eachBox(state, one).flatMap((a) =>
          boxes.map((b) => [a, b] as const),
        )) {
          const beside = Math.max(a.left - b.right, b.left - a.right);
          const above = Math.max(a.top - b.bottom, b.top - a.bottom);
          // Corner to corner they are told apart, as the squares on two sides of a figure are.
          if (Math.min(beside, above) > -LOOSE) continue;
          const apart = Math.max(beside, above);
          if (apart > gap - 0.5 || apart >= (pairs.get(key)?.apart ?? Infinity)) continue;
          const exact = `at ${sec(now)} s "${one}" has ${range(a)} and "${other}" ${range(b)}`;
          pairs.set(key, { apart, both, exact });
        }
      }
    }
  }
  if (pairs.size > 0) {
    const close = [...pairs.values()];
    const plain = `These lie on each other or stand too close: ${named(new Set(close.flatMap(({ both }) => both)))}.`;
    say(
      id,
      plain,
      `${close.map(({ exact }) => exact).join('; ')}: keep ${px(gap)} px between them`,
    );
  }
}

/** Pictures that reach out of what the apps leave free. Only the place behind may. */
function outside(all: SceneStates[], look: Look, say: Say): void {
  const found = new Map<string, { scenes: string[]; plain: string }>();
  const { picture } = roomOf(look);
  // One drawing serves many scenes, so what is advised fits the smallest room of them all.
  const [top, bottom] = picture(all.some(({ scene }) => scene.formula));
  const fits = at([(bottom.left + bottom.right) / 2, (top.top + bottom.bottom) / 2]);
  for (const states of all) {
    const { scene, moments } = states;
    const [upper, lower] = picture(Boolean(scene.formula));
    const onTheWay = scene.steps
      .filter(({ seconds }) => seconds > 0)
      .flatMap((step) => WAY.map((part) => after(stateAt(states, step.at), step, part)));
    const out = new Set<string>();
    const boxes: Sides[] = [];
    let resting = 0;
    for (const [i, state] of [...moments.map(({ state }) => state), ...onTheWay].entries()) {
      if (i === moments.length) resting = out.size;
      for (const id of state.seen) {
        const box = boxOf(state, [id]);
        if (isPlace(state, id)) continue;
        boxes.push(box);
        // As HyperFrames does it for texts: by the bands that the box is in.
        const beside = [upper, lower].some(
          ({ top, bottom, left, right }) =>
            box.bottom > top + 0.5 &&
            box.top < bottom - 0.5 &&
            (box.left < left - 0.5 || box.right > right + 0.5),
        );
        if (beside || box.top < upper.top - 0.5 || box.bottom > lower.bottom + 0.5) out.add(id);
      }
    }
    if (out.size === 0) continue;
    const passing = [...out].slice(resting).map((id) => `${named([id])} on its way`);
    const which = [named([...out].slice(0, resting)), ...passing].filter(Boolean).join(', ');
    const box = {
      left: Math.min(...boxes.map(({ left }) => left)),
      right: Math.max(...boxes.map(({ right }) => right)),
      top: Math.min(...boxes.map(({ top }) => top)),
      bottom: Math.max(...boxes.map(({ bottom }) => bottom)),
    };
    const [wide, high] = wideHigh(box);
    const [most, tall] = [bottom.right - bottom.left, bottom.bottom - top.top];
    const part = Math.floor(100 * Math.min(1, most / wide, tall / high)) / 100;
    const room = `x ${px(upper.left)} to ${px(upper.right)}, y ${px(upper.top)} to ${px(lower.bottom)}, below y ${px(lower.top)} only to x ${px(lower.right)}`;
    const smaller = part < 1 ? `make it ${sec(part)} times as large, with` : 'put';
    const exact = `outside the room (${room}): ${which}. All that is seen has ${range(box)}: ${smaller} its middle at ${fits}`;
    const plain = `The apps put their own buttons and texts over this: ${named(out)}.`;
    const one = found.get(exact) ?? { scenes: [], plain };
    found.set(exact, { ...one, scenes: [...one.scenes, scene.id] });
  }
  for (const [exact, { scenes, plain }] of found) {
    const more = scenes.length > 1 ? `(and ${scenes.slice(1).join(', ')}) ` : '';
    say(scenes[0], plain, more + exact, 'most');
  }
}

/** What goes to and fro in a scene, and how often it turns back. */
function shaken(one: SceneStates): [string, number][] {
  const ways = new Map<string, Place[]>();
  for (const step of inOrder(one.scene.steps)) {
    if (step.do !== 'move' && step.do !== 'turn' && step.do !== 'travel') continue;
    const before = stateAt(one, step.at);
    const done = after(before, step);
    for (const name of step.what) {
      const at = (state: State) =>
        step.do === 'travel' ? where(state, name) : (cornersOf(state, name)[0] ?? [0, 0]);
      const [[a, b], [c, d]] = [at(before), at(done)];
      ways.set(name, [...(ways.get(name) ?? []), [c - a, d - b]]);
    }
  }
  return [...ways].flatMap(([name, all]) => {
    const turns = all.filter(([x, y], i) => {
      const [a, b] = all[i - 1] ?? [0, 0];
      return a * x + b * y < 0;
    });
    return turns.length > MOST_TURNS ? [[name, turns.length]] : [];
  });
}

/** Too much at once for someone who sees it for the first time. */
function busyOf(all: SceneStates[], say: Say): void {
  for (const one of all) {
    const { id, steps } = one.scene;
    const count = steps.filter(({ seconds }) => seconds > 0).length;
    if (count > MOST_STEPS) {
      const exact = `it has ${String(count)} steps, and ${String(MOST_STEPS)} is the most: keep the movement that is its sentence and what that needs; several things that do the same share a step`;
      say(id, 'Too much happens in this scene.', exact);
    }
    const back = shaken(one);
    if (back.length === 0) continue;
    const often = back.map(([name, turns]) => `"${name}" turns back ${String(turns)} times`);
    const exact = `${often.join(', ')}, and ${String(MOST_TURNS)} is the most: let it go once, and then hold still`;
    say(id, `It goes to and fro: ${named(back.map(([name]) => name))}.`, exact);
  }
  const long = all.reduce((sum, { scene }) => sum + scene.duration, 0);
  const still = all.flatMap(stills).reduce((sum, { from, to }) => sum + Math.max(0, to - from), 0);
  const part = 1 - still / long;
  if (part > MOVING + 0.005) {
    const exact = `something moves in ${px(100 * part)}% of the reel, and ${px(100 * MOVING)}% is the most: take out about a third of it and keep the movements that lead the eye`;
    say(undefined, 'The reel is restless: something moves nearly all the time.', exact);
  }
  const fresh = all.flatMap((one, i) => (startsAnew(one, all[i - 1]) ? [one.scene.id] : []));
  const may = picturesIn(all.length);
  if (fresh.length > may) {
    const exact = `${String(fresh.length)} of ${String(all.length)} scenes start another picture (${fresh.join(', ')}), and ${String(may)} is the most: let one drawing stay and change, and give "first" only where the subject itself changes`;
    say(undefined, 'It is a row of pictures and not one drawing that grows.', exact);
  }
}

/** How fast and how far things move. */
function movesOf(one: SceneStates, look: Look, say: Say): void {
  const { scene } = one;
  const { path, turn } = look.motion.fastest;
  const moving = scene.steps.filter(
    ({ seconds, do: does }) => seconds > 0 && ['move', 'copy', 'turn', 'travel'].includes(does),
  );
  let most = 0;
  for (const step of moving) {
    const way = wayOf(stateAt(one, step.at), step);
    most = Math.max(most, way);
    const fastest = step.do === 'turn' ? turn : path;
    if (way <= fastest * step.seconds + 1) continue;
    const what = named(step.do === 'travel' ? step.what : thingsIn(step));
    const enough = String(Math.ceil((10 * way) / fastest) / 10);
    const exact = `${what} goes ${px(way)} px in ${sec(step.seconds)} s, and ${px(fastest)} px a second is the most: give it ${enough} s or a shorter way`;
    say(scene.id, `Too fast to follow: ${what}.`, exact);
  }
  if (moving.length > 0 && moving.length === scene.steps.length && most < SEEN_MOVE) {
    const exact = `its largest movement is ${px(most)} px: ${px(SEEN_MOVE)} at least`;
    say(scene.id, 'Hardly anything moves.', exact);
  }
}

/** A camera that is to go nearer to what fills the picture already. */
function nearness(one: SceneStates, look: Look, say: Say): void {
  const { least } = look.motion.camera;
  const { id, steps } = one.scene;
  const large = steps.flatMap((step) => {
    if (step.do !== 'push') return [];
    return scaleOf(aimOf(one, step, look)) < least ? [step.to] : [];
  });
  if (large.length === 0) return;
  const exact = `${named(large)} is as large as the room already, so a "push" to it shows nothing: go to a smaller thing, or leave the step out`;
  say(id, `The camera cannot come nearer to this: ${named(large)}.`, exact);
}

/** The same of a story, whose other checks are its own (tale-check.ts). */
export function nearFindings(script: Script, look: Look): Finding[] {
  const { found, say } = listOf();
  for (const one of statesOf(script)) nearness(one, look, say);
  return found;
}

/** Steps that begin while the picture is still on its way in: they would not be seen. */
function tooEarly({ scene }: SceneStates, look: Look, say: Say): void {
  const lands = landsAt(scene, look);
  const early = scene.steps.filter(({ at, seconds }) => seconds > 0 && at < lands - 0.001);
  if (early.length === 0) return;
  const which = early.map((step) => `"${step.do}" at ${sec(step.at)} s`).join(', ');
  const exact = `the picture comes in by its "way" until ${sec(lands)} s, and ${which} begins before: begin at ${sec(lands)} s or later`;
  say(scene.id, 'Something begins while the picture is still coming in.', exact);
}

/** When all is still, and what a scene begins with. */
function timesOf(
  one: SceneStates,
  before: SceneStates | undefined,
  isLast: boolean,
  say: Say,
): void {
  const { id, duration, steps, first } = one.scene;
  const all = stills(one);
  for (const { from, to } of all) {
    const still = to - from;
    if (still > LONGEST_STILL + 0.001) {
      const exact = `nothing moves from ${sec(from)} to ${sec(to)} s, and ${sec(LONGEST_STILL)} s is the most`;
      say(
        id,
        `Nothing moves for ${sec(still)} seconds.`,
        exact,
        still <= LONGEST_STILL + LITTLE ? 'small' : undefined,
      );
    }
  }
  const [still, need] = [duration - (all.at(-1)?.from ?? 0), isLast ? LAST_STILL : SCENE_STILL];
  if (still < need - 0.001) {
    const plain = 'The picture moves almost to the end: there is no time to take it in.';
    const exact = `it stands still for ${sec(still)} s at its end, and ${sec(need)} s is the least: let its last step end by ${sec(duration - need)} s`;
    say(id, plain, exact, need - still <= LITTLE ? 'small' : undefined);
  }

  const start = stateAt(one, 0).seen;
  const soon = steps.some(
    (step) => ['appear', 'draw', 'copy'].includes(step.do) && step.at <= FIRST_SIGHT,
  );
  // The first frame is what people see before they play a reel.
  if (start.size === 0 && !(before && soon)) {
    const later = before ? `, or let it come within ${sec(FIRST_SIGHT)} s` : '';
    const exact = `nothing is seen at its start: name in "first" what is there, and let no step bring it in${later}`;
    say(id, 'The scene begins with nothing to see.', exact, 'most');
  }
  const old = before && stateAt(before, before.scene.duration).seen;
  const fresh = (first ?? []).filter((thing) => !old?.has(thing));
  if (before && fresh.length > 0 && fresh.length < (first ?? []).length) {
    const exact = `it goes on with the picture of ${before.scene.id}, and ${named(fresh)} was not in it: let it appear or be drawn`;
    say(id, `Suddenly there in a picture that goes on: ${named(fresh)}.`, exact);
  }
  for (const step of steps) {
    if (step.do !== 'appear' && step.do !== 'draw') continue;
    const already = step.what.filter((thing) => stateAt(one, step.at).seen.has(thing));
    if (already.length === 0) continue;
    const exact = `${named(already)} is there already when "${step.do}" lets it come in at ${sec(step.at)} s: leave out the step, or let it "leave" before`;
    say(id, `Already there when it comes in: ${named(already)}.`, exact);
  }
}

const wordsIn = (text: string) => text.toLowerCase().match(/\p{L}{2,}/gu) ?? [];

/** How wide a name is at least, in px: on two lines, broken where that makes it narrowest. */
function narrowest(text: string, size: number): number {
  const words = text.split(/\s+/);
  const wide = (some: string[]) => wideOf(some.join(' '), size);
  const both = words.map((_, i) => Math.max(wide(words.slice(0, i + 1)), wide(words.slice(i + 1))));
  return Math.min(...both) + TAG;
}

function namesOf(all: SceneStates[], explanation: string[], look: Look, say: Say): void {
  const said = explanation.flatMap(wordsIn);
  const strange = new Map<string, string[]>();
  for (const one of all) {
    const { scene, moments } = one;
    const { id, names, main } = scene;
    if (names.length > MOST_NAMES) {
      const exact = `it has ${String(names.length)} names, and ${String(MOST_NAMES)} is the most`;
      say(id, 'There are too many names in the picture.', exact);
    }
    const unseen = names.filter(({ of }) => !moments.some(({ state }) => state.seen.has(of)));
    if (unseen.length > 0) {
      const exact = `${named(unseen.map(({ of }) => of))} has a name and is not seen`;
      say(id, 'A name belongs to something that is not in the picture.', exact);
    }
    for (const { text } of names) {
      const words = wordsIn(text);
      // "leg" and "legs", "square" and "squared" are one word here.
      const known = words.some((word) =>
        said.some((one) => one.startsWith(word) || word.startsWith(one)),
      );
      if (words.length > 0 && !known) strange.set(text, [...(strange.get(text) ?? []), id]);
    }

    const last = stateAt(one, scene.duration);
    const row = main.filter((one) => last.seen.has(one) && fillsItsBox(standing(last, one)));
    const wide = names.flatMap(({ text, of }) => {
      if (!row.includes(of)) return [];
      const own = boxOf(last, [of]);
      const beside = row.some((one) => {
        const other = boxOf(last, [one]);
        return one !== of && other.top < own.bottom && other.bottom > own.top;
      });
      const [need, has] = [narrowest(text, look.type.label.size), wideHigh(own)[0]];
      return beside && need > has ? [`"${text}" takes ${px(need)} px, "${of}" has ${px(has)}`] : [];
    });
    if (wide.length > 0) {
      const plain = 'The names are wider than the things side by side that they name.';
      say(id, plain, `${wide.join('; ')}: use shorter names`);
    }
  }
  for (const [text, scenes] of strange) {
    const exact = `(in ${scenes.join(', ')}) "${text}" stands in no sentence of the explanation: use the word that the sentences have`;
    say(scenes[0], `Nothing says what "${text}" is.`, exact);
  }
}

/** What a viewer would miss or stumble over in the picture of a script that can be built. */
export function pictureFindings(script: Script, look: Look): Finding[] {
  const { found, say } = listOf();
  const all = statesOf(script);
  const cameras = camerasOf(all, look);
  const [start] = all;
  if (start) besideRim(script, stateAt(start, 0), say);
  outside(all, look, say);
  busyOf(all, say);
  const loose = script.things.filter(({ kind, look }) => kind === 'object' && MANY.test(look));
  if (loose.length > 0) {
    const exact = `${named(loose.map(({ id }) => id))}: an "object" is one solid thing. What spreads, flows or is there many times is a "line", a "curve" or a "circle" with "times"`;
    say(
      undefined,
      'Something with many parts is one drawing, so nothing says where they are or how they move.',
      exact,
    );
  }
  // Many that spread out of one spot are a good movement: so only what never leaves it.
  const stacked = script.things.filter(({ id, times }) => {
    const seen = all.flatMap(({ moments }) => moments.filter(({ state }) => state.seen.has(id)));
    const alike = seen.every(({ state }) => {
      const [one = [], next = []] = eachOf(state, id);
      return one.every((at, i) => distance(at, next[i] ?? at) <= LOOSE);
    });
    return times && seen.length > 0 && alike;
  });
  if (stacked.length > 0) {
    const exact = `${named(stacked.map(({ id }) => id))}: all of its "times" lie on one spot. Its own point is beside the one it is "around", and "over" or "by" is not 0`;
    say(
      undefined,
      `Only one is seen of many: ${named(stacked.map(({ id }) => id))}.`,
      exact,
      'most',
    );
  }
  const told = new Set<string>();
  for (const [i, one] of all.entries()) {
    const camera = cameras[i];
    mainOf(one, camera ? viewAt(camera, one.scene.duration) : WHOLE, look, say);
    openAngles(one, told, say);
    for (const step of one.scene.steps) {
      tornBy(step, stateAt(one, step.at), one.scene.id, say);
      folded(step, stateAt(one, step.at), one.scene.id, say);
      // Whatever ends before it does has been done by then.
      aside(step, stateAt(one, endOf(step) - 0.002), one.scene.id, say);
    }
    movesOf(one, look, say);
    nearness(one, look, say);
    tooEarly(one, look, say);
    timesOf(one, all[i - 1], i === all.length - 1, say);
  }
  namesOf(all, script.explanation, look, say);
  return found;
}

/** What still is wrong with a script that is there. */
export function findingsOf(
  script: Script,
  look: Look,
  reel: Pick<ReelSettings, 'fewestScenes' | 'mostScenes'>,
): Finding[] {
  const seconds = script.scenes.reduce((sum, { duration }) => sum + duration, 0);
  return [
    ...countFindings(script, sizeFor(seconds, reel)),
    ...storyFindings(script, look),
    ...pictureFindings(script, look),
  ];
}
