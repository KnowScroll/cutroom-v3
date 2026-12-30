import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { plainActs, scriptOf, timed } from '../src/acts.ts';
import { DEFAULTS } from '../src/config.ts';
import { createRun, type RunLog } from '../src/job.ts';
import { createModel } from '../src/model.ts';
import { readLook } from '../src/page.ts';
import { readScript } from '../src/script.ts';
import { sketchScript } from '../src/sketch.ts';
import { bulkOf, hiddenPart, SPOTS, startsOf, stillsOf } from '../src/stand.ts';
import { boxOf, endOf, standing, stateAt, statesOf, thingsIn } from '../src/states.ts';
import { isTale, limitsFor, makeStory, readPlan, type Plan, type Tale } from '../src/tale.ts';
import { planFaults, planFindings, spentIn } from '../src/tale-check.ts';
import { sendAnswer, startFakeModel } from './fixtures/fake-model.ts';
import { changed, shown, type Changes } from './fixtures/shown.ts';

const dir = mkdtempSync(path.join(tmpdir(), 'cutroom-'));
after(() => {
  rmSync(dir, { recursive: true, force: true });
});
const look = readLook();
const { story } = DEFAULTS.reel;
const { longestStill } = DEFAULTS.checks;
const idea = shown('idea') as { facts: string[]; storylines: { name: string }[] };
const { facts } = idea;
const plan = (changes: Changes = {}) => changed(shown('cast'), changes) as Plan;

function wrongIn(changes: Changes): string {
  const made = plan(changes);
  const found = planFaults(made, facts.length);
  if (found.length > 0) return found.join('\n');
  const limits = limitsFor({ seconds: 20, story, longestStill });
  return planFindings(made, { facts, seconds: 20, look, limits })
    .map(({ exact }) => exact)
    .join('\n');
}

const { scenes } = plan();
const crowd = Object.fromEntries(
  [1, 2, 3, 4, 5, 6, 7].map((i) => [`cook-${String(i)}`, { at: 'floor', mood: 'full' }]),
);
const bites = { do: 'act', what: ['sugar'], how: 'x', reads: 'x' };
const WRONG: [Changes, RegExp][] = [
  [{ 'scenes.2.steps': [bites] }, /s3: step 1, "act": "sugar" is not there then/],
  [{ 'scenes.2.steps': [bites] }, /s3: after all steps "sugar" is not there, and the scene ends/],
  [
    {
      'scenes.3.steps': [
        { do: 'go', what: ['cook-1'], at: 'floor' },
        { do: 'leave', what: ['cook-1'], when: 'with' },
      ],
    },
    /s4: step 2, "leave": "cook-1" cannot go two ways at once/,
  ],
  [{ 'scenes.1.last.baker': { at: 'floor' } }, /s2: "baker" in "last" is not in the cast/],
  [{ 'scenes.2.last.sugar.at': 'table' }, /"sugar" is at "table" in "last": that is no spot of/],
  [{ 'scenes.2.last.cook-1.mood': 'sad' }, /"cook-1" in "last" needs one of its moods: "hungry"/],
  [{ 'scenes.4.first': undefined }, /s5: it is in another place than the scene before, so it/],
  [{ 'scenes.3.says': 2 }, /no scene says sentence 3 of the explanation/],
  [{ 'scenes.4.last': { dough: { at: 'table', mood: 'risen' } } }, /s5: its main one, "boy"/],
  [{ 'scenes.3.biggest': false, 'scenes.1.biggest': true }, /s2: "biggest" is \d+% into the reel/],
  [
    { scenes: [...scenes.slice(0, 3), ...[3, 3, 3, 3, 4].map((i) => scenes[i])] },
    /there are 8 scenes: 4 to 7 are asked for/,
  ],
  [{ 'scenes.2.last.sugar.at': 'floor' }, /at its end "sugar" is small and lies on the ground/],
  [
    { 'cast.2.times': 7, 'scenes.1.last': crowd },
    /s2: at its end "cook-\d" stands before the face of "cook-\d": /,
  ],
];

void test('the plan a writer is shown passes the checks, and each kind of fault in one is named', () => {
  assert.equal(wrongIn({}), '');
  for (const [changes, named] of WRONG) assert.match(wrongIn(changes), named);
});

const ARRANGED: [Record<string, 'tall' | 'middle' | 'small'>, Record<string, string>][] = [
  [
    { a: 'tall', b: 'tall' },
    { a: 'left', b: 'right' },
  ],
  [
    { a: 'tall', b: 'middle', c: 'small', d: 'small' },
    { a: 'left', b: 'right', c: 'a', d: 'b' },
  ],
  [
    { a: 'middle', b: 'small' },
    { a: 'middle', b: 'a' },
  ],
  [
    { a: 'middle', b: 'small' },
    { a: 'middle', b: 'high-left' },
  ],
  [
    { a: 'small', b: 'tall' },
    { a: 'high-middle', b: 'left' },
  ],
  [
    { a: 'tall', b: 'middle' },
    { a: 'left', b: 'behind-left' },
  ],
  [
    { a: 'tall', b: 'tall', c: 'tall' },
    { a: 'left', b: 'right', c: 'behind-left' },
  ],
];

void test('every face is seen, faces and hands stay in the free part, and who acts in the biggest scene is the largest', () => {
  const spots = Object.fromEntries(SPOTS.map((spot) => [spot.replace(' ', '-'), spot]));
  for (const [sizes, where] of ARRANGED) {
    const cast = Object.entries(sizes).map(([id, size]) => {
      return { id, size, is: 'x', never: 'x', look: 'x' };
    });
    const last = Object.fromEntries(Object.entries(where).map(([id, at]) => [id, { at }]));
    const scene = { in: 'here', says: 0, happens: 'x', main: 'a', last };
    const stills = stillsOf(
      {
        ...{ title: 'x', cast, places: [{ id: 'here', look: 'x', spots }] },
        scenes: [
          { ...scene, first: last },
          { ...scene, biggest: true },
        ],
      },
      look,
    );
    for (const stands of stills.flat()) {
      assert.equal(stands.length, cast.length);
      for (const [i, one] of stands.entries()) {
        const { face, body, box } = one;
        const wrong = `${one.id} of ${JSON.stringify(where)}`;
        assert.ok(hiddenPart(one, stands.slice(i + 1)) <= 0.1, wrong);
        const right = box.bottom <= 840 ? 888 : 780;
        assert.ok(Math.min(face.left, body.left) > 119, wrong);
        assert.ok(Math.max(face.right, body.right) < right + 1, wrong);
        assert.ok(face.top > 539 && face.bottom < 1249 && box.bottom < 1561, wrong);
      }
    }
    const [before = 0, after = 0] = [stills[0]?.[0], stills[1]?.at(-1)].map((stands) =>
      Math.max(...(stands ?? []).filter(({ id }) => id === 'a').map(bulkOf)),
    );
    const others = stills.flat(2).filter(({ id }) => id !== 'a');
    assert.ok(after > 1.09 * Math.max(before, ...others.map(bulkOf)), JSON.stringify(where));
  }
});

const told = { how: 'x', reads: 'x' };
/** The fourth scene, the biggest, begins with cook-1 at "corner", who holds the sugar, and cook-2. */
const OTHERS: Changes[] = [
  {
    'scenes.3.main': 'cook-1',
    'scenes.3.last': { sugar: { at: 'cook-1' }, 'cook-1': { at: 'floor', mood: 'full' } },
    'scenes.3.steps': [
      { ...told, do: 'go', what: ['cook-1'], at: 'floor' },
      { ...told, do: 'leave', what: ['cook-2'], when: 'with' },
      { ...told, do: 'act', what: ['cook-1'] },
      { ...told, do: 'push', to: 'cook-1', when: 'with' },
    ],
  },
  {
    'scenes.1.last.sugar': { at: 'cook-2' },
    'scenes.1.steps': [
      { ...told, do: 'act', what: ['cook-1'] },
      { ...told, do: 'come', what: ['cook-2'], at: 'floor', mood: 'hungry', when: 'with' },
      { ...told, do: 'come', what: ['sugar'], at: 'cook-2', from: 'above', when: 'with' },
      { ...told, do: 'push', to: 'cook-2', when: 'with' },
      { ...told, do: 'shake' },
    ],
    'scenes.2.steps': undefined,
    'scenes.3.last': { sugar: { at: 'bubble' }, bubble: { at: 'corner' } },
    'scenes.3.steps': undefined,
  },
  {
    'scenes.3.main': 'cook-2',
    'scenes.3.last': { sugar: { at: 'cook-2' }, 'cook-2': { at: 'floor', mood: 'hungry' } },
  },
  {
    'places.1.spots.door': 'behind right',
    'scenes.3.main': 'cook-1',
    'scenes.3.last': { 'cook-1': { at: 'corner', mood: 'full' }, bubble: { at: 'door' } },
    'scenes.3.steps': [
      { ...told, do: 'come', what: ['bubble'], at: 'door' },
      { ...told, do: 'leave', what: ['cook-2'], when: 'with' },
      { ...told, do: 'leave', what: ['sugar'], to: 'left' },
    ],
  },
].map((changes) => ({ 'scenes.3.steps': undefined, ...changes }));

/** At the end of every step everybody stands where the search has put him, but who is on his way. */
function standsRight(made: Tale): void {
  const tale = {
    ...made,
    scenes: made.scenes.map((scene, i) => {
      const of = { scene, start: startsOf(made.scenes)[i] ?? {}, duration: scene.duration };
      return { ...scene, steps: timed(of, spentIn(scene, i === 4, look), look, longestStill) };
    }),
  };
  const script = scriptOf(tale, look);
  const file = path.join(dir, 'made.json');
  // What code writes can be read again: so no two steps move one thing at once.
  for (const [one, read] of [
    [tale, readPlan],
    [script, readScript],
  ] as const) {
    writeFileSync(file, JSON.stringify(one));
    read(file);
  }
  const stills = stillsOf(tale, look);
  for (const [i, one] of statesOf(script).entries()) {
    const { steps, duration } = one.scene;
    for (const at of [0, ...steps.map(endOf), duration]) {
      const going = steps.filter((step) => step.at < at && endOf(step) > at).flatMap(thingsIn);
      const begun = tale.scenes[i]?.steps.filter(({ begins }) => begins < at).length ?? 0;
      const stands = (stills[i]?.[begun] ?? []).filter(({ id }) => !going.includes(id));
      const state = stateAt(one, at);
      const seen = [...state.seen].filter((id) => !going.includes(id));
      assert.deepEqual(seen.toSorted(), stands.map(({ id }) => id).toSorted());
      for (const { id, box, mood } of stands) {
        const { left, bottom } = boxOf(state, [id]);
        assert.ok(Math.hypot(left - box.left, bottom - box.bottom) < 1, `${id} at ${String(at)}`);
        assert.equal(standing(state, id).mood, mood);
      }
    }
  }
}

void test('a story is found, checked, mended, cast and worded in calls of their own, and code settles the rest', async (t) => {
  const mended = [...facts.slice(0, 2), 'The gas makes bubbles.', ...facts.slice(3)];
  const lines = [
    'Why does it rise?',
    'Yeast is hungry',
    'It makes gas',
    'Gas blows up',
    'It rises',
  ];
  const wordy = [
    ...lines.slice(0, 4),
    'words that nobody could ever read all of in time '.repeat(3),
  ];
  const claims = [...facts, 'claim'].map((_, i) =>
    i === 2 ? { nr: 3, is: 'limited', say: mended[2] } : { nr: i + 1, is: 'true' },
  );
  const answers = new Map<string, unknown[]>([
    ['You find the story', [idea, { facts: mended, storyline: idea.storylines[0] }]],
    ['You check the logic', [shown('logic')]],
    ['You check claims', [{ claims }]],
    [
      'You turn a storyline',
      [plan({ 'scenes.1.in': 'cellar' }), plan({ 'scenes.1.way.to': 'oven' })],
    ],
    ['You write the words', [{ versions: [wordy, lines] }]],
    ...scenes.map((scene, i): [string, unknown[]] => {
      const steps = plainActs(scene, startsOf(scenes)[i] ?? {});
      const nobody = { steps: [{ do: 'come', what: 'baker', at: 'nowhere', reads: 'x' }] };
      const said = [
        [{ steps }],
        [nobody, { steps: [...steps, { do: 'push', to: 'cook-1', reads: 'x' }] }],
        [shown('acts')],
        [{ steps }],
        [nobody, nobody],
      ];
      const happens = JSON.stringify(`"happens": ${JSON.stringify(scene.happens)}`);
      return [happens.slice(1, -1), said[i] ?? []];
    }),
  ]);
  const requests: string[] = [];
  const server = await startFakeModel((res, _headers, _path, body) => {
    requests.push(body);
    const asked = [...answers].find(([step]) => body.includes(step));
    sendAnswer(res, JSON.stringify(asked?.[1].shift()));
  });
  t.after(server.close);
  const [seconds, brief] = [20, 'x'];
  const run = createRun({
    ...{ kind: 'script', varDir: dir, slug: 'x', brief, secondsAsked: seconds, model: 'any' },
  });
  const model = createModel({
    ...{ apiKey: 'made-up-key', model: 'MiniMax-M3', maxInFlight: 4, endpoint: server.url },
    onCall: run.addCall,
  });

  const { script, told } = await makeStory({
    model,
    run,
    brief,
    seconds,
    look,
    story,
    longestStill,
  });
  assert.deepEqual(readPlan(path.join(run.dir, 'plan.json')), script);
  assert.deepEqual([script.explanation, script.scenes.map(({ text }) => text)], [mended, lines]);
  const long = script.scenes.reduce((sum, { duration }) => sum + duration, 0);
  assert.equal(Math.round(1000 * long), 20_000);
  const mend = requests.find((one) => one.includes('Someone else has checked')) ?? '';
  assert.match(mend, /let what they eat turn into the gas/);
  assert.match(mend, /holds only like this: \\"The gas makes bubbles/);
  const log = JSON.parse(readFileSync(path.join(run.dir, 'log.json'), 'utf8')) as RunLog;
  assert.deepEqual(log.calls.map(({ step }) => step).toSorted(), [
    'acts s1',
    'acts s2',
    'acts s2 again',
    'acts s3',
    'acts s4',
    'acts s5',
    'acts s5 again',
    'cast',
    'cast again',
    'facts',
    'idea',
    'idea mended',
    'logic',
    'words',
  ]);
  assert.match(log.notes.join('\n'), /the acts s5 step was refused twice/);
  assert.match(log.notes.join('\n'), /s3: it begins near, so a step was added: "pull" from 0 to/);
  assert.match(log.notes.join('\n'), /s2: its way in is "slide": "oven" is not seen at the end/);

  const chrome = path.join(import.meta.dirname, 'fixtures/fake-chrome.ts');
  const { page } = await sketchScript({ dir: run.dir, script, look, findings: [], told, chrome });
  assert.ok(readdirSync(path.join(run.dir, 'sketch')).length > 8);
  assert.ok(isTale(script));
  for (const changes of [{}, ...OTHERS]) standsRight(changed(script, changes) as Tale);
  assert.match(readFileSync(page, 'utf8'), /Not taken: "The bet of two breads"/);
});
