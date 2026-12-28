import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pieces } from './catalogue.ts';

// Stands in for the HyperFrames CLI: every search finds the whole fixture catalogue.
const off = ['HYPERFRAMES_NO_TELEMETRY', 'DO_NOT_TRACK', 'HYPERFRAMES_SKIP_SKILLS'];
if (off.some((name) => process.env[name] !== '1')) throw new Error('telemetry is not off');

const [command, what] = process.argv.slice(2);
if (command === 'catalog') {
  const results = pieces.map(({ name, type, description, tags }) => ({
    name,
    type,
    title: name,
    description,
    tags,
  }));
  console.log(JSON.stringify({ query: what, tier: 'words', total: results.length, results }));
} else if (command === 'add') {
  const piece = pieces.find(({ name }) => name === what);
  if (!piece) throw new Error(`no piece ${String(what)}`);
  const written = Object.entries(piece.files).map(([file, source]) => {
    const target = path.resolve('compositions', file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, source);
    return target;
  });
  console.log(JSON.stringify({ ok: true, name: piece.name, written }));
} else throw new Error(`not a command this tool may run: ${String(command)}`);
