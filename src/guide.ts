import { readFileSync } from 'node:fs';
import path from 'node:path';

/** What a step's model is told: a file of guide/ with its {{names}} filled in. */
export function guide(name: string, values: Record<string, string | number>): string {
  const words = readFileSync(path.join(import.meta.dirname, '../guide', `${name}.md`), 'utf8');
  return words.replace(/\{\{(\w+)\}\}/g, (_, wanted: string) => {
    const value = values[wanted];
    if (value === undefined) throw new Error(`guide/${name}.md asks for an unknown {{${wanted}}}`);
    return String(value);
  });
}
