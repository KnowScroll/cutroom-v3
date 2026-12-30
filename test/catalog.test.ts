import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test, type TestContext } from 'node:test';
import { choosePieces } from '../src/catalog.ts';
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
  const requests: string[] = [];
  const server = await startFakeModel((res, _headers, _url, body) => {
    requests.push(body);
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
  return { run, requests, chosen: choosePieces({ model, run, script, library }) };
}

void test('the words of a scene find a piece, one that cannot run is left out, and the pick is read', async (t) => {
  const { run, requests, chosen } = await choose(t, 'good', [{ s1: 'draws-a-line', s2: 'none' }]);
  const picked = await chosen;
  assert.deepEqual([...picked.keys()], ['s1']);
  const source = picked.get('s1')?.source ?? '';
  assert.match(source, /^<!-- hyperframes-registry-item: draws-a-line -->\n.*<svg>/);
  assert.equal(readFileSync(path.join(run.dir, 'pieces', 'draws-a-line.html'), 'utf8'), source);

  const offered = pieces.filter(({ name }) => requests[0]?.includes(`- ${name}: `));
  assert.deepEqual(
    offered.map(({ name }) => name),
    ['draws-a-line'],
  );
});

void test('a pick the search did not return is refused', async (t) => {
  const { requests, chosen } = await choose(t, 'bad', [
    { s1: 'made-up', s2: 'none' },
    { s1: 'card-line', s2: 'none' },
  ]);
  await assert.rejects(chosen, /s1: "card-line" is not one of its pieces: draws-a-line, none$/);
  assert.match(requests[1] ?? '', /made-up.{1,3} is not one of its pieces/);
});
