// Plays coach levels against each other. node scripts/calibrate.mjs [gamesPerPair]
import { readFileSync } from 'node:fs';
import { Chess } from '../www/vendor/chess.js';
import * as K from '../www/js/coach.js';
import { nodeEngine } from './node-engine.mjs';
const openings = JSON.parse(readFileSync('www/data/openings.json')), N = +process.argv[2] || 24;
const pairs = [[400, 800], [600, 1000], [800, 1200], [1000, 1400], [1300, "sf1320"], [1600, "sf1320"]];
const loss = {}, stats = { mate: 0, draw: 0, plies: 0 };
async function play(e, a, b) { // a = white
  const c = new Chess(); let prevTo;
  while (!c.isGameOver() && c.history().length < 300) {
    const who = c.turn() === 'w' ? a : b; let u;
    if (typeof who === 'string') {
      e.send('setoption name UCI_LimitStrength value true'); e.send('setoption name UCI_Elo value ' + who.slice(2));
      u = (await e.go({ fen: c.fen(), depth: 30, movetime: 120 })).best;
      e.send('setoption name UCI_LimitStrength value false');
    } else {
      const { lines } = await e.go({ fen: c.fen(), depth: 8, movetime: 250, multipv: 40 });
      u = K.pickMove(c.fen(), lines, who, { prevTo, openings });
      const l = K.winPct(lines[0]) - K.winPct(lines.find(x => x.pv[0] === u)), cp = x => 'mate' in x ? (x.mate > 0 ? 1000 : -1000) : Math.max(-1000, Math.min(1000, x.cp));
      (loss[who] ??= []).push([l, cp(lines[0]) - cp(lines.find(x => x.pv[0] === u))]);
    }
    prevTo = u.slice(2, 4); c.move(K.parse(u));
  }
  const mate = c.isCheckmate(); stats[mate ? 'mate' : 'draw']++; stats.plies += c.history().length;
  return mate ? (c.turn() === 'w' ? 0 : 1) : 0.5;
}
const jobs = pairs.flatMap((p, i) => Array.from({ length: N }, (_, g) => [i, g])), score = pairs.map(() => 0);
await Promise.all(Array.from({ length: 8 }, async () => {
  const e = nodeEngine();
  for (let j; (j = jobs.shift());) { const [a, b] = pairs[j[0]]; const r = j[1] % 2 ? await play(e, a, b) : 1 - await play(e, b, a); score[j[0]] += r; }
  e.quit();
}));
pairs.forEach(([a, b], i) => console.log(`${a} vs ${b}: ${(score[i] / N * 100).toFixed(0)}%  (expected ${(K.expected(a, +String(b).replace('sf', '')) * 100).toFixed(0)}%)`));
for (const k in loss) { const l = loss[k], m = i => (l.reduce((s, x) => s + x[i], 0) / l.length).toFixed(1); console.log(`level ${k}: average loss ${m(1)} centipawns, blunders ${(l.filter(x => x[0] >= 20).length / l.length * 100).toFixed(1)}% of moves`); }
console.log(stats);
