// Read-only measurement of the HyperFrames registry clone: sizes, dimensions, what each item needs.
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const root = process.argv[2];
function walk(d) { return readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; }); }
const med = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
for (const kind of ['blocks', 'components']) {
  const rows = [];
  for (const name of readdirSync(join(root, kind))) {
    const dir = join(root, kind, name);
    const metaPath = join(dir, 'registry-item.json');
    if (!existsSync(metaPath)) continue;
    const meta = JSON.parse(readFileSync(metaPath, 'utf8'));
    const files = walk(dir).filter(f => !f.endsWith('registry-item.json'));
    const text = files.filter(f => /\.(html|js|css|mjs)$/.test(f));
    const src = text.map(f => readFileSync(f, 'utf8')).join('\n');
    rows.push({
      name,
      bytes: text.reduce((n, f) => n + statSync(f).size, 0),
      other: files.length - text.length,
      w: meta.dimensions?.width, h: meta.dimensions?.height,
      webgl: /getContext\(\s*['"](webgl2?|experimental-webgl)['"]/.test(src) || /gl_FragColor|precision (highp|mediump) float/.test(src),
      three: /from ['"]three['"]|three(\.module)?(\.min)?\.js|THREE\./.test(src),
      canvas2d: /getContext\(\s*['"]2d['"]/.test(src),
      gsap: /gsap\./.test(src),
      media: /<(video|audio|img)\b/.test(src),
      remote: [...src.matchAll(/(?:src|href)=["'](https?:\/\/[^"']+)["']/g)].map(m => new URL(m[1]).host),
      vars: (meta.params ?? []).length,
      deps: (meta.registryDependencies ?? meta.dependencies ?? []).length,
      tags: meta.tags ?? [],
    });
  }
  const n = rows.length, c = f => rows.filter(f).length;
  console.log(`== ${kind}: ${n}`);
  console.log(`size bytes: median ${med(rows.map(r => r.bytes))}, max ${Math.max(...rows.map(r => r.bytes))}, total ${rows.reduce((a, r) => a + r.bytes, 0)}`);
  console.log(`under 8 KB: ${c(r => r.bytes < 8000)}, 8-20 KB: ${c(r => r.bytes >= 8000 && r.bytes < 20000)}, over 20 KB: ${c(r => r.bytes >= 20000)}`);
  const dims = {}; rows.forEach(r => { const k = `${r.w}x${r.h}`; dims[k] = (dims[k] ?? 0) + 1; }); console.log('dimensions:', JSON.stringify(dims));
  console.log(`gsap ${c(r => r.gsap)}, webgl ${c(r => r.webgl)}, three ${c(r => r.three)}, canvas2d ${c(r => r.canvas2d)}, media tags ${c(r => r.media)}, non-text files ${c(r => r.other > 0)}, has variables ${c(r => r.vars > 0)}`);
  const hosts = {}; rows.forEach(r => new Set(r.remote).forEach(h => { hosts[h] = (hosts[h] ?? 0) + 1; })); console.log('remote hosts:', JSON.stringify(hosts));
  if (kind === 'blocks') {
    const noG = rows.filter(r => !r.gsap);
    console.log(`blocks without gsap: ${noG.length}; of them webgl ${noG.filter(r => r.webgl).length}, canvas2d ${noG.filter(r => r.canvas2d).length}`);
    const tags = {}; rows.forEach(r => r.tags.forEach(t => { tags[t] = (tags[t] ?? 0) + 1; }));
    console.log('top tags:', Object.entries(tags).sort((a, b) => b[1] - a[1]).slice(0, 28).map(([t, k]) => `${t} ${k}`).join(', '));
  }
}
