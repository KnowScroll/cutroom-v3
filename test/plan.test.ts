import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test, type TestContext } from 'node:test';
import { createRun } from '../src/job.ts';
import { createModel } from '../src/model.ts';
import { readLook } from '../src/page.ts';
import { makePlan } from '../src/plan.ts';
import { sendAnswer, startFakeModel } from './fixtures/fake-model.ts';

const dir = mkdtempSync(path.join(tmpdir(), 'cutroom-'));
after(() => {
  rmSync(dir, { recursive: true, force: true });
});

const planOf = (durations: number[]) => ({
  title: 'A title',
  explanation: ['One', 'So two'],
  example: 'It is in the middle',
  place: 'A field',
  stage: [
    { id: 'main', what: 'A shape', x: 540, y: 960, width: 700, height: 700, scenes: ['s1', 's2'] },
  ],
  scenes: durations.map((duration, i) => ({
    id: `s${String(i + 1)}`,
    start: durations.slice(0, i).reduce((sum, d) => sum + d, 0),
    duration,
    text: 'Words',
    visual: 'A shape',
    motion: 'It turns',
    says: Math.min(i + 1, 2),
    names: [],
  })),
});

/** Plans a 10 second reel against a model that gives these answers in turn. */
async function plan(t: TestContext, slug: string, answers: string[]) {
  const requests: string[] = [];
  const server = await startFakeModel((res, _headers, _path, body) => {
    requests.push(body);
    sendAnswer(res, answers.shift() ?? 'asked too often');
  });
  t.after(server.close);
  const run = createRun({ varDir: dir, slug, brief: 'x', secondsAsked: 10, model: 'MiniMax-M3' });
  const model = createModel({
    apiKey: 'made-up-key',
    model: 'MiniMax-M3',
    maxInFlight: 4,
    endpoint: server.url,
    onCall: run.addCall,
  });
  return {
    run,
    requests,
    made: makePlan({ model, run, brief: 'x', seconds: 10, look: readLook() }),
  };
}

void test('a valid plan is saved as plan.json', async (t) => {
  const answer = planOf([3.33, 3.33, 3.34]);
  const { run, made } = await plan(t, 'good', [
    `Here it is.\n\`\`\`json\n${JSON.stringify(answer, null, 2)}\n\`\`\``,
  ]);
  assert.deepEqual(await made, answer);
  assert.deepEqual(JSON.parse(readFileSync(path.join(run.dir, 'plan.json'), 'utf8')), answer);
});

void test('a plan whose times do not add up goes back once, then fails the run', async (t) => {
  const { run, requests, made } = await plan(t, 'bad', [
    JSON.stringify(planOf([3, 3, 3])),
    JSON.stringify(planOf([3, 3, 5])),
  ]);
  await assert.rejects(made, /refused twice:\ns3 ends at 11 s, but the reel is 10 s long$/);
  assert.equal(requests.length, 2);
  assert.match(requests[1] ?? '', /s3 ends at 9 s, but the reel is 10 s long/);
  const log = readFileSync(path.join(run.dir, 'log.json'), 'utf8');
  assert.match(log, /s3 ends at 11 s, but the reel is 10 s long/);
});

void test('a plan that leaves out a step or a strip of the frame goes back once, and is not lost', async (t) => {
  const good = planOf([5, 5]);
  const [thing] = good.stage;
  const answer = {
    ...good,
    explanation: ['One', 'So two', 'So three'],
    stage: [{ ...thing, y: 900, width: 1080, height: 1200 }],
  };
  // The second answer cannot be used, so the first is.
  const { requests, made } = await plan(t, 'gaps', [
    JSON.stringify(answer),
    JSON.stringify(planOf([3, 3, 3])),
  ]);
  assert.deepEqual((await made).explanation, answer.explanation);
  assert.equal(requests.length, 2);
  assert.match(requests[1] ?? '', /no scene shows sentence 3 of the explanation/);
  assert.match(requests[1] ?? '', /\\"main\\" is as wide as the frame and starts at y 300/);
});
