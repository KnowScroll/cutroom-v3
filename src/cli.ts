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

const usage = `cutroom: turn a request into a vertical reel

Usage:
  node src/cli.ts make "<brief>" [--name <slug>] [--seconds 20] [--plan <plan.json>]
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

render makes the video of a run again from its index.html. It calls no model.
`;

class UsageError extends Error {}

const secondsAsked = z.coerce.number().min(5).max(90);

async function make(args: string[]): Promise<void> {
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
  const brief = positionals.join(' ').trim();
  if (!brief) throw new UsageError('make needs a brief');
  const seconds = secondsAsked.safeParse(values.seconds);
  if (!seconds.success) throw new UsageError('--seconds must be a number from 5 to 90');
  const slug = slugify(values.name ?? brief);
  if (!slug) throw new UsageError('give --name with letters or digits');

  const config = loadConfig();
  const look = readLook();
  // Before the run folder: a bad plan, a missing key or a bad model name leaves nothing behind.
  const given = values.plan === undefined ? undefined : readPlan(values.plan, seconds.data, look);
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
    secondsAsked: seconds.data,
    model: config.model,
    writer: config.writer,
  });
  const say = (line: string) => process.stdout.write(`${line}\n`);
  say(run.dir);

  if (given) {
    const { file, gaps } = given;
    savePlan(run.dir, given.plan);
    run.addCheck({ step: 'given plan', seconds: 0, ok: gaps.length === 0, findings: gaps });
    run.addNote(`the plan was not made in this run, and its time is not in it: it is ${file}`);
  }
  const plan =
    given?.plan ??
    (await run.timed('plan', () =>
      makePlan({ model: main, run, brief, seconds: seconds.data, look }),
    ));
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

  const video = await run.timed('render', () =>
    renderVideo({ dir: run.dir, seconds: seconds.data }),
  );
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
  else if (command === 'render') await renderAgain(rest);
  else throw new UsageError(`unknown command "${command}"`);
} catch (e) {
  const hint = e instanceof UsageError ? `\n\n${usage}` : '\n';
  process.stderr.write(`cutroom: ${e instanceof Error ? e.message : String(e)}${hint}`);
  process.exitCode = e instanceof UsageError ? 2 : 1;
}
