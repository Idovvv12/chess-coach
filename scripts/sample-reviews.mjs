// Prints what the coach says about mistakes in games at a given level, for reading by eye. node scripts/perf.mjs 800 2
import { readFileSync } from 'node:fs';
import { Chess } from '../www/vendor/chess.js'; import * as K from '../www/js/coach.js'; import { nodeEngine } from './node-engine.mjs';
const openings = JSON.parse(readFileSync('www/data/openings.json')), e = nodeEngine(), [, , lv = 800, n = 2] = process.argv;
for (let i = 0; i < n; i++) {
  const c = new Chess(), moves = []; let to;
  while (!c.isGameOver() && moves.length < 120) { const { lines } = await e.go({ fen: c.fen(), depth: 8, movetime: 250, multipv: 40 }), u = K.pickMove(c.fen(), lines, +lv, { prevTo: to, openings }); to = u.slice(2, 4); c.move(K.parse(u)); moves.push(u); }
  const r = await K.reviewGame({ moves, color: 'w' }, e, { openings });
  console.log(`\n== ${r.opening} | ${moves.length} plies | accuracy`, r.acc);
  const d = new Chess();
  for (const m of r.moves) { if (m.mine && K.BAD.has(m.cls)) console.log(`${d.fen()}\n  ${m.san} -${m.loss} [${m.cls}/${m.tag}] ${m.text} ${m.better}`); d.move(K.parse(m.uci)); }
  console.log(K.lesson(r).text);
}
e.quit();
