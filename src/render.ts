import { execFile } from 'node:child_process';
import { renameSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import { childEnv } from './env.ts';
import { hyperframes } from './hyperframes.ts';
import { FRAME, show } from './plan.ts';

const FPS = 30;
const VIDEO = 'out.mp4';
const UNCHECKED = 'out.unchecked.mp4';

/**
 * In seconds, for a reel this long. A plain page took 1.3 s for each second of video on the
 * development machine, and one whose timeline never started 113 s in all.
 */
const limitFor = (seconds: number) => 120 + 10 * seconds;

/** In ms; reading 20 s of video to its end took 1 s. */
const PROBE_LIMIT = 120_000;

const probed = z.object({
  streams: z.tuple([
    z.object({
      width: z.number(),
      height: z.number(),
      avg_frame_rate: z.string(),
      nb_read_frames: z.coerce.number(),
    }),
  ]),
  format: z.object({ duration: z.coerce.number() }),
});

/**
 * Renders the index.html in `dir`, checks the video and returns its name there. A video that fails
 * the check never gets that name.
 */
export async function renderVideo(options: {
  dir: string;
  /** How long the reel must be. */
  seconds: number;
  /** For tests only: another HyperFrames CLI, and a script that stands in for ffprobe. */
  cli?: string;
  probe?: string;
}): Promise<string> {
  const { dir, seconds, cli, probe } = options;
  // Without --no-best-effort a page whose timeline never started is rendered as a still picture.
  const how = ['--quality', 'standard', '--fps', String(FPS), '--no-best-effort', '--quiet'];
  await hyperframes(['render', ...how, '--output', UNCHECKED], dir, cli, limitFor(seconds));
  const file = path.join(dir, UNCHECKED);
  const wrong = await faults(file, seconds, probe);
  if (wrong.length > 0) throw new Error(`the video ${file} is wrong: ${wrong.join('; ')}`);
  renameSync(file, path.join(dir, VIDEO));
  return VIDEO;
}

/** What is wrong with a video. It is read to its end, so one that breaks off is found. */
async function faults(file: string, seconds: number, probe?: string): Promise<string[]> {
  const wanted = 'stream=width,height,avg_frame_rate,nb_read_frames:format=duration';
  const args = ['-v', 'error', '-select_streams', 'v', '-count_frames', '-show_entries', wanted];
  const [command, script] = probe ? [process.execPath, [probe]] : ['ffprobe', []];
  const { stdout } = await promisify(execFile)(command, [...script, ...args, '-of', 'json', file], {
    env: childEnv(),
    timeout: PROBE_LIMIT,
  });
  const read = probed.safeParse(JSON.parse(stdout));
  if (!read.success) return [`ffprobe finds no video in it that can be read: ${stdout}`];
  const [{ width, height, avg_frame_rate, nb_read_frames: frames }] = read.data.streams;
  const { duration } = read.data.format;
  const [count = 0, per = 1] = avg_frame_rate.split('/').map(Number);
  const rate = count / per;
  const due = Math.round(duration * rate);

  const found: string[] = [];
  if (width !== FRAME.width || height !== FRAME.height) {
    const right = `${String(FRAME.width)}x${String(FRAME.height)}`;
    found.push(`it is ${String(width)}x${String(height)}, not ${right}`);
  }
  if (rate !== FPS) found.push(`it has ${show(rate)} frames a second, not ${String(FPS)}`);
  // A length that is no whole number of frames comes out up to one frame off.
  if (Math.abs(duration - seconds) > 1 / FPS + 0.001) {
    found.push(`it is ${show(duration)} s long, not ${show(seconds)} s`);
  }
  if (frames < due - 1) {
    found.push(`only ${String(frames)} of its ${String(due)} frames can be read`);
  }
  return found;
}
