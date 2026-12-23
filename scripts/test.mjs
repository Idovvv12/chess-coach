import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Chess } from '../www/vendor/chess.js';
import * as K from '../www/js/coach.js';
import { nodeEngine } from './node-engine.mjs';

const load = f => JSON.parse(readFileSync('www/data/' + f));
const lib = load('puzzles.json'), openings = load('openings.json'), eng = nodeEngine();
const O = { depth: 12, movetime: 400, multipv: 2 };
async function ask(fen, uci) {
  const c = new Chess(fen); c.move(K.parse(uci));
  const pre = await K.evaluate(eng, fen, O), post = await K.evaluate(eng, c.fen(), O);
  const j = K.judge({ fen, uci, pre, post });
  return { ...j, ...K.explain({ fen, uci, pre, post, cls: j.cls }) };
}
const show = (n, r) => console.log(`  ${n}: [${r.cls}/${r.tag}] ${r.text} ${r.better}`);

// board vision
assert.equal(K.see(new Chess('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1'), 'd5'), 1);
assert.equal(K.see(new Chess('4k3/8/4p3/3p4/8/8/3Q4/4K3 w - - 0 1'), 'd5'), 0, 'queen should not take a protected pawn');
assert.equal(K.motifs('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', 'd5c7')[0].k, 'fork');
assert.equal(K.motifs('6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1', 'a1a8')[0].backRank, true);
assert.equal(K.describe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'g1f3'), 'develops your knight');

// explanations
let r = await ask('rnbqkbnr/ppp1pppp/8/3p4/8/5N2/PPPPPPPP/RNBQKB1R w KQkq - 0 2', 'f3e5'); show('knight e5', r);
r = await ask('r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR b KQkq - 0 3', 'a7a6'); show('allows mate', r);
assert.equal(r.tag, 'king'); assert.match(r.text, /Qxf7#/);
r = await ask('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 0 4', 'b1c3'); show('misses mate', r);
assert.equal(r.tag, 'mate');
r = await ask('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'd1g4'); show('queen hang', r);
r = await ask('rnbqkb1r/pppp1ppp/5n2/4p3/4P3/3P4/PPP2PPP/RNBQKBNR w KQkq - 0 3', 'd1h5'); show('queen takeable', r);
assert.equal(r.cls, 'blunder'); assert.equal(r.tag, 'hanging');
r = await ask('6k1/5ppp/8/8/8/8/5PPP/1r2R1K1 w - - 0 1', 'h2h3'); show('left rook', r);

// puzzle library: every solution must be legal, and motif names should mostly agree with Lichess's own themes
let agree = 0, forks = 0;
for (const p of lib) {
  const c = new Chess(p[1]); const mv = p[2].split(' ');
  mv.forEach((u, i) => { if (i === 1 && p[4].split(' ').includes('mateIn1')) assert.equal(K.motifs(c.fen(), u)[0].k, 'mate'); c.move(K.parse(u)); });
  if (p[4].split(' ')[0] === 'fork' && p[3] < 1000) {
    const d = new Chess(p[1]); forks++; let hit = false;
    mv.forEach((u, i) => { if (i % 2 && K.motifs(d.fen(), u).some(m => m.k === 'fork')) hit = true; d.move(K.parse(u)); });
    agree += hit;
  }
}
console.log(`  forks recognised: ${agree}/${forks}`);
assert.ok(agree / forks > 0.85);

// full review: Legal's mate, with both sides' accuracy and brilliant queen sacrifice
const pgn = '1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5#';
const g = new Chess(); g.loadPgn(pgn);
const game = { id: 'x', moves: g.history({ verbose: true }).map(K.toUci), color: 'b' };
const t = Date.now(), rev = await K.reviewGame(game, eng, { openings });
console.log(`  review took ${Date.now() - t}ms, opening: ${rev.opening}, accuracy`, rev.acc, rev.phases);
rev.moves.forEach(m => show(m.san, m));
assert.equal(rev.moves[8].cls, 'brilliant'); assert.equal(rev.moves.at(-1).win, 100);
assert.ok(rev.acc.w > rev.acc.b);
const sum = K.summarize(rev, 'b'), weak = K.weakSpots([{ sum }]), mist = K.mistakePuzzles(game, rev);
console.log('  lesson:', K.lesson(rev).text); assert.ok(weak.length && mist.length);

// practice
const s = K.buildSession({ lib, mistakes: mist, weak, rating: 800, seen: new Set() });
assert.equal(s.length, 10); assert.ok(s[0].own); assert.equal(new Set(s.map(x => x.own?.id || x.lib[0])).size, 10);
let p = { box: 0, due: 0 }; const D = 864e5;
p = K.reschedule(p, true, 0); assert.equal(p.due, D); p = K.reschedule(p, true, 0); assert.equal(p.due, 3 * D);
p = K.reschedule(p, false, 0); assert.equal(p.due, D); assert.equal(p.box, 0);
assert.ok(K.newRating(800, 800, 1, 40) === 820 && K.newRating(800, 800, 0, 40) === 780);
eng.quit(); console.log('ALL TESTS PASSED');
