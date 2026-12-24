import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Chess } from '../www/vendor/chess.js';
import * as K from '../www/js/coach.js';
import { LESSONS } from '../www/js/lessons.js';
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

// lesson cards: legal positions, arrows that start on a piece, and answers the engine agrees with
assert.deepEqual(Object.keys(LESSONS).sort(), Object.keys(K.TAGS).sort());
for (const [tag, cards] of Object.entries(LESSONS)) for (const [i, k] of cards.entries()) {
  const at = `${tag} card ${i + 1}`, c = new Chess(k.fen), used = [...(k.a || []), ...(k.r || [])];
  assert.ok(!c.isGameOver(), at);
  used.forEach(u => assert.ok(c.get(u.slice(0, 2)) || used.some(x => x.slice(2) === u.slice(0, 2)), `${at}: arrow ${u} starts nowhere`));
  if (i < 2) { if (k.a) { const u = k.a[0], pre = await K.evaluate(eng, k.fen, O); const n = new Chess(k.fen); n.move(K.parse(u)); const post = await K.evaluate(eng, n.fen(), O), j = K.judge({ fen: k.fen, uci: u, pre, post }); console.log(`  ${at}: ${K.san(k.fen, u)} loses ${j.loss.toFixed(0)}%`); } continue; }
  assert.ok(k.play || k.any || k.safe, at);
  for (const u of k.safe ? [] : k.any || [k.play]) {
    const r = await ask(k.fen, u); console.log(`  ${at}: ${K.san(k.fen, u)} ${r.cls} (${r.loss.toFixed(1)}) ${K.describe(k.fen, u)} | ${K.clue(k.fen, u).text}`);
    assert.ok(r.loss < 5, `${at}: ${u} is not good enough`);
  }
  if (k.safe) { const ok = c.moves({ verbose: true }).filter(m => { const n = new Chess(k.fen); n.move(m.san); return !K.winnable(n).length; }).map(m => m.san); console.log(`  ${at}: safe moves ${ok}`); assert.ok(ok.length); }
}

// questions and stories must exist and make sense for the whole library
const kinds = {}, tStory = Date.now();
for (const p of lib) {
  const mv = p[2].split(' '), c = new Chess(p[1]); c.move(K.parse(mv[0]));
  const st = K.story(c.fen(), mv.slice(1)); assert.ok(K.TAGS[st.tag] && !/undefined|null|  /.test(st.text) && st.text.length > 8, st.text);
  for (let i = 1; i < mv.length; i += 2) { const q = K.clue(c.fen(), mv[i]); assert.ok(!/undefined|null/.test(q.text) && q.sq.every(x => /^[a-h][1-8]$/.test(x)), q.text); assert.ok(!q.sq.includes(mv[i].slice(0, 2)) || c.get(mv[i].slice(0, 2)).type === 'p' || /king|threaten checkmate/.test(q.text), q.text); if (i === 1) { const k = q.text.replace(/\b[a-h][1-8]\b|\d+/g, '#').slice(0, 34); kinds[k] = (kinds[k] || 0) + 1; } c.move(K.parse(mv[i])); if (mv[i + 1]) c.move(K.parse(mv[i + 1])); }
}
console.log(`  stories took ${Date.now() - tStory}ms`, Object.entries(kinds).sort((a, b) => b[1] - a[1]).slice(0, 14));
for (const p of [lib[300], lib[1200], lib[1900], lib[2600]]) { const c = new Chess(p[1]), mv = p[2].split(' '); c.move(K.parse(mv[0])); console.log(`  ${p[3]} ${p[4]}: ${K.clue(c.fen(), mv[1]).text} -> ${K.story(c.fen(), mv.slice(1)).text}`); }

{ const c = new Chess('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1'); c.move('Ra8#'); assert.equal(K.mateWhy(c), 'Its own pieces block 3 squares, and your rook covers the rest.'); }

// a wrong puzzle move is judged by their best answer, even when a checkmate was missed
for (const [fen, uci, want] of [['r4rk1/2p3pp/p1Q1Nq2/4p1B1/3p4/8/PPP2PPP/R5K1 b - - 0 1', 'f6g5', /Nxg5.*costs you [67] points/], ['6k1/5ppp/8/3n4/8/1B6/5PPP/6K1 w - - 0 1', 'g1f1', null]]) {
  const n = new Chess(fen); n.move(K.parse(uci)); const p = K.punish({ fen, uci, post: await K.evaluate(eng, n.fen(), O) }); console.log('  punish:', p?.text);
  want ? assert.match(p.text, want) : assert.equal(p, null);
}

// "is it safe?" drills
const drills = load('drills.json'); assert.ok(drills.length > 500);
for (const d of drills) { const c = new Chess(d[1]); c.move(K.parse(d[2])); if (d[7]) d[7].split(' ').forEach(u => c.move(K.parse(u))); assert.ok(d[3] ? !d[7] : d[7] && K.TAGS[d[4]]); }
const ds = K.pickDrills(drills, { n: 10, rating: 700 }); assert.equal(new Set(ds.map(d => d[0])).size, 10); assert.ok(ds.some(d => d[3]) && ds.some(d => !d[3]));

// one topic at a time
let T = K.freshTopic(900); assert.equal(T.r, 800);
assert.equal(K.pickFocus([], {}, null), 'hanging');
assert.equal(K.pickFocus([{ tag: 'fork', share: .5 }], {}, 'hanging'), 'fork', 'an untouched default gives way to a real weak spot');
assert.equal(K.pickFocus([{ tag: 'fork', share: .5 }], { hanging: T }, 'hanging'), 'hanging', 'a started topic is finished first');
for (const tag of Object.keys(K.TAGS)) {
  const first = K.buildLesson({ lib, drills, tag, topic: T, mistakes: mist, redo: [], seen: new Set() });
  assert.equal(first.filter(x => x.card).length, 3); assert.ok(first.length >= 9 && first.length <= 16, tag + first.length);
  const later = K.buildLesson({ lib, drills, tag, topic: { ...T, taught: 1 }, mistakes: [], redo: [{ id: lib[5][0], tag, box: 0, due: 0 }], seen: new Set() });
  assert.ok(!later.some(x => x.card) && later.some(x => x.redo)); const ids = later.map(x => x.lib?.[0] || x.drill?.[0] || JSON.stringify(x.loose)); assert.equal(new Set(ids).size, ids.length);
}
for (let i = 0; i < 9; i++) T = K.practise(T, true, T.r); assert.equal(T.solid, 0); T = K.practise(T, true, T.r); assert.ok(T.solid && T.r > 900);
assert.notEqual(K.pickFocus([{ tag: 'hanging', share: .9 }], { hanging: T }, 'hanging'), 'hanging', 'solid topics rest');
let p = { box: 0, due: 0 }; const D = 864e5;
p = K.reschedule(p, true, 0); assert.equal(p.due, D); p = K.reschedule(p, true, 0); assert.equal(p.due, 3 * D);
p = K.reschedule(p, false, 0); assert.equal(p.due, D); assert.equal(p.box, 0);
assert.ok(K.newRating(800, 800, 1, 40) === 820 && K.newRating(800, 800, 0, 40) === 780);
eng.quit(); console.log('ALL TESTS PASSED');
