import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

/** The end of what a command printed, where it says why it failed. */
export const lastLines = (text: string) =>
  text
    .trim()
    .split('\n')
    .slice(-10)
    .map((line) => line.slice(0, 500))
    .join('\n');

/** Ends a process and all it started; one that has ended by itself is no error. */
export async function endTree(pid: number): Promise<void> {
  const run = (command: string, args: string[]) =>
    promisify(execFile)(command, args).catch(() => ({ stdout: '' }));
  if (process.platform === 'win32') {
    await run('taskkill', ['/PID', String(pid), '/T', '/F']);
    return;
  }
  const { stdout } = await run('ps', ['-A', '-o', 'pid=,ppid=']);
  const all = stdout.split('\n').map((line) => line.trim().split(/\s+/));
  const tree = [String(pid)];
  // It grows while it is read: the children of a child come after it.
  for (const one of tree) {
    tree.push(...all.flatMap(([id = '', parent]) => (parent === one ? [id] : [])));
  }
  await run('kill', ['-9', ...tree]);
}
