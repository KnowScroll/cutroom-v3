import { readFileSync } from 'node:fs';
import path from 'node:path';
import { auditPage, type Audit, type Raw } from './audit.ts';
import { DEFAULTS, type CheckSettings } from './config.ts';
import { lintFindings } from './lint.ts';
import { asksOf } from './movement.ts';
import { show } from './frame.ts';
import type { Look, SceneCode, Stage } from './page.ts';
import { readMarkup } from './refusals.ts';
import type { Script, ScriptScene } from './script.ts';
import { endOf } from './states.ts';
import { overAt } from './ways.ts';

/** Where a finding in what the scenes share belongs; no scene has that id. */
export const STAGE = 'stage';

export interface Finding {
  /** A scene's id, "stage", or "page" when it is about neither. */
  where: string;
  severity: 'error' | 'warning';
  /** Goes back to the writer; any other is only logged. */
  sent: boolean;
  /** With one of these the page is never opened, so nothing else is found in it. */
  blocks: boolean;
  /** The same for the same thing found in another version of the page. */
  key: string;
  text: string;
  /** The frame there, cut out, a JPEG in base64. */
  crop?: string | undefined;
}

/**
 * Every error goes back to its writer. Of the warnings, only these do: a viewer sees them and a
 * writer can act on them. An unreadable text is among them because it is an error only when two of
 * the at most five moments that are measured fall on it. The other warnings are advice on how code
 * is written.
 */
const SENT_WARNINGS = new Set([
  'canvas_overflow',
  'container_overflow',
  'contrast_aa_failure',
  'escaped_container',
  'line_loose',
  'panel_out_of_canvas',
  'step_unseen',
]);

const isSent = ({ severity, code }: Raw) =>
  severity === 'error' || (severity === 'warning' && SENT_WARNINGS.has(code));

const HIDDEN = 'It has to be seen: take away what lies over it, or show what is hidden.';

/** Moments in a scene, at these shares of its time and just before its end. */
export function momentsOf({ start, duration }: ScriptScene, shares: number[]): string[] {
  return [...shares.map((share) => share * duration), duration - 0.1].map((at) => show(start + at));
}

/**
 * Three moments in every scene, once its things have landed. HyperFrames' own nine are spread over
 * the whole reel: a short scene gets one or none, and what it sees only once it does not report.
 */
const MOMENTS = [0.5, 0.75];

/** Contrast is measured at five moments of a group: one in each of five scenes, not of six. */
const SCENES_A_GROUP = 5;

function momentsIn({ scenes }: Script): number[][] {
  const groups = Math.ceil(scenes.length / SCENES_A_GROUP);
  const size = Math.ceil(scenes.length / groups);
  return Array.from({ length: groups }, (_, i) =>
    scenes
      .slice(i * size, (i + 1) * size)
      .flatMap((scene) => momentsOf(scene, MOMENTS).map(Number)),
  );
}

/** What is wrong with the page in `dir`. As HyperFrames does, it opens no page whose code is wrong. */
async function auditOf(
  dir: string,
  script: Script,
  look: Look,
  checks: CheckSettings,
  isPictured: (one: Raw) => boolean,
  chrome?: string,
): Promise<{ lint: Raw[] } & Audit> {
  const lint = lintFindings(readFileSync(path.join(dir, 'index.html'), 'utf8'));
  if (lint.some(({ severity }) => severity === 'error')) {
    return { lint, runtime: [], layout: [], contrast: [] };
  }
  // A change of picture is no movement of the scene that it leads to.
  const scenes = script.scenes.map((scene) => {
    const over = overAt(scene, look);
    return { id: scene.id, start: scene.start + over, duration: scene.duration - over };
  });
  const [groups, asks] = [momentsIn(script), asksOf(script)];
  return { lint, ...(await auditPage({ dir, scenes, groups, asks, checks, isPictured, chrome })) };
}

/**
 * What the script has happen in a stretch in which nobody sees anything change. Only that can be
 * mended by a writer; where the script itself stands still, its own check has said so.
 */
const unseenIn = ({ scenes }: Script, { time, lastSeen = time }: Raw): string[] =>
  scenes.flatMap(({ start, steps }) =>
    steps
      .filter((one) => {
        const middle = start + (one.at + endOf(one)) / 2;
        return one.seconds > 0 && middle >= time && middle <= lastSeen;
      })
      .map((one) => `${show(start + one.at)} s: ${one.reads}`),
  );

/** The stage in a section, where an element without an id is told by its path. */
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
  script: Script;
  look: Look;
  stage: Stage;
  /** What each scene shows of it, by its id. */
  stages: Map<string, string>;
  scenes: Map<string, SceneCode>;
  checks?: CheckSettings | undefined;
  /** The model that mends a scene reads pictures, so each finding that goes back gets one. */
  readsPictures?: boolean | undefined;
  /** For tests only: a script that stands in for Chrome. */
  chrome?: string | undefined;
}): Promise<Finding[]> {
  const { dir, script, look, stage, stages, scenes, checks = DEFAULTS.checks, chrome } = options;
  const isPictured = (one: Raw) => options.readsPictures === true && isSent(one);
  const found = await auditOf(dir, script, look, checks, isPictured, chrome);
  const shared = new Set(
    [...stages.values()].flatMap((svg) =>
      [...svg.matchAll(/\bid\s*=\s*["']?([\w-]+)/g)].map(([, one]) => one),
    ),
  );

  const placesOf = (raw: Raw, seen: boolean): string[] => {
    const { selector, containerSelector, message, time, firstSeen, lastSeen } = raw;
    if (raw.scene !== undefined) return [raw.scene];
    if (seen && STAGE_PATH.test(selector)) return [STAGE];
    for (const text of [selector, containerSelector, message]) {
      const id = /[#.](s\d+(?:-[\w-]+)?)/.exec(text)?.[1];
      const scene = script.scenes.find((one) => id === one.id || id?.startsWith(`${one.id}-`));
      // The stage is drawings only. What the code does to them is the scene's.
      if (scene) return [seen && shared.has(id) ? STAGE : scene.id];
    }
    const moments = [firstSeen ?? time, lastSeen ?? time].filter((at) => at > 0);
    if (moments.length > 0) {
      return moments.flatMap(
        (at) => script.scenes.findLast(({ start }) => start <= at + 0.001)?.id ?? [],
      );
    }
    const drawings = [
      stage.backdrop,
      ...[...(stage.places ?? []), ...stage.things].map(({ svg }) => svg),
    ];
    const places = [
      ...(drawings.some((svg) => holds(message, svg)) ? [STAGE] : []),
      ...[...scenes.values()].flatMap(({ id, html, js }) => (holds(message, html, js) ? [id] : [])),
    ];
    return places.length > 0 ? places : ['page'];
  };

  // The same thing found at several moments, or in every scene that shows the stage, is one finding.
  const all = new Map<
    string,
    { raw: Raw; finding: Omit<Finding, 'text' | 'key' | 'crop'>; times: number[] }
  >();
  for (const name of ['lint', 'runtime', 'layout', 'contrast'] as const) {
    for (const one of found[name]) {
      const { severity } = one;
      if (severity === 'info') continue;
      const unseen = one.code === 'dead_stretch' ? unseenIn(script, one) : [];
      const raw =
        unseen.length === 0
          ? one
          : { ...one, fixHint: `The script has this then: ${unseen.join('; ')}. ${HIDDEN}` };
      const seen = name === 'layout' || name === 'contrast';
      for (const where of new Set(placesOf(raw, seen))) {
        const own = raw.selector.replace(/^div > section\S* > /, '');
        const selector = where === STAGE ? own.replace(/([#.])s\d+-/g, '$1') : own;
        // A tween that passes through bad values makes one message for each of them.
        const said = raw.time > 0 ? raw.message.replace(/"[^"]*"/g, '') : raw.message;
        // Of two standstills in a scene each is a finding; one with steps is the same in any version.
        const which = raw.code === 'dead_stretch' ? unseen.join() || show(raw.time) : '';
        const key = [where, raw.code, selector, raw.text || said, which].join('|');
        const entry = all.get(key) ?? {
          raw: { ...raw, selector },
          finding: { where, severity, sent: false, blocks: false },
          times: [],
        };
        if (severity === 'error') entry.finding.severity = 'error';
        entry.finding.sent ||= isSent(raw) || unseen.length > 0;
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
    crop: raw.crop,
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
