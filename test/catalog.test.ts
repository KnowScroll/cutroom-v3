import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test, type TestContext } from 'node:test';
import { choosePieces } from '../src/catalog.ts';
import { createRun } from '../src/job.ts';
import { createModel } from '../src/model.ts';
import { pieces } from './fixtures/catalogue.ts';
import { sendAnswer, startFakeModel } from './fixtures/fake-model.ts';

const dir = mkdtempSync(path.join(tmpdir(), 'cutroom-'));
after(() => {
  rmSync(dir, { recursive: true, force: true });
});

const scenes = ['s1', 's2'].map((id, i) => ({
  id,
  start: i * 5,
  duration: 5,
  text: 'Words',
  visual: 'A line',
  motion: 'It draws itself',
  says: 1,
  names: [],
}));

/** Chooses for two scenes, with one server as the registry and as a model that gives these answers. */
async function choose(t: TestContext, slug: string, answers: object[]) {
  const requests: string[] = [];
  const server = await startFakeModel((res, _headers, url, body) => {
    const piece = pieces.find(({ type, name }) => url.startsWith(`/${type}s/${name}/`));
    if (!piece) {
      requests.push(body);
      sendAnswer(res, JSON.stringify(answers.shift()));
    } else if (url.endsWith('/registry-item.json')) {
      res.end(JSON.stringify({ files: Object.keys(piece.files).map((file) => ({ path: file })) }));
    } else {
      res.end(piece.files[url.split(`/${piece.name}/`)[1] ?? '']);
    }
  });
  t.after(server.close);
  const run = createRun({ varDir: dir, slug, brief: 'x', secondsAsked: 10, model: 'MiniMax-M3' });
  const model = createModel({
    apiKey: 'made-up-key',
    model: 'MiniMax-M3',
    maxInFlight: 4,
    endpoint: server.url,
  });
  const cli = path.join(import.meta.dirname, 'fixtures', 'fake-hyperframes.ts');
  return { requests, chosen: choosePieces({ model, run, scenes, cli, registry: server.url }) };
}

void test('only a piece the rules allow is offered, and the pick is installed and read', async (t) => {
  const { requests, chosen } = await choose(t, 'good', [{ s1: 'draws-a-line', s2: 'none' }]);
  const picked = await chosen;
  assert.deepEqual([...picked.keys()], ['s1']);
  assert.match(picked.get('s1')?.source ?? '', /<svg>/);

  const offered = pieces.filter(({ name }) => requests[0]?.includes(`- ${name}: `));
  assert.deepEqual(
    offered.map(({ name }) => name),
    ['draws-a-line'],
  );
});

void test('a pick the search did not return is refused', async (t) => {
  const { requests, chosen } = await choose(t, 'bad', [
    { s1: 'made-up', s2: 'none' },
    { s1: 'media-file', s2: 'none' },
  ]);
  await assert.rejects(chosen, /s1: "media-file" is not one of its pieces: draws-a-line, none$/);
  assert.match(requests[1] ?? '', /made-up.{1,3} is not one of its pieces/);
});
