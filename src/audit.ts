// Written after packages/cli/src/utils/ of HyperFrames v0.8.34 (Apache-2.0, THIRD_PARTY.md):
// checkPipeline.ts, checkBrowser.ts and layoutAudit.ts. The limits, severities and words are theirs.
import { readFileSync } from 'node:fs';
import type { Page } from 'puppeteer-core';
import { z } from 'zod';
import { inChrome, type OpenPage } from './chrome.ts';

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
      const what = { code, severity, message, selector, containerSelector, text, fixHint };
      return { ...what, time: firstSeen, firstSeen, lastSeen };
    })
    .toSorted((a, b) => rank[a.severity] - rank[b.severity] || a.time - b.time)
    .slice(0, 80);
}

/** Text that cannot be read well, an error when the same one is found at two moments. */
function tooPale(measured: Measured[]): Raw[] {
  const pale = measured.filter(({ wcagAA }) => !wcagAA);
  const single = new Set(measured.map(({ time }) => time)).size < 2;
  return pale.map(({ selector, text, time, ratio, large, fg, bg }) => {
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
    };
  });
}

/** When nothing differs between any two moments, going to a second does not move the timeline. */
function standsStill(seconds: number, prints: string[]): Raw[] {
  const moved = prints.some((print) => print !== prints[0]) || !prints[0];
  if (seconds < 3 || prints.length < 2 || moved) return [];
  return [
    {
      ...found({
        code: 'sweep_static',
        severity: 'error',
        message:
          'Timeline did not advance under seek; every green verdict on this run is unreliable.',
        time: 0,
      }),
      fixHint:
        'Confirm the composition seeks a paused GSAP/CSS timeline under `data-*` timing attributes rather than only autoplaying.',
    },
  ];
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
 * on each other. A group is judged by itself: how long a thing lasts, which of its moments are
 * measured for contrast (five at most) and whether anything moves.
 */
export async function auditPage(options: {
  dir: string;
  seconds: number;
  groups: number[][];
  chrome?: string | undefined;
}): Promise<Audit> {
  const { dir, seconds, groups, chrome } = options;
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
      await goTo(time);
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
      const prints: string[] = [];
      const measured: Measured[] = [];
      const measuredAt = contrastMoments(moments);
      for (const time of moments) {
        await go(time);
        layout.push(...(await ask(issues, '__hyperframesLayoutAudit', { time })));
        prints.push(await ask(z.string(), '__hyperframesLayoutGeometry'));
        if (measuredAt.includes(time)) measured.push(...(await contrastAt(time)));
      }
      return { moments, layout, prints, measured };
    };

    // What cannot be loaded may say so only after a second or two; 3 s is HyperFrames' own limit.
    await page.waitForNetworkIdle({ idleTime: 0, timeout: 3000 }).catch(() => undefined);
    await page.evaluate(inPage('layout-audit'));
    await page.evaluate(inPage('contrast-audit'));
    const seen = [];
    for (const moments of groups) seen.push(await measure(moments));
    const between: Issue[] = [];
    for (const time of overlapMoments(seconds)) {
      await go(time);
      between.push(...(await ask(issues, '__hyperframesOverlapAudit', { time })));
    }
    return {
      runtime,
      layout: seen.flatMap(({ moments, layout, prints }) => [
        ...lasting([...layout, ...between.filter(({ time }) => !moments.includes(time))]),
        ...standsStill(seconds, prints),
      ]),
      contrast: seen.flatMap(({ measured }) => tooPale(measured)),
    };
  });
}
