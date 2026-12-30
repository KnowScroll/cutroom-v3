import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { askJson } from './ask.ts';
import type { PieceSettings } from './config.ts';
import type { Run } from './job.ts';
import type { Model } from './model.ts';
import type { Script } from './script.ts';
import { searchByWords, tokenize } from './search.ts';

/** HyperFrames' pieces as this repo keeps them: THIRD_PARTY.md says which and from where. */
const LIBRARY = path.resolve(import.meta.dirname, '../blocks');

/**
 * Every piece of the catalogue, for the words the search weighs. Only one marked `offered` has its
 * page here (design §6).
 */
const index = z.object({
  pieces: z.array(
    z.object({
      name: z.string().regex(/^[a-z0-9-]+$/),
      type: z.enum(['block', 'component']),
      title: z.string(),
      description: z.string(),
      tags: z.array(z.string()),
      offered: z.boolean().optional(),
    }),
  ),
});
type Row = z.infer<typeof index>['pieces'][number];

export interface Piece {
  name: string;
  type: Row['type'];
  /** Its HTML as `hyperframes add` wrote it: markup, styles and script. */
  source: string;
}

/** For each scene, the best matches: a guess. Each is a line that the model reads. */
const OFFER = 5;

/** Whether a scene may be offered a piece (design D18). */
function isOffered({ name, tags, offered }: Row, { notOffered, offeredAnyway }: PieceSettings) {
  const isIn = (list: string[]) => list.some((one) => one === name || tags.includes(one));
  return offered === true && (isIn(offeredAnyway) || !Object.values(notOffered).some(isIn));
}

const CHOOSE = `You pick ready-made motion pieces for the scenes of a vertical reel. For each scene you see what a viewer reads from its movements, and a few pieces that a word search found.

- Pick a piece only when its movement is the movement the scene needs. Its words, colours, size and shape will be changed, so they do not matter.
- A word search often finds nothing that fits. Then answer none: the scene is made without a piece. A wrong piece is worse than none.
- Use a piece in one scene only.

Answer with one json block and nothing else, with every scene listed: the exact name of one of that scene's own pieces, or none.

\`\`\`json
{ "s1": "piece-name", "s2": "none" }
\`\`\``;

/**
 * Finds catalogue pieces for each scene, has the model pick one or none, and writes the picks
 * under pieces/ in the run folder. Returns the picked piece by scene id; a scene without one is
 * not in the map.
 */
export async function choosePieces(options: {
  model: Model;
  run: Run;
  script: Script;
  settings: PieceSettings;
  /** For tests only: another folder of pieces. */
  library?: string;
}): Promise<Map<string, Piece>> {
  const { model, run, script, settings, library = LIBRARY } = options;
  const { pieces } = index.parse(
    JSON.parse(readFileSync(path.join(library, 'index.json'), 'utf8')),
  );
  const offers = script.scenes.map((scene) => {
    const reads = scene.steps.map((step) => step.reads).join('; ');
    if (tokenize(reads).length === 0) {
      const why = `${scene.id}: no English word to search for in "${reads}", so no piece is offered`;
      run.addCheck({ step: 'search the catalogue', seconds: 0, ok: false, findings: [why] });
    }
    // All of them are ranked: the words of one that is not offered still say how rare a word is.
    const found = searchByWords(reads, pieces).filter((row) => isOffered(row, settings));
    return { scene, reads, rows: found.slice(0, OFFER) };
  });

  const asked = offers.filter(({ rows }) => rows.length > 0);
  const picks =
    asked.length === 0
      ? {}
      : await askJson({
          model,
          request: {
            step: 'choose',
            system: CHOOSE,
            messages: [
              {
                role: 'user',
                content: asked
                  .map(({ scene, reads, rows }) =>
                    [
                      `${scene.id}\nmoves: ${reads}\npieces:`,
                      ...rows.map((row) => `- ${row.name}: ${row.description}`),
                    ].join('\n'),
                  )
                  .join('\n\n'),
              },
            ],
          },
          schema: z.record(z.string(), z.string()),
          check: (answer) =>
            asked.flatMap(({ scene, rows }) => {
              const pick = answer[scene.id];
              const names = [...rows.map((row) => row.name), 'none'];
              if (pick === undefined) return [`${scene.id} has no answer`];
              if (names.includes(pick)) return [];
              return [`${scene.id}: "${pick}" is not one of its pieces: ${names.join(', ')}`];
            }),
          onCheck: run.addCheck,
        });

  const picked = offers.map(({ scene, rows }) => ({
    id: scene.id,
    row: rows.find((row) => row.name === picks[scene.id]),
    offered: rows.map((row) => row.name),
  }));
  const saved = picked.map(({ id, row, offered }) => [id, { picked: row?.name ?? null, offered }]);
  writeFileSync(
    path.join(run.dir, 'pieces.json'),
    `${JSON.stringify(Object.fromEntries(saved), null, 2)}\n`,
  );

  mkdirSync(path.join(run.dir, 'pieces'));
  const install = (row: Row): Piece => {
    const page = readFileSync(
      path.join(library, `${row.type}s`, row.name, `${row.name}.html`),
      'utf8',
    );
    // `hyperframes add` puts this line over the page of a block.
    const mark = row.type === 'block' ? `<!-- hyperframes-registry-item: ${row.name} -->\n` : '';
    const source = `${mark}${page}`;
    writeFileSync(path.join(run.dir, 'pieces', `${row.name}.html`), source);
    return { name: row.name, type: row.type, source };
  };
  const written = new Map<string, Piece>();
  return new Map(
    picked.flatMap(({ id, row }): [string, Piece][] => {
      if (!row) return [];
      const piece = written.get(row.name) ?? install(row);
      written.set(row.name, piece);
      return [[id, piece]];
    }),
  );
}
