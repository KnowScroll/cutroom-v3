import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test, type TestContext } from 'node:test';
import { createRun, type RunLog } from '../src/job.ts';
import { createModel } from '../src/model.ts';
import { readLook } from '../src/page.ts';
import { makePlan, readPlan } from '../src/plan.ts';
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

void test('the plan of another run is read, and refused where it does not fit this reel', () => {
  const file = path.join(dir, 'given.json');
  const given = planOf([5, 5]);
  writeFileSync(file, JSON.stringify(given));
  assert.deepEqual(readPlan(file, 10, readLook()), { file, plan: given, gaps: [] });
  assert.throws(
    () => readPlan(file, 20, readLook()),
    /given\.json is no plan for this reel:\ns2 ends at 10 s, but the reel is 20 s long$/,
  );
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

void test('a box over the main thing and the formula goes back with the numbers that are right', async (t) => {
  const good = planOf([5, 5]);
  // It fills the lower third, out of the way of any box.
  const low = good.stage.map((one) => ({ ...one, id: 'low', y: 1570, height: 230 }));
  const answer = (main: object, apart: object) => ({
    ...good,
    stage: [...good.stage.map((one) => ({ ...one, ...main })), ...low],
    scenes: good.scenes.map((one, i) => (i === 1 ? { ...one, formula: 'a = b + c', apart } : one)),
  });
  const right = { x: 540, y: 1162, width: 900, height: 216 };
  const now = answer({ y: 827, height: 414 }, right);
  const { run, requests, made } = await plan(t, 'box', [
    JSON.stringify(answer({ y: 940, height: 640 }, { ...right, y: 1300, height: 300 })),
    JSON.stringify(now),
  ]);
  assert.deepEqual(await made, now);
  const finding = `s2: its box "apart", x 90 to 990, y 1150 to 1450, leaves the room there is for it, x 60 to 1020, y 620 to 1270 and lies over "main" (x 190 to 890, y 620 to 1260) - right would be ${JSON.stringify(right)} with "main" planned smaller, to end at y 1034 or higher in every scene`;
  assert.ok(requests[1]?.includes(JSON.stringify(finding).slice(1, -1)), requests[1]);
  const log = JSON.parse(readFileSync(path.join(run.dir, 'log.json'), 'utf8')) as RunLog;
  assert.deepEqual(
    log.checks.map(({ findings }) => findings),
    [[finding], []],
  );
});
