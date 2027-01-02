import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, mock, test, type TestContext } from 'node:test';
import { drawStage, named, readDrawing, readDrawings, subjectsOf } from '../src/draw.ts';
import { createRun, type RunLog } from '../src/job.ts';
import { createModel } from '../src/model.ts';
import { attribute } from '../src/outline.ts';
import { inMood, joinPage, readLook, saveScene } from '../src/page.ts';
import { seenShapes } from '../src/picture.ts';
import type { Tag } from '../src/refusals.ts';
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
const EYES = '<circle cx="200" cy="200" r="20"/><circle cx="400" cy="200" r="20"/>';
const MOUTH = '<path id="thing-mouth" class="fine" d="M200 400L400 400"/>';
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

/**
 * Draws the script with a model that gives these drawings of the thing. It takes the one that has
 * `liked` in it, else the last.
 */
async function draw(t: TestContext, drawings: string[], change: string[] = [], liked = 'mended') {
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
    if (text.includes('Describe backdrop')) sendAnswer(res, 'A quiet field.');
    else if (text.includes('Describe thing')) sendAnswer(res, 'A round thing from the front.');
    else if (pictures.length > 0) {
      const offered = text.matchAll(/^(\w+): .*\nFrom the left: .*(\w)$/gm);
      const cells = [...pictures.join('').matchAll(/<b>(\w)<\/b>((?:(?!<b>)[^])*)/g)];
      const better = cells.find(([cell]) => cell.includes(liked))?.[1];
      const picks = [...offered].map(([, id, last]) => ({
        ...{ id, seen: 'a: a ball; b: a plate', why: 'It is round.' },
        take: (id === 'thing' && better) || last,
        change: id === 'thing' ? change : [],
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
  return { asked, options, stage, returned, notes: log.notes, picks: log.picks };
}

void test('one look takes the better try of each, and a broken one goes back once', async (t) => {
  const note = 'The left arm floats: move it under the body.';
  const answers = [thing('one'), thing('two'), thing('mended')];
  const { asked, stage, returned } = await draw(t, answers, [note]);
  // Two descriptions, two tries of each, one look, one return, one look at what came back.
  assert.equal(asked.length, 9);
  const about = 'thing.svg, viewBox 0 0 600 600: A round thing';
  assert.equal(asked.filter(({ text }) => text.startsWith(about)).length, 2);
  // A sheet for the place and one for the thing, then one still of both in their places.
  const [seen] = asked.filter(({ pictures }) => pictures.length > 0);
  assert.equal(seen?.pictures.length, 3);

  const { text = '' } = asked.at(-2) ?? {};
  assert.ok(text.startsWith(`1. ${note}`), text);
  assert.match(text, /file: thing\.svg/);
  assert.match(stage.things[0]?.svg ?? '', /id="thing-mended"/);
  assert.equal(returned.get('thing'), 1);

  // Of bands no wider than their outline one sees the outline alone.
  const band = (y: string) => `<path class="ink" fill="var(--paper)" d="M0 ${y}H600v9H0Z"/>`;
  const dark = file(
    'thing',
    '600 600',
    `<g transform="rotate(45 300 300)">${['290', '299', '308'].map(band).join('')}</g>`,
  );
  const bands = await draw(t, [dark, dark, thing('mended')]);
  assert.match(bands.asked.at(-2)?.text ?? '', /^1\. thing: its outline, [^]* covers \d\d% of it/);
  assert.match(bands.stage.things[0]?.svg ?? '', /id="thing-mended"/);
});

void test('a repaired drawing that is not the better one is not taken', async (t) => {
  const answers = [thing('one'), thing('two'), thing('mended')];
  const { asked, stage, notes, picks } = await draw(t, answers, ['Make it rounder.'], 'two');
  assert.match(stage.things[0]?.svg ?? '', /id="thing-two"/);
  const last = picks.at(-1);
  assert.deepEqual([last?.id, last?.why], ['thing', 'It is round.']);
  assert.ok(last?.repaired && last.repaired !== last.take);
  assert.match(notes.join('\n'), /^thing is the drawing before its repair[^]*It is round/m);
  // Whoever picks sees both and is not told which of them is the repair.
  const { text = '', pictures = [] } = asked.at(-1) ?? {};
  assert.match(pictures.join(''), /thing-mended/);
  assert.doesNotMatch(text, /repair|mended|before/i);
});

void test('a mended drawing changes a colour only where a note asks for it', async (t) => {
  const inColour = (colour: string, arm: string) => {
    const paint = `class="ink" fill="var(--${colour})"`;
    const body = `<circle id="thing-body" ${paint} cx="300" cy="300" r="300"/>`;
    return file('thing', '600 600', `${body}<path id="thing-arm" ${paint} d="${arm}"/>`);
  };
  const first = inColour('warm-1', 'M100 100L200 100L200 300Z');
  const mended = inColour('other', 'M100 200L200 200L200 400Z');
  const paints = async (note: string) => {
    const { stage } = await draw(t, [first, first, mended], [note], 'M100 200L');
    const svg = stage.things[0]?.svg ?? '';
    assert.match(svg, /d="M100 200L/);
    return svg.match(/(?<=fill="var\(--)[\w-]+/g);
  };
  assert.deepEqual(await paints('The dark arm floats: move it down.'), ['warm-1', 'warm-1']);
  assert.deepEqual(await paints('The orange hat is lost: move it up.'), ['warm-1', 'warm-1']);
  assert.deepEqual(await paints('It has to be green.'), ['other', 'other']);
});

void test('a thing has no ground of its own', () => {
  const [subject] = subjectsOf(script, look).filter(({ id }) => id === 'thing');
  assert.ok(subject);
  const ground = '<rect width="600" height="600" fill="var(--cold-1)"/>';
  const band = '<path d="M0 100L600 90L600 200L0 210Z" fill="var(--plain-1)"/>';
  const partsOf = (inside: string) =>
    readDrawing(file('thing', '600 600', inside), subject, look).drawing?.svg.match(/<\w+/g);
  const arrow = '<path class="ink" d="M0 0L600 300L0 600Z" fill="var(--strong)"/>';
  assert.deepEqual(partsOf(`<g id="thing-back">${ground}${band}</g>${band}${arrow}`), ['<path']);
  // A body of its own stays, though it goes from edge to edge without an outline.
  const beam = '<path d="M0 100L600 90L600 200L0 210Z" fill="var(--paper)"/>';
  assert.deepEqual(partsOf(ground + beam + arrow), ['<path', '<path']);
  // Seen in a frame it is what the thing shows, and under a small sign it is the thing.
  const frame = '<rect class="ink" width="600" height="600" rx="60" fill="none"/>';
  assert.deepEqual(partsOf(ground + frame), ['<rect', '<rect']);
  const sign = '<circle class="ink" cx="300" cy="300" r="90" fill="var(--strong)"/>';
  assert.deepEqual(partsOf(ground + sign), ['<rect', '<circle']);
});

void test('a drawing that cannot be used costs a try, not the reel', async (t) => {
  const place = subjectsOf(script, look).find(({ isPlace }) => isPlace);
  assert.ok(place);
  const { drawing, faults } = readDrawing(ENDLESS.replaceAll('thing', place.id), place, look);
  assert.equal(drawing, undefined);
  assert.match(faults.join(), /reaches far outside/);

  const second = await draw(t, [ENDLESS, thing('good')]);
  assert.equal(second.asked.length, 7);
  assert.match(second.stage.things[0]?.svg ?? '', /id="thing-good"/);

  const none = await draw(t, [UNUSABLE, UNUSABLE, UNUSABLE]);
  assert.match(none.asked.at(-1)?.text ?? '', /could not be used:\n[^]*simpler form/);
  assert.deepEqual(none.stage.plain, ['thing']);
  assert.match(none.notes.join('\n'), /^thing is a plain shape, for nobody could draw it/m);
});

void test('an answer refused for its form is still drawn, and nothing that could do harm comes with it', async (t) => {
  const subject = subjectsOf(script, look).find(({ id }) => id === 'thing');
  assert.ok(subject);
  const lid = '<path id="c-lid" fill="var(--strong-hidden)" d="M0 0L600 0L300 300Z"/>';
  const odd = `<defs><clipPath id="c"><rect width="9" height="9"/></clipPath></defs><style>.ink{stroke:#000}</style>${lid}`;
  const { drawing, mended = [] } = readDrawing(file('thing', '600 600', odd), subject, look);
  const { svg = '' } = drawing ?? {};
  assert.match(svg, /^<path [^>]*id="thing-c-lid" fill="var\(--strong\)" [^>]*>$/);
  assert.match(mended.join('\n'), /strong-hidden[^]*<clipPath>, <style> is not one of the plain/);

  const body = '<circle id="thing-body" class="ink" cx="300" cy="300" r="300"';
  const bad = [
    `${body} onclick="go()"/>`,
    `${body} style="fill:url(//a.example/x)"/>`,
    `${body}/><script>go()</script><image href="//a.example/x.png"/>`,
    // The page's own attribute in the value of another one, which hid what follows from the check.
    `${body.replace('ink', 'ink data-mood="a')} onclick=go() x="/>`,
    `${body.replace('ink', 'ink data-mood=')} style="mask-image:image-set('//a.example/x' 1x)" x="1"/>`,
  ];
  const { stage, notes } = await draw(
    t,
    bad.slice(0, 3).map((inside) => file('thing', '600 600', inside)),
  );
  assert.deepEqual(stage.plain, []);
  assert.match(notes.join('\n'), /^thing is the best of what was refused/m);
  const asked = bad.map((inside) => file('thing', '600 600', inside));
  assert.ok(asked.every((text) => !readDrawing(text, subject, look).drawing));
  const last = asked.map((text) => readDrawing(text, subject, look, true));
  for (const made of [stage.things[0], ...last.map(({ drawing }) => drawing)]) {
    assert.match(made?.svg ?? '', /id="thing-body"/);
    assert.doesNotMatch(made?.svg ?? '', /on\w+=|url|script|image|href|example/);
  }
});

void test('no part of a drawing has the name of another thing', () => {
  const [one] = script.things;
  assert.ok(one);
  const [, subject] = subjectsOf({ ...script, things: [one, { ...one, id: 'thing-lid' }] }, look);
  assert.ok(subject);
  for (const part of ['lid', 'lid-knob']) {
    const { drawing, mended = [] } = readDrawing(thing(part), subject, look);
    assert.match(drawing?.svg ?? '', new RegExp(`id="thing-its-${part}"`));
    assert.match(mended.join(), new RegExp(`"thing-${part}" is taken by another thing`));
  }
});

void test('a mood changes only the parts that differ', () => {
  const body = '<circle id="thing-body" class="ink" cx="300" cy="300" r="300"/>';
  const arm = (turn: string) =>
    `<g id="thing-arm-left" data-joint="100 300"${turn}><g><path d="M80 300L120 300L100 500Z"/></g></g>`;
  const inMoods = (of: string[]) =>
    of.map((mood) => `<g data-mood="${mood}">${MOUTH}</g>`).join('');
  const subject = {
    ...{ id: 'thing', look: 'x', size: [600, 600] as [number, number], taken: [] },
    moods: { calm: 'smiles', glad: 'laughs', sad: 'weeps' },
  };
  const read = (inside: string) =>
    readDrawing(file('thing', '600 600', body + inside), subject, look);
  const { drawing, faults } = read(inMoods(['glad', 'calm']) + arm(' data-turn="glad 170"'));
  assert.ok(drawing);
  assert.match(faults.join('\n'), /^thing: nothing in it is different in the mood "sad", weeps/m);

  const copy = named(drawing, 'other');
  const mouths = (svg: string) =>
    [...svg.matchAll(/data-mood="(\w+)"[^>]*>/g)].flatMap(([tag, mood]) =>
      tag.includes('opacity="0"') ? [] : [mood],
    );
  const glad = inMood(copy, 'glad').svg;
  assert.deepEqual([copy.svg, glad, inMood(copy, 'sad').svg].map(mouths), [
    ['calm'],
    ['glad'],
    ['calm'],
  ]);
  const turned = '<g id="other-arm-left"><g transform="rotate(170 100 300)"><g>';
  assert.ok(glad.includes(turned), glad);
  // Without the turn and with the same mouth hidden it is the first one again, to the digit.
  const back = glad
    .replace(turned, '<g id="other-arm-left"><g>')
    .replace('</g></g></g>', '</g></g>');
  assert.equal(inMood({ ...copy, svg: back }, 'calm').svg, copy.svg);

  const stiff = read(
    inMoods(['glad', 'sad']) + arm('').replace('data-joint', 'data-turn="glad 9" x'),
  );
  assert.match(stiff.faults.join('\n'), /thing-arm-left cannot turn[^]*"calm" has no thing-mouth/);
  assert.deepEqual(mouths(stiff.drawing?.svg ?? ''), ['glad']);
});

void test('whatever the answer, each mood shows one pair of eyes and one mouth', () => {
  const moods = { hungry: 'mouth down', full: 'laughs' };
  const size: [number, number] = [600, 600];
  const subject = { id: 'thing', look: 'x', size, taken: [], moods };
  const eyes = `<g id="thing-eyes">${EYES}</g>`;
  const group = (mood: string, inside: string, more = '') =>
    `<g data-mood="${mood}"${more}>${inside}</g>`;
  const both = eyes + MOUTH;
  const hungry = group('hungry', both);
  const old = (mood: string) => both.replace(/(?<=id="[^"]*)(?=")/g, `-${mood}`);
  const drawn = [
    group(' Full ', both) + hungry,
    both + group('full', both),
    eyes + MOUTH + hungry + group('full', both),
    hungry + group('happy', both),
    hungry + group('full', eyes),
    hungry + group('full', eyes + MOUTH + MOUTH),
    hungry + group('full', both, ' style="display:none" opacity="0"'),
    hungry + group('full', `${eyes}<g id="thing-mouth"/>`),
    group('hungry full', eyes) + group('hungry', MOUTH),
    old('full') + old('hungry'),
    both,
    // Here nobody can say which face belongs to which mood: one is seen in both.
    group('hungry', both + group('full', both)),
    hungry + group('full', both + MOUTH.replace('mouth', 'mouth-2')),
    group('hungry', EYES + MOUTH) + group('full', both),
    group('sad', both) + group('happy', both),
  ];
  const read = (inside: string) => {
    const body = '<circle id="thing-body" class="ink" cx="300" cy="300" r="300"/>';
    return readDrawing(file('thing', '600 600', body + inside), subject, look).drawing;
  };
  for (const inside of drawn) {
    const drawing = read(inside);
    assert.ok(drawing, inside);
    for (const mood of Object.keys(moods)) {
      const { seen } = seenShapes(inMood(drawing, mood).svg);
      const isEye = (tag: Tag) => attribute(tag, 'r') === '20';
      const isMouth = (tag: Tag) => attribute(tag, 'class') === 'fine';
      const counts = [isEye, isMouth].map((is) => seen.filter(is).length);
      assert.deepEqual(counts, [2, 1], `${mood}: ${inside}`);
    }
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
