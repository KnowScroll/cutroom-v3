// Makes a vertical reel with HyperFrames, with MiniMax-M3 as the driver and the maker (no Claude in the loop).
//
//   node make-reel.mjs "<what the reel is about>" [--name <slug>] [--seconds 20] [--rounds 3] [--effort medium] [--quality standard]
//
// Steps: M3 plans the reel, M3 writes the HyperFrames composition (index.html), `hyperframes check` findings go back
// to M3 until the check is clean (at most --rounds), M3 looks at still frames once and may revise, then the render.
// The reel has no sound. Output: reels/<slug>/out.mp4, with plan.json and log.json beside it.
//
// The key is read from MINIMAX_API_KEY in the file named by MINIMAX_ENV_FILE (default: the cutroom-v2 .env). It is
// never printed and never handed to the HyperFrames processes.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, parseEnv } from 'node:util';

const HERE = dirname(fileURLToPath(import.meta.url));
const HF_DIST = join(HERE, 'node_modules', 'hyperframes', 'dist');
const HF_CLI = join(HF_DIST, 'cli.js');
const MINIMAX_URL = 'https://api.minimax.io/anthropic/v1/messages';
const MODEL = 'MiniMax-M3';

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    name: { type: 'string' },
    seconds: { type: 'string', default: '20' },
    rounds: { type: 'string', default: '3' },
    effort: { type: 'string', default: 'medium' },
    quality: { type: 'string', default: 'standard' },
  },
});
const brief = positionals.join(' ').trim();
if (!brief) throw new Error('Give the brief: node make-reel.mjs "<what the reel is about>"');
const seconds = Number(opt.seconds), maxRounds = Number(opt.rounds);
if (!(seconds >= 5 && seconds <= 90)) throw new Error('--seconds must be between 5 and 90');
if (!Number.isInteger(maxRounds) || maxRounds < 0) throw new Error('--rounds must be a whole number');
const slug = (opt.name ?? brief).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
if (!slug) throw new Error('--name must contain letters or digits');

const envFile = process.env.MINIMAX_ENV_FILE ?? 'C:/Users/XZNON/cutroom-v2/.env';
const apiKey = parseEnv(readFileSync(envFile, 'utf8')).MINIMAX_API_KEY;
if (!apiKey) throw new Error(`MINIMAX_API_KEY is not set in ${envFile}`);

const project = join(HERE, 'reels', slug);
const log = { brief, seconds, model: MODEL, started: new Date().toISOString(), calls: [], checks: [] };
const say = line => console.log(`[${new Date().toISOString().slice(11, 19)}] ${line}`);
const saveLog = () => writeFileSync(join(project, 'log.json'), JSON.stringify(log, null, 2));

// ---- HyperFrames ----

function hf(args, { cwd = project, allowFail = false } = {}) {
  const r = spawnSync(process.execPath, [HF_CLI, ...args], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, HYPERFRAMES_NO_TELEMETRY: '1', DO_NOT_TRACK: '1', HYPERFRAMES_SKIP_SKILLS: '1' },
  });
  if (r.error) throw r.error;
  if (r.status !== 0 && !allowFail) throw new Error(`hyperframes ${args.join(' ')} failed (exit ${r.status}):\n${(r.stderr || r.stdout).slice(-2000)}`);
  return r;
}

// The check's findings that block, as text for the model. Empty string when the check is clean.
function check(label) {
  const r = hf(['check', '--json'], { allowFail: true });
  const at = r.stdout.indexOf('{');
  if (at < 0) throw new Error(`hyperframes check printed no JSON (exit ${r.status}):\n${(r.stderr || r.stdout).slice(-2000)}`);
  const report = JSON.parse(r.stdout.slice(at));
  const blocking = {};
  let errors = 0;
  for (const part of ['lint', 'runtime', 'layout', 'motion', 'contrast']) {
    const found = (report[part]?.findings ?? []).filter(f => f.severity !== 'info');
    errors += report[part]?.errorCount ?? 0;
    if (found.length) blocking[part] = found;
  }
  log.checks.push({ label, ok: report.ok, errors, findings: Object.values(blocking).flat().length });
  say(`check (${label}): ${report.ok ? 'clean' : `${errors} error(s)`}`);
  if (report.ok) return '';
  if (!Object.keys(blocking).length) throw new Error(`hyperframes check failed without findings:\n${r.stdout.slice(0, 2000)}`);
  return JSON.stringify(blocking, null, 1).slice(0, 14000);
}

// ---- MiniMax-M3 (Anthropic Messages format, streamed) ----

async function m3(step, system, messages) {
  const started = Date.now();
  const res = await fetch(MINIMAX_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 64000,
      ...(opt.effort === 'off' ? { thinking: { type: 'disabled' } } : { thinking: { type: 'adaptive' }, output_config: { effort: opt.effort } }),
      system,
      messages,
      stream: true,
    }),
  });
  if (!res.ok) throw new Error(`MiniMax ${step}: HTTP ${res.status} ${(await res.text()).slice(0, 400)}`);
  let text = '', buffer = '', stop = null;
  const usage = {};
  const decoder = new TextDecoder();
  for await (const chunk of res.body) {
    buffer += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      const ev = JSON.parse(data);
      if (ev.type === 'error') throw new Error(`MiniMax ${step}: ${JSON.stringify(ev.error ?? ev).slice(0, 400)}`);
      if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') text += ev.delta.text;
      if (ev.type === 'message_start') Object.assign(usage, ev.message?.usage);
      if (ev.type === 'message_delta') { Object.assign(usage, ev.usage); stop = ev.delta?.stop_reason ?? stop; }
    }
  }
  const call = { step, seconds: +((Date.now() - started) / 1000).toFixed(1), input: usage.input_tokens ?? 0, output: usage.output_tokens ?? 0, stop };
  log.calls.push(call);
  say(`M3 ${step}: ${call.seconds}s, ${call.input} in, ${call.output} out`);
  if (stop === 'max_tokens') throw new Error(`MiniMax ${step}: the answer was cut off at the token limit`);
  if (!text.trim()) throw new Error(`MiniMax ${step}: empty answer (stop_reason ${stop})`);
  return text;
}

function fenced(text, lang) {
  const blocks = [...text.matchAll(new RegExp('```' + lang + '\\s*\\n([\\s\\S]*?)```', 'g'))];
  return blocks.length ? blocks[blocks.length - 1][1].trim() : null;
}

function htmlOf(text, step) {
  const html = fenced(text, 'html') ?? (/^\s*<!doctype html/i.test(text) ? text.trim() : null);
  if (!html || !/<\/html>\s*$/i.test(html)) throw new Error(`MiniMax ${step}: no complete \`\`\`html file in the answer`);
  return html;
}

// ---- prompts ----

const doc = name => readFileSync(join(HF_DIST, 'docs', `${name}.md`), 'utf8');
const W = 1080, H = 1920;

const PLAN_SYSTEM = `You are the director of a short vertical reel (${W}x${H}, silent, watched on a phone with the sound off).
Plan a reel of exactly ${seconds} seconds for the brief. It is built only from HTML, CSS, inline SVG and GSAP motion: no photos, no footage, no voice, no music.
Rules:
- The first 2 seconds are a hook: one bold line that makes the viewer stay.
- 4 to 8 scenes, each 2 to 5 seconds; the scene times are contiguous and end exactly at ${seconds}.
- Each scene makes one point, with at most 12 words on screen and one clear visual idea that can be drawn with shapes, type, numbers, simple diagrams or icons made of SVG.
- Every fact is correct. No invented numbers.
- One palette (background, text, 1 or 2 accents) and one look for the whole reel.
- The last scene lands the takeaway.
Answer with one \`\`\`json block and nothing else:
{"title": string, "look": string, "palette": {"background": string, "text": string, "accents": [string]}, "scenes": [{"start": number, "duration": number, "text": string, "visual": string, "motion": string}]}`;

const BUILD_SYSTEM = `You write HyperFrames compositions. HyperFrames renders one HTML file to video by seeking a paused GSAP timeline frame by frame in headless Chrome.

# HyperFrames reference
${doc('compositions')}
${doc('data-attributes')}
${doc('gsap')}

# Hard rules
- One file, index.html. The root is <div id="root" data-composition-id="main" data-start="0" data-duration="${seconds}" data-width="${W}" data-height="${H}">. html and body are ${W}px by ${H}px, overflow hidden.
- Load GSAP exactly with <script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>. No other script, stylesheet, image, video, audio or font URL. Draw everything with HTML, CSS and inline SVG.
- Fonts: only "Inter" (text) and "JetBrains Mono" (code or numbers); both are provided.
- Each scene is a full-frame element <section class="clip" id="..." data-start="S" data-duration="D" data-track-index="N"> positioned absolute, inset 0. The runtime shows a clip only between its data-start and data-start + data-duration. Scenes on the same data-track-index must not overlap in time.
- Exactly one timeline: const tl = gsap.timeline({ paused: true }); every tween is added to it with an absolute time in seconds as the third argument; register it with window.__timelines = window.__timelines || {}; window.__timelines["main"] = tl;
- Only tl.set, tl.to, tl.from, tl.fromTo. Animate only opacity, x, y, scale, scaleX, scaleY, rotation, width, height, visibility (and SVG stroke-dashoffset through attr or css when drawing a line).
- A tween for a scene starts at or after that scene's data-start and ends before the scene ends.
- Deterministic: no Math.random, Date, setTimeout, setInterval, requestAnimationFrame, fetch, CSS transitions or CSS @keyframes animations.
- Something on screen is moving at every moment: never leave a frame fully still for more than 1.5 seconds (a slow drift, a count, a line drawing). A frozen stretch fails the check.

# Layout rules (the check measures these)
- Safe area: keep all text at least 90px from the left and right edges, 220px from the top and 340px from the bottom.
- Text is large: headlines 96px or more, body 56px or more. Text never leaves its box or the frame, and two text blocks never overlap.
- Text contrast against what is behind it is at least 4.5:1. No text on top of busy shapes.
- An element that deliberately travels in from outside the frame carries data-layout-allow-overflow. A purely decorative shape carries data-layout-ignore.

# Answer
The complete index.html in one \`\`\`html block. No explanation.`;

const REVIEW_NOTE = `These are still frames of the reel you built, in time order. Look at them as a viewer on a phone.
If nothing is wrong (no text cut off, overlapping, too small, off-centre by accident, empty frame, wrong scene content against the plan), answer exactly: OK
Otherwise answer with the complete corrected index.html in one \`\`\`html block. Keep what works; fix only what is wrong.`;

// ---- run ----

mkdirSync(join(HERE, 'reels'), { recursive: true });
if (!existsSync(join(project, 'hyperframes.json'))) {
  hf(['init', slug, '--example=blank', '--non-interactive', '--resolution=portrait'], { cwd: join(HERE, 'reels') });
}
say(`project: ${project}`);

const planText = await m3('plan', PLAN_SYSTEM, [{ role: 'user', content: `Brief: ${brief}` }]);
const planJson = fenced(planText, 'json') ?? planText.trim();
const plan = JSON.parse(planJson);
writeFileSync(join(project, 'plan.json'), JSON.stringify(plan, null, 2));
say(`plan: "${plan.title}", ${plan.scenes.length} scenes`);

const indexPath = join(project, 'index.html');
const messages = [{ role: 'user', content: `Brief: ${brief}\n\nThe plan to build:\n${JSON.stringify(plan, null, 1)}` }];

async function build(step) {
  const answer = await m3(step, BUILD_SYSTEM, messages);
  messages.push({ role: 'assistant', content: answer });
  writeFileSync(indexPath, htmlOf(answer, step) + '\n');
}

// Fix rounds: the check's findings go back until it is clean. Returns whether it ended clean.
async function settle(label) {
  for (let round = 0; ; round++) {
    const findings = check(`${label} ${round}`);
    saveLog();
    if (!findings) return true;
    if (round >= maxRounds) return false;
    messages.push({ role: 'user', content: `\`hyperframes check\` found these problems in your file. Fix every one and answer with the complete corrected index.html in one \`\`\`html block.\n\n${findings}` });
    await build(`fix ${label} ${round + 1}`);
  }
}

await build('build');
let clean = await settle('build');

if (clean) {
  hf(['snapshot', '--frames', '6']);
  const shots = join(project, 'snapshots');
  const frames = readdirSync(shots).filter(f => /^frame-.*\.png$/.test(f)).sort();
  const before = readFileSync(indexPath, 'utf8');
  messages.push({
    role: 'user',
    content: [
      ...frames.map(f => ({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: readFileSync(join(shots, f)).toString('base64') } })),
      { type: 'text', text: REVIEW_NOTE },
    ],
  });
  const verdict = await m3('look', BUILD_SYSTEM, messages);
  messages.push({ role: 'assistant', content: verdict });
  log.look = verdict.trim() === 'OK' ? 'OK' : 'revised';
  if (log.look === 'revised') {
    writeFileSync(indexPath, htmlOf(verdict, 'look') + '\n');
    clean = await settle('look');
    if (!clean) {
      say('the revision did not pass the check; rendering the last clean version');
      writeFileSync(indexPath, before);
      log.look = 'revision rejected by check';
      clean = true;
    }
  }
}

log.clean = clean;
saveLog();
if (!clean) {
  say(`NOT RENDERED: the check still fails after ${maxRounds} fix round(s). See ${join(project, 'log.json')} and run: node "${HF_CLI}" check   (in ${project})`);
  process.exit(1);
}

const out = join(project, 'out.mp4');
hf(['render', '--quality', opt.quality, '--output', out]);
const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', out], { encoding: 'utf8' });
log.rendered = { file: out, seconds: Number(probe.stdout) };
log.tokens = { input: log.calls.reduce((n, c) => n + c.input, 0), output: log.calls.reduce((n, c) => n + c.output, 0) };
log.finished = new Date().toISOString();
saveLog();
say(`reel: ${out} (${log.rendered.seconds}s), ${log.calls.length} M3 calls, ${log.tokens.input} in / ${log.tokens.output} out tokens`);
