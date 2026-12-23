// The coach's brain: judging moves, explaining them, finding weak spots, choosing puzzles, playing at a level.
// No DOM here, so it can be tested in Node (npm test).
import { Chess } from '../vendor/chess.js';

export const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
export const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const other = c => (c === 'w' ? 'b' : 'w');
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const list = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1));

export const parse = u => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
export const toUci = m => m.from + m.to + (m.promotion || '');
export const san = (fen, u) => new Chess(fen).move(parse(u)).san;
export const posKey = fen => fen.split(' ').slice(0, 3).join(' ');

// ---------- scores ----------
export const winPct = s => ('mate' in s ? (s.mate > 0 ? 100 : 0) : 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * s.cp)) - 1));
export const moveAcc = loss => clamp(103.1668 * Math.exp(-0.04354 * loss) - 3.1669, 0, 100);
export function gameAcc(accs) {
  if (!accs.length) return null;
  const mean = accs.reduce((a, b) => a + b, 0) / accs.length;
  const harm = accs.length / accs.reduce((a, b) => a + 1 / Math.max(b, 5), 0);
  return (mean + harm) / 2;
}
export const evalText = (s, turn) => {
  const sign = turn === 'w' ? 1 : -1;
  if ('mate' in s) return s.mate === 0 ? '#' : (s.mate * sign > 0 ? 'M' : '-M') + Math.abs(s.mate);
  const v = s.cp * sign / 100;
  return (v > 0 ? '+' : '') + v.toFixed(1);
};

// Engine result for a position, including finished games the engine has nothing to say about.
export async function evaluate(engine, fen, opts) {
  const c = new Chess(fen);
  if (c.isCheckmate()) return { lines: [{ mate: 0, pv: [] }], over: true };
  if (c.isGameOver()) return { lines: [{ cp: 0, pv: [] }], over: true };
  return engine.go({ fen, ...opts });
}

// ---------- board vision ----------
// These run hundreds of times per move, so they use chess.js's internal move list (the public one
// also writes out notation for every move, ~50x slower). Safe because vendor/chess.js is a fixed copy.
const name = i => 'abcdefgh'[i & 7] + (8 - (i >> 4));
function tryMove(c, m, f) { c._makeMove(m); try { return f(); } finally { c._undoMove(); } }

// Material the side to move nets by starting an exchange on `sq`.
export function see(c, sq) {
  if (!c.isAttacked(sq, c.turn())) return 0;
  const caps = c._moves().filter(m => m.captured && name(m.to) === sq && !(m.flags & 8)); // 8 = en passant
  if (!caps.length) return 0;
  const m = caps.reduce((a, b) => (VAL[b.piece] < VAL[a.piece] ? b : a));
  return Math.max(0, VAL[m.captured] - tryMove(c, m, () => see(c, sq)));
}

export function flip(c) {
  if (c.inCheck()) return null;
  const f = c.fen().split(' ');
  f[1] = other(f[1]); f[3] = '-';
  try { return new Chess(f.join(' ')); } catch { return null; }
}

const pieces = (c, color) => c.board().flat().filter(p => p && p.color === color);

// Pieces the side to move can win right now by simple captures.
export const winnable = c => pieces(c, other(c.turn())).filter(p => p.type !== 'k')
  .map(p => ({ ...p, gain: see(c, p.square) })).filter(p => p.gain > 0).sort((a, b) => b.gain - a.gain);

const DIRS = { b: [[1, 1], [1, -1], [-1, 1], [-1, -1]], r: [[1, 0], [-1, 0], [0, 1], [0, -1]] };
DIRS.q = [...DIRS.b, ...DIRS.r];
function ray(c, sq, [dx, dy]) {
  const out = [];
  let x = sq.charCodeAt(0) - 97 + dx, y = +sq[1] + dy;
  for (; x >= 0 && x < 8 && y >= 1 && y <= 8; x += dx, y += dy) {
    const s = String.fromCharCode(97 + x) + y, p = c.get(s);
    if (p) { out.push({ ...p, square: s }); if (out.length === 2) break; }
  }
  return out;
}

// Which tactical ideas does this move create? Most important first.
export function motifs(fen, u) {
  const c = new Chess(fen), before = new Chess(fen), us = c.turn(), them = other(us), m = c.move(parse(u)), res = [];
  const mover = m.promotion || m.piece;
  if (c.isCheckmate()) {
    const k = c.findPiece({ type: 'k', color: them })[0];
    return [{ k: 'mate', backRank: 'rq'.includes(mover) && k[1] === (them === 'w' ? '1' : '8') && m.to[1] === k[1] }];
  }
  const risk = see(c, m.to), gain = (m.captured ? VAL[m.captured] : 0) - risk, safe = risk === 0 || gain > 0;
  if (m.promotion && safe) res.push({ k: 'promotion', piece: m.promotion, rank: 1 });
  if (m.captured && gain > 0)
    res.push({ k: before.attackers(m.to, them).length ? 'wins' : 'free', piece: m.captured, sq: m.to, gain, rank: gain >= 3 ? 2 : 6 });
  if (safe) {
    const undefended = p => p.type !== 'p' && !c.attackers(p.square, them).length;
    const enemies = pieces(c, them);
    const targets = enemies.filter(p => (p.type === 'k' || VAL[p.type] > VAL[mover] || undefended(p)) && c.attackers(p.square, us).includes(m.to));
    if (targets.length > 1) res.push({ k: 'fork', targets: targets.sort((a, b) => VAL[b.type] - VAL[a.type]), rank: 3 });
    for (const d of DIRS[mover] || []) {
      const [a, b] = ray(c, m.to, d);
      if (!b || a.color !== them || b.color !== them) continue;
      if (a.type !== 'p' && a.type !== 'k' && VAL[b.type] > VAL[a.type] && VAL[b.type] > VAL[mover]) res.push({ k: 'pin', targets: [a, b], rank: 7 });
      else if (VAL[a.type] > VAL[b.type] && VAL[a.type] > VAL[mover] && VAL[b.type] >= 3 && (undefended(b) || VAL[b.type] > VAL[mover]))
        res.push({ k: 'skewer', targets: [a, b], rank: 4 });
    }
    const f = flip(c);
    if (f) {
      for (const p of winnable(f)) {
        if (p.type === 'p') continue;
        const stuck = VAL[p.type] >= 3 && c._moves({ square: p.square }).every(e =>
          tryMove(c, e, () => see(c, name(e.to))) > (e.captured ? VAL[e.captured] : 0));
        res.push({ k: stuck ? 'trapped' : 'threat', piece: p.type, sq: p.square, rank: stuck ? 5 : 8 });
      }
    }
  }
  // discovered attacks work even when the moving piece itself can be taken
  const seen = pieces(c, them).filter(t => t.type !== 'p').filter(t =>
    c.attackers(t.square, us).some(s => s !== m.to && 'brq'.includes(c.get(s).type) && !before.attackers(t.square, us).includes(s)
      && (t.type === 'k' || VAL[t.type] > VAL[c.get(s).type] || !c.attackers(t.square, them).length)));
  if (seen.length) res.push({ k: 'discovered', targets: seen, rank: 3.5 });
  return res.sort((a, b) => a.rank - b.rank);
}

const an = p => (p === 'p' ? 'a pawn' : 'a ' + NAME[p]);
function motifText(m, their = 'the') {
  const t = m.targets?.map(p => `${their} ${NAME[p.type]}`);
  switch (m.k) {
    case 'mate': return 'is checkmate';
    case 'promotion': return `promotes to ${an(m.piece)}`;
    case 'free': return `takes ${an(m.piece)} that nobody protects`;
    case 'wins': return `wins ${m.gain >= VAL[m.piece] ? an(m.piece) : 'material'} on ${m.sq}`;
    case 'fork': return `attacks ${list(t)} at the same time`;
    case 'pin': return `pins ${t[0]} to ${t[1]}`;
    case 'skewer': return `attacks ${t[0]}, with ${t[1]} stuck behind it`;
    case 'discovered': return `opens a hidden attack on ${list(t)}`;
    case 'trapped': return `traps ${their} ${NAME[m.piece]} on ${m.sq}`;
    case 'threat': return `threatens ${their} ${NAME[m.piece]} on ${m.sq}`;
  }
}
const MOTIF_TAG = { free: 'free', wins: 'free', fork: 'fork', pin: 'pin', skewer: 'pin', discovered: 'discovered', trapped: 'trapped', promotion: 'endgame', threat: 'calc' };
const MOTIF_NOUN = { fork: 'a fork', pin: 'a pin', skewer: 'a skewer', discovered: 'a discovered attack', trapped: 'a trapped piece' };

export function phase(fen, ply) {
  const heavy = fen.split(' ')[0].replace(/[^nbrqNBRQ]/g, '').split('').reduce((s, p) => s + VAL[p.toLowerCase()], 0);
  return heavy <= 26 ? 'endgame' : ply < 20 ? 'opening' : 'middlegame';
}

// What a move does, as a phrase that follows the move: "Nf3 [develops your knight]".
export function describe(fen, u, my = 'your', their = 'the') {
  const c = new Chess(fen), us = c.turn(), f0 = flip(c), hung = f0 ? winnable(f0) : [], check0 = c.inCheck();
  const m = c.move(parse(u)), out = [], mt = motifs(fen, u)[0], ph = phase(fen, (fen.split(' ')[5] - 1) * 2);
  if (mt?.k === 'mate') return 'is checkmate';
  if (mt) out.push(motifText(mt, their));
  if (m.isKingsideCastle() || m.isQueensideCastle()) out.push(`gets ${my} king to safety and brings a rook into play`);
  else {
    const still = new Set(winnable(c).map(p => p.square));
    const saved = hung.find(p => p.square === m.from), guarded = hung.find(p => p.square !== m.from && p.type !== 'p' && !still.has(p.square));
    if (check0) out.push(`gets ${my} king out of check`);
    if (saved && !still.has(m.to) && !m.captured) out.push(`moves ${my} ${NAME[m.piece]} out of danger`);
    else if (guarded && !check0) out.push(`protects ${my} ${NAME[guarded.type]} on ${guarded.square}`);
    if (m.captured && !mt) out.push(`trades off ${an(m.captured)}`.replace('trades off a pawn', 'takes a pawn'));
    const home = us === 'w' ? '1' : '8';
    if (ph === 'opening' && 'nb'.includes(m.piece) && m.from[1] === home) out.push(`develops ${my} ${NAME[m.piece]}`);
    if (ph === 'opening' && m.piece === 'p' && /[de][45]/.test(m.to)) out.push('fights for the center');
    if (ph === 'endgame' && m.piece === 'k' && !check0) out.push(`brings ${my} king into the fight`);
    if (ph === 'endgame' && m.piece === 'p' && !m.captured && !m.promotion) out.push('pushes a pawn closer to becoming a queen');
    if (m.piece === 'r' && !m.captured && !c.board().flat().some(p => p?.type === 'p' && p.square[0] === m.to[0])) out.push(`puts ${my} rook on an open file`);
    if (c.inCheck() && !mt) out.push('gives check');
  }
  return list(out.slice(0, 2));
}

// Net material for the side to move after playing out `pv`, stopping when the dust settles.
export function pvMaterial(fen, pv, max = 8) {
  const c = new Chess(fen);
  let net = 0, sign = 1, settled = 0;
  for (let i = 0; i < Math.min(pv.length, max); i++) {
    const m = c.move(parse(pv[i]));
    net += sign * ((m.captured ? VAL[m.captured] : 0) + (m.promotion ? VAL[m.promotion] - 1 : 0));
    sign = -sign;
    const nextTakes = pv[i + 1] && c.get(pv[i + 1].slice(2, 4));
    if (!nextTakes || i === max - 1) settled = net + sign * (m.captured ? see(c, m.to) : 0);
  }
  return settled;
}
const worth = n => (n >= 8 ? 'a queen' : n >= 5 ? 'a rook' : n >= 3 ? 'a piece' : n >= 2 ? 'material' : 'a pawn');

// ---------- judging a move ----------
export const CLASSES = {
  brilliant: { name: 'Brilliant', icon: '!!', color: '#1baca6' },
  great: { name: 'Great', icon: '!', color: '#5b8bb0' },
  best: { name: 'Best', icon: '★', color: '#81b64c' },
  excellent: { name: 'Excellent', icon: '✓', color: '#81b64c' },
  good: { name: 'Good', icon: '✓', color: '#95b776' },
  book: { name: 'Book', icon: '≡', color: '#a88865' },
  forced: { name: 'Forced', icon: '→', color: '#96a69e' },
  inaccuracy: { name: 'Inaccuracy', icon: '?!', color: '#f7c631' },
  mistake: { name: 'Mistake', icon: '?', color: '#ffa459' },
  miss: { name: 'Miss', icon: '✕', color: '#ff7769' },
  blunder: { name: 'Blunder', icon: '??', color: '#fa412d' },
};
export const BAD = new Set(['inaccuracy', 'mistake', 'miss', 'blunder']);
export const SERIOUS = new Set(['mistake', 'miss', 'blunder']);

export function judge({ fen, uci, pre, post, prevUci, prevLoss = 0, book = false }) {
  const c = new Chess(fen), legal = c.moves().length, best = pre.lines[0];
  const was = winPct(best), now = post.over && 'mate' in post.lines[0] ? 100 : 100 - winPct(post.lines[0]);
  const isBest = best.pv[0] === uci, loss = isBest ? 0 : Math.max(0, was - now);
  let cls;
  if (legal === 1) cls = 'forced';
  else if (book && loss < 10) cls = 'book';
  else if (loss >= 10 && prevLoss >= 10 && now >= 40) cls = 'miss';
  else if (loss >= 20) cls = 'blunder';
  else if (loss >= 10) cls = 'mistake';
  else if (loss >= 5) cls = 'inaccuracy';
  else {
    cls = isBest ? 'best' : loss < 2 ? 'excellent' : 'good';
    if (loss < 2) {
      const m = c.move(parse(uci)), given = winnable(c)[0];
      const sac = given && given.type !== 'p' && given.gain - (m.captured ? VAL[m.captured] : 0) - (m.promotion ? VAL[m.promotion] - 1 : 0) >= 2;
      if (sac && was < 97 && now >= 50) cls = 'brilliant';
      else if (isBest && pre.lines[1] && was - winPct(pre.lines[1]) >= 20 && prevUci?.slice(2, 4) !== m.to && motifs(fen, uci)[0]?.k !== 'free') cls = 'great';
    }
  }
  return { cls, loss, was, now };
}

// ---------- explaining a move ----------
// who: how the other side is named in a sentence ("me" while playing the coach, "your opponent" in reviews).
export function explain({ fen, uci, pre, post, cls, who = 'your opponent', ply = 0 }) {
  const c = new Chess(fen), f0 = flip(c), hung = f0 ? winnable(f0) : [], m = c.move(parse(uci)), fen2 = c.fen();
  const best = pre.lines[0], bestUci = best.pv[0], bestSan = san(fen, bestUci), bestWhy = describe(fen, bestUci);
  if (!BAD.has(cls)) {
    const why = describe(fen, uci), did = why ? `${m.san} ${why}.` : '';
    const lead = {
      brilliant: 'Brilliant! You gave up material for something bigger.', great: 'Great move! This was the only move that worked.',
      best: 'That is the best move.', excellent: 'Excellent, almost perfect.', good: 'A good, solid move.',
      book: 'A known opening move.', forced: 'This was your only legal move.',
    }[cls];
    const alt = cls === 'good' && bestUci !== uci ? `${bestSan} was a little stronger${bestWhy ? `: it ${bestWhy}` : ''}.` : '';
    return { text: [lead, did].filter(Boolean).join(' '), better: alt };
  }
  const better = `Better was ${bestSan}${bestWhy ? `, which ${bestWhy}` : ''}.`;
  const top = post.lines[0], reply = top.pv[0], replySan = reply && san(fen2, reply);
  const out = (tag, text, side, b = better) => ({ tag, text, side, better: b });

  if (top.mate > 0 && !(best.mate < 0)) {
    const rm = motifs(fen2, reply)[0];
    return out(rm?.backRank ? 'backRank' : 'king', top.mate === 1
      ? `This lets ${who} play ${replySan}, which is checkmate${rm?.backRank ? ' on your back rank' : ''}.`
      : `This lets ${who} force checkmate in ${top.mate}, starting with ${replySan}.`, 'allowed');
  }
  if (best.mate > 0) {
    const mm = best.mate === 1 && motifs(fen, bestUci)[0];
    return out(mm?.backRank ? 'backRank' : 'mate', best.mate === 1
      ? `You had checkmate in one move: ${bestSan}.` : `You had a forced checkmate in ${best.mate}, starting with ${bestSan}.`, 'missed', '');
  }
  const mine = (m.captured ? VAL[m.captured] : 0) + (m.promotion ? VAL[m.promotion] - 1 : 0) - (reply ? pvMaterial(fen2, top.pv) : 0);
  const ideal = pvMaterial(fen, best.pv);
  // Only talk about lost material when the engine's score dropped by a matching amount.
  const pts = x => ('mate' in x ? (x.mate > 0 ? 2000 : -2000) : x.cp), real = pts(best) + pts(top) >= 40 * Math.min(ideal - mine, 6);
  const rm = reply ? motifs(fen2, reply)[0] : null;

  const plain = 'gain' in (rm || {}) && rm.gain >= 3; // a piece is simply taken
  if ((real || plain) && mine < 0 && mine < ideal) {
    if (rm?.k === 'free' || rm?.k === 'wins') {
      const p = NAME[rm.piece];
      if (rm.sq === m.to) {
        const guarded = new Chess(fen2).attackers(m.to, m.color).length;
        return out('hanging', `Your ${p} isn't safe on ${m.to}. ${replySan} takes it${guarded ? ', and you lose more than you get back' : ' for free'}.`, 'allowed');
      }
      if (hung.some(h => h.square === rm.sq))
        return out('hanging', `Your ${p} on ${rm.sq} was already under attack, and this move doesn't save it. ${replySan} wins it.`, 'allowed');
      const left = new Chess(fen).attackers(rm.sq, m.color).includes(m.from);
      return out('hanging', left
        ? `Your ${NAME[m.piece]} was protecting your ${p} on ${rm.sq}. Now that it moved, ${replySan} wins the ${p}.`
        : `This leaves your ${p} on ${rm.sq} without enough protection. ${replySan} wins it.`, 'allowed');
    }
    if (rm && MOTIF_NOUN[rm.k])
      return out(MOTIF_TAG[rm.k], `This allows ${MOTIF_NOUN[rm.k]}: ${replySan} ${motifText(rm, 'your')}.`, 'allowed');
    return out('calc', `After ${replySan}, you end up losing ${worth(-mine)} within a few moves.`, 'allowed');
  }
  if (real && ideal > mine && ideal > 0) {
    const bm = motifs(fen, bestUci)[0];
    if (bm?.k === 'free') return out('free', `You could have won ${an(bm.piece)} for free with ${bestSan}.`, 'missed', '');
    if (bm?.k === 'wins') return out('free', `You could have won ${bm.gain >= VAL[bm.piece] ? an(bm.piece) : 'material'} with ${bestSan}.`, 'missed', '');
    if (bm && MOTIF_NOUN[bm.k]) return out(MOTIF_TAG[bm.k], `You missed ${MOTIF_NOUN[bm.k]}: ${bestSan} ${motifText(bm)}.`, 'missed', '');
    // the tactic may come a move or two later in the line
    const line = new Chess(fen);
    for (let i = 0; i < Math.min(best.pv.length, 5); i++) {
      const lm = i && i % 2 === 0 ? motifs(line.fen(), best.pv[i])[0] : null;
      if (lm && MOTIF_NOUN[lm.k])
        return out(MOTIF_TAG[lm.k], `You missed a chance to win ${worth(ideal)}. ${bestSan} sets up ${MOTIF_NOUN[lm.k]} with ${san(line.fen(), best.pv[i])}.`, 'missed', '');
      line.move(parse(best.pv[i]));
    }
    return out('calc', `You missed a chance to win ${worth(ideal)}, starting with ${bestSan}.`, 'missed', '');
  }
  if (rm?.k === 'threat' && SERIOUS.has(cls))
    return out('calc', `This lets ${who} play ${replySan}, which ${motifText(rm, 'your')}.`, 'allowed');
  const ph = phase(fen, ply), rights = fen.split(' ')[2], own = m.color === 'w' ? /[KQ]/ : /[kq]/;
  if (ph === 'opening') {
    const why = m.piece === 'k' && own.test(rights) ? 'Moving your king now means you can no longer castle.'
      : m.piece === 'q' ? 'Your queen is out early, so it can be chased around while your other pieces wait.'
      : 'nb'.includes(m.piece) && m.from[1] !== (m.color === 'w' ? '1' : '8') ? `You moved the same ${NAME[m.piece]} again while other pieces are still at home.`
      : m.piece === 'p' && 'fgh'.includes(m.from[0]) ? 'This pawn move weakens the squares around your king.'
      : "This doesn't help your pieces get into the game.";
    return out('opening', why, 'allowed');
  }
  if (ph === 'endgame') return out('endgame', 'This gives away ground in the endgame, where every move counts.', 'allowed');
  return out('positional', `This makes your position a bit worse.${replySan ? ` ${who === 'me' ? 'My' : "Your opponent's"} best answer is ${replySan}.` : ''}`, 'allowed');
}

// ---------- full game review ----------
// game: { moves: [uci], color: 'w'|'b' }
export async function reviewGame(game, engine, { openings = {}, onProgress = () => {}, depth = 13, movetime = 300, cancelled = () => false } = {}) {
  const c = new Chess(), fens = [c.fen()];
  for (const u of game.moves) { c.move(parse(u)); fens.push(c.fen()); }
  const ev = [];
  for (let i = 0; i < fens.length; i++) {
    if (cancelled()) return null;
    ev.push(await evaluate(engine, fens[i], { depth, movetime, multipv: 2 }));
    onProgress((i + 1) / fens.length);
  }
  const moves = [], accs = { w: [], b: [] }, phases = {};
  let prevLoss = 0, inBook = true, opening = '';
  for (const [i, uci] of game.moves.entries()) {
    if (i % 4 === 3) await new Promise(r => setTimeout(r)); // let the screen breathe
    const fen = fens[i], turn = i % 2 ? 'b' : 'w', key = posKey(fens[i + 1]);
    inBook &&= key in openings;
    if (openings[key]) opening = openings[key];
    const j = judge({ fen, uci, pre: ev[i], post: ev[i + 1], prevUci: game.moves[i - 1], prevLoss, book: inBook });
    const mine = turn === game.color, acc = moveAcc(j.loss);
    accs[turn].push(acc);
    if (mine) (phases[phase(fen, i)] ??= []).push(acc);
    const e = mine ? explain({ fen, uci, pre: ev[i], post: ev[i + 1], cls: j.cls, ply: i }) : explainTheirs(fen, uci, j.cls, ev[i], ev[i + 1]);
    const s = ev[i + 1].lines[0], after = i % 2 ? 'w' : 'b';
    moves.push({
      uci, san: san(fen, uci), cls: j.cls, loss: +j.loss.toFixed(1), was: +j.was.toFixed(1), mine,
      win: +(after === 'w' ? winPctOver(ev[i + 1]) : 100 - winPctOver(ev[i + 1])).toFixed(1),
      ev: s.mate === 0 ? '#' : evalText(s, after),
      best: ev[i].lines[0].pv[0], pv: ev[i].lines[0].pv.slice(0, 6), reply: s.pv.slice(0, 5), ...e,
    });
    prevLoss = j.loss;
  }
  const mean = a => +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1);
  return {
    moves, opening,
    acc: { w: +(gameAcc(accs.w) ?? 0).toFixed(1), b: +(gameAcc(accs.b) ?? 0).toFixed(1) },
    phases: Object.fromEntries(Object.entries(phases).map(([k, v]) => [k, mean(v)])),
  };
}
const winPctOver = e => winPct(e.lines[0]); // mate 0 = side to move is mated = 0%

function explainTheirs(fen, uci, cls, pre, post) {
  const s = san(fen, uci);
  if (BAD.has(cls)) {
    const u = post.lines[0].pv[0], c = new Chess(fen);
    c.move(parse(uci));
    const why = u && describe(c.fen(), u);
    return { text: `Your opponent slipped with ${s}.` + (u ? ` Your best answer is ${san(c.fen(), u)}${why ? `: it ${why}` : ''}.` : ''), better: '' };
  }
  const why = describe(fen, uci, 'their', 'your');
  return { text: cls === 'book' ? `${s} is a known opening move.` : why ? `${s} ${why}.` : `Your opponent played ${s}.`, better: '' };
}

// Short version of a review, kept in the game list and used for the weak spot report.
export function summarize(review, color) {
  const mine = review.moves.map((m, i) => ({ ...m, ply: i })).filter(m => m.mine), tags = {}, counts = {};
  for (const m of mine) {
    counts[m.cls] = (counts[m.cls] || 0) + 1;
    if (m.tag) { const t = (tags[m.tag] ??= { n: 0, loss: 0 }); t.n++; t.loss = +(t.loss + m.loss).toFixed(1); }
  }
  return { acc: review.acc[color], oppAcc: review.acc[other(color)], tags, counts, phases: review.phases, opening: review.opening, n: mine.length };
}

export function lesson(review) {
  const bad = review.moves.map((m, i) => ({ ...m, ply: i })).filter(m => m.mine && SERIOUS.has(m.cls));
  if (!bad.length) return { text: 'Clean game! You made no serious mistakes. Keep playing like this and your level will climb.', tag: null };
  const by = {};
  bad.forEach(m => (by[m.tag] = (by[m.tag] || 0) + m.loss));
  const tag = Object.entries(by).sort((a, b) => b[1] - a[1])[0][0], worst = bad.reduce((a, b) => (b.loss > a.loss ? b : a));
  const n = bad.filter(m => m.tag === tag).length;
  return {
    tag, ply: worst.ply,
    text: `${n > 1 ? `${n} of your mistakes had the same cause` : 'The main thing to fix'}: ${TAGS[tag].title.toLowerCase()}. The turning point was move ${Math.floor(worst.ply / 2) + 1}, ${worst.san}. ${TAGS[tag].habit}`,
  };
}

// ---------- weak spots ----------
export const TAGS = {
  hanging: { title: 'Leaving pieces unprotected', themes: ['hangingPiece', 'defensiveMove'], habit: 'Before you let go of a piece, ask: "Can anything take it here?"',
    steps: ['Find where your piece will land. Count who attacks that square and who protects it.', 'Check what the piece was protecting before it moved.', 'Look at every capture your opponent has after your move.'] },
  free: { title: 'Missing free captures', themes: ['hangingPiece', 'capturingDefender'], habit: 'Every turn, first check every capture you can make.',
    steps: ['After each opponent move, ask what that piece stopped protecting.', 'Scan all your captures, even the strange-looking ones.', 'Count attackers and defenders. More attackers usually means you win something.'] },
  fork: { title: 'Forks', themes: ['fork'], habit: 'Look for squares where one piece attacks two things.',
    steps: ['Knights fork best. Check every square they can jump to.', 'Pieces standing without protection are fork targets, yours too.', 'If your king and queen are a knight jump away from one square, fix it now.'] },
  pin: { title: 'Pins and skewers', themes: ['pin', 'skewer'], habit: 'Watch for two pieces standing on one line.',
    steps: ['Follow each bishop, rook and queen line through the first piece to the second.', 'A pinned piece is a bad defender. Attack it again.', 'Keep your king and queen off open lines with enemy rooks and bishops.'] },
  discovered: { title: 'Discovered attacks', themes: ['discoveredAttack'], habit: 'When a piece moves, check what opened up behind it.',
    steps: ['Find pieces hiding behind another piece on the same line.', 'Move the front piece with a check or a capture to win time.', 'When your opponent moves, look at the line that just opened.'] },
  trapped: { title: 'Trapped pieces', themes: ['trappedPiece'], habit: 'Before going deep into enemy territory, make sure there is a way back.',
    steps: ['Count the safe squares your piece has after the move.', 'Don\'t grab far-away pawns with your queen or bishop unless you can get out.', 'If an enemy piece has few safe squares, attack it with a pawn.'] },
  backRank: { title: 'Back rank checkmates', themes: ['backRankMate'], habit: 'Give your king an escape square with a small pawn move.',
    steps: ['After castling, play h3 or h6 when you have a quiet moment.', 'Keep a rook on your first rank while enemy rooks and queens are around.', 'If their king is stuck behind its own pawns, look for a rook or queen check on the last rank.'] },
  mate: { title: 'Missing checkmates', themes: ['mateIn1', 'mateIn2', 'mateIn3'], habit: 'Look at every check before you choose a move.',
    steps: ['List every check you have, even ones that lose a piece.', 'For each check, count the squares the king can run to.', 'Bring one more piece near the king before you attack.'] },
  king: { title: 'King safety', themes: ['exposedKing', 'defensiveMove', 'mateIn2'], habit: 'Before each move, check what checks your opponent has.',
    steps: ['Castle in your first 10 moves.', 'Don\'t push the pawns in front of your castled king without a reason.', 'When enemy pieces gather near your king, trade some of them off.'] },
  opening: { title: 'Opening play', themes: ['opening'], habit: 'Bring out all your pieces and castle before you attack.',
    steps: ['Put a pawn in the center.', 'Bring out knights and bishops, each one once.', 'Castle, then connect your rooks. Keep the queen home until then.'] },
  endgame: { title: 'Endgames', themes: ['pawnEndgame', 'rookEndgame', 'advancedPawn'], habit: 'When queens are gone, bring your king to the center.',
    steps: ['Use your king as a fighting piece.', 'Push passed pawns, with the king in front helping.', 'Put rooks behind passed pawns, yours or theirs.'] },
  calc: { title: 'Looking ahead', themes: ['mateIn2', 'fork', 'capturingDefender', 'quietMove'], habit: 'Pick your move, then find your opponent\'s best answer before you play it.',
    steps: ['For each idea, check in order: checks, captures, threats.', 'Imagine your move is already on the board, then find their most annoying reply.', 'Follow captures to the end and count who came out ahead.'] },
  positional: { title: 'Inactive pieces', themes: ['quietMove', 'pin'], habit: 'If nothing is happening, improve your worst piece.',
    steps: ['Find your piece that does the least. Give it a better square.', 'Put rooks on open files.', 'Put knights near the center, where they reach more squares.'] },
};

// games: newest first, each with .sum from summarize()
export function weakSpots(games) {
  const g = games.filter(x => x.sum).slice(0, 25), score = {}, count = {};
  g.forEach((x, i) => Object.entries(x.sum.tags).forEach(([t, v]) => {
    score[t] = (score[t] || 0) + v.loss * 0.94 ** i; // newer games count more
    count[t] = (count[t] || 0) + v.n;
  }));
  const total = Object.values(score).reduce((a, b) => a + b, 0) || 1;
  const per = (a, t) => a.reduce((s, x) => s + (x.sum.tags[t]?.n || 0), 0) / a.length;
  return Object.entries(score).map(([tag, s]) => {
    let trend = null;
    if (g.length >= 8) {
      const now = per(g.slice(0, 5), tag), old = per(g.slice(5), tag);
      trend = now < old * 0.75 ? 'better' : now > old * 1.33 ? 'worse' : 'same';
    }
    return { tag, share: s / total, n: count[tag], perGame: count[tag] / g.length, trend };
  // "inactive pieces" is the vaguest advice, so concrete problems go first when they are close
  }).sort((a, b) => b.share * (b.tag === 'positional' ? 0.5 : 1) - a.share * (a.tag === 'positional' ? 0.5 : 1));
}

// ---------- puzzles ----------
const DAY = 864e5, STEPS = [1, 3, 7, 21, 60];

// Turns serious mistakes into practice positions. Skips positions that were already lost.
export function mistakePuzzles(game, review) {
  const c = new Chess(), out = [];
  review.moves.forEach((m, i) => {
    if (m.mine && SERIOUS.has(m.cls) && m.was >= 25) {
      const fen = c.fen();
      out.push({ id: 'm' + posKey(fen), fen, best: m.best, pv: m.pv, played: m.uci, tag: m.tag, text: m.text, gameId: game.id, ply: i, box: 0, due: 0 });
    }
    c.move(parse(m.uci));
  });
  return out;
}
// Spaced repetition: solved ones come back later and later, failed ones tomorrow.
export const reschedule = (p, ok, now = Date.now()) => {
  const box = ok ? p.box + 1 : 0;
  return { ...p, box, due: now + DAY * STEPS[clamp(box - (ok ? 1 : 0), 0, STEPS.length - 1)], done: box > STEPS.length };
};

// Library puzzle row: [id, fen, moves, rating, themes]. The first move is the opponent's.
export function pickPuzzles(lib, { n, rating, themes, seen = new Set(), rnd = Math.random }) {
  const pool = lib.filter(p => !seen.has(p[0]) && (!themes || p[4].split(' ').some(t => themes.includes(t))));
  return pool.map(p => [Math.abs(p[3] - rating) + rnd() * 120, p]).sort((a, b) => a[0] - b[0]).slice(0, n).map(x => x[1]);
}

// Today's set: own mistakes that are due, then puzzles for the biggest weak spots, then a mixed one.
export function buildSession({ lib, mistakes, weak, rating, seen, n = 10, now = Date.now(), rnd = Math.random }) {
  const own = mistakes.filter(p => !p.done && p.due <= now).sort((a, b) => a.due - b.due).slice(0, Math.ceil(n * 0.4)).map(p => ({ own: p }));
  const used = new Set(seen), left = n - own.length, spots = weak.slice(0, 3), res = [...own];
  const take = (k, themes, tag) => pickPuzzles(lib, { n: k, rating, themes, seen: used, rnd }).forEach(p => { used.add(p[0]); res.push({ lib: p, tag }); });
  const shares = [0.5, 0.25, 0.15];
  spots.forEach((s, i) => take(Math.round(left * shares[i]), TAGS[s.tag].themes, s.tag));
  if (res.length < n) take(n - res.length);
  return res.slice(0, n);
}

// ---------- rating ----------
export const expected = (me, opp) => 1 / (1 + 10 ** ((opp - me) / 400));
export const newRating = (me, opp, score, k) => clamp(Math.round(me + k * (score - expected(me, opp))), 200, 2600);

// ---------- the coach as an opponent ----------
// Chooses like a person of about `elo`: usually sensible, sometimes misses things, more often at lower levels.
export function pickMove(fen, lines, elo, { prevTo, openings = {}, rnd = Math.random } = {}) {
  const c = new Chess(fen), ply = (fen.split(' ')[5] - 1) * 2 + (c.turn() === 'b' ? 1 : 0);
  const top = winPct(lines[0]), cpOf = s => ('mate' in s ? (s.mate > 0 ? 3000 - s.mate * 40 : -3000 - s.mate * 40) : clamp(s.cp, -2500, 2500));
  const T = 40 * Math.exp(-(elo - 400) / 470); // calibrated with scripts/calibrate.mjs
  const w = lines.map(l => {
    const u = l.pv[0], m = c.move(parse(u)), fen2 = c.fen(), check = c.inCheck();
    c.undo();
    // win chance matters most, but material still counts when the game is already decided
    const loss = 0.5 * (top - winPct(l)) + 0.5 * (cpOf(lines[0]) - cpOf(l)) / 18;
    let k = Math.exp(-loss / T);
    if (m.captured) k *= m.to === prevTo ? 4 : 1.6; // people see captures and recaptures first
    if (check) k *= 1.3;
    if (ply < 10 && loss < 6 && posKey(fen2) in openings) k *= 8;
    if (ply < 14 && m.piece === 'p' && 'ah'.includes(m.from[0])) k *= 0.2;
    if (ply < 16 && m.isKingsideCastle()) k *= 2.5;
    if (ply < 16 && m.piece === 'k' && !m.isKingsideCastle() && !m.isQueensideCastle()) k *= 0.3;
    return k;
  });
  let r = rnd() * w.reduce((a, b) => a + b, 0);
  return lines[Math.max(0, w.findIndex(x => (r -= x) <= 0))].pv[0];
}
