#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { choosePieces } from './catalog.ts';
import { loadConfig } from './config.ts';
import { createRun, slugify } from './job.ts';
import { createModels } from './model.ts';
import { joinPage, readLook } from './page.ts';
import { makePlan } from './plan.ts';
import { drawStage, writeScenes } from './scene.ts';

const usage = `cutroom: turn a request into a vertical reel

Usage:
  node src/cli.ts make "<brief>" [--name <slug>] [--seconds 20]
  node src/cli.ts [--help]

make plans the reel, picks a catalogue piece for each scene, draws the shared stage, writes the
scenes and joins them into index.html, in a run folder under var/runs/. It does not make the video
yet.
`;

class UsageError extends Error {}

const secondsAsked = z.coerce.number().min(5).max(90);

async function make(args: string[]): Promise<void> {
  let parsed;
  try {
    parsed = parseArgs({
      args,
      allowPositionals: true,
      options: { name: { type: 'string' }, seconds: { type: 'string', default: '20' } },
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
  // Before the run folder: a missing key or a bad model name leaves nothing behind.
  const { main } = createModels(config, (entry) => {
    run.addCall(entry);
  });
  const run = createRun({
    varDir: config.varDir,
    slug,
    brief,
    secondsAsked: seconds.data,
    model: config.model,
  });
  process.stdout.write(`${run.dir}\n`);

  const plan = await makePlan({ model: main, run, brief, seconds: seconds.data });
  process.stdout.write(`plan.json: "${plan.title}", ${String(plan.scenes.length)} scenes\n`);
  // Both need only the plan, so drawing the stage costs a call but little waiting.
  const [stage, pieces] = await Promise.all([
    drawStage({ model: main, run, plan, look }),
    choosePieces({ model: main, run, scenes: plan.scenes }),
  ]);
  process.stdout.write(`stage.json: ${String(stage.things.length)} shared things\n`);
  process.stdout.write(`pieces.json: a piece for ${String(pieces.size)} of the scenes\n`);
  await writeScenes({ model: main, run, plan, look, stage, pieces });
  joinPage(run.dir, plan, look, stage);
  process.stdout.write('index.html: the page\n');
}

const [command, ...rest] = process.argv.slice(2);
try {
  if (command === undefined || command === '--help') process.stdout.write(usage);
  else if (command === 'make') await make(rest);
  else throw new UsageError(`unknown command "${command}"`);
} catch (e) {
  const hint = e instanceof UsageError ? `\n\n${usage}` : '\n';
  process.stderr.write(`cutroom: ${e instanceof Error ? e.message : String(e)}${hint}`);
  process.exitCode = e instanceof UsageError ? 2 : 1;
}
