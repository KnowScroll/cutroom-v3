import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { guard } from './guard.ts';

function stop(message: string): never {
  process.stderr.write(`\nNot committed. ${message}\n`);
  process.exit(1);
}

const found = guard();
if (found.length > 0) stop(`These must not be in this public repo:\n${found.join('\n')}`);

const staged = execFileSync(
  'git',
  ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'],
  { encoding: 'utf8' },
)
  .split('\0')
  .filter((file) => file !== '');
if (staged.length === 0) process.exit(0);

if (!existsSync('node_modules/eslint')) {
  process.stderr.write('pre-commit: no packages here, so format and lint are left to GitHub.\n');
  process.exit(0);
}

const run = (tool: string, args: string[], files: string[]) =>
  // Windows allows 32,000 characters in a command.
  spawnSync(process.execPath, [tool, ...args, ...(files.length > 100 ? ['.'] : files)], {
    stdio: 'inherit',
  }).status === 0;

// Checked and not rewritten: a rewrite of a file staged in part would need `git stash`.
if (!run('node_modules/prettier/bin/prettier.cjs', ['--check', '--ignore-unknown'], staged)) {
  stop('Run `npm run format`, then stage the files again.');
}
const code = staged.filter((file) => /\.[cm]?[jt]s$/.test(file));
if (code.length > 0 && !run('node_modules/eslint/bin/eslint.js', ['--no-warn-ignored'], code)) {
  stop('Fix what the lint found, then stage the files again.');
}
