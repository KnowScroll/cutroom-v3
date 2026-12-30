import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fenced } from '../src/ask.ts';
import { createRun, type RunLog } from '../src/job.ts';
import { createModel } from '../src/model.ts';
import { readLook } from '../src/page.ts';
import { findingsOf } from '../src/script-check.ts';
import { joined, makeScript, readScript, type Picture, type Story } from '../src/script.ts';
import { sketchScript } from '../src/sketch.ts';
import { sendAnswer, startFakeModel } from './fixtures/fake-model.ts';

const dir = mkdtempSync(path.join(tmpdir(), 'cutroom-'));
after(() => {
  rmSync(dir, { recursive: true, force: true });
});
const look = readLook();

/** What the writers are shown as right: it has to hold when the room or a limit changes. */
const shown = (name: string): unknown => {
  const file = path.join(import.meta.dirname, '../guide', `${name}.md`);
  return JSON.parse(fenced(readFileSync(file, 'utf8'), 'json') ?? '');
};
const [story, picture] = [shown('story') as Story, shown('picture') as Picture];

type Changes = Record<string, unknown>;
/** Something with other values at some of its places, such as "scenes.0.text". */
function changed(one: unknown, changes: Changes): unknown {
  const put = (at: unknown, [key, ...rest]: string[], value: unknown): unknown => {
    if (key === undefined) return value;
    const old = (at ?? {}) as Changes;
    const next = put(old[key], rest, value);
    if (!Array.isArray(at)) return { ...old, [key]: next };
    return Object.values({ ...old, [key]: next });
  };
  return Object.entries(changes).reduce((now, [at, value]) => put(now, at.split('.'), value), one);
}

/** The right script with these changes, read as a file of it is. */
function scriptWith(changes: Changes) {
  const file = path.join(dir, 'plan.json');
  writeFileSync(file, JSON.stringify(changed(joined(story, picture), changes)));
  return readScript(file);
}

function wrongIn(changes: Changes): string {
  try {
    return findingsOf(scriptWith(changes), look)
      .map(({ exact }) => exact)
      .join('\n');
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

const step = (scene: number, nth: number, name: string) =>
  `scenes.${String(scene - 1)}.steps.${String(nth - 1)}.${name}`;
/** The pin turns with this many degrees around a point, and what else its scene does. */
const turned = (around: string, by: number, more: Changes[] = []): Changes => ({
  'scenes.1.steps': [
    ...more,
    { at: 1, seconds: 1.5, do: 'turn', what: 'pin', around, by, reads: 'it turns' },
  ],
});
const slides = (at: number) => ({
  ...{ at, seconds: 1.5, do: 'travel', what: 'top', to: [630, 580], reads: 'it slides' },
});
/** The top goes to and fro six times. */
const toAndFro = Array.from({ length: 6 }, (_, i) => ({
  ...{ at: 0.3 + 0.6 * i, seconds: 0.6, do: 'travel', what: 'top', reads: 'it goes to and fro' },
  to: i % 2 === 0 ? [630, 580] : [270, 580],
}));
const whole = ['body', 'base', 'height', 'corner'];
const half = { id: 'half', kind: 'shape', points: ['left', 'foot', 'top'], look: 'a half' };
const RIGHT: Record<string, Changes> = {
  'as it is shown': {},
  'lines that are compared meet, and are no boxes': { 'scenes.0.main': ['base', 'height'] },
  'a copy may stand inside another thing': {
    'scenes.1.steps.1': {
      ...{ at: 2.6, seconds: 0.8, do: 'copy', what: 'pin', as: 'second', to: [450, 1000] },
      reads: 'a second pin',
    },
  },
  'shapes with a common side are parts of one figure': {
    'things.5': half,
    'scenes.0.first': ['body', 'base', 'pin', 'half'],
    'scenes.0.main': ['body', 'half'],
  },
  'the formula is no name as well': {
    'scenes.2.names': [{ text: 'area=b×h÷2', of: 'body' }],
  },
  'points may travel together': {
    'points.other': [500, 700],
    [step(2, 1, 'what')]: ['top', 'other'],
  },
  'what rolls turns around where its middle then is': turned('top', 90, [
    slides(1),
    { at: 3, seconds: 0.3, do: 'leave', what: 'pin', reads: 'it goes' },
  ]),
};
const WRONG: [Changes, RegExp][] = [
  // The story.
  [{ 'scenes.1.text': 'a '.repeat(17) }, /s2: 17 words need 5.6 s, and the scene has 5 s/],
  [{ 'scenes.1.text': 'extraordinarily '.repeat(8) }, /take \d lines, and there is room for 3/],
  [{ 'scenes.2.text': 'So a = b' }, /s3: the equation belongs in "formula" only/],
  [{ 'scenes.2.formula': 'area = base × height ÷ 2' }, /\d{3} px wide, and its line holds 590/],
  [{ 'scenes.2.formula': 'a = b; c = d' }, /more than one formula/],
  [{ 'scenes.1.text': 'Its area equals this' }, /s2: it says what equals what/],
  [{ 'scenes.1.says': 1 }, /no scene says sentence 2/],
  [{ 'scenes.0.says': 2, 'scenes.1.says': 1 }, /s2: it says sentence 1 after sentence 2/],
  [{ 'scenes.2.says': 2 }, /the last scene must say the last sentence/],
  // What cannot be built.
  [{ 'points.foot.x': 'tip' }, /names the point "tip", which is not in "points"/],
  [{ [step(2, 1, 'what')]: 'foot' }, /"foot" travel, which follows others: let "top" or "left"/],
  [{ [step(2, 1, 'seconds')]: 5 }, /s2: step 1 ends at 6 s, the scene at 5 s/],
  [{ [step(3, 2, 'at')]: 1 }, /step 1 and "copy" at 1 s both move "body"/],
  [{ [step(1, 1, 'do')]: 'point-out' }, /"height" is not seen at 1 s/],
  [{ [step(1, 1, 'seconds')]: 0 }, /s1: step 1 takes 0 s/],
  [{ 'points.home': [450, 900] }, /no point can have the name "home"/],
  [{ [step(3, 3, 'to')]: 'home' }, /step 3 of s3 names the point "home", which is not/],
  [
    { [step(3, 1, 'what')]: 'slanted' },
    /step 1 of s3 takes the copy "slanted" at 0.4 s, and it is there at 1.9 s/,
  ],
  [
    { ...turned('top', 90), 'things.4.size': [44, 80] },
    /s2: step 1 turns "pin", a circle that is not round/,
  ],
  [
    {
      'scenes.1.steps': [
        slides(1),
        { at: 2, seconds: 1, do: 'move', what: 'body', to: [450, 900], reads: 'it goes' },
      ],
    },
    /step 1 and "move" at 2 s: a point travels while what is made of it/,
  ],
  // The picture.
  [{ 'points.top': [270, 400] }, /outside the room .*y 378 to 1080: make it/],
  [{ 'scenes.2.main': ['slanted'] }, /"slanted" has 320 by 250 px: the longer side is 434/],
  [{ [step(3, 1, 'scale')]: 0.2, [step(3, 2, 'scale')]: 0.2 }, /"body" is 128 px.*: 145 at least/],
  [{ [step(3, 2, 'scale')]: 0.4 }, /at 3 s "body", "slanted" are not at one scale/],
  [{ [step(3, 2, 'to')]: [500, 830] }, /"body" has x 120 to 440.*keep 20 px between them/],
  [{ 'things.2.points': ['top', 'right'] }, /no line goes from there to "top" \(270, 580\)/],
  [
    {
      [step(2, 1, 'do')]: 'turn',
      [step(2, 1, 'what')]: 'height',
      [step(2, 1, 'around')]: 'foot',
      [step(2, 1, 'by')]: 40,
    },
    /"body", "pin", "corner" stays behind at "top", by 342 px: let "top" travel instead/,
  ],
  [turned('foot', 360), /"body", "height", "corner" stays behind at "top", by 1000 px/],
  // At its start and after each half turn it is inside.
  [
    { ...turned('middle', 720), 'points.middle': [270, 870] },
    /outside the room .*: "pin" on its way/,
  ],
  [{ [step(2, 1, 'what')]: ['top', 'left'] }, /so "body" folds up: let "move" take/],
  [
    { ...turned('top', 90, [slides(2.6)]), 'scenes.1.duration': 6 },
    /"top" travels, and "pin", turned before as one piece, then goes another way/,
  ],
  [
    {
      'things.5': {
        id: 'ring',
        kind: 'circle',
        points: ['left'],
        size: [1280, 1280],
        look: 'a ring',
      },
      'points.rider': { on: 'ring', at: 30 },
    },
    /"right" \(770, 1080\) lies on "ring" at 0 degrees, and "rider" is at 30/,
  ],
  [{ [step(2, 1, 'seconds')]: 0.3 }, /"top" goes 360 px in 0.3 s, and 900 px a second is the most/],
  [
    { 'scenes.1.steps': toAndFro },
    /s2: it has 6 steps, and 4 is the most[^]*"top" goes there and back more than once[^]*something moves in 5\d% of the reel/,
  ],
  [
    { 'things.5': half, 'scenes.1.first': ['half', 'pin'], 'scenes.2.first': whole },
    /2 of 3 scenes start another picture \(s2, s3\)/,
  ],
  [
    { 'scenes.1.steps': [{ ...slides(1), to: [300, 580] }] },
    /s2: its largest movement is 30 px: 100 at least/,
  ],
  [{ 'scenes.1.steps': [slides(3.4)] }, /nothing moves from 0 to 3.4 s, and 3 s is the most/],
  [{ [step(3, 3, 'at')]: 3 }, /s3: it stands still for 1 s at its end, and 2 s is the least/],
  [
    { 'scenes.0.first': [], 'scenes.1.first': [...whole, 'pin'] },
    /s1: nothing is seen at its start/,
  ],
  [
    { 'scenes.0.steps.1.what': 'height', 'scenes.1.first': [...whole, 'pin'] },
    /"corner" was not in it/,
  ],
  [
    { 'scenes.0.first': ['body', 'base', 'pin', 'height'] },
    /"height" is seen before "draw" at 1 s/,
  ],
  [{ 'scenes.0.names': Array(4).fill({ text: 'base', of: 'base' }) }, /4 names, and 3 is the most/],
  [{ 'scenes.0.names.0.text': 'leg' }, /"leg" stands in no sentence/],
  [
    { 'things.5': half, 'scenes.2.names': [{ text: 'base b', of: 'half' }] },
    /"half" has a name and is not seen/,
  ],
  [{ 'scenes.2.names': [{ text: 'triangle-with-height', of: 'body' }] }, /px, "body" has 320/],
];

void test('the script the writers are shown passes the checks, and each kind of fault in it is named', () => {
  for (const [what, changes] of Object.entries(RIGHT)) assert.equal(wrongIn(changes), '', what);
  for (const [changes, named] of WRONG) assert.match(wrongIn(changes), named);
});

void test('story and picture are two calls, each may go back for its form and for what is found, and the better answer stays', async (t) => {
  const kept = { 'scenes.0.names.0.text': 'leg' };
  const answers = [
    changed(story, { 'scenes.0.duration': 4 }),
    story,
    changed(picture, { 'things.4.points': 'top' }),
    changed(picture, { ...kept, 'scenes.0.text': 'Other words' }),
    changed(picture, { ...kept, 'points.top': [270, 400] }),
  ];
  const requests: string[] = [];
  const server = await startFakeModel((res, _headers, _path, body) => {
    sendAnswer(res, JSON.stringify(answers[requests.length]));
    requests.push(body);
  });
  t.after(server.close);
  const run = createRun({
    ...{
      kind: 'script',
      varDir: dir,
      slug: 'x',
      brief: 'x',
      secondsAsked: 15,
      model: 'MiniMax-M3',
    },
  });
  const model = createModel({
    ...{ apiKey: 'made-up-key', model: 'MiniMax-M3', maxInFlight: 4, endpoint: server.url },
    onCall: run.addCall,
  });

  const made = await makeScript({ model, run, brief: 'x', seconds: 15, look });
  assert.deepEqual(made, scriptWith(kept));
  assert.deepEqual(readScript(path.join(run.dir, 'plan.json')), made);
  assert.match(requests[1] ?? '', /the scenes are 14 s long together, and the reel is 15 s long/);
  assert.match(requests[3] ?? '', /"pin\\": its middle is its one point: write it as/);
  assert.match(requests[4] ?? '', /leg\\" stands in no sentence/);
  const log = JSON.parse(readFileSync(path.join(run.dir, 'log.json'), 'utf8')) as RunLog;
  assert.equal(log.kind, 'script');
  assert.deepEqual(
    log.checks.map((one) => [one.step, one.findings.length]),
    [
      ['plan story', 1],
      ['plan story again', 0],
      ['picture', 1],
      ['picture again', 1],
      ['picture again', 2],
    ],
  );
});

void test('a sketch has a picture for each moment, and one of the middle where a step ends as it began', async () => {
  const own = path.join(dir, 'sketched');
  mkdirSync(own);
  const script = scriptWith({ [step(3, 3, 'do')]: 'point-out', [step(3, 3, 'what')]: 'body' });
  const { page } = await sketchScript({
    ...{ dir: own, script, look },
    findings: [{ scene: 's2', plain: 'It is <small>.', exact: 's2: 1 px', small: false }],
    chrome: path.join(import.meta.dirname, 'fixtures/fake-chrome.ts'),
  });
  const of = (scene: string, count: number) =>
    Array.from({ length: count }, (_, i) => `${scene}-${String(i + 1)}.jpg`);
  assert.deepEqual(readdirSync(path.join(own, 'sketch')), [
    ...of('s1', 3),
    ...of('s2', 3),
    ...of('s3', 5),
  ]);
  const html = readFileSync(page, 'utf8');
  assert.ok(html.includes('It is &lt;small>.<small>s2: 1 px'));
  assert.equal(/(src|href)="(?!data:)/.test(html), false);
  assert.ok(readdirSync(own).includes('script.png'));
});
