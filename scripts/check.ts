import { spawn } from 'node:child_process';
import { freemem } from 'node:os';

const STEPS = ['guard', 'format:check', 'lint', 'typecheck', 'test'];

function run(step: string): Promise<{ step: string; ok: boolean }> {
  const started = performance.now();
  return new Promise((resolve) => {
    const child = spawn(`npm run --silent ${step}`, { shell: true });
    let said = '';
    const keep = (chunk: Buffer) => (said += chunk.toString());
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    child.on('close', (code) => {
      const ok = code === 0;
      const seconds = ((performance.now() - started) / 1000).toFixed(1);
      process.stdout.write(`${ok ? 'pass' : 'FAIL'}  ${step}  ${seconds} s\n${ok ? '' : said}`);
      resolve({ step, ok });
    });
  });
}

// Together they took 1.9 GB at most; a reel may be rendering beside them, which takes as much.
const together = freemem() > 4 * 1024 ** 3;
const results = [];
if (together) results.push(...(await Promise.all(STEPS.map(run))));
else for (const step of STEPS) results.push(await run(step));

const failed = results.filter(({ ok }) => !ok).map(({ step }) => step);
process.stdout.write(failed.length > 0 ? `\nFailed: ${failed.join(', ')}\n` : '\nAll passed.\n');
process.exitCode = failed.length > 0 ? 1 : 0;
