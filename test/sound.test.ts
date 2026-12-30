import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { DEFAULTS } from '../src/config.ts';
import { readLook } from '../src/page.ts';
import { addSounds, levelsIn, soundsFor, trackFor } from '../src/sound.ts';
import { scriptOf } from './fixtures/script.ts';

const dir = mkdtempSync(path.join(tmpdir(), 'cutroom-'));
after(() => {
  rmSync(dir, { recursive: true, force: true });
});

const settings = DEFAULTS.reel.sound;

void test('a script has its sounds where things happen, and none close together', () => {
  const comes = { do: 'appear' as const, what: ['bar'], seconds: 0.5, reads: 'it comes' };
  const script = scriptOf(3, {
    // Sets how things stand, then comes, then comes again too soon to be heard.
    s1: { steps: [0, 1, 1.5].map((at) => ({ ...comes, at, seconds: at && 0.5 })) },
    // Another picture, dived into: it is first seen 0.4 s in.
    s2: { first: [], way: { kind: 'dive', to: 'thing' } },
    s3: { says: 2, steps: [{ ...comes, at: 0.5 }] },
  });
  const heard = (given = settings) =>
    soundsFor(script, given, readLook()).map(({ effect, hit }) => [
      effect,
      Math.round(hit * 1000) / 1000,
    ]);
  assert.deepEqual(heard(), [
    ['pop', 1.033],
    ['whoosh', 3.433],
    ['riser', 6.533],
    ['impact', 6.533],
  ]);
  const [pop] = soundsFor(script, { ...settings, gap: 0 }, readLook());
  assert.equal(pop?.hit, pop?.at);
  assert.equal(heard({ ...settings, gap: 0 }).length, 6);
  assert.equal(trackFor(script, { ...settings, on: false }, readLook()), undefined);
});

void test('the mix of a one-second video hits on time, under its peak, pictures untouched', async () => {
  const file = path.join(dir, 'out.mp4');
  const ffmpeg = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', ...args]);
  ffmpeg('-f', 'lavfi', '-i', 'color=black:s=64x64:r=30:d=1', '-pix_fmt', 'yuv420p', file);
  const pictures = () => String(ffmpeg('-i', file, '-map', '0:v', '-c', 'copy', '-f', 'md5', '-'));
  const before = pictures();
  const [whoosh, impact] = [settings.effects.whoosh, settings.effects.impact].map(
    ({ takes, volume }) => ({ ...takes[0], volume }),
  );
  const at = (one: typeof impact, hit: number) => ({
    effect: 'impact' as const,
    file: path.resolve(import.meta.dirname, '../sounds', one?.file ?? ''),
    at: hit - (one?.hit ?? 0),
    hit,
    volume: one?.volume ?? 0,
  });
  // The first starts before the video does, so its beginning is cut off.
  await addSounds(file, 1, { sounds: [at(whoosh, 0.1), at(impact, 0.6)], loudness: -15, peak: -2 });

  assert.equal(pictures(), before);
  const samples = ffmpeg('-i', file, '-f', 's16le', '-ac', '1', '-ar', '48000', '-');
  assert.ok(Math.abs(samples.length / 2 / 48_000 - 1) < 1 / 30);
  // The impact is the loudest thing: its first strong sample is where it hits.
  const loud = Array.from({ length: samples.length / 2 }, (_, i) =>
    Math.abs(samples.readInt16LE(2 * i)),
  );
  const half = Math.max(...loud) / 2;
  const first = loud.findIndex((one, i) => i > 0.45 * 48_000 && one >= half) / 48_000;
  assert.ok(Math.abs(first - 0.6) < 1 / 30, `it hits at ${String(first)} s`);
  const measured = spawnSync(
    'ffmpeg',
    ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'],
    { encoding: 'utf8' },
  );
  assert.ok(levelsIn(measured.stderr).peak <= -1);
});
