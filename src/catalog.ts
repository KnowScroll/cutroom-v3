import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { askJson } from './ask.ts';
import type { PieceSettings } from './config.ts';
import type { Run } from './job.ts';
import type { Model } from './model.ts';
import type { EffectOn } from './page.ts';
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
  /** Of a text effect only: what it moves. */
  on?: EffectOn;
}

/** For each scene, the best matches: a guess. Each is a line that the model reads. */
const OFFER = 5;

/** Whether a scene may be offered a piece (design D18). */
function isOffered({ name, tags, offered }: Row, { notOffered, offeredAnyway }: PieceSettings) {
  const isIn = (list: string[]) => list.some((one) => one === name || tags.includes(one));
  return offered === true && (isIn(offeredAnyway) || !Object.values(notOffered).some(isIn));
}

/** A piece with one of these tags shows nothing: it is an effect on text (the owner, 2027-01-02). */
const ON_TEXT = ['typography', 'text', 'text-effects', 'text-effect', 'title-card'];
const isOnText = ({ tags }: Row) => tags.some((tag) => ON_TEXT.includes(tag));

/**
 * The text effects that plain calls on the words of a scene can make, and what each moves. The others
 * draw on a canvas or through a mask, change letters, their type or the words, have a second text or a
 * copy of it, end without the words, or have to measure where a word or a line lies.
 */
const EFFECTS = new Map<string, EffectOn>([
  ['blur-in', 'words'],
  ['focus-blur-resolve', 'words'],
  ['headline-slam', 'words'],
  ['per-word-crossfade', 'words'],
  ['per-word-rise', 'words'],
  ['shared-axis-y', 'words'],
  ['shared-axis-z', 'words'],
  ['soft-blur-in', 'words'],
  ['staggered-fade-up', 'words'],
  ['bottom-up-letters', 'letters'],
  ['top-down-letters', 'letters'],
  ['typewriter', 'letters'],
  ['inline-highlight', 'markers'],
  ['marker-highlight', 'markers'],
]);

const CHOOSE = `You pick ready-made motion pieces for the scenes of a vertical reel. For each scene you see its words, what a viewer reads from its movements, and a few pieces that a word search found.

- Pick a piece only when its movement is the movement the scene needs. Its words, colours, size and shape will be changed, so they do not matter.
- A word search often finds nothing that fits. Then answer none: the scene is made without a piece. A wrong piece is worse than none.
- Use a piece in one scene only.

Besides, one scene of the whole reel may have a text effect on its words, whether it has a piece or not.

- None is the normal answer: the page brings all words in by itself, and an effect takes the eye off the picture.
- Take one only where one short line of 3 to 7 words, or one key word in it, deserves it, such as the opening or the answer at the end.

Answer with one json block and nothing else. "scenes" lists every scene with the exact name of one of its own pieces, or none. "text" is "none", or the one scene and its text effect: { "scene": "s2", "effect": "effect-name" }.

\`\`\`json
{ "scenes": { "s1": "piece-name", "s2": "none" }, "text": "none" }
\`\`\``;

const chosen = z.object({
  scenes: z.record(z.string(), z.string()),
  text: z
    .union([z.literal('none'), z.strictObject({ scene: z.string(), effect: z.string() })])
    .default('none'),
});

/**
 * Finds catalogue pieces for each scene, has the model pick one or none, and for the whole reel one
 * text effect or none, and writes the picks under pieces/ in the run folder. Returns by scene id what
 * it starts from, its text effect last; a scene without any is not in the map.
 */
export async function choosePieces(options: {
  model: Model;
  run: Run;
  script: Script;
  settings: PieceSettings;
  /** For tests only: another folder of pieces. */
  library?: string;
}): Promise<Map<string, Piece[]>> {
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
    const found = searchByWords(reads, pieces).filter(
      (row) => isOffered(row, settings) && !isOnText(row),
    );
    return { scene, reads, rows: found.slice(0, OFFER) };
  });
  const listed = (rows: Row[]) => rows.map((row) => `- ${row.name}: ${row.description}`);

  const effects = pieces.filter((row) => isOffered(row, settings) && EFFECTS.has(row.name));
  const isMarker = ({ name }: Row) => EFFECTS.get(name) === 'markers';
  const opening = script.scenes[0]?.id;
  const textFindings = ({ text }: z.infer<typeof chosen>): string[] => {
    if (text === 'none') return [];
    const { scene, effect } = text;
    if (!script.scenes.some(({ id }) => id === scene))
      return [`text: there is no scene "${scene}"`];
    const fit = scene === opening ? effects.filter(isMarker) : effects;
    const names = fit.map(({ name }) => name);
    if (names.includes(effect)) return [];
    return [`text: "${effect}" is not one of the text effects for ${scene}: ${names.join(', ')}`];
  };

  const picks: z.infer<typeof chosen> = offers.every(({ rows }) => rows.length === 0)
    ? { scenes: {}, text: 'none' }
    : await askJson({
        model,
        request: {
          step: 'choose',
          system: CHOOSE,
          messages: [
            {
              role: 'user',
              content: [
                ...offers.map(({ scene, reads, rows }) =>
                  [
                    `${scene.id}\nwords: ${scene.text}\nmoves: ${reads}\npieces:${rows.length > 0 ? '' : ' none'}`,
                    ...listed(rows),
                  ].join('\n'),
                ),
                ['text effects:', ...listed(effects.filter((row) => !isMarker(row)))].join('\n'),
                [
                  `text effects on words that stand there, the only ones for ${String(opening)}, whose words are there from the start:`,
                  ...listed(effects.filter(isMarker)),
                ].join('\n'),
              ].join('\n\n'),
            },
          ],
        },
        schema: chosen,
        check: (answer) => [
          ...offers.flatMap(({ scene, rows }) => {
            const pick = answer.scenes[scene.id] ?? (rows.length > 0 ? undefined : 'none');
            const names = [...rows.map((row) => row.name), 'none'];
            if (pick === undefined) return [`${scene.id} has no answer`];
            if (names.includes(pick)) return [];
            return [`${scene.id}: "${pick}" is not one of its pieces: ${names.join(', ')}`];
          }),
          ...textFindings(answer),
        ],
        onCheck: run.addCheck,
      });

  const { text } = picks;
  const picked = offers.map(({ scene, rows }) => ({
    id: scene.id,
    row: rows.find((row) => row.name === picks.scenes[scene.id]),
    offered: rows.map((row) => row.name),
  }));
  const saved = picked.map(({ id, row, offered }) => [id, { picked: row?.name ?? null, offered }]);
  writeFileSync(
    path.join(run.dir, 'pieces.json'),
    `${JSON.stringify({ ...Object.fromEntries(saved), text }, null, 2)}\n`,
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
  return new Map(
    picked.flatMap(({ id, row }): [string, Piece[]][] => {
      const isHere = text !== 'none' && text.scene === id;
      const effect = effects.find(({ name }) => isHere && name === text.effect);
      const on = EFFECTS.get(effect?.name ?? '');
      const own = [
        ...(row ? [install(row)] : []),
        ...(effect && on ? [{ ...install(effect), on }] : []),
      ];
      return own.length > 0 ? [[id, own]] : [];
    }),
  );
}
