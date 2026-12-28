import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { childEnv } from './env.ts';

/** In seconds; enough for a check or for stills. */
const LIMIT = 120;
const CLI = path.resolve(import.meta.dirname, '../node_modules/hyperframes/dist/cli.js');

/** The end of what a command printed, where it says why it failed. */
const lastLines = (text: string) =>
  text
    .trim()
    .split('\n')
    .slice(-10)
    .map((line) => line.slice(0, 500))
    .join('\n');

/** Ends a process and all it started. HyperFrames asked to stop leaves some of its Chromes running. */
function endTree(pid: number): void {
  if (process.platform === 'win32') {
    execFile('taskkill', ['/PID', String(pid), '/T', '/F']);
    return;
  }
  execFile('ps', ['-A', '-o', 'pid=,ppid='], (_error, stdout) => {
    const all = stdout.split('\n').map((line) => line.trim().split(/\s+/));
    const tree = [String(pid)];
    // It grows while it is read: the children of a child come after it.
    for (const one of tree) {
      tree.push(...all.flatMap(([id = '', parent]) => (parent === one ? [id] : [])));
    }
    execFile('kill', ['-9', ...tree]);
  });
}

/** Runs one HyperFrames command in `cwd` and returns what it printed. */
export async function hyperframes(
  args: string[],
  cwd: string,
  cli = CLI,
  limit = LIMIT,
): Promise<string> {
  const env = childEnv({
    HYPERFRAMES_NO_TELEMETRY: '1',
    DO_NOT_TRACK: '1',
    HYPERFRAMES_SKIP_SKILLS: '1',
    // Without --json it asks npm for a newer version of itself, and may install it.
    HYPERFRAMES_NO_UPDATE_CHECK: '1',
  });
  const running = promisify(execFile)(process.execPath, [cli, ...args], {
    cwd,
    env,
    maxBuffer: 64 * 1024 * 1024,
  });
  // Not execFile's own timeout: on Windows that ends HyperFrames and leaves its Chrome running.
  let late = '';
  const timer = setTimeout(() => {
    late = `it took more than ${String(limit)} s and was ended.\n`;
    if (running.child.pid !== undefined) endTree(running.child.pid);
  }, limit * 1000);
  try {
    const { stdout, stderr } = await running;
    // It warns here, for example of catalogue pieces it could not fetch, and still exits 0.
    process.stderr.write(stderr.replace(/^\[INFO\].*\n/gm, ''));
    return stdout;
  } catch (e) {
    const { stdout, stderr } = Object.assign({ stdout: '', stderr: '' }, e);
    // With --json it prints its errors on stdout.
    const said = (args.includes('--json') ? stdout : stderr) || String(e);
    throw new Error(`hyperframes ${args[0] ?? ''} failed: ${late}${lastLines(said)}`, { cause: e });
  } finally {
    clearTimeout(timer);
  }
}
