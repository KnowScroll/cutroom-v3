// Of the versions of a part of a story the better one is taken: by code where that is clear, else by
// who reads them as a viewer would see them.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { whoIn, type Act } from './acts.ts';
import { askJson, gaveUp } from './ask.ts';
import { guide } from './guide.ts';
import type { Asked } from './script.ts';
import type { Plan } from './tale.ts';

/**
 * By so much less weight a version is better without anybody reading both: a finding that breaks a
 * scene, or 3 s that its steps run over. In the first real story the steps that took 2.4 s more than
 * the others were the ones that showed the cause.
 */
export const CLEAR = 3;

export interface Version {
  letter: string;
  /** So that the log says more than its letter. */
  name?: string;
  /** How a viewer sees it, and what code finds in it. */
  shown: string;
  found: string[];
  weight: number;
}
/** The better one comes first: by its weight, and where that is the same by what is found. */
export const lighter = (a: Version, b: Version) =>
  a.weight - b.weight || a.found.length - b.found.length;

/** What there are versions of, and what is settled of it. Without a version code writes it. */
export interface Part {
  id: string;
  about: string;
  versions: Version[];
  /** It is read beside others, and is no reason for a call. */
  isAside?: boolean;
}
export interface Taken {
  letter: string;
  why: string;
  /** What has to be tightened in it. */
  change: string[];
}

/** Who and what is seen, by its look alone: what it stands for nobody sees. */
export const looksOf = ({ cast, places }: Pick<Plan, 'cast' | 'places'>): string =>
  [
    ...cast.map(({ id, look, moods, times }) => {
      const all = Object.entries(moods ?? {}).map(([mood, is]) => `; ${mood}: ${is}`);
      return `${id}${times ? ` (${String(times)} of them)` : ''}: ${look}${all.join('')}`;
    }),
    ...places.map(({ id, look }) => `${id}, a place: ${look}`),
  ].join('\n');

export const inTurn = (all: string[]): string =>
  all.map((one, i) => `${String(i + 1)}. ${one}`).join('\n');

/** The steps as they are seen, without what a viewer is to understand from each. */
export function shownBy(steps: Act[]): string {
  const said = (step: Act): string => {
    const who = whoIn(step).join(' and ');
    const mood = 'mood' in step && step.mood ? `, ${step.mood}` : '';
    switch (step.do) {
      case 'come':
        return `${who} comes${step.from ? ` from ${step.from}` : ''} to ${step.at}${mood}`;
      case 'go':
        return `${who} goes to ${step.at}${mood}`;
      case 'leave':
        return `${who} leaves${step.to ? ` to ${step.to}` : ''}`;
      case 'become':
        return `${who} becomes ${step.mood}`;
      case 'act':
        return `${who}: ${step.how}`;
      case 'push':
        return `the camera goes near to ${step.to}`;
      case 'pull':
        return 'the camera shows the whole again';
      case 'shake':
        return 'the picture shakes';
      case 'light':
        return `the light of the place turns to "${step.to}"`;
    }
  };
  return inTurn(steps.map((step) => `${step.when === 'with' ? 'With that, ' : ''}${said(step)}`));
}

const picks = z.array(
  z.object({
    ...{ id: z.string(), seen: z.string(), take: z.string(), why: z.string() },
    change: z.array(z.string()).default([]),
  }),
);

/**
 * Which version of each part is taken, and a line for each that says why. Where code sees no clear
 * difference one call reads all those parts; without an answer the lightest is taken, of two alike
 * the first.
 */
export async function takenOf(
  { model, run, brief }: Pick<Asked, 'model' | 'run' | 'brief'>,
  { step, before, parts }: { step: `pick ${string}`; before: string[]; parts: Part[] },
): Promise<{ taken: Map<string, Taken>; lines: string[] }> {
  const all = parts.map((part) => {
    const [best, next] = part.versions.toSorted(lighter);
    const near = part.versions.filter((one) => one.weight - (best?.weight ?? 0) < CLEAR);
    return { ...part, best, next, near };
  });
  const isRead = all.some(({ near, isAside }) => near.length > 1 && !isAside);
  const open = isRead ? all.filter(({ near }) => near.length > 1) : [];
  let picked: z.infer<typeof picks> = [];
  if (open.length > 0) {
    const told = all.map((part) => {
      const { id, about, best, near } = part;
      const each = near.map(({ letter, shown, found }) => {
        const measured = found.length > 0 ? `\nCode found in ${letter}: ${found.join(' ')}` : '';
        return `Version ${letter}:\n${shown}${measured}`;
      });
      const settled = best ? [`Settled:\n${best.shown}`] : [];
      return [`## ${id}`, about, ...(open.includes(part) ? each : settled)].filter(Boolean);
    });
    const content = [`Brief: ${brief}`, ...before, ...told.map((one) => one.join('\n'))];
    try {
      picked = await askJson({
        ...{ model, schema: picks, onCheck: run.addCheck },
        request: {
          ...{ step, system: guide(step === 'pick idea' ? 'pick-idea' : 'pick-story', {}) },
          messages: [{ role: 'user', content: content.join('\n\n') }],
        },
        check: (answer) =>
          open.flatMap(({ id, near }) => {
            const own = answer.filter((one) => one.id === id);
            if (own.length !== 1) return [`"${id}" has to be in the list once`];
            const letters = near.map(({ letter }) => letter);
            const isOne = letters.includes(own[0]?.take ?? '');
            return isOne ? [] : [`${id}: "take" is one of ${letters.join(', ')}`];
          }),
      });
    } catch (e) {
      if (!gaveUp(e)) throw e;
      run.addNote(`nobody chose between the versions, so code did: ${e.message}`);
    }
  }

  const called = ({ letter, name }: Version) =>
    name ? `"${name}" (${letter})` : `version ${letter}`;
  const chosen = all.flatMap(({ id, versions, best, next }) => {
    if (!best) return [];
    const pick = picked.find((one) => one.id === id);
    let why = 'no other could be used';
    if (next) {
      why =
        lighter(best, next) < 0
          ? `code finds less in it than in ${called(next)}: ${next.found.join(' ') || 'it is a little longer.'}`
          : `code finds as much in ${called(next)}, and this one was first`;
    }
    const { take: letter = best.letter, change = [] } = pick ?? {};
    return [{ id, letter, why: pick?.why ?? why, seen: pick?.seen, change, versions }];
  });
  const lines = chosen.flatMap(({ id, letter, why, seen, versions }) => {
    const sight = seen ? ` What one sees: ${seen}` : '';
    const own = versions.find((one) => one.letter === letter);
    return letter && own ? [`Of ${id} ${called(own)} is taken: ${why}${sight}`] : [];
  });
  for (const line of lines) run.addNote(line);
  if (lines.length > 0) {
    const file = path.join(run.dir, `${step.replace(' ', '-')}.json`);
    writeFileSync(file, `${JSON.stringify(chosen, null, 2)}\n`);
  }
  return { taken: new Map(chosen.map((one) => [one.id, one])), lines };
}
