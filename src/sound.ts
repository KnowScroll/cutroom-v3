import { execFile } from 'node:child_process';
import { renameSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { WHOLE } from './camera.ts';
import { childEnv } from './env.ts';
import { FPS } from './frame.ts';
import type { Look } from './page.ts';
import type { Script } from './script.ts';
import { statesOf, thingsIn, type SceneStates } from './states.ts';
import { changeTo, landsAt } from './ways.ts';

export const EFFECTS = ['pop', 'whoosh', 'riser', 'impact', 'tick'] as const;
export type Effect = (typeof EFFECTS)[number];

/**
 * What can be heard: every kind of step; "row", things that come one after another; "picture",
 * another picture; "payoff", the biggest moment.
 */
export const EVENTS = [
  'appear',
  'draw',
  'leave',
  'point-out',
  'move',
  'copy',
  'turn',
  'travel',
  'become',
  'act',
  'push',
  'pull',
  'shake',
  'row',
  'picture',
  'payoff',
] as const;
export type SoundEvent = (typeof EVENTS)[number];

export interface SoundSettings {
  on: boolean;
  /** Of the whole track, in LUFS; less where the peak allows no more. */
  loudness: number;
  /** The highest true peak before the sound is packed, in dBTP. */
  peak: number;
  /** The least time from one moment with a sound to the next, in seconds. */
  gap: number;
  /** How many frames after its picture a sound hits. */
  after: number;
  effects: Record<Effect, { volume: number; takes: { file: string; hit: number }[] }>;
  /** What is heard at each; the sounds of one event hit together. */
  events: Record<SoundEvent, Effect[]>;
}

export interface Sound {
  effect: Effect;
  file: string;
  /** The second of the reel at which its file starts; below 0, its beginning is cut off. */
  at: number;
  /** The second at which it hits. */
  hit: number;
  volume: number;
}

export interface Track {
  sounds: Sound[];
  loudness: number;
  peak: number;
}

const FOLDER = path.join(import.meta.dirname, '..', 'sounds');

/** Where the file of a take lies; its name in the settings is from the folder of our sounds. */
const fileOf = (name: string) => path.resolve(FOLDER, name);
export const isSound = (name: string) =>
  statSync(fileOf(name), { throwIfNoEntry: false })?.isFile() === true;

interface Moment {
  event: SoundEvent;
  /** The second of the reel at which it is seen. */
  at: number;
  /** For a row: each thing of it. */
  each: number[];
}

/** Another picture: more of what is seen changes than stays. */
function isAnother(before: SceneStates, { scene, moments }: SceneStates): boolean {
  const was = before.moments.at(-1)?.state.seen;
  const now = moments[0]?.state.seen;
  // A scene that says how it comes in does so with another picture.
  if (scene.way) return true;
  if (!scene.first || !was || !now) return false;
  const kept = [...now].filter((id) => was.has(id)).length;
  return was.size + now.size - 2 * kept > kept;
}

/**
 * The second of a scene at which another picture is heard: a dive or a pull-out when the new picture
 * is first seen, a cut at the start, any other when it moves fastest.
 */
function changesAt(state: SceneStates, before: SceneStates, look: Look): number {
  // Its times are the same whatever the camera shows.
  const change = changeTo(state, before, { old: WHOLE, now: WHOLE }, look);
  if (!change) return 0;
  return change.from || change.until / 2;
}

function momentsOf(script: Script, look: Look): Moment[] {
  const states = statesOf(script);
  // A drawing does not say which scene is its biggest: the answer's.
  const biggest =
    script.scenes.find((scene) => scene.biggest !== undefined) ??
    script.scenes.find(({ says }) => says === script.explanation.length);
  return states.flatMap((state, i) => {
    const { scene } = state;
    const found: Moment[] = [];
    const add = (event: SoundEvent, at: number, each = [at]) => found.push({ event, at, each });
    const before = states[i - 1];
    if (before && isAnother(before, state)) {
      add('picture', scene.start + changesAt(state, before, look));
    }
    // What takes no time at the start of a scene only says how things stand.
    const seen = scene.steps.filter((step) => step.seconds > 0 || step.at > 0);
    for (const step of seen) {
      const at = scene.start + step.at;
      const apart = 'stagger' in step ? step.stagger : undefined;
      if (apart !== undefined && step.do !== 'leave' && thingsIn(step).length > 1) {
        add(
          'row',
          at,
          thingsIn(step).map((_, n) => at + n * apart),
        );
      } else add(step.do, at);
    }
    if (scene === biggest) {
      // Never before its picture stands.
      const first =
        scene.biggest ?? Math.min(...(seen.length > 0 ? seen.map(({ at }) => at) : [0]));
      add('payoff', scene.start + Math.max(first, landsAt(scene, look)));
    }
    return found;
  });
}

/**
 * The sounds of a reel. Of two moments closer than `gap` the one with the louder effect is heard;
 * of two as loud, the first.
 */
export function soundsFor(script: Script, settings: SoundSettings, look: Look): Sound[] {
  const { events, effects, gap, after } = settings;
  const loudest = ({ event }: Moment) =>
    Math.max(0, ...events[event].map((effect) => effects[effect].volume));
  const kept: Moment[] = [];
  for (const moment of momentsOf(script, look)
    .filter((one) => loudest(one) > 0)
    .toSorted((a, b) => loudest(b) - loudest(a) || a.at - b.at)) {
    // Every thing of a row counts, not only the first.
    const near = kept.some(({ each }) =>
      each.some((one) => moment.each.some((other) => Math.abs(one - other) < gap)),
    );
    if (!near) kept.push(moment);
  }
  const used = new Map<Effect, number>();
  return kept
    .toSorted((a, b) => a.at - b.at)
    .flatMap(({ event, each }) =>
      events[event].flatMap((effect) => {
        const { takes, volume } = effects[effect];
        return each.flatMap((seen) => {
          // Its takes come in turn: the same sound every time is the most common tell (sound.md).
          const nth = used.get(effect) ?? 0;
          const take = takes[nth % takes.length];
          if (!take || volume === 0) return [];
          used.set(effect, nth + 1);
          const hit = seen + after / FPS;
          const file = fileOf(take.file);
          return [{ effect, file, at: hit - take.hit, hit, volume }];
        });
      }),
    );
}

/** The track of a reel; none when sound is off or nothing in it makes one. */
export function trackFor(script: Script, settings: SoundSettings, look: Look): Track | undefined {
  if (!settings.on) return undefined;
  const { loudness, peak } = settings;
  const sounds = soundsFor(script, settings, look);
  return sounds.length > 0 ? { sounds, loudness, peak } : undefined;
}

const RATE = 48_000;
/** In ms; mixing the sounds of 30 s took well under a second. */
const LIMIT = 120_000;

/** One sound from all of them, `seconds` long. The inputs are numbered from `from`. */
function mixOf(sounds: Sound[], from: number, seconds: number, gain: number): string {
  const each = sounds.map(({ at, volume }, i) => {
    const cut = at < 0 ? `atrim=start=${(-at).toFixed(5)},asetpts=PTS-STARTPTS,` : '';
    const late = `adelay=${String(Math.round(Math.max(0, at) * RATE))}S:all=1`;
    return `[${String(from + i)}:a]aresample=${String(RATE)},${cut}${late},volume=${String(volume)}[s${String(i)}]`;
  });
  const all = sounds.map((_, i) => `[s${String(i)}]`).join('');
  const mix = `amix=inputs=${String(sounds.length)}:normalize=0:dropout_transition=0`;
  // FFmpeg 8.1's `amix` loses the time where its first sound ends, in one run of five. Then `apad`
  // counts on from nonsense: the file ends too early, and without `whole_len` it never ends.
  const length = `asetpts=N/SR/TB,atrim=end=${seconds.toFixed(5)},apad=whole_len=${String(Math.round(seconds * RATE))}`;
  return [...each, `${all}${mix},${length},volume=${gain.toFixed(2)}dB[mix]`].join(';');
}

async function ffmpeg(args: string[]): Promise<string> {
  const run = promisify(execFile);
  const { stderr } = await run('ffmpeg', ['-nostats', '-hide_banner', '-y', ...args], {
    env: childEnv(),
    windowsHide: true,
    timeout: LIMIT,
  });
  return stderr;
}

/** The integrated loudness and the true peak of what `ebur128` has read. */
export function levelsIn(said: string): { loudness: number; peak: number } {
  const summary = said.slice(said.lastIndexOf('Summary:'));
  const loudness = Number(/I:\s+(-?[\d.]+) LUFS/.exec(summary)?.[1]);
  const peak = Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(summary)?.[1]);
  if (!Number.isFinite(loudness) || !Number.isFinite(peak)) {
    throw new Error('ffmpeg did not say how loud the sounds are');
  }
  return { loudness, peak };
}

/**
 * Puts the sounds under the video in `file`, whose pictures are copied as they are. The whole track
 * is made louder or quieter by one number, so that no hit is squashed.
 */
export async function addSounds(file: string, seconds: number, track: Track): Promise<void> {
  const inputs = track.sounds.flatMap((sound) => ['-i', sound.file]);
  const measure = `${mixOf(track.sounds, 0, seconds, 0)};[mix]ebur128=peak=true:framelog=quiet`;
  const found = levelsIn(await ffmpeg([...inputs, '-filter_complex', measure, '-f', 'null', '-']));
  const gain = Math.min(track.loudness - found.loudness, track.peak - found.peak);
  const out = `${file}.sound.mp4`;
  const mux = [
    ...['-v', 'error', '-i', file, ...inputs],
    ...['-filter_complex', mixOf(track.sounds, 1, seconds, gain)],
    ...['-map', '0:v', '-map', '[mix]', '-c:v', 'copy'],
    ...['-c:a', 'aac', '-b:a', '128k', '-ar', String(RATE)],
    ...['-movflags', '+faststart', out],
  ];
  try {
    await ffmpeg(mux);
    renameSync(out, file);
  } finally {
    rmSync(out, { force: true });
  }
}
