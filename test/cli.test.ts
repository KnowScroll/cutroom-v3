import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';

const cli = path.resolve(import.meta.dirname, '..', 'src', 'cli.ts');
const run = (...args: string[]) =>
  spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });

void test('prints usage, and exits non-zero on an unknown command', () => {
  const bare = run();
  assert.equal(bare.status, 0);
  assert.match(bare.stdout, /Usage:/);

  const unknown = run('nonsense');
  assert.notEqual(unknown.status, 0);
  assert.match(unknown.stderr, /unknown command "nonsense"/);
});
