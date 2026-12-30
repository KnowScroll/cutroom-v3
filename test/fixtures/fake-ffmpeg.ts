import { readFileSync, writeFileSync } from 'node:fs';

// Stands in for FFmpeg: its video says what fake-ffprobe finds in it, the size and the length that
// are in the first of the pictures, which are the source of a page.
// Asked to search a video, it finds nothing in it, or cannot.
if (process.argv.at(-1) === '-') {
  const file = process.argv[process.argv.indexOf('-i') + 1] ?? '';
  if (!readFileSync(file, 'utf8').includes('unsearchable')) process.exit();
  console.error("No such filter: 'freezedetect'");
  process.exit(1);
}
let pictures = '';
for await (const more of process.stdin) {
  pictures += String(more);
  if (pictures.includes('unrenderable')) {
    for (let i = 1; i <= 100; i += 1) console.error(`line ${String(i)}`);
    console.error('Conversion failed!');
    process.exit(1);
  }
}
const [width, height, duration] = ['width', 'height', 'duration'].map((name) =>
  Number(new RegExp(`data-${name}="([\\d.]+)"`).exec(pictures)?.[1]),
);
const fps = Number(process.argv[process.argv.indexOf('-framerate') + 1]);
const mark = pictures.includes('unsearchable') ? 'unsearchable' : '';
writeFileSync(process.argv.at(-1) ?? '', JSON.stringify({ width, height, duration, fps, mark }));
