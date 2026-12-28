// Read-only: how many registry items remain after excluding WebGPU, 3D and items that ship or need media files.
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const root = process.argv[2];
function walk(d) { return readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; }); }
for (const kind of ['blocks', 'components']) {
  let total = 0, gpu = 0, three = 0, media = 0, left = 0, leftBytes = [];
  for (const name of readdirSync(join(root, kind))) {
    const dir = join(root, kind, name);
    if (!existsSync(join(dir, 'registry-item.json'))) continue;
    total++;
    const meta = readFileSync(join(dir, 'registry-item.json'), 'utf8');
    const files = walk(dir).filter(f => !f.endsWith('registry-item.json'));
    const text = files.filter(f => /\.(html|js|css|mjs)$/.test(f));
    const src = text.map(f => readFileSync(f, 'utf8')).join('\n');
    const isGpu = /navigator\.gpu|requestAdapter|wgsl/.test(src) || /"webgpu/.test(meta);
    const is3d = /from ['"]three['"]|three(\.module)?(\.min)?\.js|THREE\./.test(src) || /"3d"/.test(meta);
    const isMedia = files.some(f => /\.(png|jpe?g|webp|gif|mp4|webm|mov|mp3|wav|glb|gltf)$/i.test(f)) || /<(video|audio)\b/.test(src);
    gpu += isGpu; three += is3d; media += isMedia;
    if (!isGpu && !is3d && !isMedia) { left++; leftBytes.push(text.reduce((n, f) => n + statSync(f).size, 0)); }
  }
  leftBytes.sort((a, b) => a - b);
  console.log(`${kind}: total ${total}, need WebGPU ${gpu}, 3D ${three}, ship or play media ${media}, left ${left}, median size of left ${leftBytes[Math.floor(leftBytes.length / 2)]} bytes`);
}
