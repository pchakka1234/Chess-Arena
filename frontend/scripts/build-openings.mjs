// Builds public/openings.json from the Lichess opening TSV files in data/openings (CC0).
// Run with: node scripts/build-openings.mjs
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';

const dir = new URL('../data/openings/', import.meta.url);
const out = {};
for (const file of readdirSync(dir).filter((f) => f.endsWith('.tsv')).sort()) {
  const rows = readFileSync(new URL(file, dir), 'utf8').trim().split('\n').slice(1);
  for (const row of rows) {
    const [eco, name, pgn] = row.split('\t');
    const chess = new Chess();
    for (const san of pgn.replace(/\d+\.\s*/g, ' ').trim().split(/\s+/)) chess.move(san);
    const epd = chess.fen().split(' ').slice(0, 4).join(' ');
    // Several lines can reach one position; keep the first (shortest-named) entry for stability.
    if (!out[epd] || name.length < out[epd][1].length) out[epd] = [eco, name];
  }
}
writeFileSync(new URL('../public/openings.json', import.meta.url), JSON.stringify(out));
console.log(`${Object.keys(out).length} positions`);
