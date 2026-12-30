import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, mock, test, type TestContext } from 'node:test';
import { checkPage } from '../src/check.ts';
import { lookAndFix, pageFixer } from '../src/fix.ts';
import { createRun, type RunLog } from '../src/job.ts';
import { lintFindings } from '../src/lint.ts';
import { createModel } from '../src/model.ts';
import { joinPage, readLook, saveScene, type SceneCode, type Stage } from '../src/page.ts';
import type { Plan } from '../src/plan.ts';
import { sendAnswer, startFakeModel } from './fixtures/fake-model.ts';

const dir = mkdtempSync(path.join(tmpdir(), 'cutroom-'));
after(() => {
  rmSync(dir, { recursive: true, force: true });
});

const chrome = path.join(import.meta.dirname, 'fixtures/fake-chrome.ts');
// The stand-in for Chrome runs no script, so the page's own is not fetched.
const online = fetch;
mock.method(globalThis, 'fetch', (...[url, init]: Parameters<typeof fetch>) =>
  typeof url === 'string' && url.startsWith('https://cdn.')
    ? Promise.resolve(new Response())
    : online(url, init),
);
const ids = ['s1', 's2', 's3', 's4'];
const planOf = (names: string[]): Plan => ({
  title: 'A title',
  explanation: ['One', 'So two'],
  example: 'It is in the middle',
  place: 'A field',
  stage: [{ id: 'thing', what: 'A shape', x: 540, y: 960, width: 700, height: 700, scenes: names }],
  scenes: names.map((id, i) => ({
    id,
    start: i * 3,
    duration: 3,
    text: 'Words',
    visual: 'A shape',
    motion: 'It turns',
    says: 1,
    names: [],
  })),
});
const plan = planOf(ids);
const drawing = (part: string) =>
  `<circle id="thing-body" cx="540" cy="960" r="300"/><g id="${part}"></g>`;

/** A scene; `mark` ends in what the stand-in for the page finds in it. The code of a broken one is. */
const sceneOf = (id: string, mark = ''): SceneCode => {
  const calls = [`"#${id}-thing-body", { x: 9`];
  if (mark === 'broken') calls.push(`"#${id}-broken", { scale: 1`);
  const start = String(Number(id.slice(1)) * 3 - 3);
  return {
    id,
    notes: '',
    html: `<p id="${id}-words" class="words">Words</p>${mark && `<b id="${id}-${mark}">x</b>`}`,
    css: mark === 'broken' ? `#${id}-broken { transform: scale(2); }` : '',
    js: calls.map((call) => `tl.to(${call}, duration: 1 }, ${start});`).join('\n'),
  };
};
const answerOf = ({ html, js }: SceneCode) =>
  `\`\`\`html\n${html}\n\`\`\`\n\`\`\`js\n${js}\n\`\`\``;

/** A run whose scenes are written. `reply` answers each call by the scene it is about. */
async function setUp(
  t: TestContext,
  slug: string,
  marks: Record<string, string>,
  reply: (scene: string) => string,
  part = 'thing-mark',
  reel = plan,
) {
  const requests: string[] = [];
  const server = await startFakeModel((res, _headers, _url, body) => {
    requests.push(body);
    sendAnswer(res, reply(/Scene (s\d),/.exec(body)?.[1] ?? ''));
  });
  t.after(server.close);
  const run = createRun({ varDir: dir, slug, brief: 'x', secondsAsked: 12, model: 'MiniMax-M3' });
  const model = createModel({
    apiKey: 'made-up-key',
    model: 'MiniMax-M3',
    maxInFlight: 4,
    endpoint: server.url,
  });
  const stage: Stage = {
    backdrop: '<rect width="1080" height="1920" fill="var(--open-1)"/>',
    things: [{ id: 'thing', svg: drawing(part) }],
  };
  const scenes = new Map(reel.scenes.map(({ id }) => [id, sceneOf(id, marks[id])]));
  for (const code of scenes.values()) saveScene(run.dir, code);
  const options = { model, run, plan: reel, look: readLook(), stage, scenes, chrome };
  const read = (file: string) => readFileSync(path.join(run.dir, file), 'utf8');
  return {
    requests,
    options,
    page: pageFixer({ ...options, cards: new Set() }),
    read,
    log: () => JSON.parse(read('log.json')) as RunLog,
    saved: () => ids.map((id) => read(`scenes/${id}.json`)),
  };
}

void test('a finding in one scene is one new call, and the other scenes stay as they are', async (t) => {
  const marks = { s1: 'crossing', s3: 'unreadable' };
  const { page, requests, saved, log } = await setUp(t, 'one', marks, (id) =>
    answerOf(sceneOf(id)),
  );
  const before = saved();
  await page.fix();

  assert.equal(requests.length, 1);
  assert.match(requests[0] ?? '', /Scene s3,/);
  assert.match(requests[0] ?? '', /s3: warning contrast_aa_failure on b .*at 8\.9 s/);
  const now = saved();
  assert.notEqual(now[2], before[2]);
  assert.deepEqual(now.toSpliced(2, 1), before.toSpliced(2, 1));
  assert.equal(log().scenes['s3']?.end, 'fixed');

  await page.fix([{ scene: 's1', problem: 'the thing is too low' }]);
  assert.equal(log().scenes['s1']?.end, 'changed after the look');
});

const sheet =
  '<svg class="frame" viewBox="0 0 1080 1920"><rect width="1080" height="1920" fill="var(--paper)"/></svg>';

void test('what one moment shows passes, and what lasts is an error', async (t) => {
  const marks = { s1: 'glimpse', s2: 'crossing', s3: 'overflow', s4: 'cut' };
  const { page } = await setUp(t, 'lasting', marks, () => '');
  const found = await page.check();
  assert.deepEqual(
    found.map(({ where, severity, sent }) => [where, severity, sent]),
    [
      ['s3', 'error', true],
      ['s2', 'warning', false],
      ['s4', 'warning', true],
    ],
  );
});

void test('an error in the script of the page is reported', async (t) => {
  const { page } = await setUp(t, 'throws', { s2: 'throws' }, () => '');
  await assert.rejects(page.check(), /page: error page_error: nothing is not defined/);
});

void test('the rules on code find their fault, and pass the right way to write it', () => {
  const stage = { backdrop: '', things: [] };
  const line = '<svg class="frame"><path id="s1-line" class="draw s1-part" d="M0 0L9 9"/></svg>';
  const found = (...codes: Partial<SceneCode>[]) => {
    const names = ['s1', 's2'];
    for (const [i, id] of names.entries()) {
      saveScene(dir, { id, notes: '', html: '', css: '', js: '', ...codes[i] });
    }
    return lintFindings(joinPage(dir, planOf(names), readLook(), stage));
  };
  const lint = (js: string, css = '', html = line) =>
    found({ html, css, js }).map(({ code, severity }) => `${severity} ${code}`);
  const inScenes = (first: Partial<SceneCode>, second: Partial<SceneCode>) =>
    found(first, second).map(({ scene, code }) => `${String(scene)} ${code}`);
  const to = (what: string) => `tl.to("#s1-line", { ${what}, duration: 1 }, 0);`;

  assert.deepEqual(lint(to('stroke: "var(--none)"')), ['warning gsap_undefined_css_variable']);
  assert.deepEqual(lint(to('stroke: "var(--hero)"')), []);

  const css = '.s1-other { opacity: 1; } #s1-line { fill: none; transform: translateX(-50%); }';
  assert.deepEqual(lint(to('x: 9'), css), ['error gsap_css_transform_conflict']);
  assert.deepEqual(lint(`tl.fromTo("#s1-line", { x: 0 }, { x: 9, duration: 1 }, 0);`, css), []);

  // The page's own rule for `.draw` has a list of two.
  assert.deepEqual(lint(to('strokeDasharray: 300')), ['error svg_drawon_css_dasharray_conflict']);
  assert.deepEqual(lint(to('strokeDasharray: "300 300"')), []);
  const steps = (dash: string) =>
    to(`keyframes: [{ strokeDasharray: ${dash} }, { strokeDasharray: 300 }]`);
  assert.deepEqual(lint(steps('300')), ['error svg_drawon_css_dasharray_conflict']);
  assert.deepEqual(lint(steps('"300 300"')), []);
  // The css of one scene does not reach another.
  const dashes = '.thick.s1-arc { stroke-dasharray: 20 20; }';
  const thick = {
    html: '<svg class="frame"><path id="s2-line" class="thick" d="M0 0L9 9"/></svg>',
    js: 'tl.to("#s2-line", { strokeDasharray: 300, duration: 1 }, 3);',
  };
  assert.deepEqual(inScenes({}, { ...thick, css: dashes }), [
    's2 svg_drawon_css_dasharray_conflict',
  ]);
  assert.deepEqual(inScenes({ css: dashes }, thick), []);

  const hide = 'tl.set("#s1-line", { opacity: 0 }, 0);';
  assert.deepEqual(lint(hide), ['warning gsap_timeline_set_initial_hide']);
  assert.deepEqual(lint(hide, '#s1-line { opacity: 0; }'), []);

  const unseen = '#s1-line { opacity: 0; }';
  const reveal = (last: string) =>
    `tl.fromTo("#s1-line", { opacity: 1, x: 0 }, { ${last}, duration: 1 }, 0);`;
  assert.deepEqual(lint(reveal('x: 9'), unseen), [
    'error gsap_cold_seek_hidden_fromto_missing_reveal',
  ]);
  assert.deepEqual(lint(reveal('x: 9, opacity: 1'), unseen), []);
  const from = 'tl.from("#s1-line", { opacity: 0, duration: 1 }, 0);';
  assert.deepEqual(lint(from, unseen), ['error gsap_from_opacity_noop']);
  assert.deepEqual(lint(from), []);

  // The next scene starts at 3 s.
  const leave = 'tl.to("#s1-line", { opacity: 0, duration: 1 }, 2);';
  assert.deepEqual(lint(leave), ['error gsap_exit_missing_hard_kill']);
  assert.deepEqual(lint(`${leave} tl.set("#s1-line", { opacity: 0 }, 3);`), []);
  assert.deepEqual(lint('tl.to("#s1-line", { opacity: 0 }, 2.5);'), []);

  const clip = '<div id="s1-line" class="clip"></div>';
  assert.deepEqual(lint(to('autoAlpha: 0'), '', clip), ['error gsap_animates_clip_element']);
  assert.deepEqual(lint(to('opacity: 0'), '', clip), []);

  const flash = `tl.to("#s1-line", { opacity: 1, duration: 0.5 }, 1);
    tl.to("#s1-line", { opacity: 0, duration: 0.5 }, 2);`;
  const sheetWith = (style: string) =>
    lint(
      flash,
      '',
      `<div id="s1-line" class="frame" style="background: var(--ink)${style}"></div>`,
    );
  assert.deepEqual(sheetWith(''), ['error gsap_fullscreen_overlay_starts_visible']);
  assert.deepEqual(sheetWith('; opacity: 0'), []);
  // The second scene starts at 3 s.
  const later = (first: string) =>
    inScenes(
      {},
      {
        html: '<div id="s2-sheet" class="frame" style="background: var(--ink)"></div>',
        js: `${first} tl.to("#s2-sheet", { opacity: 0, duration: 0.5 }, 5);`,
      },
    );
  const comes = 'tl.to("#s2-sheet", { opacity: 1, duration: 0.5 }, 4);';
  assert.deepEqual(later(comes), ['s2 gsap_fullscreen_overlay_starts_visible']);
  assert.deepEqual(later(`tl.set("#s2-sheet", { opacity: 0 }, 3); ${comes}`), []);
  // GSAP shows the start of a tl.fromTo from the first moment, of two the later one's.
  const between = (from: number, to: number, at: number) =>
    `tl.fromTo("#s2-sheet", { opacity: ${String(from)} }, { opacity: ${String(to)} }, ${String(at)});`;
  assert.deepEqual(later(between(0, 1, 4)), []);
  assert.deepEqual(later(between(0, 1, 4) + between(1, 0, 5)), [
    's2 gsap_fullscreen_overlay_starts_visible',
  ]);

  const further = (at: number) =>
    `${to('x: 9')} tl.to(".s1-part", { x: "+=9", duration: 1 }, ${String(at)});`;
  assert.deepEqual(lint(further(0.5)), ['error gsap_relative_value_second_writer']);
  assert.deepEqual(lint(further(1)), []);

  const twice = '#s1-line #s1-line { fill: none; }';
  assert.deepEqual(lint('', twice), ['error repeated_id_descendant_selector']);
  assert.deepEqual(lint('', '.frame #s1-line { fill: none; }'), []);
  assert.deepEqual(
    inScenes({ css: 'p { opacity: 1 left: 0; }' }, { css: '.s2-part { top: 0; }' }),
    ['s1 css_parse_error'],
  );
  assert.deepEqual(lint('', '#s1-line { opacity: 1; left: 0; content: "a: b"; }'), []);
});

void test('a fault in a picture never costs a scene its fix, unless the fix hides the stage', async (t) => {
  const withPart = (id: string, part: string, mark = ''): SceneCode => {
    const code = sceneOf(id, mark);
    return { ...code, html: `${part}${code.html}` };
  };
  const flawed = (id: string, mark = '') =>
    withPart(id, '<svg class="frame"><text>a</text></svg>', mark);
  const { options, page, requests, saved, log } = await setUp(t, 'flawed', {}, (id) =>
    answerOf(id === 's3' ? withPart(id, sheet) : flawed(id)),
  );
  const broken = flawed('s2', 'overflow');
  options.scenes.set('s2', broken);
  saveScene(options.run.dir, broken);
  await page.fix();
  // It is told both, and the error is cured.
  assert.equal(requests.length, 1);
  assert.match(requests[0] ?? '', /s2: <text> has not the look of the page/);
  assert.equal(log().scenes['s2']?.end, 'fixed');

  const before = saved();
  await page.fix(['s1', 's3'].map((scene) => ({ scene, problem: 'the thing is too low' })));
  assert.equal(log().scenes['s1']?.end, 'changed after the look');
  assert.equal(log().scenes['s3']?.end, 'as written');
  assert.equal(saved()[2], before[2]);
  const left = page.picture();
  assert.deepEqual(
    left.map((one) => one.slice(0, 10)),
    ['s1: <text>', 's2: <text>'],
  );
});

void test('two tries for each scene, all of a round together; the best stays, or a plain card', async (t) => {
  const answers: Record<string, string[]> = {
    s2: ['overflow', '2-overflow'],
    s3: ['cut', 'overflow'],
    s4: [''],
  };
  // The error in the code of s4 hides the others: the page is not opened.
  const marks = { s2: 'overflow', s3: 'overflow', s4: 'broken' };
  const { page, requests, read, saved, log } = await setUp(t, 'two', marks, (id) =>
    answerOf(sceneOf(id, answers[id]?.shift())),
  );
  await page.fix();

  assert.equal(requests.length, 5);
  assert.deepEqual(
    saved().map((file) => (JSON.parse(file) as SceneCode).html.trim()),
    [
      sceneOf('s1').html,
      '<p id="s2-words" class="words headline">Words</p>',
      sceneOf('s3', 'cut').html,
      sceneOf('s4').html,
    ],
  );
  assert.ok(!read('index.html').includes('overflow"'));
  const { checks, scenes, notes } = log();
  assert.equal(checks.filter(({ step }) => step.startsWith('check')).length, 3);
  assert.deepEqual(
    ['s2', 's3', 's4'].map((id) => [scenes[id]?.end, scenes[id]?.tries.map((one) => one.errors)]),
    [
      ['plain card', [1, 1]],
      ['fixed', [0, 1]],
      ['fixed', [0]],
    ],
  );
  assert.equal(notes.length, 1);
  assert.match(notes[0] ?? '', /^s2 is a plain card: .*2 tries:\ns2: error text_box_overflow/);
});

void test('a finding on the shared stage goes to its writer, and the scenes stay as they are', async (t) => {
  const answers = ['<circle id="thing-other" r="300"/>', drawing('thing-mark')];
  const { page, requests, read, saved } = await setUp(
    t,
    'stage',
    {},
    () =>
      `\`\`\`html\n<svg id="backdrop"></svg><svg id="thing">${answers.shift() ?? ''}</svg>\n\`\`\``,
    'thing-overflow',
  );
  const before = saved();
  await page.fix();

  assert.equal(requests.length, 2);
  // Found in all four scenes, told once, by the name its writer gave it.
  assert.equal(requests[0]?.match(/text_box_overflow on #thing-overflow/g)?.length, 1);
  // The first new drawing has lost a part that the scenes move.
  assert.match(requests[1] ?? '', /the html has no \\"#s1-thing-body\\"/);
  assert.deepEqual(saved(), before);
  assert.match(read('index.html'), /id="s4-thing-mark"/);
});

void test('a stage that a scene lies over is a problem of that scene too', async (t) => {
  const { options, page, requests, log } = await setUp(t, 'hidden', {}, (id) =>
    id
      ? answerOf(sceneOf(id))
      : `\`\`\`html\n<svg id="backdrop"></svg><svg id="thing">${drawing('thing-mark')}</svg>\n\`\`\``,
  );
  const code = sceneOf('s3');
  options.scenes.set('s3', { ...code, html: `${sheet}${code.html}` });
  await page.fix([{ scene: 'stage', problem: 'the thing is missing from a scene' }]);

  assert.equal(requests.length, 2);
  assert.match(requests[0] ?? '', /stage: the thing is missing from a scene/);
  assert.match(requests[1] ?? '', /Scene s3,.*s3: the thing is missing from a scene/s);
  assert.equal(log().scenes['s3']?.end, 'changed after the look');
  assert.deepEqual(page.picture(), []);
});

void test('a stage drawn again that spoils the scenes loses to the one before', async (t) => {
  const { options, page, requests, read, saved, log } = await setUp(
    t,
    'spoilt',
    {},
    () =>
      `\`\`\`html\n<svg id="backdrop"></svg><svg id="thing">${drawing('thing-dark')}</svg>\n\`\`\``,
  );
  const before = saved();
  // A label whose part was never there is nothing that the stage's writer can mend.
  const label = '<p id="s2-name" class="tag" data-part="s2-none">Name</p>';
  options.scenes.set('s2', { ...sceneOf('s2'), html: `${sceneOf('s2').html}${label}` });
  await page.fix([{ scene: 'stage', problem: 'the thing is too low' }]);

  assert.equal(requests.length, 2);
  // Its writer is told what the new one did to the scenes.
  assert.match(requests[1] ?? '', /s1: error contrast_aa_failure on #s1-words/);
  assert.match(read('index.html'), /id="s4-thing-mark"/);
  assert.deepEqual(saved(), before);
  assert.equal(log().scenes['stage']?.end, 'as written');
});

void test('plain cards that stand in for scenes with errors are no broken timeline', async (t) => {
  // Half of a reel that is checked in two halves.
  const marks = { s1: 'broken', s2: 'broken', s3: 'broken' };
  const reel = planOf([...ids, 's5', 's6']);
  const { page, requests, log } = await setUp(
    t,
    'cards',
    marks,
    (id) => answerOf(sceneOf(id)),
    'thing-mark',
    reel,
  );
  await page.fix();
  assert.equal(requests.length, 3);
  assert.deepEqual(
    Object.values(log().scenes).map(({ end }) => end),
    ['fixed', 'fixed', 'fixed'],
  );
});

void test('every scene of a long reel is measured', async () => {
  const many = Array.from({ length: 10 }, (_, i) => `s${String(i + 1)}`);
  const long = planOf(many);
  const scenes = new Map(many.map((id) => [id, { ...sceneOf(id, 'unreadable'), js: '' }]));
  for (const code of scenes.values()) saveScene(dir, code);
  const stage = { backdrop: '', things: [{ id: 'thing', svg: drawing('thing-mark') }] };
  joinPage(dir, long, readLook(), stage);
  const found = await checkPage({ dir, plan: long, stage, scenes, chrome });
  assert.deepEqual(new Set(found.map(({ where }) => where)), new Set(many));
});

void test('a look answer that is no list is refused, and the run goes on with the checked page', async (t) => {
  const { options, page, requests, read, log } = await setUp(t, 'look', {}, () => 'Looks good!');
  await page.fix();
  const before = read('index.html');
  await lookAndFix({ ...options, page, say: () => undefined });

  assert.equal(requests.length, 2);
  assert.equal(read('index.html'), before);
  const { look, checks, notes } = log();
  assert.equal(look, null);
  assert.equal(checks.filter(({ step, ok }) => step.startsWith('look') && !ok).length, 2);
  assert.match(notes.join('\n'), /nobody looked at the page: the look step was refused twice/);
});

void test('what the fixes changed is looked at once more, and what they made worse goes back once', async (t) => {
  const listed = (...scenes: string[]) =>
    JSON.stringify(scenes.map((scene) => ({ scene, problem: `a part of ${scene} is gone` })));
  const looks = [listed('s1', 's3'), listed('s3', 'stage'), listed('s3'), listed()];
  // Neither try at s1 can be used, so it stays as it was; the last one at s3 is worse than the first.
  const fixes: Record<string, string[]> = {
    s1: ['overflow', 'overflow'],
    s3: ['crossing', 'overflow'],
  };
  const { options, page, requests, saved, log } = await setUp(t, 'again', {}, (id) =>
    id ? answerOf(sceneOf(id, fixes[id]?.shift())) : (looks.shift() ?? ''),
  );
  await page.fix();
  await lookAndFix({ ...options, page, say: () => undefined });

  const about = requests.map((body) => /Scene (s\d),/.exec(body)?.[1] ?? 'look');
  assert.deepEqual(about.toSorted(), ['look', 'look', 'look', 's1', 's1', 's3', 's3']);
  assert.equal(about.at(-1), 's3');
  assert.match(requests.at(-1) ?? '', /s3: a part of s3 is gone/);

  const second = requests[about.lastIndexOf('look') - 1] ?? '';
  assert.match(second, /s3 was changed for:\\ns3: a part of s3 is gone/);
  const stills = second.matchAll(/"text":"(s\d) at [\d.]+ s, (\w+):"\},\{[^}]*"data":"([^"]+)"/g);
  assert.deepEqual(
    [...stills].map(([, id, when, data = '']) => [
      id,
      when,
      Buffer.from(data, 'base64').includes('id="s3-crossing"'),
    ]),
    [
      ['s3', 'before', false],
      ['s3', 'after', true],
      ['s3', 'before', false],
      ['s3', 'after', true],
    ],
  );
  // The look's own answer is asked for again when it names what it was not shown.
  assert.match(requests[about.lastIndexOf('look')] ?? '', /\\"stage\\" is not one of s3/);

  assert.equal((JSON.parse(saved()[2] ?? '') as SceneCode).html, sceneOf('s3', 'crossing').html);
  const { look, secondLook, steps, scenes } = log();
  assert.deepEqual([look?.length, secondLook?.map(({ scene }) => scene)], [2, ['s3']]);
  assert.deepEqual(
    steps.map(({ step }) => step),
    ['look', 'fix what the look found', 'look after the fixes', 'fix what the second look found'],
  );
  assert.deepEqual(
    ['s1', 's3'].map((id) => [scenes[id]?.end, scenes[id]?.tries.map(({ after }) => after)]),
    [
      ['as written', ['look', 'look']],
      ['changed after the look', ['look', 'second look']],
    ],
  );

  // Nothing is listed, so nothing changes, and nobody looks a second time.
  await lookAndFix({ ...options, page, say: () => undefined });
  assert.equal(requests.length, about.length + 1);
});
