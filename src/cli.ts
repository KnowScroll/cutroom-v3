#!/usr/bin/env node
import path from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { choosePieces } from './catalog.ts';
import { loadConfig, secondsSchema, type Config } from './config.ts';
import { drawStage, readDrawings } from './draw.ts';
import { lookAndFix, pageFixer } from './fix.ts';
import { createRun, openRun, secondsSince, slugify, type Run } from './job.ts';
import { resolveLlm } from './llm.ts';
import { createModels } from './model.ts';
import { readLook, type Look } from './page.ts';
import { writeReel } from './reel.ts';
import { renderVideo } from './render.ts';
import { writeScenes } from './scene.ts';
import { findingsOf } from './script-check.ts';
import { makeScript, readScript, saveScript, type Script } from './script.ts';
import { pictureScenes, sketchScript } from './sketch.ts';

const usage = `cutroom: turn a request into a vertical reel

Usage:
  node src/cli.ts make "<brief>" [--name <slug>] [--seconds 20] [--settings <file>]
  node src/cli.ts make --plan <plan.json> [--drawings <drawings.json>] [--name <slug>]
  node src/cli.ts script "<brief>" [--draw] [--name <slug>] [--seconds 20] [--settings <file>]
  node src/cli.ts script --plan <plan.json> [--draw] [--drawings <drawings.json>]
  node src/cli.ts render <run folder>
  node src/cli.ts [--help]

make writes the script of the reel, picks a catalogue piece for each scene, draws the place and each
object, writes the scenes and joins them into index.html, in a run folder under var/runs/. It checks
that page, has a model look at it, and sends what is wrong back to the writer of that scene. The
model looks once more at the scenes that this changed, and what a fix made worse goes back once. Then
it renders the page to out.mp4 and checks the video.

The settings, such as the model and the thinking of each step, the length of the reel and how often
an answer goes back, come from the JSON file that --settings or CUTROOM_SETTINGS names; what it does
not say has its default. settings/default.json shows all of them. A CUTROOM_ variable wins over it.

CUTROOM_WRITER=reel has one model call write all scenes; the default, scenes, is a call for each.
Either way only what is wrong is written again. --plan takes a script that is there instead of making
one.

script makes only the script of a reel, in two calls: the story, then its picture. It checks it and
shows every moment of it in script.html, script.png and sketch/, in outlines. With --draw it goes on
to the drawings and shows them there instead. With --plan it takes a script that is there; without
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
  const given = plan === undefined ? undefined : readScript(plan);
  const about = brief || (given?.title ?? '');
  if (!about) throw new UsageError('give a brief or --plan');
  const long = given?.scenes.reduce((sum, { duration }) => sum + duration, 0);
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

const settingsOf = ({ steps, reel, checks }: Config, { drawing }: Look) => ({
  ...{ steps, reel, checks, drawing },
});

/** The script of a run, made or given, with what the checks still find in it: that stops nothing. */
async function scriptFor(
  run: Run,
  look: Look,
  { given, plan }: Pick<ReturnType<typeof asked>, 'given' | 'plan'>,
  write: () => Promise<Script>,
) {
  const script = given ?? (await run.timed('plan', write));
  const findings = findingsOf(script, look);
  if (given && plan !== undefined) {
    saveScript(run.dir, given);
    run.addNote(`the script was not made in this run: it is ${path.resolve(plan)}`);
  }
  const exact = findings.map((one) => one.exact);
  run.addCheck({ step: 'script as built', seconds: 0, ok: exact.length === 0, findings: exact });
  say(`plan.json: "${script.title}", ${String(script.scenes.length)} scenes`);
  for (const one of findings) say(`${one.small ? 'a little: ' : 'wrong: '}${one.exact}`);
  return { script, findings };
}

/** Draws what the script needs and says how that went. */
async function drawAll(options: Parameters<typeof drawStage>[0]) {
  const made = await drawStage(options);
  const { things, plain = [] } = made.stage;
  say(`drawings.json: the place and ${String(things.length)} things`);
  if (plain.length > 0) say(`nobody could draw ${plain.join(', ')}: a plain shape stands for each`);
  return made;
}

async function script(args: string[]): Promise<void> {
  const { slug, config, ...what } = asked(args);
  const { brief, seconds, draw, drawings } = what;
  const look = readLook();
  // Before the run folder: a missing key leaves nothing behind.
  const model = what.given && !draw ? undefined : modelsFor(config, () => run);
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

  const { script: made, findings } = await scriptFor(run, look, what, () => {
    if (!model) throw new Error('a given script needs no model');
    return makeScript({ model, run, brief, seconds, look, scenes: config.reel });
  });
  const drawn =
    model && draw
      ? await run.timed('drawings', () =>
          drawAll({ model, run, script: made, look, given: drawings }),
        )
      : undefined;
  const { page, pictures } = await run.timed('sketch', () =>
    sketchScript({ dir: run.dir, script: made, look, findings, stage: drawn?.stage }),
  );
  say(`sketch/: ${String(pictures)} pictures`);
  say(page);
}

async function make(args: string[]): Promise<void> {
  const { slug, config, ...what } = asked(args);
  const { brief, seconds, drawings: given } = what;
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

  const { script } = await scriptFor(run, look, what, () =>
    makeScript({ model, run, brief, seconds, look, scenes: config.reel }),
  );
  // Both need only the script, so choosing the pieces costs a call and no waiting.
  const [{ stage, returned }, pieces] = await run.timed('drawings and pieces', () =>
    Promise.all([
      drawAll({ model, run, script, look, given }),
      choosePieces({ model, run, script }),
    ]),
  );
  const stills = resolveLlm(config.steps.scene.model).images
    ? await run.timed('picture the stage', () => pictureScenes({ script, look, stage }))
    : undefined;
  const { writer, wholeReelMaxTokens: maxTokens, fixes, secondLook } = config.reel;
  const from = { model, run, script, look, stage, pieces, stills };
  /** Version B of design §3, else version A. */
  const { scenes, cards } = await run.timed(writer, () =>
    writer === 'reel' ? writeReel({ ...from, maxTokens }) : writeScenes(from),
  );
  say(`pieces.json: a piece for ${String(pieces.size)} of the scenes`);
  say(`scenes/: ${String(scenes.size - cards.size)} of ${String(scenes.size)} scenes written`);

  const { checks } = config;
  const written = { stage, returned, scenes, cards };
  const page = pageFixer({ model, run, script, look, fixes, checks, ...written });
  await run.timed('check and fix', () => page.fix());
  await lookAndFix({ model, page, run, script, look, say, secondLook, checks });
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

  const { video, notes } = await run.timed('render', () =>
    renderVideo({ dir: run.dir, seconds, checks }),
  );
  run.setVideo(video);
  for (const note of notes) {
    run.addNote(note);
    say(note);
  }
  say(path.join(run.dir, video));
}

async function renderAgain(args: string[]): Promise<void> {
  const [dir, ...more] = args;
  if (dir === undefined || more.length > 0) throw new UsageError('render needs one run folder');
  const { checks } = loadConfig();
  const run = openRun(dir);
  const started = performance.now();
  const { video, notes } = await renderVideo({ dir, seconds: run.secondsAsked, checks });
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
