import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { DEFAULTS } from '../src/config.ts';
import { nothingSeen, renderVideo } from '../src/render.ts';

const dir = mkdtempSync(path.join(tmpdir(), 'cutroom-'));
after(() => {
  rmSync(dir, { recursive: true, force: true });
});

const fixture = (name: string) => path.join(import.meta.dirname, 'fixtures', name);
const video = path.join(dir, 'out.mp4');

/** Asks for 5 s of a page of this size and length. */
function render(width: number, seconds: number, inside = '') {
  const size = `data-duration="${String(seconds)}" data-width="${String(width)}" data-height="1920"`;
  const page = `<html><head></head><div id="root" ${size}>${inside}</div></html>`;
  writeFileSync(path.join(dir, 'index.html'), page);
  return renderVideo({
    dir,
    seconds: 5,
    chrome: fixture('fake-chrome.ts'),
    ffmpeg: fixture('fake-ffmpeg.ts'),
    probe: fixture('fake-ffprobe.ts'),
    readyLimit: 100,
  });
}

void test('an FFmpeg that fails ends the run with its last lines', async () => {
  await assert.rejects(render(1080, 5, 'unrenderable'), ({ message }: Error) => {
    assert.match(message, /ffmpeg failed: [\s\S]*line 100\nConversion failed!$/);
    assert.doesNotMatch(message, /line 1\n/);
    return true;
  });
});

void test('a video of the wrong size or length fails the run, and is not out.mp4', async () => {
  await assert.rejects(render(720, 5), /it is 720x1920, not 1080x1920$/);
  await assert.rejects(render(1080, 3), /it is 3 s long, not 5 s$/);
  assert.ok(!existsSync(video));
  const { notes } = await render(1080, 5, 'unsearchable');
  assert.ok(existsSync(video));
  assert.match(notes.join(), /was not searched .*No such filter: 'freezedetect'$/s);
});

void test('a video that freezes or goes black is told with its seconds', async () => {
  const file = path.join(dir, 'frozen.mkv');
  // It moves for 1 s, stands still to second 6, is black for 1 s and moves again to second 12.
  const parts = [
    'testsrc2=s=90x160:r=10:d=1,tpad=stop_mode=clone:stop_duration=5[a]',
    'color=black:s=90x160:r=10:d=1[b]',
    'testsrc2=s=90x160:r=10:d=5[c]',
    '[a][b][c]concat=n=3,format=yuv420p',
  ];
  const as = ['-c:v', 'ffv1', file];
  execFileSync('ffmpeg', ['-v', 'error', '-filter_complex', parts.join(';'), ...as]);
  assert.deepEqual(await nothingSeen(file, 12, DEFAULTS.checks), [
    'the video is empty from 6 to 7 s',
    'the video stands still from 0.9 to 6 s',
  ]);
});

void test('a script that cannot be fetched is left to Chrome, and is named when nothing starts', async (t) => {
  t.mock.method(globalThis, 'fetch', () => Promise.reject(new Error('the line was cut')));
  const script = '<script src="https://cdn.example/moves.js"></script>';
  await render(1080, 5, script);
  await assert.rejects(
    render(1080, 5, `${script}unstarted`),
    /did not start in 0\.1 s: https:\/\/cdn\.example\/moves\.js could not be fetched: the line was cut$/,
  );
});
