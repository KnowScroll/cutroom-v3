import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { withBack } from '../src/camera.ts';
import { followed, followPoints, type Shown } from '../src/follow.ts';
import { lintFindings } from '../src/lint.ts';
import { callsOf, movesFindings, written } from '../src/moves.ts';
import { joinPage, readLook, saveScene } from '../src/page.ts';
import { readTweens } from '../src/refusals.ts';
import { joined, type Script, type Step, type Way } from '../src/script.ts';
import { statesOf } from '../src/states.ts';

const look = readLook();
const reads = 'it goes there';
const script = (
  first: string[],
  ...scenes: { steps: Step[]; names?: [string, string][] }[]
): Script =>
  joined(
    {
      title: 'A title',
      explanation: ['One', 'So two'],
      scenes: scenes.map(() => ({ says: [1], text: 'Words', duration: 4 })),
    },
    {
      place: 'a wall',
      points: {
        left: [220, 1200],
        right: [860, 1200],
        top: [360, 700],
        foot: { x: 'top', y: 'left' },
        rim: { on: 'ring', at: 30 },
        east: { on: 'ring', at: 0 },
      },
      things: [
        { id: 'body', kind: 'shape', points: ['left', 'right', 'top'], look: 'filled' },
        { id: 'height', kind: 'line', points: ['top', 'foot'], look: 'thick' },
        {
          id: 'corner',
          kind: 'angle',
          points: ['right', 'foot', 'top'],
          size: [40, 40],
          look: 'thin',
        },
        { id: 'flag', kind: 'object', points: ['top'], size: [80, 60], look: 'a flag' },
        { id: 'ring', kind: 'circle', points: ['left'], size: [200, 200], look: 'thin' },
        {
          ...{ id: 'ways', kind: 'line', points: ['foot', 'right'], look: 'thin arrows' },
          ...{ times: 3, by: [0, 60] },
        },
        {
          id: 'opening',
          kind: 'angle',
          points: ['east', 'left', 'rim'],
          size: [40, 40],
          look: 'thin',
        },
      ],
      scenes: scenes.map(({ steps, names = [] }, i) => ({
        first: i === 0 ? first : undefined,
        main: ['body'],
        steps,
        names: names.map(([text, of]) => ({ text, of })),
      })),
    },
  );

void test('all that is made of a point goes with it, and the next scene begins where one ends', () => {
  const [one, two] = followed(
    script(
      ['body', 'height', 'corner', 'flag', 'ring', 'opening'],
      {
        steps: [
          { at: 1, seconds: 1, do: 'travel', what: ['top'], to: [720, 800], reads },
          { at: 2, seconds: 1, do: 'travel', what: ['rim'], to: 215, reads },
        ],
      },
      { steps: [] },
    ),
    look,
  );
  assert.ok(one?.follow && two);
  const { frames, parts } = one.follow;
  assert.deepEqual([frames[0], frames.at(-1)], [30, 90], 'nothing changes outside the travels');
  const valueOf = (find: string, frame: number) =>
    parts.find((part) => part.find === find)?.to[frames.indexOf(frame)];
  // Half of the time is half of the way.
  assert.equal(valueOf('#s1-body-shape', 45), 'M220 1200L860 1200L540 750Z');
  assert.equal(valueOf('#s1-height-shape', 45), 'M540 750L540 1200');
  assert.equal(valueOf('#s1-corner-shape', 45), 'M580 1200L580 1160L540 1160');
  assert.equal(valueOf('#s1-flag > g', 45), 'matrix(1 0 0 1 180 50)');
  const signs = parts.find(({ find }) => find === '#s1-opening-shape')?.to ?? [];
  assert.ok(signs.length > 0 && !signs.some((d) => d.includes('L')), 'no corner flashes up at 90°');
  assert.match(signs.at(-1) ?? '', / 0 1 0 /, 'past 180° it grows on, on the same side');

  for (const { find, set, to } of parts) {
    const next: Shown | undefined = two.things.find(
      ({ id }) => find === `#s1-${id}-shape` || find === `#s1-${id} > g`,
    );
    assert.equal(to.at(-1), next?.[set], find);
  }
});

/** The calls that its first scene is given, as they are written. */
const callsIn = (first: string[], steps: Step[]) => {
  const [one] = statesOf(script(first, { steps }));
  assert.ok(one);
  return { one, js: [...callsOf(one, look).values()].flat().map(written) };
};

void test('what turns around a point on its way goes with that point, however its call eases', () => {
  const steps: Step[] = [
    { at: 1, seconds: 1, do: 'travel', what: ['left'], to: [460, 1200], reads },
    { at: 1, seconds: 1, do: 'turn', what: ['ring'], around: 'left', by: -90, reads },
    { at: 3, seconds: 0.5, do: 'turn', what: ['ring'], around: 'left', by: 45, reads },
  ];
  const [one] = followed(script(['ring'], { steps }), look);
  const parts = one?.follow?.parts.map(({ find, to }) => [find, to[0], to.at(-1)]);
  const group = ['g:has(> #s1-ring)', 'translate(0 0)', 'translate(240 0)'];
  assert.deepEqual(parts, [group], 'the ring itself is not drawn anew');
  const { js } = callsIn(['ring'], steps);
  assert.equal(js.length, 2);
  for (const call of js) assert.match(call, /svgOrigin: "220 1200"/);
});

void test('many alike are one path, and all of them follow a point', () => {
  const made = script(['height'], {
    steps: [{ at: 1, seconds: 1, do: 'travel', what: ['top'], to: [360, 900], reads }],
  });
  const things = made.things.map((one) =>
    one.id === 'height' ? { ...one, times: 2, by: [100, 0] as [number, number] } : one,
  );
  const [scene] = followed({ ...made, things }, look);
  const { to = [] } = scene?.follow?.parts.find(({ find }) => find === '#s1-height-shape') ?? {};
  assert.equal(to[0], 'M360 700L360 1200M460 700L460 1200');
  assert.equal(to.at(-1), 'M360 900L360 1200M460 900L460 1200');
});

void test('a call says where a thing goes when that is where it began', () => {
  const { js } = callsIn(
    ['flag'],
    [
      { at: 0.5, seconds: 1, do: 'move', what: ['flag'], to: [600, 900], scale: 0.5, reads },
      { at: 2, seconds: 1, do: 'move', what: ['flag'], to: [360, 700], scale: 1, reads },
    ],
  );
  assert.match(js[1] ?? '', /\{ x: 0, y: 0, scale: 1, /);
});

void test('all else grows faint for a moment, but not what leaves meanwhile, and no call may differ', () => {
  const { one, js } = callsIn(
    ['body', 'flag', 'ring'],
    [
      { at: 1, seconds: 2, do: 'point-out', what: ['body'], reads },
      { at: 1.5, seconds: 1, do: 'leave', what: ['flag'], reads },
    ],
  );
  assert.match(js[0] ?? '', /^tl\.to\("#s1-ring", \{ keyframes: \[\{ opacity: 0\.35, /);
  const foundIn = (text: string) => movesFindings(one, look, readTweens(text).tweens);
  assert.deepEqual(foundIn(js.join('\n')), []);
  assert.equal(foundIn(js.join('\n').replace('opacity: 0.35', 'opacity: 0')).length, 2);
});

void test('the page shows the same at a moment whichever way it got there', () => {
  const written = new Map<string, string>();
  const document = {
    querySelector: (find: string) => ({
      children: [],
      setAttribute: (_: string, value: string) => written.set(find, value),
    }),
  };
  let follower: { at: number } = { at: NaN };
  const tl = { fromTo: (target: { at: number }) => (follower = target) };
  // As in the page, where it is only its text.
  const inPage = runInNewContext(`(${String(followPoints)})`, { document }) as typeof followPoints;
  const part = { find: '#a', set: 'd' as const, to: ['at 30', 'at 31', 'at 32', 'at 50'] };
  assert.equal(inPage(tl, [{ frames: [30, 31, 32, 50], parts: [part] }], 30).length, 1);
  for (const [frame, value] of [
    [50, 'at 50'],
    [31, 'at 31'],
    [40, 'at 32'],
    [31.9999, 'at 32'],
    [30, 'at 30'],
  ] as const) {
    follower.at = frame;
    assert.equal(written.get('#a'), value);
  }
});

void test('the page brings the start of a scene, its copies and its names', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'cutroom-'));
  after(() => {
    rmSync(dir, { recursive: true, force: true });
  });
  const made = script(
    ['body', 'ways'],
    {
      steps: [
        { at: 0.5, seconds: 1, do: 'move', what: ['body'], to: [540, 1000], scale: 0.5, reads },
        { at: 2, seconds: 1, do: 'copy', what: 'body', as: 'twin', to: [700, 1000], reads },
      ],
      names: [['a copy', 'twin']],
    },
    {
      steps: [{ at: 1, seconds: 1, do: 'draw', what: ['height'], reads }],
      names: [
        ['shape', 'body'],
        ['height', 'height'],
      ],
    },
  );
  for (const { id } of made.scenes) {
    saveScene(dir, { id, notes: '', html: '', css: '', js: '' });
  }
  const page = joinPage(dir, made, look, {
    backdrop: '<rect width="1080" height="1920" fill="var(--open-1)"/>',
    things: [
      {
        id: 'body',
        svg: '<polygon class="ink" id="body-shape" fill="var(--hero)" points="1,2 3,4 5,6"></polygon>',
      },
      { id: 'height', svg: '<line id="height-shape" class="thick" x1="4" y1="5"/>' },
      { id: 'ways', svg: '<path id="ways-shape" class="arrow" d="M1 2L3 4"/>' },
    ],
  });
  const lineOf = (start: string) => page.split('\n').find((line) => line.startsWith(start));
  const body = 'fill="var(--hero)" pathLength="100" d="M220 1200L860 1200L360 700Z"/></g></g>';
  // The copy is there from the start, where its original is when it comes out of it.
  assert.equal(
    lineOf('<g id="s1-twin"'),
    `<g id="s1-twin" opacity="0"><g transform="matrix(0.5 0 0 0.5 270 525)"><path class="ink" id="s1-twin-shape" ${body}`,
  );
  assert.ok(lineOf('tl.set("#s1-twin", {"opacity":1}, 2);'));
  // What one scene has left is how the next begins; the body has its place back to front.
  assert.equal(
    lineOf('<g id="s2-body"'),
    `<g id="s2-body"><g transform="matrix(0.5 0 0 0.5 270 525)"><path class="ink" id="s2-body-shape" ${body}`,
  );
  assert.match(lineOf('<g id="s2-twin"') ?? '', /<g transform="matrix\(0\.5 0 0 0\.5 430 525\)">/);
  assert.match(
    lineOf('<g id="s2-height"') ?? '',
    /^<g id="s2-height"><g [^>]*><path id="s2-height-shape" class="draw thick" fill="none"/,
  );
  // A path has one head, so of many arrows each is a path.
  assert.match(
    lineOf('<g id="s1-ways"') ?? '',
    /<g id="s1-ways-shape" class="arrow" fill="none">(<path pathLength="100" d="M[^M]*"\/>){3}<\/g>/,
  );
  // A name comes with its part.
  assert.equal(
    lineOf('<p id="name-s2-1"'),
    '<p id="name-s2-1" class="tag" data-part="s2-body">shape</p>',
  );
  assert.match(
    lineOf('<p id="name-s2-2"') ?? '',
    /data-part="s2-height" style="opacity: 0">height</,
  );
  assert.match(lineOf('tl.to("#name-s2-2"') ?? '', /"opacity":1,.*, 5\);$/);
  assert.deepEqual(lintFindings(page), []);
});

void test('a change of picture lies over the start of the next scene, and a plain cut adds nothing', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'cutroom-'));
  after(() => {
    rmSync(dir, { recursive: true, force: true });
  });
  const made = script(['flag'], { steps: [] }, { steps: [] }, { steps: [] });
  const { dive, slide } = look.motion.ways;
  for (const { id } of made.scenes) {
    const html = `<b id="${id}-dot"></b>`;
    const js = id === 's2' ? `tl.set("#s2-dot", { opacity: 0 }, ${String(4 + dive.lands)});` : '';
    saveScene(dir, { id, notes: '', html, css: '', js });
  }
  const stage = { backdrop: '<path id="backdrop-hill" d="M0 0H9V9Z"/>', things: [] };
  const pageWith = (...ways: (Way | undefined)[]) => {
    const scenes = made.scenes.map((scene, i) => ({ ...scene, way: ways[i] }));
    return joinPage(dir, { ...made, scenes }, look, stage);
  };
  const plain = pageWith();
  assert.equal(pageWith(undefined, { kind: 'cut' }, { kind: 'cut' }), plain);
  assert.ok(!plain.includes('place-'));

  const page = pageWith(undefined, { kind: 'dive', to: 'flag' }, { kind: 'slide', side: 'right' });
  const seen = (id: string) =>
    new RegExp(` id="${id}" data-start="(.+?)" data-duration="(.+?)"`)
      .exec(page)
      ?.slice(1)
      .map(Number);
  // One is there until the other is; in a slide both are.
  assert.deepEqual(seen('s1'), [0, 4 + dive.out.seconds]);
  assert.deepEqual(seen('s2'), [4 + dive.out.seconds, 4 - dive.out.seconds + slide.seconds]);
  assert.deepEqual(seen('s3'), [8, 4]);
  for (const id of ['s1', 's2', 's3']) {
    assert.deepEqual(seen(`place-${id}`), seen(id));
    assert.ok(page.includes(`id="place-${id}-hill"`));
  }
  const { tweens } = readTweens(page.slice(page.lastIndexOf('<script>')));
  const hidden = tweens.filter(({ targets }) => targets.includes('#s2-dot')).map(({ at }) => at);
  assert.deepEqual(
    hidden,
    [4, 4 + dive.lands],
    'hidden by its writer, it is so from the first frame',
  );
  const words = tweens.flatMap(({ targets, at }) =>
    targets.join().includes('-words') ? [[targets.join(), at]] : [],
  );
  assert.deepEqual(
    words,
    [
      ['#s2-words', 4 + dive.lands],
      ['#s3-words', 8 + slide.lands],
    ],
    'the first are there at once, the others come when the picture has landed',
  );
  const moved = (id: string, at: number) =>
    tweens.find((one) => one.at === at && one.targets.join().startsWith(`#${id},`))?.vars.at(-1);
  // What the camera dives at stays where it is, at (360, 700), while all around it grows.
  const { x, y, scale } = moved('s1', 4) ?? {};
  assert.equal(scale, dive.out.scale);
  assert.equal(540 + (360 - 540) * dive.out.scale + Number(x), 360);
  assert.equal(960 + (700 - 960) * dive.out.scale + Number(y), 700);
  assert.deepEqual([moved('s2', 8)?.['x'], moved('s3', 8)?.['x']], [-1080, 0]);
  // Its new scene comes from 1080 px to the right, and what is carried stands where it stood.
  const carries = pageWith(undefined, { kind: 'carry', to: 'flag' });
  assert.match(carries, /'s2-flag'\]", \{"x":-1080,"y":0,"scaleX":1,"scaleY":1,"rotation":0\}/);
  assert.match(carries, /tl\.set\("\[data-way='s1-flag'\]", \{ opacity: 0 \}, 4\);/);
  // By a group with an id the checks of the picture would take that for the thing.
  assert.match(
    carries,
    /data-free="s2" style="overflow: visible">[^]*?<g data-way="s2-flag"><g id="s2-flag"/,
  );
  assert.deepEqual(lintFindings(page), []);
});

void test('the camera goes near without an edge, no name stays behind, and it goes back for the next scene', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'cutroom-'));
  after(() => {
    rmSync(dir, { recursive: true, force: true });
  });
  const steps: Step[] = [
    { at: 1, seconds: 0.8, do: 'push', to: 'ring', reads },
    { at: 2, seconds: 0.4, do: 'shake', reads },
    { at: 2.6, seconds: 0.9, do: 'point-out', what: ['ring'], reads },
  ];
  const names: [string, string][] = [['flag', 'flag']];
  const { script: made } = withBack(
    script(['flag', 'ring'], { steps, names }, { steps: [], names }),
    look,
  );
  for (const { id } of made.scenes) {
    const html = `<svg><g id="${id}-own"></g></svg>`;
    saveScene(dir, { id, notes: '', html, css: '', js: '' });
  }
  const page = joinPage(dir, made, look, { backdrop: '', things: [] });
  assert.match(page, /id="camera-s1"[^]*id="s1-own"[^]*?<\/div>\n<p id="s1-words"/);
  const { tweens } = readTweens(page.slice(page.lastIndexOf('<script>')));
  const views = (id: string) =>
    tweens
      .filter(({ targets }) => targets.join().startsWith(`#camera-${id},`))
      .map(({ at, vars }) => {
        const { x, y, scale } = vars.at(-1) ?? {};
        return [at, scale, x, y];
      });
  const { nearest: scales, shake, back } = look.motion.camera;
  const [nearest = 1] = scales;
  // In the middle of the room the ring would leave a gap at the left: so the frame stays at the edge.
  const left = 540 * (nearest - 1);
  const [upper, lower] = look.room.clear;
  const middle = (upper.top + look.room.words + look.room.gap + lower.bottom) / 2;
  const down = middle - (960 + (1200 - 960) * nearest);
  const [push, hit, rest] = views('s1');
  assert.deepEqual(push, [1, nearest, left, down]);
  assert.deepEqual(hit?.slice(0, 2), [2, nearest * shake.nearer]);
  assert.deepEqual(rest?.slice(1), push.slice(1), 'a jolt ends as it began');
  assert.deepEqual(views('s2'), [
    [4, nearest, left, down],
    [4, 1, 0, 0],
  ]);
  assert.deepEqual(
    tweens.flatMap(({ targets, at, vars }) =>
      targets.join().startsWith('#name-') ? [[targets.join(), at, vars.at(-1)?.['opacity']]] : [],
    ),
    [
      ['#name-s1-1', 1, 0],
      ['#name-s2-1', Number((4 + back - look.motion.leave.seconds).toFixed(3)), 1],
    ],
    'the flag is out of sight while the camera is near: nothing brings its name back before',
  );
  const [pull] = made.scenes[1]?.steps ?? [];
  assert.deepEqual([pull?.do, pull?.at, pull?.seconds], ['pull', 0, back], 'the script says so');
  assert.deepEqual(lintFindings(page), []);
});
