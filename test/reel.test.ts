import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test, type TestContext } from 'node:test';
import { createRun, type RunLog } from '../src/job.ts';
import { createModel } from '../src/model.ts';
import { readLook } from '../src/page.ts';
import { writeReel } from '../src/reel.ts';
import { sendAnswer, startFakeModel } from './fixtures/fake-model.ts';
import { scriptOf, turn } from './fixtures/script.ts';

const dir = mkdtempSync(path.join(tmpdir(), 'cutroom-'));
after(() => {
  rmSync(dir, { recursive: true, force: true });
});

const ids = ['s1', 's2', 's3', 's4', 's5', 's6'];
const script = scriptOf(6, { s2: { steps: [turn] }, s3: { steps: [turn] } });

const block = (label: string, code: string) => `\`\`\`${label}\n${code}\n\`\`\``;
const stage = block(
  'html',
  '<svg id="backdrop"><rect width="1080" height="1920" fill="var(--open-1)"/></svg>\n<svg id="thing"><circle id="thing-body" class="ink" cx="440" cy="860" r="300" fill="var(--hero)"/></svg>',
);
const given = (id: string) =>
  `tl.to("#${id}-thing", { rotation: -90, svgOrigin: "440 860", duration: 1.5, ease: "power1.inOut" }, ${String(ids.indexOf(id) * 3 + 0.5)});`;
const moves = (id: string) =>
  [
    `tl.to("#${id}-thing-body", { x: 9, yoyo: true, repeat: 1, duration: 1 }, ${String(ids.indexOf(id) * 3)});`,
    ...(['s2', 's3'].includes(id) ? [given(id)] : []),
  ].join('\n');
const scene = (id: string, words = 'Words') =>
  [
    'Moves: the thing',
    block('html', `<p id="${id}-words" class="words headline">${words}</p>`),
    block('css', ''),
    block('js', moves(id)),
  ].join('\n\n');

/** Has a reel written by a model that answers as `reply` says; `asked` has each request it got. */
async function write(t: TestContext, slug: string, reply: (body: string) => string | number) {
  const asked: string[] = [];
  const server = await startFakeModel((res, _headers, _path, body) => {
    asked.push(body);
    const answer = reply(body);
    if (typeof answer === 'number') res.writeHead(answer).end('no');
    else sendAnswer(res, answer);
  });
  t.after(server.close);
  const run = createRun({ varDir: dir, slug, brief: 'x', secondsAsked: 18, model: 'MiniMax-M3' });
  const model = createModel({
    apiKey: 'made-up-key',
    model: 'MiniMax-M3',
    maxInFlight: 4,
    endpoint: server.url,
  });
  const made = writeReel({ model, run, script, look: readLook(), pieces: new Map() });
  return { run, asked, made };
}

void test('one answer makes the reel; a faulty scene and a missing one are each asked for alone', async (t) => {
  const whole = [
    `## stage\n\n${stage}`,
    ...ids
      .filter((id) => id !== 's4')
      .map((id) => `## ${id}\n\n${scene(id, id === 's2' ? 'Other words' : 'Words')}`),
  ].join('\n\n');
  const { run, asked, made } = await write(t, 'reel', (body) => {
    const alone = /You write one scene[^]*?Scene (s\d),/.exec(body)?.[1];
    return alone ? scene(alone) : whole;
  });
  const { stage: drawn, scenes, cards } = await made;

  assert.equal(asked.length, 3);
  assert.match(asked[0] ?? '', /"max_tokens":128000/);
  const again = asked.find((body) => body.includes('the html has not the words')) ?? '';
  assert.match(again, /Scene s2,/);
  // Two scenes turn a thing, and how that is done is told once.
  assert.equal(asked[0]?.match(/## turn/g)?.length, 1);
  assert.deepEqual(
    drawn.things.map(({ id }) => id),
    ['thing'],
  );
  assert.deepEqual([...scenes.keys()].sort(), ids);
  for (const [id, { html, js }] of scenes) {
    assert.equal(html, `<p id="${id}-words" class="words headline">Words</p>`);
    assert.equal(js.trim(), moves(id));
  }
  assert.equal(cards.size, 0);
  assert.equal(readFileSync(path.join(run.dir, 'reel.txt'), 'utf8'), whole);
  const log = JSON.parse(readFileSync(path.join(run.dir, 'log.json'), 'utf8')) as RunLog;
  assert.deepEqual(log.notes, [
    's4 was not in the answer for the whole reel: it is asked for alone',
  ]);
});

void test('when the one call fails for good the run ends, and says how much it asked for', async (t) => {
  const { asked, made } = await write(t, 'refused', () => 400);
  await assert.rejects(made, /max_tokens 128000, failed: MiniMax scene all: HTTP 400 no$/);
  assert.equal(asked.length, 1);
});
