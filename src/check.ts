import { z } from 'zod';
import { hyperframes } from './hyperframes.ts';
import { stageIn, type SceneCode, type Stage } from './page.ts';
import { show, type Plan, type Scene } from './plan.ts';
import { readMarkup } from './refusals.ts';

const PARTS = ['lint', 'runtime', 'layout', 'motion', 'contrast'] as const;

const rawFinding = z.object({
  code: z.string(),
  severity: z.enum(['error', 'warning', 'info']),
  message: z.string(),
  selector: z.string().default(''),
  /** The other element of the finding: what holds the first, covers it or lies on it. */
  containerSelector: z.string().default(''),
  /** Seconds of the reel; 0 when it is about the code and not about a moment. */
  time: z.number().default(0),
  firstSeen: z.number().optional(),
  lastSeen: z.number().optional(),
  text: z.string().default(''),
  fixHint: z.string().optional(),
  fg: z.string().optional(),
  bg: z.string().optional(),
});
type Raw = z.infer<typeof rawFinding>;

const part = z.object({ findings: z.array(rawFinding) });
const reportShape = z.object({
  ok: z.boolean(),
  lint: part,
  runtime: part,
  layout: part,
  motion: part,
  contrast: part,
});

/** Where a finding in what the scenes share belongs; no scene has that id. */
export const STAGE = 'stage';

export interface Finding {
  /** A scene's id, "stage", or "page" when it is about neither. */
  where: string;
  severity: 'error' | 'warning';
  /** Goes back to the writer; any other is only logged. */
  sent: boolean;
  /** With one of these HyperFrames never opens the page, so it finds nothing else in it. */
  blocks: boolean;
  /** The same for the same thing found in another version of the page. */
  key: string;
  text: string;
}

/**
 * Every error goes back to its writer. Of the warnings, only these do: a viewer sees them and a
 * writer can act on them. An unreadable text is among them because HyperFrames calls it an error
 * only when two of the at most five moments it measures fall on it. The other warnings are advice
 * on how code is written, or guesses at what was meant (a turn around an odd point, an arrow that
 * ends at no box).
 */
const SENT_WARNINGS = new Set([
  'canvas_overflow',
  'container_overflow',
  'contrast_aa_failure',
  'escaped_container',
  'panel_out_of_canvas',
]);

/** Moments in a scene, at these shares of its time and just before its end. */
export function momentsOf({ start, duration }: Scene, shares: number[]): string[] {
  return [...shares.map((share) => share * duration), duration - 0.1].map((at) => show(start + at));
}

/**
 * Three moments in every scene, once its things have landed. HyperFrames' own nine are spread over
 * the whole reel: a short scene gets one or none, and what it sees only once it does not report.
 */
const MOMENTS = [0.5, 0.75];

/** HyperFrames measures contrast at five of its moments: one in each of five scenes, not of six. */
const SCENES_A_RUN = 5;

/** What HyperFrames finds in the page. A longer reel takes more runs, all at the same time. */
async function reports(dir: string, { scenes }: Plan, cli?: string) {
  const runs = Math.ceil(scenes.length / SCENES_A_RUN);
  const size = Math.ceil(scenes.length / runs);
  const groups = Array.from({ length: runs }, (_, i) => scenes.slice(i * size, (i + 1) * size));
  return Promise.all(groups.map((group) => report(dir, group, cli)));
}

async function report(dir: string, scenes: Scene[], cli?: string) {
  const at = scenes.flatMap((scene) => momentsOf(scene, MOMENTS)).join(',');
  let said: string;
  try {
    said = await hyperframes(['check', '--json', `--at=${at}`], dir, cli);
  } catch (e) {
    // It exits 1 for a page with errors, after printing the report all the same.
    const cause = e instanceof Error ? e.cause : undefined;
    said = cause instanceof Error && 'stdout' in cause ? String(cause.stdout) : '';
    if (!said.startsWith('{')) throw e;
  }
  let json: unknown;
  try {
    json = JSON.parse(said);
  } catch {
    json = undefined;
  }
  const read = reportShape.safeParse(json);
  if (!read.success) {
    throw new Error(`hyperframes check printed no report that can be read: ${said.slice(0, 1000)}`);
  }
  const errors = PARTS.some((one) =>
    read.data[one].findings.some(({ severity }) => severity === 'error'),
  );
  if (!read.data.ok && !errors) {
    throw new Error(`hyperframes check failed without an error: ${said.slice(0, 1000)}`);
  }
  return read.data;
}

/** The boxes of the stage in a section, where an element without an id is told by its path. */
const STAGE_PATH = /section(?::nth-of-type\(\d+\))? > div(?::nth-of-type\(1\))? > /;

/** Chrome's words for a value it cannot draw. It says nothing of where, and cuts a long value. */
const BAD_VALUE = /<(\w+)> attribute ([\w-]+): [\s\S]*"(…?)([^"]*?)…?"/;

/** Whether this markup, or these tweens, hold the value that Chrome names. */
function holds(message: string, html: string, js = ''): boolean {
  const [, tag, attribute = '', cut, value = ''] = BAD_VALUE.exec(message) ?? [];
  if (tag === undefined) return false;
  const bare = (text: string) => text.replace(/["'\s]/g, '');
  return (
    bare(js).includes(cut ? bare(value) : `${attribute}:${bare(value)}`) ||
    readMarkup(html).tags.some(
      ({ name, attributes }) =>
        name === tag &&
        attributes.some(
          ([key, given]) => key === attribute && (cut ? given.includes(value) : given === value),
        ),
    )
  );
}

/** Checks the page in `dir` and sorts what is found to the scenes, the stage or the page. */
export async function checkPage(options: {
  dir: string;
  plan: Plan;
  stage: Stage;
  scenes: Map<string, SceneCode>;
  cli?: string | undefined;
}): Promise<Finding[]> {
  const { dir, plan, stage, scenes, cli } = options;
  const found = await reports(dir, plan, cli);
  const shared = new Set(
    plan.scenes.flatMap(({ id }) =>
      [...stageIn(id, plan, stage).matchAll(/\bid\s*=\s*["']?([\w-]+)/g)].map(([, one]) => one),
    ),
  );

  const placesOf = (raw: Raw, seen: boolean): string[] => {
    const { selector, containerSelector, message, time, firstSeen, lastSeen } = raw;
    // A thing's box is where the plan put it: no writer can move that.
    if (/^div\.thing\b/.test(selector)) return ['page'];
    if (seen && STAGE_PATH.test(selector)) return [STAGE];
    for (const text of [selector, containerSelector, message]) {
      const id = /[#.](s\d+(?:-[\w-]+)?)/.exec(text)?.[1];
      const scene = plan.scenes.find((one) => id === one.id || id?.startsWith(`${one.id}-`));
      // The stage is drawings only. What the code does to them is the scene's.
      if (scene) return [seen && shared.has(id) ? STAGE : scene.id];
    }
    const moments = [firstSeen ?? time, lastSeen ?? time].filter((at) => at > 0);
    if (moments.length > 0) {
      return moments.flatMap(
        (at) => plan.scenes.findLast(({ start }) => start <= at + 0.001)?.id ?? [],
      );
    }
    const drawings = [stage.backdrop, ...stage.things.map(({ svg }) => svg)];
    const places = [
      ...(drawings.some((svg) => holds(message, svg)) ? [STAGE] : []),
      ...[...scenes.values()].flatMap(({ id, html, css, js }) =>
        // A rule may name what is not the scene's own: it reaches no further than the scene.
        holds(message, html, js) || (selector && css.includes(selector)) ? [id] : [],
      ),
    ];
    return places.length > 0 ? places : ['page'];
  };

  // The same thing found at several moments, or in every scene that shows the stage, is one finding.
  const all = new Map<
    string,
    { raw: Raw; finding: Omit<Finding, 'text' | 'key'>; times: number[] }
  >();
  for (const name of PARTS) {
    for (const raw of found.flatMap((one) => one[name].findings)) {
      const { severity } = raw;
      if (severity === 'info') continue;
      const seen = name === 'layout' || name === 'contrast';
      for (const where of new Set(placesOf(raw, seen))) {
        const own = raw.selector.replace(/^div > section\S* > /, '');
        const selector = where === STAGE ? own.replace(/([#.])s\d+-/g, '$1') : own;
        // A tween that passes through bad values makes one message for each of them.
        const said = raw.time > 0 ? raw.message.replace(/"[^"]*"/g, '') : raw.message;
        const key = [where, raw.code, selector, raw.text || said].join('|');
        const entry = all.get(key) ?? {
          raw: { ...raw, selector },
          finding: { where, severity, sent: false, blocks: false },
          times: [],
        };
        if (severity === 'error') entry.finding.severity = 'error';
        entry.finding.sent = entry.finding.severity === 'error' || SENT_WARNINGS.has(raw.code);
        entry.finding.blocks = name === 'lint' && entry.finding.severity === 'error';
        entry.times.push(raw.firstSeen ?? raw.time, raw.lastSeen ?? raw.time);
        all.set(key, entry);
      }
    }
  }
  return [...all].map(([key, { raw, finding, times }]) => ({
    ...finding,
    key,
    text: sentence(raw, finding, Math.min(...times), Math.max(...times)),
  }));
}

function sentence(
  { code, selector, containerSelector, text, message, fixHint, fg, bg }: Raw,
  { where, severity }: Pick<Finding, 'where' | 'severity'>,
  first: number,
  last: number,
): string {
  const root = /^(#root|\[data-composition-id.*\])$/;
  const when = last > first ? ` at ${show(first)} to ${show(last)} s` : ` at ${show(last)} s`;
  return [
    `${where}: ${severity} ${code}`,
    selector && !root.test(selector) && ` on ${selector}`,
    containerSelector && !root.test(containerSelector) && ` with ${containerSelector}`,
    text && ` "${text}"`,
    last > 0 && when,
    `: ${message}`,
    fg && bg && ` It is ${fg} on ${bg}.`,
    fixHint && ` ${fixHint}`,
  ]
    .filter(Boolean)
    .join('');
}
