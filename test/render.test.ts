import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { renderVideo } from '../src/render.ts';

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

void test('a page whose timeline never starts ends the run in time', async () => {
  await assert.rejects(render(1080, 5, 'unstarted'), /the timeline .* did not start in 0\.1 s$/);
});

void test('a video of the wrong size or length fails the run, and is not out.mp4', async () => {
  await assert.rejects(render(720, 5), /it is 720x1920, not 1080x1920$/);
  await assert.rejects(render(1080, 3), /it is 3 s long, not 5 s$/);
  assert.ok(!existsSync(video));
  await render(1080, 5);
  assert.ok(existsSync(video));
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
