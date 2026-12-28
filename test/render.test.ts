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

/** Asks for 20 s of a page of this size and length. */
function render(width: number, seconds: number, inside = '') {
  const size = `data-duration="${String(seconds)}" data-width="${String(width)}" data-height="1920"`;
  writeFileSync(path.join(dir, 'index.html'), `<div id="root" ${size}>${inside}</div>`);
  const fakes = { cli: fixture('fake-hyperframes.ts'), probe: fixture('fake-ffprobe.ts') };
  return renderVideo({ dir, seconds: 20, ...fakes });
}

void test('a render that exits non-zero fails the run with its last lines', async () => {
  await assert.rejects(render(1080, 20, 'unrenderable'), ({ message }: Error) => {
    assert.match(message, /render failed: [\s\S]*line 100\n[\s\S]*has zero duration\.$/);
    assert.doesNotMatch(message, /line 1\n/);
    return true;
  });
});

void test('a video of the wrong size or length fails the run, and is not out.mp4', async () => {
  await assert.rejects(render(720, 20), /it is 720x1920, not 1080x1920$/);
  await assert.rejects(render(1080, 12), /it is 12 s long, not 20 s$/);
  assert.ok(!existsSync(video));
  await render(1080, 20);
  assert.ok(existsSync(video));
});
