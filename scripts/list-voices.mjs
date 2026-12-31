#!/usr/bin/env node
/**
 * Prints every voice line that has no recording yet: id, speaker, text, target path.
 * Table by default, `--json` for a machine list. All levels.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VOICE_DIR = path.join(ROOT, 'public/assets/audio/voice');
const recorded = new Set(readdirSync(VOICE_DIR).filter((f) => f.endsWith('.mp3')).map((f) => f.replace(/\.mp3$/, '')));

const files = [
  'src/cinematics/scenes.js',
  'src/cinematics/bulwarkScenes.js',
  'src/cinematics/transitOutro.js',
  'src/mission/recoveryLines.js',
  'src/mission/transitLines.js',
  'src/mission/bulwarkLines.js',
];

const LINE = /(?:voice|id):\s*'([a-z0-9_]+)'[\s\S]{0,80}?speaker:\s*'([^']+)'[\s\S]{0,40}?text:\s*'((?:\\'|[^'])*)'/g;
const OBJ = /([a-z0-9_]+):\s*line\(\s*'([^']+)'\s*,\s*'((?:\\'|[^'])*)'/g;
const SUB = /\{\s*t:\s*[\d.]+,\s*dur:\s*[\d.]+,\s*speaker:\s*'([^']+)'\s*,\s*text:\s*'((?:\\'|[^'])*)'(?:,\s*voice:\s*'([^']+)')?/g;

const rows = [];
const seen = new Set();
function add(id, speaker, text) {
  if (!id || recorded.has(id) || seen.has(id)) return;
  seen.add(id);
  rows.push({ id, speaker, text: text.replace(/\\'/g, "'"), path: `public/assets/audio/voice/${id}.mp3` });
}

for (const rel of files) {
  const src = readFileSync(path.join(ROOT, rel), 'utf8');
  for (const m of src.matchAll(OBJ)) add(m[1], m[2], m[3]);
  for (const m of src.matchAll(SUB)) add(m[3] || '', m[1], m[2]);
  for (const m of src.matchAll(LINE)) add(m[1], m[2], m[3]);
}

const json = process.argv.includes('--json');
if (json) {
  console.log(JSON.stringify(rows, null, 2));
} else {
  console.log(`${'id'.padEnd(28)} ${'speaker'.padEnd(16)} path`);
  for (const row of rows) {
    console.log(`${row.id.padEnd(28)} ${row.speaker.padEnd(16)} ${row.path}`);
    console.log(`  ${row.text}`);
  }
  console.log(`\n${rows.length} lines without a recording.`);
}
