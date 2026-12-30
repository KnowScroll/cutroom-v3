import { execFile, spawn } from 'node:child_process';
import { renameSync } from 'node:fs';
import { availableParallelism, freemem, totalmem } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import { STILL_ENDING } from './audit.ts';
import { inChrome, type OpenPage } from './chrome.ts';
import { childEnv } from './env.ts';
import { FPS, FRAME, show } from './frame.ts';
import { lastLines } from './process.ts';
import { LONGEST_STILL } from './script-check.ts';
import { addSounds, type Track } from './sound.ts';

const VIDEO = 'out.mp4';
const UNCHECKED = 'out.unchecked.mp4';

/** In seconds, for a reel this long; one of 30 s took 21 s on the development machine. */
const limitFor = (seconds: number) => 120 + 10 * seconds;

/**
 * After HyperFrames' packages/producer/src/services/render/stages/probeStage.ts: a part of a frame
 * at the end is a whole frame, but a hair of rounding is none.
 */
function framesIn(seconds: number): number {
  const exact = seconds * FPS;
  const nearest = Math.round(exact);
  return Math.abs(exact - nearest) <= 0.001 ? nearest : Math.ceil(exact);
}

/** In ms; reading 20 s of video to its end took 1 s. */
const PROBE_LIMIT = 120_000;

const MB = 1024 ** 2;
/** In MB: a 30 s reel took 1,320 with one page, FFmpeg in it, and 1,720 with five. */
const MEMORY = 1200;
const MEMORY_PER_PAGE = 200;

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
 * How many pages take frames at the same time: one for every 2.5 cores and for every 1.5 GB in half
 * of the memory, 6 at most, after HyperFrames' packages/engine/src/services/parallelCoordinator.ts
 * (tag v0.8.34, Apache-2.0, blocks/LICENSE); and no more than the memory that is free can hold.
 */
function pagesAtOnce(): number {
  const room = (freemem() / MB - MEMORY) / MEMORY_PER_PAGE;
  const most = Math.min(6, availableParallelism() / 2.5, totalmem() / MB / 2 / 1536, room);
  return Math.max(1, Math.floor(most));
}

/**
 * FFmpeg, making a video of the pictures it is given. After streamingEncoder.ts and chunkEncoder.ts
 * beside that file, with their settings. Changed: one run in place of two, the colours as below.
 */
function startFilm(file: string, stand?: string) {
  const picture = [
    // Without exact rounding, flat colours come out up to 2 of 255 darker than in the page.
    'scale=in_range=pc:out_range=tv:flags=accurate_rnd+full_chroma_int',
    // Chrome puts a colour profile in each picture. In a video, players would read it, not bt709.
    'sidedata=mode=delete:type=ICC_PROFILE',
    'setparams=color_primaries=bt709:color_trc=bt709',
  ];
  const args = [
    ...['-v', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-'],
    ...['-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-bf', '0'],
    ...['-x264-params', 'aq-mode=3:aq-strength=0.8:deblock=1,1'],
    ...['-colorspace:v', 'bt709', '-vf', picture.join(','), '-pix_fmt', 'yuv420p'],
    ...['-movflags', '+faststart', '-y', file],
  ];
  const [command, script] = stand ? [process.execPath, [stand]] : ['ffmpeg', []];
  const child = spawn(command, [...script, ...args], {
    env: childEnv(),
    windowsHide: true,
    stdio: ['pipe', 'ignore', 'pipe'],
  });
  let said = '';
  child.stderr.on('data', (more: Buffer) => {
    said = (said + more.toString()).slice(-10_000);
  });
  const ended = new Promise<void>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else
        reject(new Error(`ffmpeg failed: ${lastLines(said) || `it ended with ${String(code)}`}`));
    });
  });
  ended.catch(() => undefined);
  // When FFmpeg ends early, `ended` says why; this only says that the pipe is closed.
  child.stdin.on('error', () => undefined);
  return {
    add: async (picture: Buffer) => {
      if (child.stdin.write(picture)) return;
      const drained = new Promise<void>((resolve) => child.stdin.once('drain', resolve));
      await Promise.race([drained, ended]);
    },
    finish: async () => {
      child.stdin.end();
      await ended;
    },
    stop: async () => {
      child.kill('SIGKILL');
      await ended.catch(() => undefined);
    },
  };
}

/** A video, and one sentence for each stretch of it in which a viewer sees nothing or no change. */
interface Film {
  video: string;
  notes: string[];
}

/**
 * Makes a video of the index.html in `dir`, checks it and returns its name there. A video that
 * fails the check never gets that name; one that is empty or frozen for a while does.
 */
export async function renderVideo(options: {
  dir: string;
  /** How long the reel must be. */
  seconds: number;
  /** The sounds to put under it; without them it has no sound track. */
  track?: Track | undefined;
  /** For tests only: scripts that stand in for Chrome, FFmpeg and ffprobe. */
  chrome?: string;
  ffmpeg?: string;
  probe?: string;
  readyLimit?: number;
}): Promise<Film> {
  const { dir, seconds, track, chrome, ffmpeg, probe, readyLimit } = options;
  const file = path.join(dir, UNCHECKED);
  const frames = framesIn(seconds);
  let waitingFor = 'Chrome';
  const film = startFilm(file, ffmpeg);
  try {
    const limits = { limit: limitFor(seconds), waitingFor: () => waitingFor, readyLimit };
    await inChrome({ dir, chrome, ...limits }, async (open) => {
      const pages = await Promise.all(Array.from({ length: pagesAtOnce() }, () => open()));
      const jpeg = async (page: OpenPage, frame: number, last?: Buffer) =>
        (await page.goTo(frame / FPS)) || !last
          ? Buffer.from(await page.picture('jpeg'), 'base64')
          : last;
      const take = (...one: Parameters<typeof jpeg>) => {
        const picture = jpeg(...one);
        // When it fails, the one that waits for it is told, unless the run has failed before.
        picture.catch(() => undefined);
        return picture;
      };
      // With five pages, the first one takes frames 0, 5 and 10 and the second one 1, 6 and 11.
      const coming = pages.map((page, i) => take(page, i));
      for (let frame = 0; frame < frames; frame += 1) {
        const i = frame % pages.length;
        const [page, picture] = [pages[i], await coming[i]];
        if (!page || !picture) break;
        const next = frame + pages.length;
        if (next < frames) coming[i] = take(page, next, picture);
        waitingFor = 'FFmpeg';
        await film.add(picture);
        waitingFor = 'Chrome';
      }
      waitingFor = 'FFmpeg';
      await film.finish();
    });
  } catch (e) {
    await film.stop();
    throw new Error(`the video could not be made: ${e instanceof Error ? e.message : String(e)}`, {
      cause: e,
    });
  }
  // A mix that fails costs the sound and not the video: the file is as it was.
  const silent = track
    ? await addSounds(file, frames / FPS, track).then(
        () => [],
        (e: unknown) => [`the video has no sound, for the mix failed: ${lastLines(String(e))}`],
      )
    : [];
  const [wrong, notes] = await Promise.all([
    faults(file, seconds, probe),
    // A search that fails says nothing against the video.
    nothingSeen(file, seconds, ffmpeg).catch((e: unknown) => {
      const late = e instanceof Error && 'killed' in e && e.killed === true;
      const why = late ? `it took over ${String(PROBE_LIMIT / 1000)} s` : lastLines(String(e));
      return [`the video was not searched for empty and frozen stretches: ${why}`];
    }),
  ]);
  if (wrong.length > 0) throw new Error(`the video ${file} is wrong: ${wrong.join('; ')}`);
  renameSync(file, path.join(dir, VIDEO));
  return { video: VIDEO, notes: [...silent, ...notes] };
}

/** In seconds: how long the video may be empty, black included (blankSpan.ts of 0.10.79). */
const LONGEST_EMPTY = 0.5;
/**
 * In dB: frames of the video that differ by less are the same. Measured on 7 saved videos: -70
 * misses a small thing that moves (run 15), -90 takes the noise of the encoder for movement.
 */
const FREEZE_NOISE = -80;
/** Of 255: an edge in the video fainter than this is none (framePixels.ts, as the next). */
const FAINTEST_EDGE = 24;
/** A frame with fewer pixels on an edge is empty. */
const FEWEST_EDGE_PIXELS = 16;

/**
 * Where a video is empty or frozen. Empty is a frame without edges (HyperFrames' framePixels.ts):
 * black, another colour, or a soft change from one to another.
 */
export async function nothingSeen(
  file: string,
  seconds: number,
  ffmpeg?: string,
): Promise<string[]> {
  // Sobel counts a step between two pixels four times.
  const faintest = (4 * FAINTEST_EDGE) / 255;
  const plain = 1 - FEWEST_EDGE_PIXELS / (FRAME.width * FRAME.height);
  const measures = [
    `freezedetect=n=${String(FREEZE_NOISE)}dB:d=${String(LONGEST_STILL)}`,
    'format=gray,sobel',
    `blackdetect=d=${String(LONGEST_EMPTY)}:pix_th=${show(faintest)}:pic_th=${String(plain)}`,
  ];
  const args = ['-hide_banner', '-nostats', '-i', file, '-vf', measures.join(), '-f', 'null', '-'];
  const [command, script] = ffmpeg ? [process.execPath, [ffmpeg]] : ['ffmpeg', []];
  const { stderr } = await promisify(execFile)(command, [...script, ...args], {
    env: childEnv(),
    timeout: PROBE_LIMIT,
  });
  const times = (name: string) =>
    [...stderr.matchAll(new RegExp(`\\b${name}: ?([\\d.]+)`, 'g'))].map(([, at]) => Number(at));
  // What lasts to the end of the video may have no end of its own.
  const stretches = (name: string) => {
    const ends = times(`${name}_end`);
    return times(`${name}_start`).map((from, i) => ({ from, to: ends[i] ?? seconds }));
  };
  const frozen = stretches('freeze').filter(
    ({ from, to }) => Math.min(to, seconds - STILL_ENDING) - from > LONGEST_STILL,
  );
  return Object.entries({ 'is empty': stretches('black'), 'stands still': frozen }).flatMap(
    ([what, all]) =>
      all.map(({ from, to }) => `the video ${what} from ${show(from, 2)} to ${show(to, 2)} s`),
  );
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
