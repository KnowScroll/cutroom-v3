import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { plainActs, scriptOf, timed } from '../src/acts.ts';
import { DEFAULTS } from '../src/config.ts';
import { createRun, type RunLog } from '../src/job.ts';
import { led, settled } from '../src/mend.ts';
import { createModel } from '../src/model.ts';
import { actsFindings, joinPage, readLook, saveScene, type Drawing } from '../src/page.ts';
import { readTweens } from '../src/refusals.ts';
import { plainCard } from '../src/scene.ts';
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
const limits = limitsFor({ ...DEFAULTS, seconds: 20 });
const idea = shown('idea') as {
  facts: { name: string; fact: string }[];
  storylines: { name: string }[];
};
const [names, facts] = [idea.facts.map(({ name }) => name), idea.facts.map(({ fact }) => fact)];
const cast = shown('cast') as { scenes: { says: string[] }[] };
/** As code has it from there on: with the numbers of the facts. */
const numbered = cast.scenes.map(({ says, ...scene }) => {
  return { ...scene, says: says.map((one) => names.indexOf(one) + 1) };
});
const plan = (changes: Changes = {}) => changed({ ...cast, scenes: numbered }, changes) as Plan;

function wrongIn(changes: Changes): string {
  const made = plan(changes);
  const found = planFaults(made, facts);
  if (found.length > 0) return found.join('\n');
  return planFindings(made, { facts, look, limits })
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
  [{ 'scenes.3.says': [2] }, /no scene says sentence 3 of the explanation/],
  [
    { 'cast.1.size': 'number', 'cast.1.moods': { flat: '0', risen: '12,500' } },
    /"dough" shows "12,500" over .*, and no fact has that number/,
  ],
  [
    { 'scenes.4.way': { kind: 'dive', to: 'bubble' } },
    /new pictures come in by dive, dive: take 2 /,
  ],
  [{ 'scenes.4.last': { dough: { at: 'table', mood: 'risen' } } }, /s5: its main one, "boy"/],
  [
    {
      'places.2': { id: 'yard', look: 'x', spots: { stool: 'left', table: 'right' } },
      'scenes.4.in': 'yard',
    },
    /s5 is in "yard": the first and the last scene are in "kitchen", the real place/,
  ],
  [{ 'scenes.3.biggest': false, 'scenes.1.biggest': true }, /s2: "biggest" is \d+% into the reel/],
  [
    { scenes: [...scenes.slice(0, 3), ...[3, 3, 3, 3, 4].map((i) => scenes[i])] },
    /there are 8 scenes: 4 to 7 are asked for/,
  ],
  [
    { 'cast.2.times': 7, 'scenes.1.last': crowd },
    /s2: at its end "cook-\d" stands before the face of "cook-\d": /,
  ],
];

void test('the plan a writer is shown passes the checks, and each kind of fault in one is named', () => {
  assert.equal(wrongIn({}), '');
  for (const [changes, named] of WRONG) assert.match(wrongIn(changes), named);
});

void test('a thing and a spot of one name, and two who hold each other, are read to the end', () => {
  const act = (id: string) => [{ do: 'act' as const, what: [id], how: 'x', reads: 'x' }];
  const text = JSON.stringify(plan());
  // Each spot of the kitchen has the name of the one who stands there.
  const clash = text.replaceAll('"stool"', '"boy"').replaceAll('"table"', '"dough"');
  const read = settled(JSON.parse(clash) as Plan, facts, look.drawing.moods);
  assert.deepEqual(stillsOf(read, look), stillsOf(plan(), look));
  assert.match(read.notes.join('\n'), /"dough" is one of the cast and a spot/);
  const { steps } = led(read, 4, act('boy'));
  const scenes = read.scenes.with(4, { ...read.scenes[4], steps } as Plan['scenes'][number]);
  assert.deepEqual(planFaults({ ...read, scenes }, facts), []);

  const held = { 'scenes.1.last.sugar': { at: 'bubble' }, 'scenes.1.last.bubble': { at: 'sugar' } };
  assert.match(wrongIn(held), /"sugar" is at "bubble" in "last": that is no spot of/);
  assert.ok(led(plan(held), 1, act('sugar')).steps.length > 0);
  assert.ok(stillsOf(plan(held), look).length > 0);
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
    { a: 'middle', b: 'left' },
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
    const scene = { in: 'here', says: [], happens: 'x', main: 'a', last };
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
  // Who holds the sugar is himself taken into a hand, and the sugar too.
  {
    'scenes.3.main': 'bubble',
    'scenes.3.last': {
      ...{ bubble: { at: 'corner' }, 'cook-1': { at: 'bubble', mood: 'full' } },
      sugar: { at: 'bubble' },
    },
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
      const of = {
        ...{ scene, cast: made.cast },
        ...{ start: startsOf(made.scenes)[i] ?? {}, duration: scene.duration },
      };
      return { ...scene, steps: timed(of, spentIn(scene, i === 4, look), look) };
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

/** What somebody holds is where his hand is, and of his two faces one is seen. */
function actsRight(tale: Tale): void {
  const script = scriptOf(tale, look);
  const eyes = (mood: string) =>
    `<g data-mood="${mood}" id="cook-1-eyes-${mood}"><path d="M150 160H230V180Z"/></g>`;
  const cook: Drawing = {
    ...{ id: 'cook-1', view: [0, 0, 380, 464] },
    svg: `<g id="cook-1-arm-right"><path d="M268 262L322 300V310Z"/></g>${eyes('hungry')}${eyes('full')}<g id="cook-1-mouth"><path d="M170 214H210V222Z"/></g>`,
    joints: { 'cook-1-arm-right': [268, 262], 'cook-1-mouth': [190, 218] },
    moods: {
      hungry: { lacks: [], turns: {} },
      full: { lacks: [], turns: { 'cook-1-arm-right': 20 } },
    },
  };
  const stage = { backdrop: '', things: [cook] };
  const all = statesOf(script);
  const [s3, step] = [all[2], script.scenes[2]?.steps.find((one) => one.do === 'act')];
  assert.ok(s3 && step);
  const at = String(s3.scene.start + step.at);
  for (const states of all) {
    const card = plainCard(states, look);
    const deeds = [
      `act.pose("#s3-cook-1", { "arm-right": 60 }, ${at});`,
      `act.rest("#s3-cook-1", ${String(Number(at) + 0.1)});`,
      `act.reach("#s3-cook-1", "mouth", ${String(Number(at) + 0.2)});`,
    ];
    saveScene(dir, { ...card, js: [card.js, ...(states === s3 ? deeds : [])].join('\n') });
  }
  const page = joinPage(dir, script, look, stage);
  const { tweens } = readTweens(page.slice(page.lastIndexOf('<script>')));
  const turnsOf = (target: string) =>
    tweens.flatMap(({ targets, vars: [vars], at }) =>
      targets.includes(target) && vars?.['duration'] ? [[at, vars['rotation'], vars['scale']]] : [],
    );
  const arm = turnsOf('#s3-cook-1-arm-right');
  assert.ok(arm.length > 1, 'to his mouth, and where his new mood has it');
  assert.deepEqual(turnsOf('#hand-s3-sugar-1'), arm);
  const turns = tweens.filter(
    ({ targets, vars: [vars] }) => targets.includes('#s3-cook-1-arm-right') && vars?.['rotation'],
  );
  for (const [i, { at, call }] of turns.entries()) {
    const before = turns[i - 1];
    const until = before ? before.at + Number(before.vars[0]?.['duration'] ?? 0) : 0;
    assert.ok(at > until - 0.001, `${call} at ${String(at)} s begins before the last is over`);
  }
  const [, starts] = /gsap\.set\("#hand-s4-sugar-1", \{.*?"rotation":([-\d.]+)/.exec(page) ?? [];
  assert.equal(Number(starts ?? 0), arm.at(-1)?.[1], 'the next scene goes on from there');
  const faces = tweens.filter(({ targets }) => targets.join().startsWith('#s3-cook-1 [data-'));
  assert.deepEqual(
    faces.map(({ targets, vars }) => [targets.join(), vars[0]?.['opacity']]),
    [
      ['#s3-cook-1 [data-mood]', 0],
      ["#s3-cook-1 [data-mood~='full'],#s3-cook-1 [data-lent~='full']", 1],
    ],
  );
  assert.equal(new Set(faces.map(({ at }) => at)).size, 1, 'at one moment');
  const [wrong] = actsFindings(
    script,
    look,
    stage,
    's3',
    `act.reach("#s3-cook-1", "oven", ${at});`,
  );
  assert.match(wrong ?? '', /"oven" is not seen in the scene at/);
}

void test('a story is found, checked, mended, cast and worded in calls of their own, and code settles the rest', async (t) => {
  const better = idea.facts.with(2, { name: 'stretch', fact: 'The gas makes bubbles.' });
  const mended = better.map(({ fact }) => fact);
  const lines = [
    'Why does it rise?',
    'Yeast is hungry',
    'It makes gas',
    'Gas blows up',
    'It rises',
  ];
  const stressed = lines.with(1, 'Yeast is *hungry*');
  const unnamed = lines.with(1, 'It wants to eat');
  const wordy = [
    ...lines.slice(0, 4),
    'words that nobody could ever read all of in time '.repeat(3),
  ];
  const claims = [...facts, 'claim'].map((_, i) =>
    i === 2 ? { nr: 3, is: 'limited', say: mended[2] } : { nr: i + 1, is: 'true' },
  );
  const byScene = (all: string[]) =>
    Object.fromEntries(all.map((one, i) => [`s${String(i + 1)}`, one]));
  /** Nobody is told to come, to leave or in which mood he is. The other version shows no cause. */
  const deeds = [
    // He stands there already, and has a list of spots.
    { do: 'come', what: ['cook-2'], at: ['floor'], reads: 'steps back' },
    { do: 'act', what: ['cook-1'], how: 'blows', reads: 'x' },
    { do: 'act', what: 'bubble', how: 'swells', reads: 'x' },
  ];
  const others = [{ do: 'act', what: 'bubble', how: 'floats', reads: 'x' }];
  /** The fourth scene says a fact that comes before those of the second and the third. */
  const late = {
    ...{ 'scenes.1.says': ['gas'], 'scenes.2.says': ['stretch'] },
    'scenes.3.says': ['yeast'],
  };
  const answers = new Map<string, unknown[]>([
    ['You find the story', [idea, idea, { facts: better, storyline: idea.storylines[0] }]],
    ['You check the logic', [shown('logic')]],
    ['You check claims', [{ claims }]],
    [
      'You turn a storyline',
      [
        changed(cast, { 'scenes.1.in': 'cellar' }),
        // It can be used, and breaks a scene: the question says a fact already.
        changed(cast, { ...late, 'scenes.0.says': ['yeast'] }),
        changed(cast, { ...late, 'scenes.1.way.to': 'oven' }),
      ],
    ],
    [
      'You write the words',
      [{ versions: [wordy, unnamed, lines].map(byScene) }, { versions: [byScene(stressed)] }],
    ],
    ...scenes.map((scene, i): [string, unknown[]] => {
      const steps = plainActs(scene, startsOf(scenes)[i] ?? {});
      const nobody = { steps: [{ do: 'come', what: 'baker', at: 'nowhere', reads: 'x' }] };
      const said = [
        [{ steps }, { steps }],
        [
          nobody,
          {
            steps: [
              ...steps.map((step) => ({ ...step, mood: undefined })),
              { do: 'push', to: 'cook-1', reads: 'x' },
            ],
          },
        ],
        [shown('acts'), shown('acts')],
        [{ steps: deeds }, { steps: others }],
        [nobody, nobody, nobody],
      ];
      const happens = JSON.stringify(`"happens": ${JSON.stringify(scene.happens)}`);
      return [happens.slice(1, -1), said[i] ?? []];
    }),
  ]);
  /** Of the storylines the third; of all else the version with one of these words, whichever letter it has. */
  const picksIn = (body: string) =>
    body
      .split('## ')
      .slice(1)
      .flatMap((part): object[] => {
        const versions = [...part.matchAll(/Version ([a-z]):((?:(?!Version [a-z]:).)*)/g)];
        const [id = ''] = part.split('\\n');
        const own =
          versions.find(([, , shown = '']) => /cook-1: blows|is hungry/.test(shown)) ?? versions[0];
        // Of what is settled it names a version, too, and there is none.
        const take = id === 'idea' ? 'c' : (own?.[1] ?? 'z');
        const why = `One sees the cause in ${id}.`;
        const change = ['Beat 2: show the hunger.'];
        // As a real model wrote it: what is seen by itself, and what is taken without an "id".
        if (id === 'idea')
          return [
            { id, seen: 'x' },
            { take, why, change },
          ];
        return [{ ...{ id, take, why, seen: 'x' }, ...(id === 'words' && { change }) }];
      });
  const requests: string[] = [];
  const server = await startFakeModel((res, _headers, _path, body) => {
    requests.push(body);
    const asked = [...answers].find(([step]) => body.includes(step));
    const isPick = body.includes('You choose ');
    sendAnswer(res, JSON.stringify(isPick ? picksIn(body) : asked?.[1].shift()));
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

  const { script, told } = await makeStory({ model, run, brief, seconds, look, ...DEFAULTS });
  assert.deepEqual(readPlan(path.join(run.dir, 'plan.json')), script);
  assert.deepEqual([script.explanation, script.scenes.map(({ text }) => text)], [mended, lines]);
  assert.ok(isTale(script));
  assert.equal(script.scenes[1]?.strong, 'hungry');
  actsRight(script);
  assert.deepEqual(
    script.scenes[3]?.steps.map((step) => ('how' in step ? step.how : step.do)),
    ['steps back', 'leave', 'blows', 'leave', 'come', 'swells'],
  );
  const long = script.scenes.reduce((sum, { duration }) => sum + duration, 0);
  assert.equal(Math.round(1000 * long), 20_000);
  const asked = JSON.parse(requests.find((one) => one.includes('You write the words')) ?? '') as {
    messages: { content: string }[];
  };
  const { scenes: worded } = JSON.parse(asked.messages[0]?.content.slice(9) ?? '') as {
    scenes: Record<string, { says?: string }>;
  };
  assert.deepEqual(
    Object.values(worded).map(({ says }) => says),
    ['the question', `${mended[0] ?? ''} ${mended[1] ?? ''}`, mended[2], undefined, mended[3]],
  );
  const mend = requests.find((one) => one.includes('Someone else has checked')) ?? '';
  assert.match(mend, /let what they eat turn into the gas/);
  assert.match(mend, /Beat 2: show the hunger/);
  assert.match(mend, /holds only like this: \\"The gas makes bubbles/);
  const log = JSON.parse(readFileSync(path.join(run.dir, 'log.json'), 'utf8')) as RunLog;
  const steps = log.calls.map(({ step }) => step.replace(/^cast . again/, 'cast again'));
  assert.deepEqual(steps.toSorted(), [
    ...['s1', 's2', 's3', 's4'].flatMap((id) => [`acts ${id} a`, `acts ${id} b`]),
    'acts s5 a',
    'acts s5 a again',
    'acts s5 b',
    'cast a',
    'cast again',
    'cast b',
    'facts',
    'idea a',
    'idea b',
    'idea mended',
    'logic',
    'pick acts',
    'pick idea',
    'words',
    'words mended',
  ]);
  assert.match(log.notes.join('\n'), /the acts s5 a step was refused twice/);
  assert.match(log.notes.join('\n'), /s3: it begins near, so a step was added: "pull" from 0 to/);
  assert.match(log.notes.join('\n'), /s2: its way in is "slide": "oven" is not seen at the end/);

  const chrome = path.join(import.meta.dirname, 'fixtures/fake-chrome.ts');
  const part = { ...script, scenes: script.scenes.slice(0, 3) };
  const sketched = { dir: run.dir, script: part, look, findings: [], told, chrome };
  const { page } = await sketchScript(sketched);
  assert.ok(readdirSync(path.join(run.dir, 'sketch')).length > 8);
  for (const changes of [{}, ...OTHERS]) standsRight(changed(script, changes) as Tale);
  const html = readFileSync(page, 'utf8');
  assert.match(html, /Not taken: "One bubble"/);
  assert.match(html, /Of s4 version [ab] is taken: One sees the cause in s4/);
});
