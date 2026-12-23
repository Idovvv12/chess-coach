// Copies vendor files and builds www/data from Lichess's CC0 datasets. Run: node scripts/build-data.mjs
import { createZstdDecompress } from 'node:zlib';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { writeFileSync, copyFileSync } from 'node:fs';
import { Chess } from 'chess.js';

const n = 'node_modules/';
for (const [a, b] of [
  ['chess.js/dist/esm/chess.js', 'vendor/chess.js'],
  ['chessground/dist/chessground.min.js', 'vendor/chessground.js'],
  ['chessground/assets/chessground.base.css', 'vendor/chessground.base.css'],
  ['chessground/assets/chessground.cburnett.css', 'vendor/chessground.cburnett.css'],
  ['stockfish/bin/stockfish-19-lite-single.js', 'engine/stockfish.js'],
  ['stockfish/bin/stockfish-19-lite-single.wasm', 'engine/stockfish.wasm'],
  ['@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2', 'fonts/nunito.woff2'],
]) copyFileSync(n + a, 'www/' + b);

// Openings: position -> name
const openings = {};
for (const f of 'abcde') {
  const tsv = await (await fetch(`https://raw.githubusercontent.com/lichess-org/chess-openings/master/${f}.tsv`)).text();
  for (const row of tsv.trim().split('\n').slice(1)) {
    const [, name, pgn] = row.split('\t');
    const c = new Chess(); c.loadPgn(pgn);
    const key = x => x.split(' ').slice(0, 3).join(' ');
    openings[key(c.fen())] = name;
    // every position on the way counts as book, named only if nothing better exists
    for (const m of c.history({ verbose: true })) openings[key(m.after)] ??= '';
  }
}
writeFileSync('www/data/openings.json', JSON.stringify(openings));
console.log('openings', Object.keys(openings).length);

// Puzzles: evenly spread over theme x rating band
const THEMES = ['hangingPiece', 'fork', 'pin', 'skewer', 'discoveredAttack', 'backRankMate', 'mateIn1', 'mateIn2', 'mateIn3',
  'trappedPiece', 'defensiveMove', 'pawnEndgame', 'rookEndgame', 'advancedPawn', 'capturingDefender', 'exposedKing', 'opening', 'quietMove'];
const PER = 40, bands = 9, need = new Map(), out = [];
for (const t of THEMES) for (let b = 0; b < bands; b++) need.set(t + b, PER);
const ac = new AbortController();
const res = await fetch('https://database.lichess.org/lichess_db_puzzle.csv.zst', { signal: ac.signal });
const src = Readable.fromWeb(res.body); src.on('error', () => {});
const z = src.pipe(createZstdDecompress()); z.on('error', () => {});
let seen = 0;
for await (const line of createInterface({ input: z })) {
  if (++seen > 1_500_000) break;
  const [id, fen, moves, rating, rd, pop, plays, themes] = line.split(',');
  const r = +rating;
  if (!(r >= 400 && r < 400 + bands * 200) || +rd > 90 || +pop < 90 || +plays < 800) continue;
  const b = Math.floor((r - 400) / 200), mine = themes.split(' ').filter(t => THEMES.includes(t));
  const hit = mine.find(t => need.get(t + b) > 0);
  if (!hit) continue;
  need.set(hit + b, need.get(hit + b) - 1);
  out.push([id, fen, moves, r, mine.join(' ')]);
}
ac.abort();
out.sort((a, b) => a[3] - b[3]);
writeFileSync('www/data/puzzles.json', JSON.stringify(out));
console.log('scanned', seen, 'puzzles', out.length, 'short:', [...need].filter(([, v]) => v > 0).map(([k, v]) => k + ':' + v).join(' '));
process.exit(0);
