import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { askJson } from './ask.ts';
import { hyperframes } from './hyperframes.ts';
import type { Run } from './job.ts';
import type { Model } from './model.ts';
import type { Scene } from './plan.ts';

/**
 * HyperFrames serves its catalogue from a moving branch. This is one commit of it, the one counted
 * in design §6, so what is read here before the choice is what `add` installs after it.
 */
const REGISTRY =
  'https://raw.githubusercontent.com/heygen-com/hyperframes/e3234d152f73953a1b285dc2ac931201b53ca0e0/registry';

/** Per scene: the best matches that can run are offered; they are read a few at a time to find them. */
const OFFER = 5;
const READ = 8;

const searchAnswer = z.object({
  results: z.array(
    z.object({
      name: z.string().regex(/^[a-z0-9-]+$/),
      type: z.enum(['block', 'component']),
      description: z.string(),
      tags: z.array(z.string()),
    }),
  ),
});
type Row = z.infer<typeof searchAnswer>['results'][number];

const manifest = z.object({ files: z.array(z.object({ path: z.string() })) });
const addAnswer = z.object({ written: z.array(z.string()) });

export interface Piece {
  name: string;
  type: Row['type'];
  /** Its HTML as HyperFrames ships it: markup, styles and script. */
  source: string;
}

const MEDIA = '(?:png|jpe?g|webp|gif|avif|mp4|webm|mov|mp3|wav|m4a|ogg|glb|gltf|hdr)';
// Tags name every WebGPU piece but only some of the 3D ones, and no tag says "plays media".
const LEFT_OUT_TAG = /^(webgpu.*|3d(-.*)?)$/;
const LEFT_OUT_FILE = new RegExp(`\\.${MEDIA}$|(^|/)three[^/]*\\.js$`, 'i');
const LEFT_OUT_CODE = [
  /navigator\.gpu|requestAdapter|wgsl/i,
  /from ['"]three['"]|three(\.module)?(\.min)?\.js|\bTHREE\./,
  new RegExp(`<(video|audio)\\b|\\bsrc\\s*=\\s*["'][^"']*\\.${MEDIA}["']`, 'i'),
];
// Many pieces only say in a comment that a <video> may go inside them; they need none.
const COMMENT = /<!--[\s\S]*?-->|\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm;

/** Design §6: false for a piece that needs a graphics card, is 3D, or ships or plays media. */
export function canRun(tags: string[], files: string[], source: string): boolean {
  const code = source.replace(COMMENT, '');
  return !(
    tags.some((tag) => LEFT_OUT_TAG.test(tag)) ||
    files.some((file) => LEFT_OUT_FILE.test(file)) ||
    LEFT_OUT_CODE.some((sign) => sign.test(code))
  );
}

const CHOOSE = `You pick ready-made motion pieces for the scenes of a vertical reel. For each scene you see what it shows, how it moves, and a few pieces that a word search found.

- Pick a piece only when its movement is the movement the scene needs. Its words, colours, size and shape will be changed, so they do not matter.
- A word search often finds nothing that fits. Then answer none: the scene is made without a piece. A wrong piece is worse than none.
- Use a piece in one scene only.

Answer with one json block and nothing else, with every scene listed: the exact name of one of that scene's own pieces, or none.

\`\`\`json
{ "s1": "piece-name", "s2": "none" }
\`\`\``;

async function get(url: string): Promise<Response> {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`${url}: HTTP ${String(res.status)}`);
  return res;
}

/** The catalogue is in English: a search line without an English word is an error to HyperFrames. */
function unsearchable(e: unknown): boolean {
  const cause = e instanceof Error ? e.cause : undefined;
  if (!(cause instanceof Error && 'stdout' in cause)) return false;
  return String(cause.stdout).includes('"unsearchable_query": true');
}

/**
 * Finds catalogue pieces for each scene, has the model pick one or none, and installs the picks
 * under pieces/ in the run folder. Returns the picked piece by scene id; a scene without one is
 * not in the map.
 */
export async function choosePieces(options: {
  model: Model;
  run: Run;
  scenes: Scene[];
  /** For tests only: another HyperFrames CLI and another registry. */
  cli?: string;
  registry?: string;
}): Promise<Map<string, Piece>> {
  const { model, run, scenes, cli, registry = REGISTRY } = options;
  // Not the run folder itself: HyperFrames' check reads every page under its compositions/, so
  // an installed piece there would be checked as if it were part of the reel.
  const home = path.join(run.dir, 'pieces');
  const project = (dir: string) => {
    mkdirSync(dir);
    writeFileSync(path.join(dir, 'hyperframes.json'), `${JSON.stringify({ registry })}\n`);
  };
  const timed = async <T>(step: string, work: () => Promise<T>): Promise<T> => {
    const started = performance.now();
    const result = await work();
    const seconds = Math.round((performance.now() - started) / 100) / 10;
    run.addCheck({ step, seconds, ok: true, findings: [] });
    return result;
  };

  const known = new Map<string, Promise<boolean>>();
  const read = async (row: Row): Promise<boolean> => {
    const folder = `${registry}/${row.type}s/${row.name}`;
    const { files } = manifest.parse(await (await get(`${folder}/registry-item.json`)).json());
    const names = files.map((file) => file.path);
    const pages = names.filter((name) => name.endsWith('.html'));
    const sources = await Promise.all(
      pages.map(async (page) => (await get(`${folder}/${page}`)).text()),
    );
    return canRun(row.tags, names, sources.join('\n'));
  };
  const search = async (scene: Scene): Promise<Row[]> => {
    let said: string;
    try {
      said = await hyperframes(['catalog', `--query=${scene.visual}`, '--json'], home, cli);
    } catch (e) {
      if (!unsearchable(e)) throw e;
      const why = `${scene.id}: no English word to search for in "${scene.visual}", so no piece is offered`;
      run.addCheck({ step: 'search the catalogue', seconds: 0, ok: false, findings: [why] });
      return [];
    }
    const found = searchAnswer
      .parse(JSON.parse(said))
      .results.filter((row) => canRun(row.tags, [], ''));
    const usable: Row[] = [];
    for (let at = 0; at < found.length && usable.length < OFFER; at += READ) {
      const batch = found.slice(at, at + READ);
      const answers = await Promise.all(
        batch.map((row) => {
          const answer = known.get(row.name) ?? read(row);
          known.set(row.name, answer);
          return answer;
        }),
      );
      usable.push(...batch.filter((_, i) => answers[i]));
    }
    return usable.slice(0, OFFER);
  };

  project(home);
  const offers = await timed('search the catalogue', async () => {
    // The first search goes alone: once a day it fetches HyperFrames' list of 452 pieces, and
    // searches started together would each fetch it.
    const first = await Promise.all(scenes.slice(0, 1).map(search));
    const rows = [...first, ...(await Promise.all(scenes.slice(1).map(search)))];
    return scenes.map((scene, i) => ({ scene, rows: rows[i] ?? [] }));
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
                  .map(({ scene, rows }) =>
                    [
                      `${scene.id}\nshows: ${scene.visual}\nmoves: ${scene.motion}\npieces:`,
                      ...rows.map((row) => `- ${row.name}: ${row.description}`),
                    ].join('\n'),
                  )
                  .join('\n\n'),
              },
            ],
            effort: 'low',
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

  const install = async (row: Row): Promise<Piece> => {
    const dir = path.join(home, row.name);
    project(dir);
    const said = await hyperframes(['add', row.name, '--no-clipboard', '--json'], dir, cli);
    const page = addAnswer.parse(JSON.parse(said)).written.find((file) => file.endsWith('.html'));
    if (page === undefined) throw new Error(`hyperframes add ${row.name} wrote no page`);
    return { name: row.name, type: row.type, source: readFileSync(page, 'utf8') };
  };
  return timed('install the pieces', async () => {
    const rows = new Map(picked.flatMap(({ row }) => (row ? [[row.name, row]] : [])));
    const pieces = await Promise.all([...rows.values()].map(install));
    return new Map(
      picked.flatMap(({ id, row }) => {
        const piece = pieces.find(({ name }) => name === row?.name);
        return piece ? [[id, piece]] : [];
      }),
    );
  });
}
