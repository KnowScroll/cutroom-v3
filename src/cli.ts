#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { choosePieces } from './catalog.ts';
import { loadConfig, secondsSchema, type Config } from './config.ts';
import { drawStage, readDrawings } from './draw.ts';
import { lookAndFix, pageFixer } from './fix.ts';
import { createRun, openRun, secondsSince, slugify, type Run } from './job.ts';
import { resolveLlm } from './llm.ts';
import { createModels, type Model } from './model.ts';
import { readLook, type Look, type Stage } from './page.ts';
import { pickScenes } from './pick.ts';
import { writeReel } from './reel.ts';
import { renderVideo } from './render.ts';
import { trackFor, type Track } from './sound.ts';
import { writeScenes } from './scene.ts';
import { findingsOf } from './script-check.ts';
import type { Script } from './script.ts';
import { pictureScenes, sketchScript } from './sketch.ts';
import {
  builtFrom,
  isTale,
  limitsFor,
  makeStory,
  readPlan,
  savePlan,
  taleFindings,
  type Tale,
} from './tale.ts';

const usage = `cutroom: turn a request into a vertical reel

Usage:
  node src/cli.ts make "<brief>" [--name <slug>] [--seconds 20] [--settings <file>]
  node src/cli.ts make --plan <plan.json> [--drawings <drawings.json>] [--name <slug>]
  node src/cli.ts script "<brief>" [--draw] [--name <slug>] [--seconds 20] [--settings <file>]
  node src/cli.ts script --plan <plan.json> [--draw] [--drawings <drawings.json>]
  node src/cli.ts render <run folder>
  node src/cli.ts [--help]

make writes the script of the reel, picks a catalogue piece for each scene, draws the places and each
thing, writes two versions of each scene, takes the better ones and joins them into index.html, in a
run folder under var/runs/. It checks that page, has a model look at it, and sends what is wrong back
to the writer of that scene. The model looks once more at the scenes that this changed, and what a fix
made worse goes back once; at the end whatever was better before its repair is put back. Then it
renders the page to out.mp4 and checks the video.

The settings, such as the model and the thinking of each step, the length of the reel and how often
an answer goes back, come from the JSON file that --settings or CUTROOM_SETTINGS names; what it does
not say has its default. settings/default.json shows all of them. A CUTROOM_ variable wins over it.

CUTROOM_WRITER=reel has one model call write all scenes; the default, scenes, is a call for each.
Either way only what is wrong is written again. --plan takes a script that is there instead of making
one.

script makes only the script of a reel, as make does. It first finds the story: some storylines, of
which it takes one, and two calls that check its logic and its facts. A story with figures gets its
cast, places and scenes, then its words; a drawing its story, then its picture. It checks the script
and shows every moment of it in script.html, script.png and sketch/, in outlines. With --draw it goes
on to the drawings and shows them there instead. With --plan it takes a script that is there; without
--draw it then calls no model.

Drawings are kept in drawings.json, beside the script they are for. --drawings takes over those that
were made for a thing of the same look and size, and only the others are drawn.

render makes the video of a run again from its index.html. It calls no model.
`;

class UsageError extends Error {}

const secondsAsked = z.coerce.number().pipe(secondsSchema);

const say = (line: string) => process.stdout.write(`${line}\n`);

function readArgs(args: string[]) {
  let parsed;
  try {
    parsed = parseArgs({
      args,
      allowPositionals: true,
      options: {
        name: { type: 'string' },
        seconds: { type: 'string' },
        settings: { type: 'string' },
        plan: { type: 'string' },
        draw: { type: 'boolean', default: false },
        drawings: { type: 'string' },
      },
    });
  } catch (e) {
    throw new UsageError(e instanceof Error ? e.message : String(e));
  }
  const { values, positionals } = parsed;
  const seconds = secondsAsked.optional().safeParse(values.seconds);
  if (!seconds.success) throw new UsageError('--seconds must be a number from 5 to 90');
  return { ...values, brief: positionals.join(' ').trim(), seconds: seconds.data };
}

function slugOf(text: string): string {
  const slug = slugify(text);
  if (!slug) throw new UsageError('give --name with letters or digits');
  return slug;
}

/** The models of a run; each call and note of theirs goes into its log. */
const modelsFor = (config: Config, run: () => Run) =>
  createModels(
    config,
    (entry) => {
      run().addCall(entry);
    },
    (note) => {
      run().addNote(note);
    },
  );

/** Reads the settings and `--plan`, and says what the reel is about, before there is a run folder. */
function asked(args: string[]) {
  const { name, brief, seconds, plan, settings, draw, drawings } = readArgs(args);
  const config = loadConfig(process.env, settings);
  const given = plan === undefined ? undefined : readPlan(plan);
  const about = brief || (given?.title ?? '');
  if (!about) throw new UsageError('give a brief or --plan');
  const sum = given?.scenes.reduce((sum, { duration }) => sum + duration, 0);
  const long = given && isTale(given) ? (given.seconds ?? sum) : sum;
  const reel = { ...config.reel, seconds: long ?? seconds ?? config.reel.seconds };
  return {
    ...{ given, plan, brief: about, seconds: reel.seconds, slug: slugOf(name ?? about) },
    config: { ...config, reel },
    draw: draw || drawings !== undefined,
    drawings: drawings === undefined ? undefined : readDrawings(drawings),
  };
}

/** The run's log gets its settings, and what is to be known about them is said once. */
function noted(run: Run, { notes }: Config): void {
  for (const note of notes) {
    run.addNote(note);
    say(note);
  }
}

const settingsOf = ({ steps, reel }: Config, { drawing }: Look) => ({ steps, reel, drawing });

/** What the checks still find in the script of a run: that stops nothing. */
function checked(
  run: Run,
  look: Look,
  { given, plan, config, seconds }: ReturnType<typeof asked>,
  script: Script | Tale,
) {
  const findings = isTale(script)
    ? taleFindings(script, look, limitsFor({ ...config, seconds }))
    : findingsOf(script, look, config.reel);
  if (given && plan !== undefined) {
    savePlan(run.dir, given);
    run.addNote(`the script was not made in this run: it is ${path.resolve(plan)}`);
  }
  const exact = findings.map((one) => one.exact);
  run.addCheck({ step: 'script as built', seconds: 0, ok: exact.length === 0, findings: exact });
  say(`plan.json: "${script.title}", ${String(script.scenes.length)} scenes`);
  for (const one of findings) say(`${one.small ? 'a little: ' : 'wrong: '}${one.exact}`);
  return findings;
}

/** Draws what the script needs and says how that went. */
async function drawAll(options: Parameters<typeof drawStage>[0]) {
  const made = await drawStage(options);
  const { places, things, plain = [] } = made.stage;
  const behind = places ? `${String(places.length)} places` : 'the place';
  say(`drawings.json: ${behind} and ${String(things.length)} things`);
  if (plain.length > 0) say(`nobody could draw ${plain.join(', ')}: a plain shape stands for each`);
  return made;
}

/** The script that was given, or a new one with how its story was found. */
async function planOf(
  { given, brief, seconds, config }: ReturnType<typeof asked>,
  run: Run,
  look: Look,
  model: Model | undefined,
): Promise<{ script: Script | Tale; told?: string[] }> {
  if (given) return { script: given };
  if (!model) throw new Error('a given script needs no model');
  const { reel } = config;
  return run.timed('plan', () => makeStory({ model, run, brief, seconds, look, reel }));
}

async function script(args: string[]): Promise<void> {
  const what = asked(args);
  const { slug, config, brief, seconds, given, draw, drawings } = what;
  const look = readLook();
  // Before the run folder: a missing key leaves nothing behind.
  const model = given && !draw ? undefined : modelsFor(config, () => run);
  const run = createRun({
    kind: 'script',
    varDir: config.varDir,
    slug,
    brief,
    secondsAsked: seconds,
    model: model ? config.model : 'none',
    settings: settingsOf(config, look),
  });
  say(run.dir);
  noted(run, config);

  const made = await planOf(what, run, look, model);
  const findings = checked(run, look, what, made.script);
  let stage: Stage | undefined;
  if (model && draw) {
    const script = builtFrom(made.script, look);
    const drawn = await run.timed('drawings', () =>
      drawAll({ model, run, script, look, given: drawings }),
    );
    ({ stage } = drawn);
  }
  const { page, pictures } = await run.timed('sketch', () =>
    sketchScript({ dir: run.dir, ...made, look, findings, stage }),
  );
  say(`sketch/: ${String(pictures)} pictures`);
  say(page);
}

async function make(args: string[]): Promise<void> {
  const what = asked(args);
  const { slug, config, brief, seconds } = what;
  const look = readLook();
  // Before the run folder: a missing key or a bad model name leaves nothing behind.
  const model = modelsFor(config, () => run);
  const run = createRun({
    varDir: config.varDir,
    slug,
    brief,
    secondsAsked: seconds,
    model: config.model,
    writer: config.reel.writer,
    settings: settingsOf(config, look),
  });
  say(run.dir);
  noted(run, config);

  const { reel } = config;
  const { script: plan } = await planOf(what, run, look, model);
  checked(run, look, what, plan);
  const script = builtFrom(plan, look);
  // Both need only the script, so choosing the pieces costs a call and no waiting.
  const [{ stage, returned }, pieces] = await run.timed('drawings and pieces', () =>
    Promise.all([
      drawAll({ model, run, script, look, given: what.drawings }),
      choosePieces({ model, run, script, settings: reel.pieces }),
    ]),
  );
  const stills = resolveLlm(config.steps.scene.model).images
    ? await run.timed('picture the stage', () => pictureScenes({ script, look, stage }))
    : undefined;
  const { writer, wholeReelMaxTokens: maxTokens, fixes } = reel;
  const from = { model, run, script, look, stage, pieces, stills };
  /** Version B of design §3, else version A. */
  const written = await run.timed(writer, () =>
    writer === 'reel' ? writeReel({ ...from, maxTokens }) : writeScenes(from),
  );
  await run.timed('pick the scenes', () => pickScenes({ ...from, ...written }));
  const { scenes, cards } = written;
  const all = [...pieces.values()].flat();
  const plain = all.filter(({ on }) => !on).length;
  const effect = all.find(({ on }) => on)?.name ?? 'no';
  say(`pieces.json: a piece for ${String(plain)} of the scenes, ${effect} text effect`);
  say(`scenes/: ${String(scenes.size - cards.size)} of ${String(scenes.size)} scenes written`);

  const readsPictures = resolveLlm(config.steps.fix.model).images;
  const made = { stage, returned, scenes, pieces, cards };
  const page = pageFixer({ model, run, script, look, fixes, readsPictures, ...made });
  await run.timed('check and fix', () => page.fix());
  await lookAndFix({ model, page, run, script, look, say, reel });
  await run.timed('pick the repairs', () => page.pick());
  const found = await run.timed('last check', () => page.check());
  const left = found.filter(({ severity }) => severity === 'error');
  if (left.length > 0) {
    const errors = left.map(({ text }) => text).join('\n');
    run.addNote(`the reel was rendered with errors the last check still has:\n${errors}`);
  }
  const faults = page.picture();
  if (faults.length > 0) {
    run.addNote(`the reel was rendered with faults its code still shows:\n${faults.join('\n')}`);
  }
  say(`index.html: ${String(left.length)} errors left, ${String(cards.size)} plain cards`);

  const track = trackFor(script, reel.sound, look);
  say(soundSaid(track));
  const { video, notes } = await run.timed('render', () =>
    renderVideo({ dir: run.dir, seconds: secondsOf(run.dir), track }),
  );
  run.setVideo(video);
  for (const note of notes) {
    run.addNote(note);
    say(note);
  }
  say(path.join(run.dir, video));
}

/** How long a reel is, by its page: a story may take longer than was asked for. */
function secondsOf(dir: string): number {
  const page = path.join(dir, 'index.html');
  const [, seconds] = /data-duration="([\d.]+)"/.exec(readFileSync(page, 'utf8')) ?? [];
  if (seconds === undefined) throw new Error(`${page} does not say how long it is`);
  return Number(seconds);
}

const soundSaid = (track: Track | undefined) =>
  track ? `${String(track.sounds.length)} sounds` : 'no sounds';

/** The sounds of a saved run, by the settings of now and its plan.json; without one it is silent. */
function savedTrack(dir: string): Track | undefined {
  const { sound } = loadConfig().reel;
  if (!sound.on) return undefined;
  const plan = path.join(dir, 'plan.json');
  if (!existsSync(plan)) {
    say(`${plan} is not there, so the video has no sound`);
    return undefined;
  }
  try {
    const look = readLook();
    return trackFor(builtFrom(readPlan(plan), look), sound, look);
  } catch (e) {
    say(`${e instanceof Error ? e.message : String(e)}\nSo the video has no sound.`);
    return undefined;
  }
}

async function renderAgain(args: string[]): Promise<void> {
  const [dir, ...more] = args;
  if (dir === undefined || more.length > 0) throw new UsageError('render needs one run folder');
  const run = openRun(dir);
  const started = performance.now();
  const track = savedTrack(dir);
  say(soundSaid(track));
  const { video, notes } = await renderVideo({ dir, seconds: secondsOf(dir), track });
  run.addRender(video, secondsSince(started), notes);
  for (const note of notes) say(note);
  process.stdout.write(`${path.resolve(dir, video)}\n`);
}

const [command, ...rest] = process.argv.slice(2);
try {
  if (command === undefined || command === '--help') process.stdout.write(usage);
  else if (command === 'make') await make(rest);
  else if (command === 'script') await script(rest);
  else if (command === 'render') await renderAgain(rest);
  else throw new UsageError(`unknown command "${command}"`);
} catch (e) {
  const hint = e instanceof UsageError ? `\n\n${usage}` : '\n';
  process.stderr.write(`cutroom: ${e instanceof Error ? e.message : String(e)}${hint}`);
  process.exitCode = e instanceof UsageError ? 2 : 1;
}
