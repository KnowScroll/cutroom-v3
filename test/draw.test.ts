import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, mock, test, type TestContext } from 'node:test';
import { drawStage, readDrawing, readDrawings, subjectsOf } from '../src/draw.ts';
import { createRun, type RunLog } from '../src/job.ts';
import { createModel } from '../src/model.ts';
import { joinPage, readLook, saveScene } from '../src/page.ts';
import { sendAnswer, startFakeModel } from './fixtures/fake-model.ts';
import { scriptOf } from './fixtures/script.ts';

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
/** One thing of 600 by 600 px, its middle at (440, 860), and the place. */
const script = scriptOf(2);
const look = readLook();

const file = (name: string, size: string, inside: string) =>
  `\`\`\`svg\n<!-- file: ${name}.svg -->\n<svg viewBox="0 0 ${size}">${inside}</svg>\n\`\`\``;
const place = file(
  'backdrop',
  '1080 1920',
  '<rect width="1080" height="1920" fill="var(--open-1)"/>',
);
/** A drawing of the thing that is known by the name of its one part. */
const thing = (part: string) =>
  file('thing', '600 600', `<circle id="thing-${part}" class="ink" cx="300" cy="300" r="300"/>`);
const UNUSABLE = file('thing', '600 600', '<image href="a.png"/>');
/** Without the space in "1080 1920" its line is ten million px long. */
const ENDLESS = file('thing', '600 600', '<path class="fine" d="M0 0L10801920 5"/>');

/** Of a message: a text or a picture. */
interface Part {
  text?: string;
  source?: { data: string };
}

interface Asked {
  text: string;
  /** What the pictures show; the stand-in for Chrome answers with the source of its page. */
  pictures: string[];
}

/** Draws the script with a model that gives these drawings of the thing and takes the last of each. */
async function draw(t: TestContext, drawings: string[], change: string[] = []) {
  const asked: Asked[] = [];
  const server = await startFakeModel((res, _headers, _url, body) => {
    const { messages } = JSON.parse(body) as {
      messages: { content: string | Part[] }[];
    };
    const parts = messages.flatMap(({ content }): Part[] =>
      typeof content === 'string' ? [{ text: content }] : content,
    );
    const text = parts.map((one) => one.text ?? '').join('\n');
    const pictures = parts.flatMap(({ source }) =>
      source ? [Buffer.from(source.data, 'base64').toString()] : [],
    );
    asked.push({ text, pictures });
    if (text.includes('Describe backdrop')) sendAnswer(res, 'Medium: cut paper.\n\nA quiet field.');
    else if (text.includes('Describe thing')) sendAnswer(res, 'A round thing from the front.');
    else if (pictures.length > 0) {
      const offered = text.matchAll(/^(\w+): .*\nFrom the left: .*(\w)$/gm);
      const picks = [...offered].map(([, id, take]) => ({
        ...{ id, take, change: id === 'thing' ? change : [] },
      }));
      sendAnswer(res, JSON.stringify(picks));
    } else sendAnswer(res, text.includes('backdrop.svg') ? place : (drawings.shift() ?? ''));
  });
  t.after(server.close);
  const run = createRun({ varDir: dir, slug: 'draw', brief: 'x', secondsAsked: 6, model: 'any' });
  const model = createModel({
    ...{ apiKey: 'made-up-key', model: 'MiniMax-M3', maxInFlight: 4 },
    endpoint: server.url,
  });
  const options = { model, run, script, look, chrome };
  const { stage, returned } = await drawStage(options);
  const log = JSON.parse(readFileSync(path.join(run.dir, 'log.json'), 'utf8')) as RunLog;
  return { asked, options, stage, returned, notes: log.notes };
}

void test('one look takes the better try of each, and a broken one goes back once', async (t) => {
  const note = 'The left arm floats: move it under the body.';
  const answers = [thing('one'), thing('two'), thing('mended')];
  const { asked, stage, returned } = await draw(t, answers, [note]);
  // Two descriptions, two tries of each, one look, one return.
  assert.equal(asked.length, 8);
  const tries = asked.filter(({ text }) => text.startsWith('The medium of the whole film: cut'));
  assert.equal(tries.length, 4);
  assert.equal(tries.filter(({ text }) => text.includes('A round thing')).length, 2);
  // A sheet for the place and one for the thing, then one still of both in their places.
  const [seen] = asked.filter(({ pictures }) => pictures.length > 0);
  assert.equal(seen?.pictures.length, 3);

  const { text = '' } = asked.at(-1) ?? {};
  assert.ok(text.startsWith(`1. ${note}`), text);
  assert.match(text, /file: thing\.svg/);
  assert.match(stage.things[0]?.svg ?? '', /id="thing-mended"/);
  assert.equal(returned.get('thing'), 1);
});

void test('a drawing that cannot be used costs a try, not the reel', async (t) => {
  const second = await draw(t, [ENDLESS, thing('good')]);
  assert.equal(second.asked.length, 7);
  assert.match(second.stage.things[0]?.svg ?? '', /id="thing-good"/);

  const none = await draw(t, [UNUSABLE, UNUSABLE, UNUSABLE]);
  assert.match(none.asked.at(-1)?.text ?? '', /could not be used:\n[^]*simpler form/);
  assert.deepEqual(none.stage.plain, ['thing']);
  assert.match(none.notes.join('\n'), /^thing is a plain shape, for nobody could draw it/m);
});

void test('no part of a drawing has the name of another thing', () => {
  const [one] = script.things;
  assert.ok(one);
  const [, subject] = subjectsOf({ ...script, things: [one, { ...one, id: 'thing-lid' }] });
  assert.ok(subject);
  for (const part of ['lid', 'lid-knob']) {
    const { drawing, faults } = readDrawing(thing(part), subject, look);
    assert.equal(drawing, undefined);
    assert.match(faults.join(), new RegExp(`"thing-${part}" is taken by another thing`));
  }
});

void test('the drawings of a script reach the page in their places, and are drawn only once', async (t) => {
  // It leaves some of its viewBox empty, more to the right and below.
  const small = '<circle id="thing-body" class="ink" cx="250" cy="250" r="240"/>';
  const answer = file('thing', '600 600', small);
  const { asked, options } = await draw(t, [answer, answer]);
  const calls = asked.length;
  const given = readDrawings(path.join(options.run.dir, 'drawings.json'));
  const { stage } = await drawStage({ ...options, given });
  assert.equal(asked.length, calls);

  for (const { id } of script.scenes) {
    saveScene(options.run.dir, { id, notes: '', html: '', css: '', js: '' });
  }
  const page = joinPage(options.run.dir, script, look, stage);
  assert.match(page, /<rect [^>]*width="1080" height="1920" fill="var\(--open-1\)"/);
  // It is laid into its whole box, from (140, 560) to (740, 1160).
  const [, numbers = ''] =
    /<g class="drawing" transform="matrix\(([^)]*)\)"><circle[^>]*id="s2-thing-body"/.exec(page) ??
    [];
  const [wide = 0, , , high = 0, right = 0, down = 0] = numbers.split(' ').map(Number);
  assert.deepEqual([wide * 250 + right, high * 250 + down].map(Math.round), [440, 860]);
  assert.ok(wide === high && wide * 480 > 580 && wide * 480 <= 600, numbers);
});
