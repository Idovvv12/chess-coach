// Builds www/data/drills.json: "Is this move safe?" positions, checked and explained by the engine. Run: node scripts/build-drills.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { Chess } from '../www/vendor/chess.js';
import * as K from '../www/js/coach.js';
import { nodeEngine } from './node-engine.mjs';
const lib = JSON.parse(readFileSync('www/data/puzzles.json')).filter(p => p[3] < 1800), need = {}, out = [];
const TAGS = ['hanging', 'fork', 'pin', 'discovered', 'trapped', 'backRank', 'king', 'calc'], PER = 60, SAFE = 320;
let safe = 0, next = 0;
// shuffled in a repeatable way, so every rating gets its share
lib.sort((a, b) => (a[0] < b[0] ? -1 : 1));
async function work() {
  const eng = nodeEngine(), O = { depth: 14, movetime: 700 };
  while (next < lib.length) {
    const p = lib[next++], fen = p[1], c = new Chess(fen), wantSafe = next % 3 === 0;
    if (c.inCheck() || (wantSafe && safe >= SAFE)) continue;
    const pre = await K.evaluate(eng, fen, { ...O, multipv: 4 });
    if (K.winPct(pre.lines[0]) < 40 || K.winPct(pre.lines[0]) > 97) continue;
    let u = p[2].split(' ')[0];
    if (wantSafe) {
      const ok = pre.lines.filter(l => K.winPct(pre.lines[0]) - K.winPct(l) < 3).map(l => l.pv[0]);
      u = ok[next % ok.length];
    }
    c.move(K.parse(u));
    const post = await K.evaluate(eng, c.fen(), O), j = K.judge({ fen, uci: u, pre, post }), san = K.san(fen, u);
    if (wantSafe) {
      // safe also means: it doesn't lose anything after their best answer
      if (post.over || j.loss > 3 || j.now < 40 || K.pvMaterial(c.fen(), post.lines[0].pv) > 0) continue;
      const why = K.describe(fen, u); safe++;
      out.push(['s' + p[0], fen, u, 1, '', p[3], `${san} is safe. Your opponent has no check or capture that wins anything.${why ? ` It ${why}.` : ''}`, '']);
    } else {
      if (j.loss < 18) continue;
      const e = K.explain({ fen, uci: u, pre, post, cls: j.cls });
      if (e.side !== 'allowed' || !TAGS.includes(e.tag) || (need[e.tag] || 0) >= PER) continue;
      need[e.tag] = (need[e.tag] || 0) + 1;
      out.push(['d' + p[0], fen, u, 0, e.tag, p[3], e.text, post.lines[0].pv.slice(0, 3).join(' ')]);
    }
    if (out.length % 100 === 0) console.log(out.length, 'after', next, JSON.stringify(need), 'safe', safe);
  }
  eng.quit();
}
await Promise.all(Array.from({ length: 6 }, work));
writeFileSync('www/data/drills.json', JSON.stringify(out.sort((a, b) => a[5] - b[5])));
console.log('drills', out.length, need, 'safe', safe);
