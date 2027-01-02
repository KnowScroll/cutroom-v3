import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test, type TestContext } from 'node:test';
import { createRun, type RunLog } from '../src/job.ts';
import { createModel } from '../src/model.ts';
import { joinPage, readLook, saveScene, type SceneCode, type Stage } from '../src/page.ts';
import { pickScenes } from '../src/pick.ts';
import { pictureFindings } from '../src/picture.ts';
import { plainCard, writeScene, writeScenes } from '../src/scene.ts';
import { statesOf } from '../src/states.ts';
import { sendAnswer, startFakeModel } from './fixtures/fake-model.ts';
import { scriptOf, turn } from './fixtures/script.ts';

const dir = mkdtempSync(path.join(tmpdir(), 'cutroom-'));
after(() => {
  rmSync(dir, { recursive: true, force: true });
});

const ids = ['s1', 's2', 's3', 's4', 's5', 's6'];
const script = scriptOf(6, {
  s2: { formula: 'a < b', names: [{ text: 'a name', of: 'thing' }] },
  s3: { steps: [turn] },
});
const states = statesOf(script);
const stage: Stage = {
  backdrop: '<rect width="1080" height="1920" fill="var(--open-1)"/>',
  things: [{ id: 'thing', svg: '<circle id="thing-body" class="ink" cx="440" cy="860" r="300"/>' }],
};
const look = readLook();
const chrome = path.join(import.meta.dirname, 'fixtures/fake-chrome.ts');

/** What the step of the third scene asks for. */
const GIVEN =
  'tl.to("#s3-thing", { rotation: -90, svgOrigin: "440 860", duration: 1.5, ease: "power2.inOut" }, 6.5);';

const sceneOf = (i: number): SceneCode => ({
  id: ids[i] ?? '',
  notes: 'Moves: the thing',
  html: `<b id="${ids[i] ?? ''}-own"></b>`,
  css: `.${ids[i] ?? ''}-dot { fill: var(--follow); }`,
  js: `tl.to("#${ids[i] ?? ''}-thing-body", { x: 9, yoyo: true, repeat: 1, duration: 1 }, ${String(i * 3)});${i === 2 ? GIVEN : ''}`,
});
const answerOf = ({ notes, html, css, js }: SceneCode) =>
  `${notes}\n\`\`\`html\n${html}\n\`\`\`\n\`\`\`css\n${css}\n\`\`\`\n\`\`\`js\n${js}\n\`\`\``;

/** The text of a message as the service got it. */
const textOf = (message: unknown) => {
  const { content } = message as { content: string | { text?: string }[] };
  return typeof content === 'string' ? content : content.map(({ text = '' }) => text).join('\n');
};

async function setUp(
  t: TestContext,
  slug: string,
  reply: (res: ServerResponse, body: string, url: string) => void,
  versions = 1,
) {
  const server = await startFakeModel((res, _headers, url, body) => {
    reply(res, body, url);
  });
  t.after(server.close);
  const run = createRun({ varDir: dir, slug, brief: 'x', secondsAsked: 18, model: 'MiniMax-M3' });
  const model = createModel({
    apiKey: 'made-up-key',
    model: 'MiniMax-M3',
    // More than MiniMax ever gets.
    maxInFlight: 10,
    endpoint: server.url,
  });
  model.tries = () => versions;
  return { url: server.url, options: { model, run, script, look, stage } };
}

void test('six scenes are asked for together, four at a time, and joined into one page', async (t) => {
  const held: [string, ServerResponse][] = [];
  let arrived = () => {};
  const { url, options } = await setUp(t, 'six', (res, body, url) => {
    if (url === '/probe') res.end();
    else {
      held.push([/Scene (s\d),/.exec(body)?.[1] ?? '', res]);
      arrived();
    }
  });
  const written = writeScenes({ ...options, pieces: new Map() });
  for (const expected of [4, 4, 4, 3, 2, 1]) {
    while (held.length < expected) await new Promise<void>((resolve) => (arrived = resolve));
    // One more round trip to the server: a call over the limit would have arrived by now.
    await fetch(`${url}/probe`);
    assert.equal(held.length, expected);
    for (const [id, res] of held.splice(0, 1)) {
      const code = sceneOf(ids.indexOf(id));
      const js = code.js.replace('{ x: 9,', '{ x: 9, overwrite: "auto",');
      sendAnswer(res, answerOf({ ...code, js }));
    }
  }
  await written;

  joinPage(options.run.dir, script, look, stage);
  const page = readFileSync(path.join(options.run.dir, 'index.html'), 'utf8');
  assert.deepEqual(page.match(/.*\n.*\n<p class="formula">.*\n.*/g), [
    `<p id="s2-words" class="words headline">Words</p>\n<p id="name-s2-1" class="tag" data-part="s2-thing">a name</p>\n<p class="formula">a &lt; b</p>\n</section>`,
  ]);
  assert.equal(page.match(/gsap\.timeline\(/g)?.length, 1);
  // The page runs its timeline more than once, so no call may take another away.
  assert.equal(page.match(/overwrite: false/g)?.length, 6);
  assert.match(page, /window\.__timelines\["main"\] = tl;/);
  const sections = [...page.matchAll(/<section class="clip" id="(\w+)" data-start="(\d+)"/g)];
  assert.deepEqual(
    sections.map(([, id, start]) => [id, Number(start)]),
    script.scenes.map(({ id, start }) => [id, start]),
  );
  const known = readFileSync(path.join(import.meta.dirname, '../looks/flat-ink.json'), 'utf8');
  const typed = page.match(/#[\da-f]{3,8}\b|\b(?:rgb|hsl)a?\([^)]*\)/gi) ?? [];
  assert.deepEqual(
    typed.filter((colour) => !known.includes(colour)),
    [],
  );
});

void test('a scene refused twice, or whose call fails for good, becomes a plain card', async (t) => {
  const { options } = await setUp(t, 'cards', (res, body) => {
    const id = /Scene (s\d),/.exec(body)?.[1] ?? '';
    if (id === 's5') res.writeHead(400).end('no');
    else sendAnswer(res, id === 's2' ? 'Here is your scene.' : answerOf(sceneOf(ids.indexOf(id))));
  });
  const { cards } = await writeScenes({ ...options, pieces: new Map() });
  assert.deepEqual([...cards].sort(), ['s2', 's5']);

  const page = joinPage(options.run.dir, script, look, stage);
  assert.match(page, /<p id="s2-words" class="words headline">Words<\/p>/);
  const log = JSON.parse(readFileSync(path.join(options.run.dir, 'log.json'), 'utf8')) as RunLog;
  assert.deepEqual(
    ids.filter((id) => log.scenes[id]?.end === 'plain card'),
    ['s2', 's5'],
  );
  assert.match(log.notes.join('\n'), /s2 is a plain card: .*refused twice/);
  assert.match(log.notes.join('\n'), /s5 is a plain card: .*HTTP 400/);
});

void test('the better of two scenes is taken, by who sees both beside each other', async (t) => {
  const pick = (body: string) => {
    const { messages } = JSON.parse(body) as {
      messages: { content: { text?: string; source?: { data: string } }[] }[];
    };
    const parts = messages.flatMap(({ content }) => content);
    const liked = parts.flatMap(({ text = '' }, i) => {
      const [, id, letter] = /^(s\d) (\w) at/.exec(text) ?? [];
      const picture = Buffer.from(parts[i + 1]?.source?.data ?? '', 'base64').toString();
      return id && picture.includes(`${id}-better`) ? [[id, letter] as const] : [];
    });
    return [...new Map(liked)].map(([id, take]) => ({
      id,
      seen: 'a ball',
      take,
      why: 'It is seen.',
    }));
  };
  const answers: Record<string, string[]> = {
    s1: ['<b id="s1-better"></b>', '<b id="s1-other"></b>'],
    s2: ['<b id="s2-other"></b>', '<b id="s2-better"></b>'],
    // One that cannot be used costs a try and no choice.
    s3: ['<p class="words">Words</p>', '<b id="s3-other"></b>'],
  };
  const asked: string[] = [];
  const three = { ...script, scenes: script.scenes.slice(0, 3) };
  const reply = (res: ServerResponse, body: string) => {
    asked.push(body);
    const id = /Scene (s\d),/.exec(body)?.[1] ?? '';
    const html = answers[id]?.shift();
    if (html === undefined) sendAnswer(res, JSON.stringify(pick(body)));
    else sendAnswer(res, answerOf({ ...sceneOf(ids.indexOf(id)), html }));
  };
  const { options } = await setUp(t, 'versions', reply, 2);
  const written = await writeScenes({ ...options, script: three, pieces: new Map() });
  await pickScenes({ ...options, ...written, script: three, chrome });

  assert.equal(asked.length, 7);
  assert.deepEqual(
    ['s1', 's2', 's3'].map((id) => written.scenes.get(id)?.html),
    ['<b id="s1-better"></b>', '<b id="s2-better"></b>', '<b id="s3-other"></b>'],
  );
  const page = joinPage(options.run.dir, three, look, stage);
  assert.deepEqual(page.match(/s\d-(?:better|other)/g), ['s1-better', 's2-better', 's3-other']);
  const log = JSON.parse(readFileSync(path.join(options.run.dir, 'log.json'), 'utf8')) as RunLog;
  assert.deepEqual(
    log.picks.map(({ id, why }) => [id, why]),
    [
      ['s1', 'It is seen.'],
      ['s2', 'It is seen.'],
    ],
  );
});

void test('what a scene may not hold is refused with the exact finding', async (t) => {
  const good = sceneOf(1);
  const calls =
    's2: the js holds only tl.set, tl.to, tl.from and tl.fromTo calls with plain values: no second timeline, variables, loops, functions, sums or comments. Not allowed: ';
  const html =
    'it holds only text and plain tags, values in quotes and without & or \\, no comments';
  const css =
    'it holds only rules like .name { opacity: 1; }, no comments, no @ and no rule inside another';
  const typed = 'write a colour as var(--name), never typed';
  // What a scene has other than the good one, then its finding.
  const refused: [Partial<SceneCode>, string][] = [
    [{ html: '<b id="s3-own"></b>' }, 's2: the id "s3-own" does not start with "s2-"'],
    [
      { js: 'tl.to("#s2-thing", { x: 9, duration: 1.5 }, 5);' },
      's2: tl.to("#s2-thing") runs from 5 s to 6.5 s, outside the scene, which is 3 s to 6 s',
    ],
    [
      { js: `${good.js}\ntl.to("#s2-thing", { x: Math.random() * 9 }, 4);` },
      `${calls}Math.random (line 2)`,
    ],
    [
      { js: `const other = gsap.timeline();\n${good.js}` },
      `${calls}const (line 1), other (line 1), gsap.timeline (line 1)`,
    ],
    [
      { css: '.s2-dot { background: url(https://example.com/a.png); }' },
      's2: "https://example.com/a.png" is outside the page: nothing may be loaded',
    ],
    [
      { js: 'tl.to("#s2-thing", { x: "+=random(-20, 20)" }, 3);' },
      's2: tl.to("#s2-thing"): x may not have random(): give the value itself',
    ],
    [
      { js: 'tl.to("#s2-thing", { clipPath: "circle(random(10,50)% at 50% 50%)" }, 3);' },
      's2: tl.to("#s2-thing"): clipPath may not have random(): give the value itself',
    ],
    [
      { js: 'tl.to("#s2-thing", { x: "calc(random(1,9))" }, 3);' },
      's2: tl.to("#s2-thing"): x may not have random(): give the value itself',
    ],
    [
      { css: '.s2-dot { background: var(--s2-none,url(https://example.com/a.png)); }' },
      's2: "https://example.com/a.png" is outside the page: nothing may be loaded',
    ],
    [
      { css: '.s2-dot { background: linear-gradient(rgba(255,0,0,.5), var(--ink)); }' },
      `s2: background may not have rgba(): ${typed}`,
    ],
    [
      { css: '.s2-dot { filter: drop-shadow(rgba(0,0,0,.3) 0 4px 6px); }' },
      `s2: filter may not have rgba(): ${typed}`,
    ],
    [
      { js: 'tl.set("#s2-thing", { transition: "opacity 1s" }, 3);' },
      's2: tl.set("#s2-thing"): a tween may not change transition',
    ],
    [
      { js: 'tl.to("#s2-thing", { x: 9, stagger: { each: 0.1, repeat: -1 } }, 3);' },
      's2: tl.to("#s2-thing"): stagger must be a number of seconds, or { each: 0.1, from: "start" } with each or amount, and from start, center, edges or end, not {"each":0.1,"repeat":-1}',
    ],
    [
      {
        js: 'tl.to(".s2-dot", { x: 9, stagger: 0.5, repeat: 3 }, 3);',
        html: `${good.html}<p class="s2-dot">a</p><p class="s2-dot">b</p>`,
      },
      's2: tl.to(".s2-dot") runs from 3 s to 7 s, outside the scene, which is 3 s to 6 s',
    ],
    [
      { js: 'tl.to("#s2-thing > *", { x: 9, stagger: 0.5 }, 3);' },
      's2: tl.to("#s2-thing > *") moves "#s2-thing > *": a target is one "#s2-..." or ".s2-...", so give what moves together one class',
    ],
    [
      { js: 'tl.to("#s2-thing", { x: 9, duration: "9" }, 3);' },
      's2: tl.to("#s2-thing"): duration must be a number of seconds, not "9"',
    ],
    [
      { js: 'tl.to("#s2-thing", { x: 9 }, 3) tl.to("#s2-thing", { x: 0 }, 4)' },
      's2: tl.to("#s2-thing") has no ";" after it',
    ],
    [
      { js: 'tl.to("#s2-thing-body", { keyframes: [{ fill: "#fff", duration: 1 }] }, 3);' },
      `s2: tl.to("#s2-thing-body"): fill has "#fff": ${typed}`,
    ],
    [{ html: `${good.html}<!-- words` }, `s2: the html cannot be read at "<!-- words": ${html}`],
    [
      { html: '<!--><img src=https://example.com/a.png>-->' },
      `s2: the html cannot be read at "<!--><img src=https://example.com/a.png>-->": ${html}`,
    ],
    [{ css: '/* dots' }, `s2: the css cannot be read at "/* dots": ${css}`],
    [
      { css: '/* </style><img src=https://example.com/a.png> */' },
      `s2: the css cannot be read at "/* </style><img src=https://example.com/a.png> */": ${css}`,
    ],
    [{ css: '.s2-dot { fill: khaki; }' }, `s2: fill has "khaki": ${typed}`],
    [
      { css: '.s2-dot { fill: var(--khaki); }' },
      's2: fill has "var(--khaki)", and the look has no such colour',
    ],
    [
      { css: '.s2-dot { font-family: "Baloo 2"; }' },
      's2: font-family may not be set: the page has one typeface',
    ],
  ];
  const answers = refused.flatMap(([change]) => {
    const answer = answerOf({ ...good, ...change });
    return [answer, answer];
  });
  const { options } = await setUp(t, 'refused', (res) => {
    sendAnswer(res, answers.shift() ?? '');
  });
  const [, one] = states;
  assert.ok(one);
  for (const [, finding] of refused) {
    await assert.rejects(writeScene({ ...options, states: one }), (e: Error) => {
      assert.ok(
        e.message.split('\n').some((line) => line.startsWith(finding)),
        e.message,
      );
      return true;
    });
  }
});

void test('a text effect that leaves the words hidden goes back, and the page brings them in nowhere', async (t) => {
  const given = sceneOf(1).js;
  const shows = (opacity: number) =>
    `${given}\ntl.fromTo(".s2-words-letter", { opacity: 0 }, { opacity: ${String(opacity)}, duration: 0.2, stagger: 0.02 }, 3);`;
  const late = `tl.fromTo("#s2-words-1, #s2-words-line", { x: 9 }, { x: 0, duration: 0.2, stagger: 1.5 }, 3);`;
  const answers = [`${shows(0)}\n${late}`, shows(1)];
  const requests: string[] = [];
  const { options } = await setUp(t, 'effect', (res, body) => {
    requests.push((JSON.parse(body) as { messages: unknown[] }).messages.map(textOf).join('\n'));
    sendAnswer(res, answerOf({ ...sceneOf(1), js: answers.shift() ?? '' }));
  });
  const [, one] = states;
  assert.ok(one);
  const effect = {
    name: 'typewriter',
    type: 'component',
    source: '<i></i>',
    on: 'letters',
  } as const;
  const made = await writeScene({ ...options, states: one, pieces: [effect] });
  assert.equal(made.js.trim(), shows(1));
  assert.match(
    requests[1] ?? '',
    /s2: tl\.fromTo\("\.s2-words-letter"\): it has to end with opacity: 1/,
  );
  assert.match(
    requests[1] ?? '',
    /s2: tl\.fromTo\("#s2-words-1, #s2-words-line"\): it ends at 4\.7 s/,
  );

  for (const states of statesOf(script)) saveScene(options.run.dir, plainCard(states, look));
  saveScene(options.run.dir, made);
  const page = joinPage(options.run.dir, script, look, stage);
  assert.equal(page.match(/class="s2-words-letter"/g)?.length, 'Words'.length);
  const brought = Array.from(page.matchAll(/tl\.fromTo\("#(s\d)-words/g), ([, id]) => id);
  assert.deepEqual(brought.sort(), ['s3', 's4', 's5', 's6']);
});

void test('a writer gets its own scene with the calls and recipes of its steps, and no other', async (t) => {
  const [, still, turns] = states;
  assert.ok(still && turns);
  const html = '';
  // Too late, then a part of the thing besides the given call: that is the writer's.
  const answers = [
    GIVEN.replace('6.5', '7'),
    `${GIVEN}\ntl.to("#s3-thing-body", { x: 9, yoyo: true, repeat: 1, duration: 1 }, 7);`,
    sceneOf(1).js,
  ];
  const requests: string[] = [];
  const { options } = await setUp(t, 'given', (res, body) => {
    requests.push((JSON.parse(body) as { messages: unknown[] }).messages.map(textOf).join('\n'));
    const js = answers.shift() ?? '';
    sendAnswer(res, answerOf({ ...sceneOf(1), css: '', js, ...(js.includes('s3') && { html }) }));
  });
  const made = await writeScene({ ...options, states: turns });
  assert.equal(
    made.js.trim(),
    `${GIVEN}\ntl.to("#s3-thing-body", { x: 9, yoyo: true, repeat: 1, duration: 1 }, 7);`,
  );
  await writeScene({ ...options, states: still });

  const [first = '', again = '', other = ''] = requests;
  assert.ok(first.includes(`The viewer reads: it falls on its side\n   ${GIVEN}`), first);
  assert.deepEqual(first.match(/^## .*/gm), ['## turn', '## parts']);
  assert.match(again, /tl\.to\("#s3-thing"\) at 7 s is no call of the script on "#s3-thing"/);
  assert.ok(again.includes(`this call of the script is missing: ${GIVEN}`), again);
  assert.doesNotMatch(other, /falls on its side|^## /m);
});

void test('a name, a thing of the page and an empty place are out of reach of a scene', async (t) => {
  const page = (id: string) => `s2: tl.set("#${id}")`;
  const wrong: [Partial<SceneCode>, string][] = [
    [
      { html: `${sceneOf(1).html}<p id="s2-far" class="tag">far</p>` },
      's2: class="tag": the page writes the words and the names: take yours out',
    ],
    [
      { html: `${sceneOf(1).html}<p id="s2-words">Words</p>` },
      's2: id="s2-words": the page writes the words and the names: take yours out',
    ],
    [
      { js: 'tl.set("#s2-words", { opacity: 0 }, 3);' },
      's2: tl.set("#s2-words"): the html has no "#s2-words"',
    ],
    [{ js: 'tl.set("#name-s2-1", { opacity: 0 }, 3);' }, page('name-s2-1')],
    [
      { js: 'tl.to("#s2-thing", { opacity: 0, duration: 1 }, 3);' },
      's2: tl.to("#s2-thing") at 3 s is no call of the script on "#s2-thing": take it out',
    ],
  ];
  const answers = wrong.flatMap(([change]) => {
    const answer = answerOf({ ...sceneOf(1), ...change });
    return [answer, answer];
  });
  const { options } = await setUp(t, 'reach', (res) => {
    sendAnswer(res, answers.shift() ?? '');
  });
  const [, one] = states;
  assert.ok(one);
  for (const [, finding] of wrong) {
    await assert.rejects(writeScene({ ...options, states: one }), ({ message }: Error) => {
      assert.ok(
        message.split('\n').some((line) => line.startsWith(finding)),
        message,
      );
      return true;
    });
  }
});

void test('what a scene hides, repeats or turns around the wrong point is found in its code', () => {
  const shared = {
    stage:
      '<g id="s2-disc"><circle id="s2-disc-body" cx="540" cy="1000" r="200" fill="var(--hero)"/></g><g id="s2-arm"><path id="s2-arm-line" fill="none" stroke="var(--ink)" d="M540 1000L800 900"/></g>',
    backdrop: '<rect width="1080" height="1920" fill="var(--open-1)"/>',
  };
  const svg = (inside: string) => `<svg class="frame" viewBox="0 0 1080 1920">${inside}</svg>`;
  const wall = '<rect id="s2-a" x="0" y="600" width="1080" height="900" fill="var(--paper)"/>';
  const found: [Partial<SceneCode>, string][] = [
    [
      { js: 'tl.to("#s2-disc-body", { rotation: -130, svgOrigin: "540 1000", duration: 1 }, 3);' },
      '"#s2-disc-body" is left at rotation -130, and the next scene has it as it is drawn',
    ],
    [
      { html: svg('<circle id="s2-a" cx="540" cy="1000" r="200" fill="var(--hero)"/>') },
      '"#s2-a" is "#s2-disc-body" of the stage drawn again',
    ],
    [{ html: svg(wall) }, '"#s2-a" hides "#s2-disc", "#s2-arm": take it out'],
    [
      {
        html: `<div id="s2-a" class="s2-sheet"></div>${svg('')}`,
        css: '.s2-sheet { position: absolute; inset: 0; background: var(--paper); }',
      },
      '"#s2-a" hides the place, "#s2-disc", "#s2-arm": take it out',
    ],
    [
      { html: svg('<path id="s2-a" class="thick" stroke="var(--hero)" d="M450 1000H620"/>') },
      '"#s2-a": var(--hero) on var(--hero), so nobody can see it',
    ],
    [
      {
        html: svg('<g id="s2-a"><path id="s2-b" class="ink" d="M0 0H9V9Z"/></g>'),
        css: '#s2-a { opacity: 0; }',
        js: 'tl.to("#s2-b", { opacity: 1 }, 3);',
      },
      '"#s2-a" is at opacity 0 and no call shows it',
    ],
    [
      {
        html: svg(
          '<g class="s2-b"><path id="s2-a" class="draw" pathLength="100" d="M60 700H900"/></g>',
        ),
        js: 'tl.fromTo(".s2-b", { strokeDashoffset: 110 }, { strokeDashoffset: 0, duration: 1 }, 3);',
      },
      '"#s2-a": class="draw" hides a line until a call brings its own strokeDashoffset to 0',
    ],
    [
      {
        html: svg('<path id="s2-a" class="arrow draw" d="M60 700H900"/>'),
        js: 'tl.to("#s2-a", { strokeDashoffset: 0, duration: 1 }, 3);',
      },
      '"#s2-a": a dash of 100 shows only pieces of the line',
    ],
    [
      { js: 'tl.to("#s2-disc", { rotation: 40, transformOrigin: "540px 900px" }, 3);' },
      '"#s2-disc": transformOrigin "540px 900px" counts from the corner of the thing itself',
    ],
    [{ html: svg('<text x="9" y="9">far</text>') }, '<text> has not the look of the page'],
  ];
  const good = {
    html: svg('<path id="s2-a" class="thick" stroke="var(--follow)" d="M450 1000H620"/>'),
    css: '',
    js: 'tl.to("#s2-arm", { rotation: 40, svgOrigin: "540 1000" }, 3);',
  };
  assert.deepEqual(pictureFindings('s2', good, shared), []);
  // A small sign in the colour of the lines that it ends on can be seen.
  const legs = '<path class="thick" stroke="var(--other)" d="M540 900H796V708"/>';
  const sign =
    '<path id="s2-a" class="ink" fill="none" stroke="var(--other)" d="M772 900V876H796"/>';
  const cornered = { ...shared, stage: shared.stage + legs };
  assert.deepEqual(pictureFindings('s2', { ...good, html: svg(sign) }, cornered), []);
  const clipped = { ...good, html: svg(`<g clip-path="url(#s2-hole)">${wall}</g>`) };
  assert.deepEqual(pictureFindings('s2', clipped, shared), []);
  for (const [change, finding] of found) {
    const all = pictureFindings('s2', { ...good, ...change }, shared);
    assert.equal(all.length, 1, all.join('\n'));
    assert.ok(all[0]?.startsWith(`s2: ${finding}`), all[0]);
  }
});

void test('a movement too fast to follow is found by its way on the frame, an entrance is not', () => {
  const shared = {
    stage: '<g id="s2-arm"><path id="s2-arm-line" class="thick" d="M540 1000H840"/></g>',
    backdrop: '',
  };
  const found = (js: string) => pictureFindings('s2', { html: '', css: '', js }, shared);
  const turn = (seconds: number) =>
    `tl.to("#s2-arm-line", { rotation: -360, svgOrigin: "540 1000", duration: ${String(seconds)} }, 3);`;
  assert.deepEqual(found(turn(1)), [
    's2: tl.to("#s2-arm-line") turns it 360 degrees, its far end 1885 px in 1 s, too fast to follow: give it, and all that moves with it, 1.9 s or more, or make its way shorter',
  ]);
  assert.deepEqual(found(turn(1.9)), []);
  const back = 'keyframes: [{ x: 300, y: 400, duration: 0.5 }, { x: 0, y: 0, duration: 0.5 }]';
  assert.match(found(`tl.to("#s2-arm-line", { ${back} }, 3);`).join(), /moves it 1000 px in 1 s/);
  const hidden = 'tl.fromTo("#s2-arm-line", { x: -500, opacity: 0 }, { x: 0, opacity: 1 }, 3);';
  assert.deepEqual(found(`${hidden}\ntl.from("#s2-arm-line", { y: 1000 }, 4);`), []);
});

void test('a scene with a fault in its picture goes back once, and the answer with fewer faults is used; all are kept', async (t) => {
  const requests: string[] = [];
  const lost = (id: string) => `<p id="s2-${id}" style="opacity: 0">b</p>`;
  const html = `<svg class="frame"><text x="9" y="9">a</text></svg>\n${lost('name')}`;
  // The model often leaves out the first fence.
  const answer = `Moves: nothing\n\n${html}\n\`\`\`\n\n\`\`\`js\n\`\`\``;
  const twoNew = `${lost('one')}${lost('two')}`;
  const bothOldAndOneNew = `${html}${lost('one')}`;
  const answers = [answer, answer, answerOf({ ...sceneOf(1), html: twoNew })];
  const { options } = await setUp(t, 'wish', (res, body) => {
    requests.push(body);
    sendAnswer(res, answers.shift() ?? answerOf({ ...sceneOf(1), html: bothOldAndOneNew }));
  });
  const [, one] = states;
  assert.ok(one);
  const made = await writeScene({ ...options, states: one });
  assert.deepEqual([made.notes, made.html], ['Moves: nothing', html]);
  assert.equal(requests.length, 2);
  assert.match(requests[1] ?? '', /<text> has not the look of the page/);
  const { dir: folder } = options.run;
  const log = JSON.parse(readFileSync(path.join(folder, 'log.json'), 'utf8')) as RunLog;
  assert.equal(readFileSync(path.join(folder, log.checks[0]?.answer ?? ''), 'utf8'), answer);

  // What a fix was told of and still has does not send it back, but weighs.
  const findings = log.checks[0]?.findings ?? [];
  const fix = { code: made, findings, crops: [] };
  const fixed = await writeScene({ ...options, states: one, fix });
  assert.equal(requests.length, 4);
  assert.equal(fixed.html, twoNew);
});
