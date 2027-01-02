import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test, type TestContext } from 'node:test';
import { choosePieces } from '../src/catalog.ts';
import { DEFAULTS } from '../src/config.ts';
import { createRun } from '../src/job.ts';
import { createModel } from '../src/model.ts';
import type { Step } from '../src/script.ts';
import { pieces } from './fixtures/catalogue.ts';
import { sendAnswer, startFakeModel } from './fixtures/fake-model.ts';
import { scriptOf } from './fixtures/script.ts';

const dir = mkdtempSync(path.join(tmpdir(), 'cutroom-'));
after(() => {
  rmSync(dir, { recursive: true, force: true });
});

const step: Step = {
  ...{ at: 0, seconds: 1, do: 'draw', what: ['bar'], reads: 'A line draws itself' },
};
const script = scriptOf(2, { s1: { steps: [step] }, s2: { steps: [step] } });

const library = path.join(dir, 'library');
for (const { name, type, source } of pieces) {
  const folder = path.join(library, `${type}s`, name);
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, `${name}.html`), source);
}
writeFileSync(path.join(library, 'index.json'), JSON.stringify({ pieces }));

/** Chooses for two scenes, from the fixture pieces and with a model that gives these answers. */
async function choose(t: TestContext, slug: string, answers: object[]) {
  const server = await startFakeModel((res) => {
    sendAnswer(res, JSON.stringify(answers.shift()));
  });
  t.after(server.close);
  const run = createRun({ varDir: dir, slug, brief: 'x', secondsAsked: 10, model: 'MiniMax-M3' });
  const model = createModel({
    apiKey: 'made-up-key',
    model: 'MiniMax-M3',
    maxInFlight: 4,
    endpoint: server.url,
  });
  return {
    run,
    chosen: choosePieces({ model, run, script, settings: DEFAULTS.reel.pieces, library }),
  };
}

void test('a scene finds a piece that can run and shows something, and may have the text effect beside it', async (t) => {
  const answer = {
    scenes: { s1: 'none', s2: 'draws-a-line' },
    text: { scene: 's2', effect: 'per-word-rise' },
  };
  const { run, chosen } = await choose(t, 'good', [answer]);
  const picked = await chosen;
  assert.deepEqual([...picked.keys()], ['s2']);
  const [piece, effect, ...more] = picked.get('s2') ?? [];
  assert.deepEqual([effect?.name, effect?.on, more], ['per-word-rise', 'words', []]);
  const source = piece?.source ?? '';
  assert.match(source, /^<!-- hyperframes-registry-item: draws-a-line -->\n.*<svg>/);
  assert.equal(readFileSync(path.join(run.dir, 'pieces', 'draws-a-line.html'), 'utf8'), source);

  const offered = ['draws-a-line'];
  assert.deepEqual(JSON.parse(readFileSync(path.join(run.dir, 'pieces.json'), 'utf8')), {
    s1: { picked: null, offered },
    s2: { picked: 'draws-a-line', offered },
    text: answer.text,
  });
});
