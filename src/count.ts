// A number of a story: written by the page and not drawn by a model, and it counts, after
// HyperFrames' `count-up` and its text on numbers (`data.md`).
import type { Subject } from './draw.ts';
import { FPS, show } from './frame.ts';
import { easeOf } from './follow.ts';
import { plain, type Drawing, type Look } from './page.ts';
import { wideOf } from './room.ts';
import type { Script } from './script.ts';

export const isNumber = (thing: Script['things'][number]) =>
  thing.kind === 'object' && thing.figure === 'number';

/** A minus is one where nothing is before it: "10-20" is 10 and 20. The 2 of "CO2" is no number. */
const FIGURES = /(?:(?<![\w%])[-−–])?(?<![A-Za-z][\d.,]*)\d+(?:,\d{3})*(?:\.\d+)?/g;
const MINUS = /^[-−–]/;
const valueOf = (figures: string) => Number(figures.replaceAll(',', '').replace(MINUS, '-'));
/** Right behind the figures: "5%" is another number than 5, and "1.5 million" than 1.5. */
const UNIT = /^(?:[kMB]\b|[\s-]*(?:%|(?:per ?cent|thousand|million|billion|trillion)\b))/;
const TIMES = { k: 1e3, thousand: 1e3, M: 1e6, million: 1e6, B: 1e9, billion: 1e9, trillion: 1e12 };

/** All numbers in a text, with their sign and what they are of. */
const amountsIn = (text: string) =>
  Array.from(text.matchAll(FIGURES), ({ 0: figures, index }) => {
    const unit = UNIT.exec(text.slice(index + figures.length))?.[0] ?? '';
    const [, times = 1] = Object.entries(TIMES).find(([one]) => unit.endsWith(one)) ?? [];
    return { value: valueOf(figures) * times, isPart: /%|cent/.test(unit) };
  });
export const hasNumber = (text: string) => amountsIn(text).length > 0;
/** Whether a fact says every number in a text; where a count may begin, 0 needs none. */
export function isSaid(text: string, facts: string[], mayBegin: boolean): boolean {
  const said = amountsIn(facts.join('\n'));
  return amountsIn(text).every(
    ({ value, isPart }) =>
      (mayBegin && value === 0) ||
      said.some(
        (one) => one.isPart === isPart && Math.abs(one.value - value) <= 1e-9 * Math.abs(value),
      ),
  );
}

/** The one number in what is shown, and what stands around it; nothing if there is none or several. */
function readIn(shown: string) {
  const [found, ...others] = shown.match(FIGURES) ?? [];
  if (found === undefined || others.length > 0) return undefined;
  const [before = '', after = ''] = shown.split(found);
  return { found, value: valueOf(found), before, after };
}

/**
 * What it shows in each frame of a count: rounded, and with commas, as the last one is. From "900 m"
 * nothing counts to "8.8 km", nor to "1 in 5": that is there at once.
 */
export function countedIn(from: string, to: string, seconds: number, ease: string): string[] {
  const [old, now] = [readIn(from), readIn(to)];
  if (!old || !now) return [to];
  if (old.value !== 0 && (old.before !== now.before || old.after !== now.after)) return [to];
  const digits = now.found.split('.')[1]?.length ?? 0;
  const minus = (MINUS.exec(now.found) ?? MINUS.exec(old.found))?.[0] ?? '-';
  const eased = easeOf(ease);
  const frames = Math.max(1, Math.round(seconds * FPS));
  return Array.from({ length: frames + 1 }, (_, i) => {
    if (i === frames) return to;
    const value = old.value + (now.value - old.value) * eased(i / frames);
    const said = value.toLocaleString('en-US', {
      ...{ minimumFractionDigits: digits, maximumFractionDigits: digits },
      // Half way it may be a zero, which has no minus.
      signDisplay: 'negative',
      // A year has no comma.
      useGrouping: /,/.test(now.found + old.found),
    });
    return now.before + said.replace('-', minus) + now.after;
  });
}

/** GSAP makes a number of a text that looks like one, and "5.0" would end as 5. */
const asText = (shown: string) => `${shown}\u200b`;

/** Large letters, as wide as its box allows, with a rim of paper so that it is read on any ground. */
export function drawnNumber({ id, look: says, size, moods = {} }: Subject, look: Look): Drawing {
  const { family, headline, label } = look.type;
  const { size: large, below, gap, rim } = look.number;
  const [wide, high] = size;
  const room = wide - 2 * rim * high;
  const { seconds, ease } = look.motion.count;
  const all = Object.values(moods);
  // Half way it may be wider than at both ends.
  const seen = all.flatMap((from) => all.flatMap((to) => countedIn(from, to, seconds, ease)));
  const fits = (most: number, texts: string[]) =>
    Math.min(most * high, room / Math.max(...texts.map((one) => wideOf(one, 1))));
  const [number, words] = [fits(large, seen), fits(below, [says])];
  // Figures and capitals are 0.7 of their size high.
  const top = (high - 0.7 * (number + words) - gap * high) / 2;
  // The lines of large letters are higher than the letters, and near ones lie over who is beside them.
  const line = (text: string, letters: number, y: number, weight: number, own = '') =>
    `<text${own} data-layout-allow-overlap x="${show(wide / 2)}" y="${show(y)}" text-anchor="middle" font-family="${family}" font-size="${show(letters)}" font-weight="${String(weight)}" style="font-variant-numeric: tabular-nums; paint-order: stroke" fill="var(--ink)" stroke="var(--paper)" stroke-width="${show(2 * rim * high)}" stroke-linejoin="round">${plain(text)}</text>`;
  const each = Object.entries(moods).map(([mood, shown], i) => {
    const own = line(
      asText(shown),
      number,
      top + 0.7 * number,
      headline.weight,
      ` id="${id}-${mood}"`,
    );
    return `<g data-mood="${mood}"${i > 0 ? ' opacity="0"' : ''}>${own}</g>`;
  });
  const under = line(says, words, top + 0.7 * (number + words) + gap * high, label.weight);
  return {
    id,
    svg: `${under}${each.join('')}`,
    view: [0, 0, wide, high],
    joints: {},
    moods: Object.fromEntries(Object.keys(moods).map((mood) => [mood, { lacks: [], turns: {} }])),
  };
}

/** From `at` on, a second of the reel, it shows these, one in each frame. */
export function countCalls(own: string, mood: string, shown: string[], at: number): string {
  const seen = (which: string, opacity: number) =>
    `tl.set("#${own} [data-mood${which}]", { opacity: ${String(opacity)} }, ${show(at)});`;
  return [
    ...[seen('', 0), seen(`~='${mood}'`, 1)],
    `${JSON.stringify(shown.map(asText))}.forEach((textContent, i) => tl.set("#${own}-${mood}", { textContent }, ${show(at)} + i / ${String(FPS)}));`,
  ].join('\n');
}
