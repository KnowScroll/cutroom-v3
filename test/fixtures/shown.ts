import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fenced } from '../../src/ask.ts';

/** What the writers are shown as right: it has to hold when the room or a limit changes. */
export const shown = (name: string): unknown => {
  const file = path.join(import.meta.dirname, '../../guide', `${name}.md`);
  return JSON.parse(fenced(readFileSync(file, 'utf8'), 'json') ?? '');
};

export type Changes = Record<string, unknown>;
/** Something with other values at some of its places, such as "scenes.0.text". */
export function changed(one: unknown, changes: Changes): unknown {
  const put = (at: unknown, [key, ...rest]: string[], value: unknown): unknown => {
    if (key === undefined) return value;
    const old = (at ?? {}) as Changes;
    const next = put(old[key], rest, value);
    if (!Array.isArray(at)) return { ...old, [key]: next };
    return Object.values({ ...old, [key]: next });
  };
  return Object.entries(changes).reduce((now, [at, value]) => put(now, at.split('.'), value), one);
}
