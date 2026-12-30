// Written after packages/cli/src/utils/ of HyperFrames v0.8.34 (Apache-2.0, THIRD_PARTY.md):
// checkPipeline.ts, checkBrowser.ts and layoutAudit.ts. The limits, severities and words are theirs.
// How long nothing changes is after its later version, 0.10.79.
import { readFileSync } from 'node:fs';
import type { Page } from 'puppeteer-core';
import { z } from 'zod';
import { frameOf, inChrome, type OpenPage, type Part } from './chrome.ts';
import { FPS, FRAME } from './frame.ts';
import { movementIn, type Asked } from './movement.ts';
import type { ScriptScene } from './script.ts';
import { LONGEST_STILL } from './script-check.ts';

const severity = z.enum(['error', 'warning', 'info']);

/** One thing found, at one moment or over several. */
export interface Raw {
  code: string;
  severity: z.infer<typeof severity>;
  message: string;
  selector: string;
  /** The other element of the finding: what holds the first, covers it or lies on it. */
  containerSelector: string;
  /** Seconds of the reel; 0 when it is about the code and not about a moment. */
  time: number;
  firstSeen?: number;
  lastSeen?: number;
  text: string;
  /** The scene whose code it is about, when that is known. */
  scene?: string;
  fixHint?: string | undefined;
  fg?: string;
  bg?: string;
  /** Where on the page it was seen, and when. */
  place?: { time: number; box: Pick<z.infer<typeof box>, 'left' | 'top' | 'right' | 'bottom'> };
  /** The frame there, a JPEG in base64. */
  crop?: string;
}

const box = z.object({
  left: z.number(),
  top: z.number(),
  right: z.number(),
  bottom: z.number(),
  width: z.number(),
  height: z.number(),
});
const issueShape = z.object({
  code: z.string(),
  severity,
  message: z.string(),
  selector: z.string(),
  containerSelector: z.string().default(''),
  time: z.number(),
  text: z.string().default(''),
  fixHint: z.string().optional(),
  rect: box,
  containerRect: box.optional(),
  /** How far it is out, by side. */
  overflow: z.record(z.string(), z.number()).default({}),
});
type Issue = z.infer<typeof issueShape>;

const measuredShape = z.object({
  time: z.number(),
  selector: z.string(),
  text: z.string(),
  ratio: z.number(),
  wcagAA: z.boolean(),
  large: z.boolean(),
  fg: z.string(),
  bg: z.string(),
  bbox: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }),
});
type Measured = z.infer<typeof measuredShape>;

const inPage = (name: string) =>
  readFileSync(new URL(`./inpage/${name}.js`, import.meta.url), 'utf8');

const ROOT = '[data-composition-id]';
const found = (one: Pick<Raw, 'code' | 'severity' | 'message' | 'time'>): Raw => ({
  ...one,
  selector: ROOT,
  containerSelector: '',
  text: '',
});

const pathOf = (url: string) => {
  try {
    return decodeURIComponent(new URL(url).pathname).replace(/^\//, '');
  } catch {
    return url;
  }
};

/** Writes down what goes wrong in a page while it loads and moves. */
function listen(page: Page, now: () => number, heard: Raw[]): void {
  const hear = (code: string, severity: Raw['severity'], message: string) =>
    heard.push(found({ code, severity, message, time: now() }));
  page.on('console', (message) => {
    const text = message.text();
    // What does not load is told by its request.
    if (message.type() === 'error' && !text.startsWith('Failed to load resource')) {
      hear('console_error', 'error', text);
    } else if (message.type() === 'warn') hear('console_warning', 'warning', text);
  });
  page.on('pageerror', (error) => {
    hear('page_error', 'error', error instanceof Error ? error.message : String(error));
  });
  page.on('requestfailed', (request) => {
    const url = request.url();
    if (url.includes('favicon') || url.startsWith('data:')) return;
    const why = request.failure()?.errorText ?? 'net::ERR_FAILED';
    hear('request_failed', 'error', `Failed to load ${pathOf(url)}: ${why}`);
  });
  page.on('response', (response) => {
    const [url, status] = [response.url(), response.status()];
    if (status < 400 || url.includes('favicon')) return;
    hear('http_error', 'error', `${String(status)} loading ${pathOf(url)}`);
  });
}

/** At most five of these moments, evenly spread. */
function contrastMoments(moments: number[]): number[] {
  if (moments.length <= 5) return moments;
  return [0, 1, 2, 3, 4].map((i) => moments[Math.floor((i * (moments.length - 1)) / 4)] ?? 0);
}

const round = (seconds: number) => Math.round(seconds * 1000) / 1000;

/** Eight moments a second, at which only texts on each other are looked for: they pass quickly. */
function overlapMoments(seconds: number): number[] {
  const count = Math.min(600, Math.max(2, Math.ceil(seconds * 8) + 1));
  return Array.from({ length: count }, (_, i) => round((i * seconds) / (count - 1)));
}

/** Codes whose severity depends on how long they last. */
const TIERED = new Set([
  'text_box_overflow',
  'clipped_text',
  'canvas_overflow',
  'container_overflow',
  'content_overlap',
  'text_occluded',
  'escaped_container',
  'panel_out_of_canvas',
]);
const HELD_SECONDS = 0.5;
/** Moments further apart than this are not one stretch. */
const GAP_SECONDS = 1;

const overflowOf = ({ overflow }: Issue) =>
  (['left', 'right', 'top', 'bottom'] as const)
    .map((side) => overflow[side]?.toFixed(2) ?? '')
    .join();

/** The longest stretch without a gap, in seconds. */
function heldFor(times: number[]): number {
  let longest = 0;
  let start = Number.NEGATIVE_INFINITY;
  let last = start;
  for (const time of times.toSorted((a, b) => a - b)) {
    if (time - last > GAP_SECONDS) start = time;
    longest = Math.max(longest, time - start);
    last = time;
  }
  return longest;
}

/** Text partly out of the frame, by 5% of its short side or more. Text wholly outside waits there. */
function farOut({ overflow, containerRect: frame, rect }: Issue): boolean {
  if (!frame || Math.max(...Object.values(overflow)) < Math.min(frame.width, frame.height) * 0.05) {
    return false;
  }
  return (
    Math.min(rect.right, frame.right) > Math.max(rect.left, frame.left) &&
    Math.min(rect.bottom, frame.bottom) > Math.max(rect.top, frame.top)
  );
}

/**
 * Makes one finding of what is found of the same thing at several moments. What one moment alone
 * shows is a thing on its way in or out, and is left as "info".
 */
function lasting(issues: Issue[]): Raw[] {
  const all = new Map<string, { issue: Issue; times: Set<number> }>();
  for (const issue of issues) {
    const { code, severity, selector, containerSelector, text, time } = issue;
    const same = code === 'content_overlap' || code === 'text_occluded' ? '' : text;
    const key = [code, severity, selector, containerSelector, same, overflowOf(issue)].join('|');
    const entry = all.get(key) ?? { issue, times: new Set() };
    entry.times.add(time);
    all.set(key, entry);
  }
  const rank = { error: 0, warning: 1, info: 2 };
  return [...all.values()]
    .map(({ issue, times }) => {
      const [firstSeen, lastSeen] = [Math.min(...times), Math.max(...times)];
      const { code, selector, containerSelector, text, message, fixHint } = issue;
      let { severity } = issue;
      if (TIERED.has(code)) {
        if (times.size < 2) severity = 'info';
        else if (code === 'content_overlap' && heldFor([...times]) >= HELD_SECONDS) {
          severity = 'error';
        } else if (code === 'canvas_overflow' && farOut(issue)) severity = 'warning';
      }
      const place = { time: issue.time, box: issue.rect };
      const what = { code, severity, message, selector, containerSelector, text, fixHint, place };
      return { ...what, time: firstSeen, firstSeen, lastSeen };
    })
    .toSorted((a, b) => rank[a.severity] - rank[b.severity] || a.time - b.time)
    .slice(0, 80);
}

/** Text that cannot be read well, an error when the same one is found at two moments. */
function tooPale(measured: Measured[]): Raw[] {
  const pale = measured.filter(({ wcagAA }) => !wcagAA);
  const single = new Set(measured.map(({ time }) => time)).size < 2;
  return pale.map(({ selector, text, time, ratio, large, fg, bg, bbox: { x, y, w, h } }) => {
    const same = pale.filter((one) => one.selector === selector && one.text === text);
    const held = single || new Set(same.map((one) => one.time)).size >= 2;
    return {
      code: 'contrast_aa_failure',
      severity: held ? 'error' : 'warning',
      message: `Contrast is ${String(ratio)}:1; WCAG AA requires ${large ? '3' : '4.5'}:1.`,
      selector,
      containerSelector: '',
      time,
      text,
      fg,
      bg,
      place: { time, box: { left: x, top: y, right: x + w, bottom: y + h } },
    };
  });
}

const STANDS = 'Nothing on screen changes in this time.';

type Timed = Pick<ScriptScene, 'id' | 'start' | 'duration'>;
const endOf = ({ start, duration }: Pick<Timed, 'start' | 'duration'>) => start + duration;

/** A moment of the reel. Those with the same `state` show the same: nothing in the page changed. */
interface Moment {
  time: number;
  state: number;
}

/** Moments of a scene that look the same. */
interface Stretch {
  from: number;
  to: number;
  /** The nearest moments that are known to look different, or the ends of the scene. */
  after: number;
  before: number;
  /** Moments in it and right beside it that nobody has a picture of. */
  unseen: Moment[];
}

/** `pictures` has what each state looks like, as far as a picture was taken. */
function stretchesOf(moments: Moment[], pictures: Map<number, string>): Stretch[] {
  const seen = moments.flatMap(({ state }, i) => {
    const picture = pictures.get(state);
    return picture === undefined ? [] : [{ i, picture }];
  });
  const firsts = seen.filter(({ picture }, n) => picture !== seen[n - 1]?.picture);
  const timeOf = (i: number) => moments[Math.min(Math.max(i, 0), moments.length - 1)]?.time ?? 0;
  return firsts.map(({ i: first }, n) => {
    const next = firsts[n + 1]?.i ?? moments.length;
    const last = seen.findLast(({ i }) => i < next)?.i ?? first;
    return {
      from: timeOf(first),
      to: timeOf(last),
      after: timeOf(seen.findLast(({ i }) => i < first)?.i ?? 0),
      before: timeOf(next),
      unseen: moments
        .slice(Math.max(first - 1, 0), last + 2)
        .filter(({ state }) => !pictures.has(state)),
    };
  });
}

/** In seconds at the end of the reel, where the picture may stand still (craftAudit.ts). */
export const STILL_ENDING = 3;
/**
 * In seconds from one picture to the next that it is compared with. Theirs is 0.5 (verifyHolds.ts);
 * at 1 the same was found on 4 saved pages, in less time.
 */
const STILL_EVERY = 1;
/** In px: how wide the stills are that show what is seen on a phone. */
export const PHONE_WIDTH = 360;

/**
 * Where nothing changes for a viewer. A whole scene is judged as HyperFrames judges a whole reel
 * (`sweep_static`). They compare boxes first; we compare pictures only, because in run 10 a point
 * moved under a sheet: its box moved, and nobody saw it.
 */
async function stillStretches(options: {
  scenes: Timed[];
  moments: Moment[];
  pictures: Map<number, string>;
  take: (time: number) => Promise<string>;
}): Promise<(Stretch & { scene: string })[]> {
  const { scenes, moments, pictures, take } = options;
  const ending = Math.max(...scenes.map(endOf)) - STILL_ENDING;
  const isLong = (from: number, to: number) => Math.min(to, ending) - from > LONGEST_STILL;
  const own = scenes.map((scene) =>
    moments.filter(({ time }) => {
      const frame = frameOf(time) + 0.001;
      return frame >= scene.start * FPS && frame < endOf(scene) * FPS;
    }),
  );
  for (;;) {
    const each = own.map((all) => stretchesOf(all, pictures));
    const moves = each.some((all) => all.length > 1);
    const isWhole = (all: Stretch[], i: number) =>
      all.length === 1 && (!moves || (scenes[i]?.duration ?? 0) >= LONGEST_STILL);
    const [unsure] = each.flatMap((all, i) =>
      all
        .filter(({ after, before }) => isWhole(all, i) || isLong(after, before))
        .flatMap(({ unseen }) => unseen),
    );
    if (!unsure) {
      return scenes.flatMap(({ id }, i) => {
        const all = each[i] ?? [];
        const long = all.filter(({ from, to }) => isWhole(all, i) || isLong(from, to));
        return long.map((one) => ({ ...one, scene: id }));
      });
    }
    pictures.set(unsure.state, await take(unsure.time));
  }
}

/** Pictures of findings in one check, the first ones: this and the next two as HyperFrames has them. */
const CROPS = 12;
/** In px of the frame, around the box of what is wrong. */
const CROP_MARGIN = 24;
/** How much it is enlarged at most. */
const CROP_DENSITY = 3;
/** In px, the longer side of such a picture at most: a guess. At 800 it is under 900 tokens. */
const CROP_SIDE = 800;

/** How a finding is shown to its writer, after `captureFindingCrops` of HyperFrames 0.10.79. */
function cropOf(place: NonNullable<Raw['place']>): { part: Part; size: number } | undefined {
  const { left, top, right, bottom } = place.box;
  const [x, y] = [Math.max(0, left - CROP_MARGIN), Math.max(0, top - CROP_MARGIN)];
  const width = Math.min(FRAME.width, right + CROP_MARGIN) - x;
  const height = Math.min(FRAME.height, bottom + CROP_MARGIN) - y;
  // Of what is outside of the frame there is only the margin to see.
  if (Math.min(width, height) <= CROP_MARGIN) return undefined;
  return {
    part: { x, y, width, height },
    size: Math.min(CROP_DENSITY, CROP_SIDE / Math.max(width, height)),
  };
}

export interface Audit {
  /** What went wrong in the page itself. */
  runtime: Raw[];
  layout: Raw[];
  contrast: Raw[];
}

/** In seconds, for the whole check. */
const LIMIT = 120;

/**
 * Opens the page of `dir` and measures it at the moments of each group, and between them for texts
 * on each other and for how long nothing changes. A group is judged by itself: how long a thing
 * lasts, and which of its moments are measured for contrast (five at most).
 */
export async function auditPage(options: {
  dir: string;
  scenes: Timed[];
  groups: number[][];
  /** What the script has happen, to be found on the page. */
  asked: Asked;
  /** Whether a picture of this finding is wanted. */
  isPictured: (one: Raw) => boolean;
  chrome?: string | undefined;
}): Promise<Audit> {
  const { dir, scenes, groups, asked, isPictured, chrome } = options;
  const seconds = Math.max(...scenes.map(endOf));
  let now = 0;
  const runtime: Raw[] = [];
  return inChrome({ dir, limit: LIMIT, chrome }, async (open) => {
    let opened: OpenPage;
    try {
      opened = await open(1, (page) => {
        listen(page, () => now, runtime);
      });
    } catch (e) {
      // An error in its script is why a page never gets ready.
      if (runtime.some(({ severity }) => severity === 'error')) {
        return { runtime, layout: [], contrast: [] };
      }
      throw e;
    }

    const { page, goTo, picture } = opened;
    const ask = async <T>(shape: z.ZodType<T>, name: string, ...given: unknown[]): Promise<T> => {
      const said = given.map((one) => JSON.stringify(one)).join();
      return shape.parse(await page.evaluate(`window.${name}(${said})`));
    };
    const issues = z.array(issueShape);
    const go = async (time: number) => {
      now = time;
      return goTo(time);
    };
    // As small as on a phone: what cannot be seen there does not move.
    const seenNow = () => picture('jpeg', PHONE_WIDTH / FRAME.width);
    const take = async (time: number) => {
      await go(time);
      return seenNow();
    };
    const contrastAt = async (time: number) => {
      try {
        const texts = await ask(z.array(z.unknown()), '__contrastAuditPrepare');
        const seen = await picture('png');
        return await ask(z.array(measuredShape), '__contrastAuditFinish', seen, time, texts);
      } finally {
        await page.evaluate('window.__contrastAuditRestoreIfPending()');
      }
    };
    const measure = async (moments: number[]) => {
      const layout: Issue[] = [];
      const measured: Measured[] = [];
      const measuredAt = contrastMoments(moments);
      for (const time of moments) {
        await go(time);
        layout.push(...(await ask(issues, '__hyperframesLayoutAudit', { time })));
        if (measuredAt.includes(time)) measured.push(...(await contrastAt(time)));
      }
      return { moments, layout, measured };
    };

    // What cannot be loaded may say so only after a second or two; 3 s is HyperFrames' own limit.
    await page.waitForNetworkIdle({ idleTime: 0, timeout: 3000 }).catch(() => undefined);
    await page.evaluate(inPage('layout-audit'));
    await page.evaluate(inPage('contrast-audit'));
    const seen = [];
    for (const moments of groups) seen.push(await measure(moments));
    const between: Issue[] = [];
    const swept: Moment[] = [];
    const pictures = new Map<number, string>();
    let state = 0;
    let due = 0;
    for (const time of overlapMoments(seconds)) {
      if (await go(time)) state += 1;
      swept.push({ time, state });
      between.push(...(await ask(issues, '__hyperframesOverlapAudit', { time })));
      if (time < due) continue;
      due = time + STILL_EVERY - 0.001;
      if (!pictures.has(state)) pictures.set(state, await seenNow());
    }
    const still = await stillStretches({ scenes, moments: swept, pictures, take });
    await page.evaluate(inPage('movement'));
    const movement = await movementIn({ asked, go, ask, picture: seenNow });
    const audit: Audit = {
      runtime,
      layout: [
        ...seen.flatMap(({ moments, layout }) =>
          lasting([...layout, ...between.filter(({ time }) => !moments.includes(time))]),
        ),
        ...still.map(({ scene, from, to }) => ({
          ...found({ code: 'dead_stretch', severity: 'warning', message: STANDS, time: from }),
          scene,
          firstSeen: from,
          lastSeen: to,
        })),
        ...movement,
      ],
      contrast: seen.flatMap(({ measured }) => tooPale(measured)),
    };
    const shown = [...audit.layout, ...audit.contrast].flatMap((one) => {
      const crop = one.place && isPictured(one) && cropOf(one.place);
      return crop ? [{ one, time: one.place?.time ?? 0, crop }] : [];
    });
    for (const { one, time, crop } of shown.slice(0, CROPS)) {
      await go(time);
      one.crop = await picture('jpeg', crop.size, crop.part);
    }
    return audit;
  });
}
