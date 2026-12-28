#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { loadConfig } from './config.ts';
import { createRun, slugify } from './job.ts';

const usage = `cutroom: turn a request into a vertical reel

Usage:
  node src/cli.ts make "<brief>" [--name <slug>] [--seconds 20]
  node src/cli.ts [--help]

make creates the run folder and its log under var/runs/. It does not make the video yet.
`;

class UsageError extends Error {}

const secondsAsked = z.coerce.number().min(5).max(90);

function make(args: string[]): void {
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
  const run = createRun({
    varDir: config.varDir,
    slug,
    brief,
    secondsAsked: seconds.data,
    model: config.model,
  });
  process.stdout.write(`${run.dir}\n`);
}

const [command, ...rest] = process.argv.slice(2);
try {
  if (command === undefined || command === '--help') process.stdout.write(usage);
  else if (command === 'make') make(rest);
  else throw new UsageError(`unknown command "${command}"`);
} catch (e) {
  const hint = e instanceof UsageError ? `\n\n${usage}` : '\n';
  process.stderr.write(`cutroom: ${e instanceof Error ? e.message : String(e)}${hint}`);
  process.exitCode = e instanceof UsageError ? 2 : 1;
}
