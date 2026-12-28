import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { childEnv } from './env.ts';

const TIMEOUT = 120_000;
const CLI = path.resolve(import.meta.dirname, '../node_modules/hyperframes/dist/cli.js');

/** Runs one HyperFrames command in `cwd` and returns what it printed. */
export async function hyperframes(args: string[], cwd: string, cli = CLI): Promise<string> {
  const env = childEnv({
    HYPERFRAMES_NO_TELEMETRY: '1',
    DO_NOT_TRACK: '1',
    HYPERFRAMES_SKIP_SKILLS: '1',
  });
  const running = promisify(execFile)(process.execPath, [cli, ...args], {
    cwd,
    env,
    maxBuffer: 64 * 1024 * 1024,
  });
  // Not execFile's own timeout: on Windows that ends HyperFrames and leaves its Chrome running.
  let late = '';
  const timer = setTimeout(() => {
    late = `took more than ${String(TIMEOUT / 1000)} s. `;
    const { pid } = running.child;
    if (process.platform !== 'win32') running.child.kill();
    else if (pid !== undefined) execFile('taskkill', ['/PID', String(pid), '/T', '/F']);
  }, TIMEOUT);
  try {
    const { stdout, stderr } = await running;
    // It warns here, for example of catalogue pieces it could not fetch, and still exits 0.
    process.stderr.write(stderr);
    return stdout;
  } catch (e) {
    // With --json it prints its errors on stdout.
    const said = e instanceof Error && 'stdout' in e ? String(e.stdout) : '';
    const why = late + (e instanceof Error ? e.message : String(e));
    throw new Error(`hyperframes ${args[0] ?? ''} failed: ${`${why}\n${said}`.slice(0, 1000)}`, {
      cause: e,
    });
  } finally {
    clearTimeout(timer);
  }
}
