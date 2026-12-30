import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (name: string) =>
  readFileSync(path.join(import.meta.dirname, '../guide', `${name}.md`), 'utf8');

/**
 * What a step's model is told: a file of guide/ with its {{names}} filled in. A line {{> name}} is
 * another file of guide/, for rules that more than one step is told.
 */
export function guide(name: string, values: Record<string, string | number>): string {
  const words = read(name).replace(/\{\{> ([\w-]+)\}\}\n/g, (_, part: string) => read(part));
  return words.replace(/\{\{(\w+)\}\}/g, (_, wanted: string) => {
    const value = values[wanted];
    if (value === undefined) throw new Error(`guide/${name}.md asks for an unknown {{${wanted}}}`);
    return String(value);
  });
}
