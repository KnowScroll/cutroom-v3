import { readFileSync } from 'node:fs';

// Stands in for ffprobe 8 on a video that the fake renderer made.
const { width, height, duration, fps } = JSON.parse(
  readFileSync(process.argv.at(-1) ?? '', 'utf8'),
) as Record<'width' | 'height' | 'duration' | 'fps', number>;
const stream = {
  width,
  height,
  avg_frame_rate: `${String(fps)}/1`,
  nb_read_frames: String(duration * fps),
};
console.log(
  JSON.stringify({ programs: [], streams: [stream], format: { duration: duration.toFixed(6) } }),
);
