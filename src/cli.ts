#!/usr/bin/env node

const usage = `cutroom: turn a request into a vertical reel

Usage:
  node src/cli.ts [--help]

No commands yet.
`;

const command = process.argv[2];
if (command === undefined || command === '--help') {
  process.stdout.write(usage);
} else {
  process.stderr.write(`cutroom: unknown command "${command}"\n\n${usage}`);
  process.exitCode = 2;
}
