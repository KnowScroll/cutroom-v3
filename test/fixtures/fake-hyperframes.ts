import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pieces } from './catalogue.ts';

// Stands in for the HyperFrames CLI: every search finds the whole fixture catalogue, a check finds
// what the ids in the page say, in the shapes of hyperframes@0.8.34's report, and a render makes a
// video of the size and length that the page gives.
const off = ['HYPERFRAMES_NO_TELEMETRY', 'DO_NOT_TRACK', 'HYPERFRAMES_SKIP_SKILLS'];
if (off.some((name) => process.env[name] !== '1')) throw new Error('telemetry is not off');

const [command, what] = process.argv.slice(2);
if (command === 'catalog') {
  const results = pieces.map(({ name, type, description, tags }) => ({
    name,
    type,
    title: name,
    description,
    tags,
  }));
  console.log(JSON.stringify({ query: what, tier: 'words', total: results.length, results }));
} else if (command === 'add') {
  const piece = pieces.find(({ name }) => name === what);
  if (!piece) throw new Error(`no piece ${String(what)}`);
  const written = Object.entries(piece.files).map(([file, source]) => {
    const target = path.resolve('compositions', file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, source);
    return target;
  });
  console.log(JSON.stringify({ ok: true, name: piece.name, written }));
} else if (command === 'check') {
  const page = readFileSync('index.html', 'utf8');
  type Part = 'lint' | 'layout' | 'contrast';
  const found: Record<Part, object[]> = { lint: [], layout: [], contrast: [] };
  let errors = 0;
  // It measures contrast at five of its moments, however many it is given.
  const at = /--at=([\d.,]+)/.exec(process.argv.join(' '))?.[1]?.split(',').map(Number) ?? [];
  const measured = at.filter(
    (_, i) =>
      at.length <= 5 || [0, 1, 2, 3, 4].some((n) => Math.floor((n * (at.length - 1)) / 4) === i),
  );
  const sections = page.matchAll(
    /<section[^>]* id="(\w+)" data-start="([\d.]+)" data-duration="([\d.]+)"[\s\S]*?<\/section>/g,
  );
  for (const [i, [section, scene, start, duration]] of [...sections].entries()) {
    const time = Number(start) + 1.5;
    const marks = section.matchAll(/id="([\w-]+-(broken|advice|overflow|cut|unreadable|dark))"/g);
    for (const [, id = '', kind] of marks) {
      const say = (part: Part, code: string, severity: string, more: object) => {
        if (severity === 'error') errors += 1;
        found[part].push({ code, severity, message: `${code} in ${id}`, time, ...more });
      };
      const element = { selector: `#${id}`, containerSelector: '#root', text: 'Words' };
      if (kind === 'broken') {
        say('lint', 'gsap_from_opacity_noop', 'error', { selector: `#${id}`, time: 0 });
      } else if (kind === 'advice') {
        say('lint', 'overlapping_gsap_tweens', 'warning', { selector: `#${id}`, time: 0 });
      } else if (kind === 'overflow') say('layout', 'text_box_overflow', 'error', element);
      else if (kind === 'cut') say('layout', 'canvas_overflow', 'warning', element);
      else if (
        !measured.some((one) => one >= Number(start) && one < Number(start) + Number(duration))
      ) {
        continue;
      } else if (kind === 'dark') {
        // Behind the words of the scene.
        say('contrast', 'contrast_aa_failure', 'error', { selector: `#${String(scene)}-words` });
      } else {
        // It names an element by its path in the page, so only the time says which scene.
        const selector = `div > section:nth-of-type(${String(i + 1)}) > b`;
        const colours = { fg: 'rgb(91,124,240)', bg: 'rgb(63,70,200)' };
        say('contrast', 'contrast_aa_failure', 'error', { selector, text: scene, ...colours });
      }
    }
  }
  // It takes a timeline for broken when nothing changes from its first moment to its last.
  const starts = [...page.matchAll(/^tl\..*, ([\d.]+)\);$/gm)].map(([, one]) => Number(one));
  if (!starts.some((one) => one > Math.min(...at) && one <= Math.max(...at))) {
    errors += 1;
    const selector = '[data-composition-id]';
    const message = 'Timeline did not advance under seek';
    found.layout.push({ code: 'sweep_static', severity: 'error', time: 0, selector, message });
  }
  // An error in the code, and it never opens the page.
  if (found.lint.some((one) => 'severity' in one && one.severity === 'error')) {
    found.layout = found.contrast = [];
  }
  const part = (findings: object[]) => ({ ok: findings.length === 0, findings });
  const report = {
    ok: errors === 0,
    lint: part(found.lint),
    runtime: part([]),
    layout: part(found.layout),
    motion: part([]),
    contrast: part(found.contrast),
  };
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = errors === 0 ? 0 : 1;
} else if (command === 'snapshot') {
  const args = process.argv.slice(2).join(' ');
  if (process.env['GEMINI_API_KEY'] !== undefined || !args.includes('--describe false')) {
    throw new Error('the stills would be sent to another service');
  }
  if (!args.includes('--no-end')) throw new Error('there would be one still too many');
  // It empties its folder first. Its stills say what page they are of.
  rmSync('snapshots', { recursive: true, force: true });
  mkdirSync('snapshots');
  const times = /--at ([\d.,]+)/.exec(args)?.[1]?.split(',') ?? [];
  for (const [i, time] of times.entries()) {
    const name = `frame-${String(i).padStart(2, '0')}-at-${time}s.png`;
    writeFileSync(path.join('snapshots', name), readFileSync('index.html'));
  }
} else if (command === 'render') {
  const args = process.argv.slice(2).join(' ');
  if (!args.includes('--no-best-effort')) throw new Error('a page that never starts would pass');
  const page = readFileSync('index.html', 'utf8');
  if (page.includes('unrenderable')) {
    for (let i = 1; i <= 100; i += 1) console.error(`[INFO] line ${String(i)}`);
    console.error('Render failed\n\n   Composition has zero duration.');
    process.exit(1);
  }
  // Its video says what fake-ffprobe finds in it.
  const [width, height, duration] = ['width', 'height', 'duration'].map((name) =>
    Number(new RegExp(`data-${name}="([\\d.]+)"`).exec(page)?.[1]),
  );
  const [, fps, file = ''] = /--fps (\d+).* --output (\S+)/.exec(args) ?? [];
  writeFileSync(file, JSON.stringify({ width, height, duration, fps: Number(fps) }));
} else throw new Error(`not a command this tool may run: ${String(command)}`);
