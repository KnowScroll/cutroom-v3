import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { childEnv } from './env.ts';
import { endTree, lastLines } from './process.ts';

/** In seconds; enough for a check. */
const LIMIT = 120;
const CLI = path.resolve(import.meta.dirname, '../node_modules/hyperframes/dist/cli.js');

/** Runs one HyperFrames command in `cwd` and returns what it printed. */
export async function hyperframes(args: string[], cwd: string, cli = CLI): Promise<string> {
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
    late = `it took more than ${String(LIMIT)} s and was ended.\n`;
    if (running.child.pid !== undefined) void endTree(running.child.pid);
  }, LIMIT * 1000);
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
