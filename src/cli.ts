#!/usr/bin/env node
import path from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { choosePieces } from './catalog.ts';
import { loadConfig } from './config.ts';
import { lookAndFix, pageFixer } from './fix.ts';
import { createRun, openRun, secondsSince, slugify } from './job.ts';
import { createModels } from './model.ts';
import { readLook } from './page.ts';
import { makePlan, readPlan, savePlan } from './plan.ts';
import { writeReel } from './reel.ts';
import { renderVideo } from './render.ts';
import { drawStage, writeScenes } from './scene.ts';
import { findingsOf } from './script-check.ts';
import { makeScript, readScript, saveScript } from './script.ts';
import { sketchScript } from './sketch.ts';

const usage = `cutroom: turn a request into a vertical reel

Usage:
  node src/cli.ts make "<brief>" [--name <slug>] [--seconds 20] [--plan <plan.json>]
  node src/cli.ts script "<brief>" [--name <slug>] [--seconds 20]
  node src/cli.ts script --plan <plan.json>
  node src/cli.ts render <run folder>
  node src/cli.ts [--help]

make plans the reel, picks a catalogue piece for each scene, draws the shared stage, writes the
scenes and joins them into index.html, in a run folder under var/runs/. It checks that page, has a
model look at it, and sends what is wrong back to the writer of that scene. The model looks once
more at the scenes that this changed, and what a fix made worse goes back once. Then it renders
the page to out.mp4 and checks the video.

CUTROOM_WRITER=reel has one model call draw the stage and write all scenes; the default, scenes, is
a call for each. Either way only what is wrong is written again. --plan takes the plan of another run
instead of making one, so that both can make the same reel.

script makes only the script of a reel, in two calls: the story, then its picture. It checks it and
draws every moment of it into script.html, script.png and sketch/. With --plan it checks and draws a
script that is there and calls no model. make does not take these scripts yet.

render makes the video of a run again from its index.html. It calls no model.
`;

class UsageError extends Error {}

const secondsAsked = z.coerce.number().min(5).max(90);

const say = (line: string) => process.stdout.write(`${line}\n`);

function readArgs(args: string[]) {
  let parsed;
  try {
    parsed = parseArgs({
      args,
      allowPositionals: true,
      options: {
        name: { type: 'string' },
        seconds: { type: 'string', default: '20' },
        plan: { type: 'string' },
      },
    });
  } catch (e) {
    throw new UsageError(e instanceof Error ? e.message : String(e));
  }
  const { values, positionals } = parsed;
  const seconds = secondsAsked.safeParse(values.seconds);
  if (!seconds.success) throw new UsageError('--seconds must be a number from 5 to 90');
  return { ...values, brief: positionals.join(' ').trim(), seconds: seconds.data };
}

function slugOf(text: string): string {
  const slug = slugify(text);
  if (!slug) throw new UsageError('give --name with letters or digits');
  return slug;
}

async function script(args: string[]): Promise<void> {
  const { name, brief, seconds, plan } = readArgs(args);
  const config = loadConfig();
  const look = readLook();
  // Before the run folder: a bad script or a missing key leaves nothing behind.
  const given = plan === undefined ? undefined : readScript(plan);
  const about = brief || (given?.title ?? '');
  if (!about) throw new UsageError('script needs a brief or --plan');
  const write = given ? () => Promise.resolve(given) : newScript();
  const run = createRun({
    kind: 'script',
    varDir: config.varDir,
    slug: slugOf(name ?? about),
    brief: about,
    secondsAsked: given?.scenes.reduce((sum, { duration }) => sum + duration, 0) ?? seconds,
    model: given ? 'none' : config.model,
  });
  say(run.dir);

  const made = await run.timed('plan', write);
  const findings = findingsOf(made, look);
  if (plan !== undefined) {
    saveScript(run.dir, made);
    run.addNote(`the script was not made in this run: it is ${path.resolve(plan)}`);
    const exact = findings.map((one) => one.exact);
    run.addCheck({ step: 'given script', seconds: 0, ok: exact.length === 0, findings: exact });
  }
  say(`plan.json: "${made.title}", ${String(made.scenes.length)} scenes`);
  for (const { exact, small } of findings) say(`${small ? 'a little: ' : 'wrong: '}${exact}`);
  const { page, pictures } = await run.timed('sketch', () =>
    sketchScript({ dir: run.dir, script: made, look, findings }),
  );
  say(`sketch/: ${String(pictures)} pictures`);
  say(page);

  function newScript() {
    const { main } = createModels(
      config,
      (entry) => {
        run.addCall(entry);
      },
      (note) => {
        run.addNote(note);
      },
    );
    return () => makeScript({ model: main, run, brief, seconds, look });
  }
}

async function make(args: string[]): Promise<void> {
  const { name, brief, seconds, plan: planFile } = readArgs(args);
  if (!brief) throw new UsageError('make needs a brief');
  const slug = slugOf(name ?? brief);

  const config = loadConfig();
  const look = readLook();
  // Before the run folder: a bad plan, a missing key or a bad model name leaves nothing behind.
  const given = planFile === undefined ? undefined : readPlan(planFile, seconds, look);
  const { main, look: eyes } = createModels(
    config,
    (entry) => {
      run.addCall(entry);
    },
    (note) => {
      run.addNote(note);
    },
  );
  const run = createRun({
    varDir: config.varDir,
    slug,
    brief,
    secondsAsked: seconds,
    model: config.model,
    writer: config.writer,
  });
  say(run.dir);

  if (given) {
    const { file, gaps } = given;
    savePlan(run.dir, given.plan);
    run.addCheck({ step: 'given plan', seconds: 0, ok: gaps.length === 0, findings: gaps });
    run.addNote(`the plan was not made in this run, and its time is not in it: it is ${file}`);
  }
  const plan =
    given?.plan ??
    (await run.timed('plan', () => makePlan({ model: main, run, brief, seconds, look })));
  say(`plan.json: "${plan.title}", ${String(plan.scenes.length)} scenes`);
  const choose = () => choosePieces({ model: main, run, scenes: plan.scenes });
  /** Version A of design §3. */
  const sceneByScene = async () => {
    // Both need only the plan, so drawing the stage costs a call but little waiting.
    const [stage, pieces] = await run.timed('stage and pieces', () =>
      Promise.all([drawStage({ model: main, run, plan, look }), choose()]),
    );
    const written = await run.timed('scenes', () =>
      writeScenes({ model: main, run, plan, look, stage, pieces }),
    );
    return { stage, pieces, ...written };
  };
  /** Version B. */
  const inOneCall = async () => {
    const pieces = await run.timed('pieces', choose);
    const written = await run.timed('reel', () =>
      writeReel({ model: main, run, plan, look, pieces }),
    );
    return { pieces, ...written, among: written.scenes };
  };
  const { pieces, ...written } = await (config.writer === 'reel' ? inOneCall() : sceneByScene());
  const { stage, scenes, cards } = written;
  say(`stage.json: ${String(stage.things.length)} shared things`);
  say(`pieces.json: a piece for ${String(pieces.size)} of the scenes`);
  say(`scenes/: ${String(scenes.size - cards.size)} of ${String(scenes.size)} scenes written`);

  const page = pageFixer({ model: main, run, plan, look, ...written });
  await run.timed('check and fix', () => page.fix());
  await lookAndFix({ model: eyes, page, run, plan, say });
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

  const video = await run.timed('render', () => renderVideo({ dir: run.dir, seconds }));
  run.setVideo(video);
  say(path.join(run.dir, video));
}

async function renderAgain(args: string[]): Promise<void> {
  const [dir, ...more] = args;
  if (dir === undefined || more.length > 0) throw new UsageError('render needs one run folder');
  const run = openRun(dir);
  const started = performance.now();
  const video = await renderVideo({ dir, seconds: run.secondsAsked });
  run.addRender(video, secondsSince(started));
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
