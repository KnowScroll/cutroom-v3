import { execFileSync } from 'node:child_process';
import path from 'node:path';

/** This repo is public, and what git has once it keeps. */
const NAMES: [RegExp, string][] = [
  [/(^|\/)\.env(\.|$)/i, 'a key file'],
  [/(^|\/)(var|node_modules)\//, 'run output or installed packages'],
  [/\.mp4$/i, 'a video'],
  [/(^|\/)gsap[^/]*\.js$/i, 'a GSAP file (its licence is an open point, design §11)'],
];

const LINES: [string, string, string[]][] = [
  [
    '(sk|gh[pousr])[-_][A-Za-z0-9_-]{24,}|github_pat_[A-Za-z0-9_]{24,}|AIza[A-Za-z0-9_-]{35}|AKIA[A-Z0-9]{16}|eyJ[A-Za-z0-9_-]{16,}\\.eyJ|BEGIN [A-Z ]*PRIVATE KEY',
    'what looks like a key',
    [],
  ],
  [
    '(_KEY|_TOKEN|_SECRET) *= *["\']?[A-Za-z0-9._-]{24,}|WIKIMEDIA_CONTACT *= *[^ ]+@',
    'a key or the contact address with its value',
    [],
  ],
  [
    'eslint-disabl[e]([^-]|-[^-])*$',
    'a lint rule turned off without " -- <why it is safe>"',
    ['*.ts'],
  ],
];

const git = (args: string[]) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

/** `git grep` exits with 1 when nothing matches. */
function grep(pattern: string, paths: string[]): string[] {
  try {
    return git(['grep', '--cached', '-nIzE', '-e', pattern, '--', ...paths]).split('\n');
  } catch (e) {
    if (e instanceof Error && 'status' in e && e.status === 1) return [];
    throw e;
  }
}

/** Reads the index: all tracked files, with what is staged for the next commit. */
export function guard(): string[] {
  const found: string[] = [];
  for (const file of git(['ls-files', '-z']).split('\0')) {
    for (const [name, what] of NAMES) if (name.test(file)) found.push(`${file}: ${what}`);
  }
  for (const [pattern, what, paths] of LINES) {
    for (const hit of grep(pattern, paths)) {
      // Only the place is said: the line may hold a key.
      const [file, line] = hit.split('\0');
      if (file && line) found.push(`${file}:${line}: ${what}`);
    }
  }
  return found;
}

if (import.meta.filename === path.resolve(process.argv[1] ?? '')) {
  const found = guard();
  if (found.length > 0) {
    process.stderr.write(`These must not be in this public repo:\n${found.join('\n')}\n`);
    process.exitCode = 1;
  }
}
