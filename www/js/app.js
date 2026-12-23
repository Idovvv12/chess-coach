import { Chess } from '../vendor/chess.js';
import { Chessground } from '../vendor/chessground.js';
import { Engine } from './engine.js';
import * as K from './coach.js';
import * as DB from './store.js';
import { fetchGames, fetchRating } from './chesscom.js';
import * as R from './remind.js';

const { S } = DB, $ = (q, el = document) => el.querySelector(q), $$ = (q, el = document) => [...el.querySelectorAll(q)];
const view = $('#view'), tabs = $('#tabs'), modal = $('#modal');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const wait = ms => new Promise(r => setTimeout(r, ms));
const full = c => (c === 'w' ? 'white' : 'black');
let lib = [], openings = {}, eng, bg;

// ---------- small pieces of UI ----------
const ICONS = {
  home: 'M3 11l9-8 9 8M5 9v11h5v-6h4v6h5V9', puzzle: 'M4 8h4a2.5 2.5 0 1 1 5 0h5v4a2.5 2.5 0 1 1 0 5v4H4z', play: 'M7 4l13 8-13 8z',
  games: 'M4 6h16M4 12h16M4 18h16', chart: 'M4 20V10M10 20V4M16 20v-7M21 20H3', gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4v6M9 14v6',
  back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', first: 'M17 5l-7 7 7 7M7 5v14', undo: 'M9 7L4 12l5 5M4 12h10a6 6 0 0 1 6 6', bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.500 1 2.500h6c0-1 .2-1.700 1-2.500A6 6 0 0 0 12 3z',
  flag: 'M5 21V4h13l-3 4.500 3 4.500H5', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', retry: 'M4 12a8 8 0 1 0 3-6.200M4 4v5h5',
};
const icon = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n]}"/></svg>`;
const pip = (mood = 'happy') => `<svg class="pip" viewBox="0 0 80 96" role="img" aria-label="Coach Pip">
  <path d="M16 92c0-10 8-12 12-24 2-6 2-12 1-18h22c-1 6-1 12 1 18 4 12 12 14 12 24z" fill="#81b64c"/><path d="M50 50c-1 6-1 12 1 18 4 12 12 14 12 24H52c0-14-8-20-6-42z" fill="#5a8a35"/>
  <rect x="22" y="46" width="36" height="8" rx="4" fill="#f7c631"/><circle cx="40" cy="27" r="22" fill="#f3e3c3"/><path d="M47 6a22 22 0 0 1 0 42 26 26 0 0 0 0-42z" fill="#dfc79b"/>
  <g fill="#fff" stroke="#2b2927" stroke-width="2.500"><circle cx="31" cy="26" r="7.500"/><circle cx="49" cy="26" r="7.500"/><path d="M38.500 26h3" /></g><circle cx="32" cy="27" r="2.800" fill="#2b2927"/><circle cx="48" cy="27" r="2.800" fill="#2b2927"/>
  <path d="${{ happy: 'M32 37q8 7 16 0', wow: 'M37 38a3 3 0 1 0 6 0 3 3 0 1 0-6 0', hmm: 'M33 39q8-3 14 0' }[mood]}" fill="none" stroke="#2b2927" stroke-width="2.500" stroke-linecap="round"/></svg>`;
const badge = c => `<span class="badge" style="background:${K.CLASSES[c].color}">${K.CLASSES[c].icon}</span>`;
const say = (html, mood) => `<div class="say">${pip(mood)}<div class="bubble">${html}</div></div>`;
const moodOf = cls => (K.SERIOUS.has(cls) ? 'hmm' : cls === 'brilliant' || cls === 'great' ? 'wow' : 'happy');
let toastT;
function toast(t) { $('#toast').innerHTML = `<span>${esc(t)}</span>`; $('#toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('#toast').classList.remove('on'), 3500); }

function sheet(html, { lock = false } = {}) {
  return new Promise(res => {
    modal.innerHTML = `<div class="sheet stack" role="dialog" aria-modal="true">${html}</div>`; modal.hidden = false;
    const close = v => { modal.hidden = true; modal.onclick = null; modal.close = null; res(v); };
    modal.close = lock ? null : () => close(null);
    modal.onclick = e => { const b = e.target.closest('[data-v]'); if (b) close(b.dataset.v); else if (e.target === modal && !lock) close(null); };
    $('[data-v]', modal)?.focus({ preventScroll: true });
  });
}

let actx;
function sound(kind) {
  if (!S.P.sound) return;
  try {
    actx ??= new AudioContext(); actx.resume();
    const notes = { move: [[190, 0, .06]], capture: [[260, 0, .05], [150, .03, .08]], check: [[520, 0, .07], [660, .07, .1]], good: [[523, 0, .1], [784, .09, .18]], bad: [[220, 0, .12], [165, .11, .2]], win: [[523, 0, .12], [659, .12, .12], [784, .24, .3]] }[kind];
    for (const [f, at, len] of notes) {
      const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + at;
      o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(.25, t); g.gain.exponentialRampToValueAtTime(.001, t + len);
      o.connect(g).connect(actx.destination); o.start(t); o.stop(t + len);
    }
  } catch { /* sound is optional */ }
}
const moveSound = m => sound(/[+#]/.test(m.san) ? 'check' : m.captured ? 'capture' : 'move');

// ---------- navigation ----------
let epoch = 0, stack = [];
const TABS = [['home', 'Home', 'home'], ['puzzles', 'Puzzles', 'puzzle'], ['play', 'Play', 'play'], ['games', 'Games', 'games'], ['progress', 'Progress', 'chart']];
const SCREENS = {};
function go(name, arg, { replace = false, back = false } = {}) {
  const isTab = TABS.some(t => t[0] === name);
  if (isTab) stack = name === 'home' ? [['home']] : [['home'], [name, arg]];
  else { if (replace) stack.pop(); if (!back) stack.push([name, arg]); }
  epoch++; eng?.stop(); modal.close?.();
  tabs.hidden = !isTab; view.className = ''; view.scrollTop = 0;
  if (isTab) $$('button', tabs).forEach(b => { const on = b.dataset.t === name; b.classList.toggle('on', on); on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); });
  const mine = epoch;
  SCREENS[name](arg, () => epoch === mine);
}
function goBack() {
  if (!modal.hidden) { modal.close?.(); return; }
  if (stack.length < 2) return window.Capacitor?.Plugins?.App?.exitApp?.();
  stack.pop();
  const [n, a] = stack.at(-1);
  go(n, a, { back: true });
}
const refresh = name => { if (stack.at(-1)?.[0] === name && modal.hidden) { const y = view.scrollTop; go(name, stack.at(-1)[1], { back: true }); view.scrollTop = y; } };
const tap = (q, f, el = view) => $$(q, el).forEach(b => (b.onclick = () => f(b)));

// ---------- updates (phone only: a PC runs the newest files already) ----------
const UP = () => window.Capacitor?.isNativePlatform?.() && window.Capacitor.Plugins.Updater;
const APK = 'https://github.com/Idovvv12/chess-coach/releases/latest/download/Chess-Coach.apk';
let ver = 0, update = 'latest', checked = 0, left = 0;
async function checkUpdate(loud) {
  if (!UP() || (!loud && Date.now() - checked < 36e5)) return;
  checked = Date.now();
  try { update = (await UP().check({ v: ver })).state; if (update !== 'latest') refresh('home'); else if (loud) toast('You have the newest version.'); }
  catch (e) { console.warn('update', e); if (loud) toast('Could not check for updates. Are you online?'); }
}
// The app often stays open in the background for days, so coming back after a while counts as opening it again.
function onResume({ isActive }) {
  if (!isActive) return void (left = Date.now());
  if (update === 'ready' && Date.now() - left > 3e5 && !tabs.hidden && modal.hidden) UP().restart(); else checkUpdate();
}
const updateCard = () => (update === 'latest' ? '' : `<div class="card stack"><b>A new version is ready</b>${update === 'ready' ? '' : '<p class="dim small">This one needs a quick install. Your progress stays.</p>'}<button class="btn sm" id="upd">${update === 'ready' ? 'Update now' : 'Download'}</button></div>`);
const wireUpdate = () => { if ($('#upd')) $('#upd').onclick = () => (update === 'ready' ? UP().restart() : window.open(APK, '_blank')); };

// ---------- shared numbers ----------
const weak = () => K.weakSpots(S.games);
const dueMistakes = () => S.mistakes.filter(p => !p.done && p.due <= Date.now());
const remindSoon = () => R.schedule(weak()).catch(e => console.warn('reminders', e));
function credit(kind) { DB.today()[kind]++; DB.saveP(); if (kind !== 'p' || DB.today().p >= 5) remindSoon(); }

// ---------- the board ----------
function makeBoard(el, { color, onMove }) {
  const cg = Chessground(el, {
    orientation: full(color), coordinates: true, animation: { duration: 200 }, highlight: { lastMove: true, check: true },
    movable: { free: false, color: undefined, showDests: true, events: { after: async (from, to) => {
      const c = b.chess, promos = c.moves({ verbose: true, square: from }).filter(m => m.to === to && m.promotion);
      let u = from + to;
      if (promos.length) {
        const p = await sheet(`<h2>Turn your pawn into</h2><div class="promo cg-wrap">${['q', 'r', 'b', 'n'].map(t => `<button data-v="${t}" aria-label="${K.NAME[t]}"><piece class="${{ q: 'queen', r: 'rook', b: 'bishop', n: 'knight' }[t]} ${full(c.turn())}"></piece></button>`).join('')}</div>`, { lock: true });
        u += p;
      }
      onMove?.(u);
    } } },
    premovable: { enabled: false }, drawable: { enabled: false },
  });
  const b = {
    cg, chess: new Chess(),
    show(c, { free = false, last, shapes = [], hint } = {}) {
      b.chess = c;
      const dests = new Map();
      if (free) for (const m of c.moves({ verbose: true })) dests.set(m.from, [...(dests.get(m.from) || []), m.to]);
      const turn = full(c.turn());
      cg.set({ fen: c.fen(), turnColor: turn, check: c.inCheck() ? turn : false, lastMove: last ? [last.slice(0, 2), last.slice(2, 4)] : [], selected: undefined,
        movable: { color: free ? turn : undefined, dests }, highlight: { custom: hint ? new Map([[hint, 'hint']]) : new Map() } });
      cg.setAutoShapes(shapes);
    },
    shapes: s => cg.setAutoShapes(s),
  };
  requestAnimationFrame(() => cg.redrawAll());
  return b;
}
const arrow = (u, brush = 'green') => ({ orig: u.slice(0, 2), dest: u.slice(2, 4), brush });
const mark = (u, cls) => ({ orig: u.slice(2, 4), label: { text: K.CLASSES[cls].icon, fill: K.CLASSES[cls].color } });

// ---------- first start ----------
SCREENS.welcome = (_, alive) => {
  view.innerHTML = `<div class="stack" style="padding-top:24px">
    ${say('<p class="head">Hi, I\'m Coach Pip!</p><p>I play at your level, explain your mistakes, and train the things you find hard.</p>')}
    <div class="stack"><h2>Your chess.com username</h2><p class="dim small">I'll look at your recent public games to find your level and weak spots. No password needed. You can leave this empty.</p>
      <input class="field" id="cc" placeholder="Username" aria-label="chess.com username" autocapitalize="off" autocomplete="off" spellcheck="false" maxlength="40"></div>
    <div class="stack" ${R.canRemind() ? '' : 'hidden'}><h2>Remind me to train at</h2><input class="field" id="time" type="time" value="${S.P.remind.time}" aria-label="Daily reminder time"></div>
    <button class="btn go big" id="ok">Let's start</button></div>`;
  $('#ok').onclick = async () => {
    const user = $('#cc').value.trim(), b = $('#ok');
    b.disabled = true; b.textContent = 'One moment...';
    S.P.remind.time = $('#time').value || '18:00';
    if (user) {
      try {
        const r = await fetchRating(user);
        S.P.ccUser = user;
        if (r) { S.P.level = r; S.P.puzzle = r + 100; }
      } catch (e) { toast(e.message); if (alive()) { b.disabled = false; b.textContent = "Let's start"; } return; }
    }
    S.P.onboarded = true; S.P.hist.push([Date.now(), S.P.level]); await DB.saveP();
    S.P.remind.on = (await R.askPermission().catch(() => false)) || !R.canRemind();
    await DB.saveP(); remindSoon();
    go('home');
    if (user) syncChessCom(true);
  };
};

// ---------- home ----------
let study = null; // progress text while games are being analysed in the background
SCREENS.home = () => {
  const d = DB.today(), st = DB.streak(), w = weak()[0], due = dueMistakes().length, unrev = S.games.find(g => !g.opened);
  const hour = new Date().getHours(), hi = hour < 12 ? 'Good morning!' : hour < 18 ? 'Good afternoon!' : 'Good evening!';
  const line = S.P.current ? 'We have a game to finish.' : study ? 'I\'m studying your chess.com games to find what to work on.'
    : w ? `Let's work on ${K.TAGS[w.tag].title.toLowerCase()}. ${K.TAGS[w.tag].habit}` : 'Play me a game first. Then I can see what you need to work on.';
  const plan = (done, act, title, sub) => `<button class="card tap" data-go="${act}"><span class="tick ${done ? 'done' : ''}">${done ? '✓' : ''}</span><span class="grow"><b>${title}</b><br><span class="dim small">${sub}</span></span>${icon('next')}</button>`;
  view.innerHTML = `<div class="stack">
    <div class="row between"><h1>Chess Coach</h1><div class="row"><span class="pill" aria-label="${st} day streak">🔥 ${st}</span><button class="icon-btn" id="gear" aria-label="Settings">${icon('gear')}</button></div></div>
    ${say(`<p class="head">${hi}</p><p>${line}</p>`)}
    <button class="btn go big" id="play">${S.P.current ? 'Continue game' : 'Play'}</button>
    ${study ? `<div class="card"><div class="row between"><b>Studying your games</b><span class="dim num" id="studyn">${study.i} of ${study.n}</span></div><div class="bar" style="margin-top:8px"><i id="studyb" style="width:${study.i / study.n * 100}%"></i></div></div>` : ''}
    ${updateCard()}
    <h2>Today's plan</h2>
    ${plan(d.p >= 10, 'train', 'Train 10 puzzles', d.p >= 10 ? 'Done for today' : `${Math.min(d.p, 10)} of 10${due ? `, ${Math.min(due, 4)} from your own games` : ''}`)}
    ${plan(d.g > 0, 'play', 'Play a game', `Against me, at level ${S.P.level}`)}
    ${plan(d.r > 0, 'review', 'Review a game', unrev ? `Your game against ${esc(unrev.opp)}` : 'Learn from what you played')}
    <div class="row"><div class="card stat grow"><b class="num">${S.P.level}</b><span class="dim small">Your level</span></div><div class="card stat grow"><b class="num">${S.P.puzzle}</b><span class="dim small">Puzzle rating</span></div></div></div>`;
  wireUpdate();
  $('#gear').onclick = () => go('settings');
  $('#play').onclick = () => (S.P.current ? go('game') : go('play'));
  tap('[data-go]', b => ({ train: () => go('session', { kind: 'today' }), play: () => (S.P.current ? go('game') : go('play')), review: () => (unrev ? go('review', unrev.id) : go('games')) })[b.dataset.go]());
};

// ---------- play ----------
const seg = (name, opts, val) => `<div class="seg" role="group">${opts.map(([v, t]) => `<button data-seg="${name}" data-val="${v}" class="${String(v) === String(val) ? 'on' : ''}" aria-pressed="${String(v) === String(val)}">${t}</button>`).join('')}</div>`;
const wireSeg = f => tap('[data-seg]', b => { $$(`[data-seg="${b.dataset.seg}"]`).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); f(b.dataset.seg, b.dataset.val); });
const COACH_NOTE = { full: 'I comment on every move, warn you about threats, and stop you before a mistake counts.', big: 'I only stop you when you make a big mistake.', off: 'I stay quiet. We talk about it in the review.' };
SCREENS.play = () => {
  const s = S.P.setup;
  view.innerHTML = `<div class="stack"><h1>Play the coach</h1>
    ${say(`<p id="note">${COACH_NOTE[S.P.coach]}</p>`)}
    <h2>Coaching</h2>${seg('coach', [['full', 'Every move'], ['big', 'Big mistakes'], ['off', 'Quiet']], S.P.coach)}
    <h2>Strength</h2>${seg('diff', [[-150, 'Easier'], [0, 'My level'], [150, 'Harder']], s.diff)}
    <p class="dim small">I play at about <b class="num" id="lv">${Math.max(250, S.P.level + s.diff)}</b>. This changes with your results.</p>
    <h2>You play</h2>${seg('color', [['w', 'White'], ['random', 'Random'], ['b', 'Black']], s.color)}
    ${S.P.current ? '<button class="btn" id="cont">Continue last game</button>' : ''}
    <button class="btn go big" id="start">Start game</button></div>`;
  wireSeg((k, v) => {
    if (k === 'coach') { S.P.coach = v; $('#note').textContent = COACH_NOTE[v]; } else s[k] = k === 'diff' ? +v : v;
    $('#lv').textContent = Math.max(250, S.P.level + s.diff); DB.saveP();
  });
  if ($('#cont')) $('#cont').onclick = () => go('game');
  $('#start').onclick = () => {
    S.P.current = { moves: [], color: s.color === 'random' ? (Math.random() < .5 ? 'w' : 'b') : s.color, level: Math.max(250, S.P.level + s.diff), assists: 0 };
    DB.saveP(); go('game', null, { replace: true });
  };
};

SCREENS.game = (_, alive) => {
  const G = S.P.current;
  if (!G) return go('play');
  const c = new Chess();
  G.moves.forEach(u => c.move(K.parse(u)));
  view.className = 'full';
  view.innerHTML = `<div class="top"><button class="icon-btn" id="back" aria-label="Back">${icon('back')}</button><h2>Coach Pip <span class="pill num">${G.level}</span></h2></div>
    <div class="talk" id="talk" aria-live="polite"></div><div class="board" id="bd"></div>
    <div class="under row between"><b>You <span class="pill num">${S.P.level}</span></b><span class="dim small" id="cap"></span></div>
    <div class="ctl"><button id="undo">${icon('undo')}Take back</button><button id="hint">${icon('bulb')}Hint</button><button id="flag">${icon('flag')}Resign</button></div>`;
  const talk = (html, mood) => { $('#talk').innerHTML = say(html, mood); }, last = () => G.moves.at(-1);
  let pre = null, busy = true, hintStep = 0, prevLoss = 0, warnDone = null;
  const b = makeBoard($('#bd'), { color: G.color, onMove: userMove });
  const inBook = () => c.history().length < 24 && K.posKey(c.fen()) in openings;
  const material = () => {
    const v = c.board().flat().reduce((s, p) => s + (p && p.type !== 'k' ? (p.color === G.color ? 1 : -1) * K.VAL[p.type] : 0), 0);
    $('#cap').textContent = v > 0 ? `You are up ${v}` : v < 0 ? `You are down ${-v}` : 'Even material';
  };
  const setBusy = v => { busy = v; $('#undo').disabled = v || G.moves.length < 2; $('#hint').disabled = v; };
  const think = () => { const fen = c.fen(); pre = { fen, p: K.evaluate(eng, fen, { depth: 14, movetime: 1000, multipv: 3 }) }; pre.p.catch(() => {}); };

  function userTurn(shapes = []) {
    hintStep = 0; setBusy(false); material(); think();
    b.show(c, { free: true, last: last(), shapes });
  }

  async function userMove(u) {
    setBusy(true);
    const fen = c.fen(), prevUci = last(), m = c.move(K.parse(u));
    moveSound(m); b.show(c, { last: u }); material();
    eng.stop();
    let note = null;
    if (S.P.coach !== 'off' && !c.isCheckmate()) {
      const pv = await pre.p, post = await K.evaluate(eng, c.fen(), { depth: 12, movetime: 450 });
      if (!alive()) return;
      const j = K.judge({ fen, uci: u, pre: pv, post, prevUci, prevLoss, book: inBook() }), e = K.explain({ fen, uci: u, pre: pv, post, cls: j.cls, who: 'me', ply: G.moves.length });
      note = { ...j, ...e, u };
      const stop = K.SERIOUS.has(j.cls) && (S.P.coach === 'full' ? j.loss >= 12 : j.loss >= 20);
      if (stop && warnDone !== K.posKey(fen)) {
        sound('bad'); b.shapes([mark(u, j.cls)]);
        talk(`<p class="head">${badge(j.cls)}Hold on a second</p><p>${esc(e.side === 'missed' ? 'There is something much better here. ' + K.TAGS[e.tag].habit : e.text)}</p>
          <div class="acts"><button class="btn go sm" id="tb">Try again</button><button class="btn sm" id="keep">Keep it</button></div>`, 'hmm');
        const again = await new Promise(r => { $('#tb').onclick = () => r(true); $('#keep').onclick = () => r(false); });
        if (!alive()) return;
        if (again) {
          c.undo(); G.assists++; warnDone = K.posKey(fen); DB.saveP();
          talk(`<p>${esc(K.TAGS[e.tag].habit)}</p><p>Take your time.</p>`);
          return userTurn();
        }
      }
    }
    G.moves.push(u); warnDone = null; DB.saveP();
    if (c.isGameOver()) return finish();
    prevLoss = note?.loss || 0;
    if (note && S.P.coach === 'full') {
      b.shapes([mark(u, note.cls)]);
      talk(`<p class="head">${badge(note.cls)}${esc(m.san)}</p><p>${esc(note.text)}${note.better ? ` <span class="better">${esc(note.better)}</span>` : ''}</p>`, moodOf(note.cls));
    }
    botMove(note && S.P.coach === 'full' ? $('#talk .bubble').innerHTML : '', note);
  }

  async function botMove(lead = '', note) {
    setBusy(true); b.show(c, { last: last(), shapes: note && lead ? [mark(note.u, note.cls)] : [] });
    const fen = c.fen(), t = Date.now();
    const { lines } = await K.evaluate(eng, fen, { depth: 8, movetime: 350, multipv: 40 });
    await wait(Math.max(0, 700 - (Date.now() - t)));
    if (!alive()) return;
    const u = K.pickMove(fen, lines, G.level, { prevTo: last()?.slice(2, 4), openings }), m = c.move(K.parse(u)), chosen = lines.find(l => l.pv[0] === u);
    G.moves.push(u); DB.saveP(); moveSound(m);
    prevLoss = K.winPct(lines[0]) - K.winPct(chosen);
    if (c.isGameOver()) { b.show(c, { last: u }); return finish(); }
    let extra = '';
    if (S.P.coach === 'full') {
      const f = K.flip(c), danger = f ? K.winnable(f).find(p => K.VAL[p.type] >= 3) : null;
      if (c.inCheck()) extra = 'Check! Look at all your ways out: move, block or take.';
      else if (prevLoss >= 15) extra = `I played ${m.san}, and I think that was a mistake. Can you find why?`;
      else if (danger) extra = `I played ${m.san}. Careful, your ${K.NAME[danger.type]} on ${danger.square} is under attack.`;
      else if (!lead) extra = `I played ${m.san}. Your turn!`;
    }
    if (S.P.coach === 'full') talk(lead + (extra ? `<p><b>${esc(extra)}</b></p>` : ''), note ? moodOf(note.cls) : 'happy');
    const sq = note?.u.slice(2, 4);
    userTurn(lead && c.get(sq)?.color === G.color ? [mark(note.u, note.cls)] : []);
  }

  async function finish(resigned) {
    setBusy(true); b.show(c, { last: last() });
    const mated = c.isCheckmate(), result = resigned ? 0 : mated ? (c.turn() === G.color ? 0 : 1) : .5, old = S.P.level;
    let k = S.P.played < 10 ? 60 : 32;
    if (result === 1) k *= Math.max(.3, 1 - .15 * G.assists); // help makes a win count less
    S.P.level = K.newRating(old, G.level, result, k); S.P.played++; S.P.hist.push([Date.now(), S.P.level]);
    const game = { id: 'g' + Date.now(), source: 'coach', date: Date.now(), moves: G.moves, color: G.color, result, opp: 'Coach Pip', oppRating: G.level, myRating: old };
    S.P.current = null;
    if (game.moves.length >= 6) { S.games.unshift(game); credit('g'); await DB.saveGames(); }
    await DB.saveP(); sound(result === 1 ? 'win' : result ? 'good' : 'bad');
    const why = resigned ? 'You resigned' : mated ? 'By checkmate' : c.isStalemate() ? 'Stalemate' : c.isInsufficientMaterial() ? 'Not enough pieces to win' : c.isThreefoldRepetition() ? 'Same position three times' : '50-move rule', diff = S.P.level - old;
    await wait(500); if (!alive()) return;
    const v = await sheet(`<div class="row">${pip(result === 1 ? 'wow' : 'happy').replace('class="pip"', 'class="pip" width="72"')}<div><h1>${result === 1 ? 'You won!' : result ? 'Draw' : 'I won this one'}</h1><p class="dim">${why}</p></div></div>
      <div class="card row between"><span>Your level</span><b class="num">${S.P.level} <span class="${diff >= 0 ? 'up' : 'down'}">${diff >= 0 ? '+' : ''}${diff}</span></b></div>
      ${game.moves.length >= 6 ? '<button class="btn go big" data-v="review">Game review</button>' : ''}<div class="row"><button class="btn" data-v="play">Play again</button><button class="btn" data-v="home">Home</button></div>`, { lock: true });
    if (v === 'review') go('review', game.id, { replace: true }); else go(v);
  }

  $('#back').onclick = goBack;
  $('#undo').onclick = () => {
    if (busy || G.moves.length < 2) return;
    c.undo(); c.undo(); G.moves.splice(-2); G.assists++; DB.saveP(); eng.stop();
    talk('<p>No problem. What would you play instead?</p>'); userTurn();
  };
  $('#hint').onclick = async () => {
    if (busy) return;
    const p = pre, { lines } = await p.p;
    if (!alive() || busy || p !== pre) return;
    const u = lines[0].pv[0], pc = K.NAME[c.get(u.slice(0, 2)).type], why = K.describe(c.fen(), u);
    if (hintStep++ === 0) { G.assists++; DB.saveP(); talk(`<p>Look at your ${pc} on ${u.slice(0, 2)}. Where could it do more?</p><p class="small">Tap Hint again to see the move.</p>`); b.show(c, { free: true, last: last(), hint: u.slice(0, 2) }); }
    else { talk(`<p>Try <b>${esc(K.san(c.fen(), u))}</b>${why ? `. It ${esc(why)}` : ''}.</p>`); b.show(c, { free: true, last: last(), shapes: [arrow(u)] }); }
  };
  $('#flag').onclick = async () => {
    if (await sheet('<h2>Resign this game?</h2><p class="dim">You can still win games that look lost, especially at this level.</p><button class="btn go" data-v="no">Keep playing</button><button class="btn" data-v="yes">Resign</button>') === 'yes' && alive()) { eng.stop(); epoch++; const e = epoch; alive = () => epoch === e; finish(true); }
  };

  if (c.isGameOver()) return finish();
  talk(`<p>${G.moves.length ? 'Welcome back! Let\'s continue.' : `Good luck! You play ${full(G.color)}.`}</p>`);
  if (c.turn() === G.color) userTurn(); else botMove();
};

// ---------- games ----------
const resColor = r => (r === 1 ? 'var(--green)' : r ? 'var(--faint)' : 'var(--red)');
const when = t => { const d = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5); return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };
SCREENS.games = () => {
  view.innerHTML = `<div class="stack"><h1>Your games</h1><p class="dim">Tap any game for a full review. Reviews are unlimited.</p>
    <button class="btn" id="imp">${S.P.ccUser ? 'Get new chess.com games' : 'Connect chess.com'}</button>
    ${S.games.length ? '' : say('<p>No games yet. Play me, or connect your chess.com account.</p>')}
    ${S.games.slice(0, 100).map(g => `<button class="card tap" data-id="${esc(g.id)}"><i class="res" style="background:${resColor(g.result)}"></i><span class="grow"><b>${g.result === 1 ? 'Won' : g.result ? 'Draw' : 'Lost'} against ${esc(g.opp)}</b> <span class="dim num">${g.oppRating}</span><br><span class="dim small">${when(g.date)}, ${g.source === 'coach' ? 'vs coach' : 'chess.com'}, ${Math.ceil(g.moves.length / 2)} moves</span></span>${g.sum ? `<span class="pill num" aria-label="Accuracy">${g.sum.acc.toFixed(0)}%</span>` : `<span class="pill dim">New</span>`}</button>`).join('')}</div>`;
  $('#imp').onclick = () => (S.P.ccUser ? syncChessCom(true) : go('settings'));
  tap('[data-id]', b => go('review', b.dataset.id));
};

let syncing = false;
async function syncChessCom(loud) {
  if (!S.P.ccUser || syncing) return;
  syncing = true;
  try {
    if (loud) toast('Looking for your chess.com games...');
    const user = S.P.ccUser, fresh = await fetchGames(user, new Set(S.games.map(g => g.id)));
    if (user !== S.P.ccUser) return;
    S.games = [...S.games, ...fresh].sort((a, b) => b.date - a.date).slice(0, 600);
    S.P.ccChecked = Date.now(); await DB.saveGames(); await DB.saveP();
    if (loud) toast(fresh.length ? `Found ${fresh.length} new game${fresh.length > 1 ? 's' : ''}` : 'No new games');
    refresh('games');
  } catch (e) { if (loud) toast(e.message); }
  finally { syncing = false; }
  studyGames();
}
async function storeReview(g, rev) {
  g.sum = K.summarize(rev, g.color);
  await DB.set('rev:' + g.id, rev);
  const have = new Set(S.mistakes.map(m => m.id));
  S.mistakes = [...K.mistakePuzzles(g, rev).filter(m => !have.has(m.id)), ...S.mistakes].slice(0, 400);
  await DB.saveMistakes(); await DB.saveGames();
}
// Quietly reviews the newest games so the weak spot report is ready.
async function studyGames() {
  const todo = S.games.slice(0, 12).filter(g => !g.sum);
  if (study || !todo.length) return;
  study = { i: 0, n: todo.length }; refresh('home');
  try {
    bg ??= Engine.worker('engine/stockfish.js');
    for (const g of todo) {
      const rev = g.sum ? null : await K.reviewGame(g, bg, { openings, depth: 12, movetime: 200, onProgress: p => { if ($('#studyb')) $('#studyb').style.width = (study.i + p) / study.n * 100 + '%'; } });
      if (rev && !g.sum) await storeReview(g, rev);
      study.i++; if ($('#studyn')) $('#studyn').textContent = `${study.i} of ${study.n}`;
    }
  } catch (e) { console.error(e); toast('Could not finish studying your games.'); bg = null; }
  study = null; remindSoon(); refresh('home'); refresh('progress');
}

// ---------- review ----------
SCREENS.review = async (id, alive) => {
  const g = S.games.find(x => x.id === id);
  if (!g) return go('games');
  view.innerHTML = `<div class="stack"><div class="row"><button class="icon-btn" id="back" aria-label="Back">${icon('back')}</button><h2>Game review</h2></div><div id="body" class="stack"></div></div>`;
  $('#back').onclick = goBack;
  let rev = g.sum && await DB.get('rev:' + id);
  if (!alive()) return;
  if (!rev) {
    $('#body').innerHTML = say('<p class="head">Let me look at your game</p><p>I check every move, then show you what mattered.</p>') + `<div class="bar" role="progressbar" aria-label="Review progress"><i id="pb" style="width:0"></i></div>`;
    try { rev = await K.reviewGame(g, eng, { openings, depth: 14, movetime: 350, cancelled: () => !alive(), onProgress: p => { if (alive()) $('#pb').style.width = p * 100 + '%'; } }); }
    catch (e) { console.error(e); if (alive()) $('#body').innerHTML = say('<p>Something went wrong while I was reading this game. Go back and open it again.</p>', 'hmm'); return; }
    if (!rev) return;
    await storeReview(g, rev);
    if (!alive()) return;
  }
  if (!g.opened) { g.opened = true; DB.saveGames(); credit('r'); }
  const L = K.lesson(rev), them = g.color === 'w' ? 'b' : 'w', cnt = (cl, mine) => rev.moves.filter(m => m.mine === mine && m.cls === cl).length;
  const mis = S.mistakes.filter(m => m.gameId === id && !m.done);
  $('#body').innerHTML = `${say(`<p class="head">${g.result === 1 ? 'Well played!' : g.result ? 'A close fight.' : 'Losing is how you learn.'}</p><p>${esc(L.text)}</p>`, g.result === 1 ? 'wow' : 'happy')}
    <button class="btn go big" id="step">Start review</button>
    ${mis.length ? `<button class="btn" id="prac">Practice ${mis.length} mistake${mis.length > 1 ? 's' : ''} from this game</button>` : ''}
    <div class="card row"><b class="grow">Accuracy</b>${[[g.color, 'me', 'You'], [them, 'op', g.opp]].map(([c, k, n]) => `<div style="width:96px;text-align:center"><div class="acc ${k} num">${rev.acc[c].toFixed(1)}</div><div class="dim small" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:4px">${esc(n)}</div></div>`).join('')}</div>
    <div class="card"><table class="cls"><tr class="dim small"><td>Moves</td><td>You</td><td></td><td>${g.source === 'coach' ? 'Coach' : 'Them'}</td></tr>${Object.keys(K.CLASSES).filter(k => k !== 'forced' && (cnt(k, true) || cnt(k, false))).map(k => `<tr><td>${K.CLASSES[k].name}</td><td class="num">${cnt(k, true)}</td><td>${badge(k)}</td><td class="num">${cnt(k, false)}</td></tr>`).join('')}</table></div>
    <div class="card stack"><b>Your accuracy by part of the game</b>${phaseBars(rev.phases)}</div>
    ${rev.opening ? `<p class="dim">Opening: ${esc(rev.opening)}</p>` : ''}`;
  $('#step').onclick = () => go('steps', { id, ply: 0 });
  if ($('#prac')) $('#prac').onclick = () => go('session', { kind: 'game', id });
};
const phaseBars = ph => ['opening', 'middlegame', 'endgame'].filter(k => ph[k] != null).map(k => `<div style="margin-top:12px"><div class="row between small"><span>${k[0].toUpperCase() + k.slice(1)}</span><b class="num">${ph[k].toFixed(0)}%</b></div><div class="bar"><i style="width:${ph[k]}%"></i></div></div>`).join('');

SCREENS.steps = async ({ id, ply }, alive) => {
  const g = S.games.find(x => x.id === id), rev = await DB.get('rev:' + id);
  if (!alive()) return;
  if (!g || !rev) return go('games');
  const c0 = new Chess(), fens = [c0.fen(), ...rev.moves.map(m => (c0.move(K.parse(m.uci)), c0.fen()))], N = rev.moves.length;
  const wins = [50, ...rev.moves.map(m => m.win)], flipW = g.color === 'b';
  view.className = 'full';
  view.innerHTML = `<div class="top"><button class="icon-btn" id="back" aria-label="Back">${icon('back')}</button><h2 id="ttl"></h2></div>
    <div class="talk" id="talk" aria-live="polite"></div><div class="evalbar"><i id="ev"></i></div><div class="board" id="bd"></div>
    <div class="moves" id="mv">${rev.moves.map((m, i) => `${i % 2 ? '' : `<span>${i / 2 + 1}.</span>`}<button data-p="${i + 1}" ${K.SERIOUS.has(m.cls) || m.cls === 'brilliant' || m.cls === 'great' ? `style="color:${K.CLASSES[m.cls].color}"` : ''}>${esc(m.san)}</button>`).join('')}</div>
    <svg class="graph" id="gr" viewBox="0 0 ${N} 100" preserveAspectRatio="none" role="img" aria-label="Who was winning during the game"><path fill="#fff" d="M0 100${wins.map((w, i) => `L${i} ${100 - w}`).join('')}L${N} 100z"/><path stroke="#81b64c" stroke-width="2" vector-effect="non-scaling-stroke" id="cur"/></svg>
    <div class="ctl" id="ctl"></div>`;
  const b = makeBoard($('#bd'), { color: g.color, onMove: u => onTry?.(u) });
  let onTry = null, playing = 0;
  const talk = (h, mood) => ($('#talk').innerHTML = say(h, mood));
  const nextBad = () => rev.moves.findIndex((m, i) => i >= ply && m.mine && K.SERIOUS.has(m.cls)) + 1;
  function draw() {
    playing++; onTry = null;
    stack.at(-1)[1] = { id, ply };
    const m = rev.moves[ply - 1], w = wins[ply];
    $('#ttl').textContent = m ? `Move ${Math.ceil(ply / 2)}` : 'Start';
    $('#ev').style.width = (flipW ? 100 - w : w) + '%'; $('#ev').style.background = flipW ? '#1b1a18' : '#fff'; $('#ev').parentNode.style.background = flipW ? '#fff' : '#1b1a18';
    $('#cur').setAttribute('d', `M${ply} 0V100`);
    $$('#mv button').forEach(x => { const on = +x.dataset.p === ply; x.classList.toggle('on', on); if (on) $('#mv').scrollLeft = x.offsetLeft - $('#mv').offsetLeft - $('#mv').clientWidth / 2; });
    const bad = m && K.BAD.has(m.cls);
    b.show(new Chess(fens[ply]), { last: m?.uci, shapes: m ? [mark(m.uci, m.cls), ...(m.mine && bad && m.best !== m.uci ? [arrow(m.best)] : [])] : [] });
    const nb = nextBad();
    if (!m) talk(`<p>Step through with the arrows. ${nb ? 'Or jump straight to your mistakes.' : 'You made no serious mistakes in this one.'}</p>`);
    else talk(`<p class="head">${badge(m.cls)}<span class="grow">${esc(m.san)} · ${K.CLASSES[m.cls].name}</span><span class="num">${esc(m.ev)}</span></p><p>${esc(m.text)}${m.better ? ` <span class="better">${esc(m.better)}</span>` : ''}</p>`, m.mine ? moodOf(m.cls) : 'happy');
    const mineBad = m && m.mine && bad;
    $('#ctl').innerHTML = `<button data-a="prev" ${ply ? '' : 'disabled'}>${icon('back')}Back</button>${mineBad ? `<button data-a="why">${icon('eye')}Show why</button><button data-a="try">${icon('retry')}Try again</button>` : `<button data-a="first" ${ply ? '' : 'disabled'}>${icon('first')}Start</button>`}
      <button data-a="bad" ${nb ? '' : 'disabled'}><span class="badge" style="background:var(--red)">?</span>Mistake</button><button class="main" data-a="next">${ply < N ? 'Next' : 'Done'}</button>`;
  }
  const to = p => { ply = Math.max(0, Math.min(N, p)); draw(); if (ply) { const m = rev.moves[ply - 1]; sound(/[+#]/.test(m.san) ? 'check' : m.san.includes('x') ? 'capture' : 'move'); } };
  async function showWhy() {
    const m = rev.moves[ply - 1], mine = ++playing, line = m.side === 'missed' ? [fens[ply - 1], m.pv] : [fens[ply], m.reply], c = new Chess(line[0]), sans = [];
    b.show(c, { last: m.side === 'missed' ? undefined : m.uci });
    for (const u of line[1]) {
      await wait(900); if (!alive() || playing !== mine) return;
      const mv = c.move(K.parse(u)); sans.push(mv.san); moveSound(mv); b.show(c, { last: u });
      talk(`<p class="head">${m.side === 'missed' ? 'What you could have played' : 'What happens next'}</p><p>${esc(sans.join(' '))}</p>`);
    }
    await wait(2200); if (alive() && playing === mine) draw();
  }
  function tryAgain() {
    playing++;
    const m = rev.moves[ply - 1], fen = fens[ply - 1], reset = () => b.show(new Chess(fen), { free: true, last: rev.moves[ply - 2]?.uci });
    talk(`<p class="head">Find a better move</p><p>${esc(K.TAGS[m.tag]?.habit || 'Look at every check and capture first.')}</p>`); reset();
    $('#ctl').innerHTML = `<button data-a="stay">${icon('back')}Back</button><button data-a="show">${icon('eye')}Show answer</button>`;
    onTry = async u => {
      const mine = ++playing, c = new Chess(fen); c.move(K.parse(u)); b.show(c, { last: u });
      const r = await check(fen, u, m.best); if (!alive() || playing !== mine) return;
      sound(r.ok ? 'good' : 'bad'); b.shapes([mark(u, r.ok ? 'best' : 'mistake')]);
      talk(r.ok ? `<p class="head">${badge('best')}Yes, that's it!</p><p>${esc(r.text)}</p>` : `<p class="head">${badge('mistake')}Not this one</p><p>${esc(r.text)}</p>`, r.ok ? 'wow' : 'hmm');
      if (!r.ok) { await wait(1800); if (alive() && playing === mine) reset(); }
    };
  }
  $('#ctl').onclick = e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    ({ prev: () => to(ply - 1), next: () => (ply < N ? to(ply + 1) : goBack()), first: () => to(0), bad: () => to(nextBad()), why: showWhy, try: tryAgain, stay: draw, show: draw })[a]?.();
  };
  $('#mv').onclick = e => { const p = e.target.closest('[data-p]'); if (p) to(+p.dataset.p); };
  $('#gr').onpointerdown = $('#gr').onpointermove = e => { if (e.type === 'pointerdown' || e.buttons) { const r = $('#gr').getBoundingClientRect(), p = Math.round((e.clientX - r.left) / r.width * N); if (p !== ply) to(p); } };
  $('#back').onclick = goBack;
  draw();
};

// Is this move good enough? The engine decides, so other good answers count too.
async function check(fen, uci, best) {
  const c = new Chess(fen); c.move(K.parse(uci));
  if (uci === best || c.isCheckmate()) { const why = K.describe(fen, uci); return { ok: true, text: `${K.san(fen, uci)} ${why || 'is the strongest move here'}.` }; }
  const o = { depth: 13, movetime: 450, multipv: 2 }, pre = await K.evaluate(eng, fen, o), post = await K.evaluate(eng, c.fen(), o);
  const j = K.judge({ fen, uci, pre, post }), why = K.describe(fen, uci);
  if (j.loss < 4) return { ok: true, text: `${K.san(fen, uci)} also works well${why ? `. It ${why}` : ''}.` };
  const e = K.explain({ fen, uci, pre, post, cls: K.BAD.has(j.cls) ? j.cls : 'inaccuracy' });
  return { ok: false, text: e.side === 'missed' || e.tag === 'positional' || e.tag === 'opening' || e.tag === 'endgame' ? 'There is something stronger. Check every capture and check first.' : e.text };
}

// ---------- puzzles ----------
SCREENS.puzzles = () => {
  const due = dueMistakes().length, w = weak(), order = [...w.map(x => x.tag), ...Object.keys(K.TAGS).filter(t => !w.some(x => x.tag === t))];
  view.innerHTML = `<div class="stack"><div class="row between"><h1>Puzzles</h1><span class="pill num">${S.P.puzzle}</span></div>
    ${say(`<p>${w.length ? `I picked today's puzzles for you: mostly ${K.TAGS[w[0].tag].title.toLowerCase()}.` : 'Solve a few puzzles. After your first reviewed game I\'ll pick them to match your weak spots.'}</p>`)}
    <button class="btn go big" id="tr">Today's training</button>
    <button class="card tap" id="mis"><span class="grow"><b>My mistakes</b><br><span class="dim small">${due ? `${due} position${due > 1 ? 's' : ''} from your games to fix` : S.mistakes.length ? 'All done for now. They come back so you remember them.' : 'Appears after your first game review'}</span></span>${icon('next')}</button>
    <h2>Practice one topic</h2><div class="grid2">${order.map(t => { const s = S.P.themes[t], sp = w.slice(0, 3).some(x => x.tag === t); return `<button class="tile" data-tag="${t}"><span>${K.TAGS[t].title}</span><span class="small ${sp ? 'down' : 'dim'}">${sp ? 'Weak spot' : s ? `${Math.round(s.ok / s.n * 100)}% solved` : 'Not tried yet'}</span></button>`; }).join('')}</div></div>`;
  $('#tr').onclick = () => go('session', { kind: 'today' });
  $('#mis').onclick = () => (due ? go('session', { kind: 'mistakes' }) : toast(S.mistakes.length ? 'Nothing due right now. Try today\'s training.' : 'Play and review a game first.'));
  tap('[data-tag]', b => go('session', { kind: 'tag', tag: b.dataset.tag }));
};

SCREENS.session = async ({ kind, tag, id }, alive) => {
  const P = S.P, seen = new Set(P.seen), startRating = P.puzzle, results = [];
  const items = kind === 'mistakes' ? dueMistakes().slice(0, 10).map(own => ({ own })) : kind === 'game' ? S.mistakes.filter(m => m.gameId === id && !m.done).map(own => ({ own }))
    : kind === 'tag' ? K.pickPuzzles(lib, { n: 10, rating: P.puzzle, themes: K.TAGS[tag].themes, seen }).map(l => ({ lib: l, tag }))
    : K.buildSession({ lib, mistakes: S.mistakes, weak: weak(), rating: P.puzzle, seen });
  if (!items.length) { toast('You solved every puzzle here!'); return goBack(); }
  view.className = 'full';
  view.innerHTML = `<div class="top"><button class="icon-btn" id="back" aria-label="Back">${icon('back')}</button><div class="dots" id="dots" role="img" aria-label="Progress"></div><span class="pill num" id="pr"></span></div>
    <div class="talk" id="talk" aria-live="polite"></div><div class="board" id="bd"></div><div class="under row between"><b id="who"></b><span class="dim small" id="src"></span></div><div class="ctl" id="ctl"></div>`;
  $('#back').onclick = goBack;
  const talk = (h, mood) => ($('#talk').innerHTML = say(h, mood)), ctl = h => ($('#ctl').innerHTML = h);
  for (let i = 0; i < items.length; i++) {
    $('#dots').innerHTML = items.map((_, j) => `<i class="${j < i ? (results[j] ? 'ok' : 'no') : j === i ? 'now' : ''}"></i>`).join(''); $('#pr').textContent = P.puzzle;
    const ok = await solve(items[i]);
    if (!alive()) return;
    results.push(ok);
  }
  const good = results.filter(Boolean).length, d = P.puzzle - startRating, t = weak()[0];
  sound('win');
  view.className = '';
  view.innerHTML = `<div class="stack" style="padding-top:24px">${say(`<p class="head">${good === results.length ? 'Perfect!' : good >= results.length * .6 ? 'Nice work!' : 'Good effort!'}</p><p>${good < results.length ? 'The ones you missed will help you most. ' : ''}${esc(tag ? K.TAGS[tag].habit : t ? K.TAGS[t.tag].habit : 'See you tomorrow!')}</p>`, 'wow')}
    <div class="row"><div class="card stat grow"><b class="num">${good} of ${results.length}</b><span class="dim small">Solved first try</span></div><div class="card stat grow"><b class="num">${P.puzzle} <span class="${d >= 0 ? 'up' : 'down'}" style="font-size:18px">${d >= 0 ? '+' : ''}${d}</span></b><span class="dim small">Puzzle rating</span></div></div>
    <p class="dim">🔥 ${DB.streak()}-day streak</p>
    <button class="btn go big" id="more">Train more</button><button class="btn" id="home">Home</button></div>`;
  $('#more').onclick = () => go('session', { kind: kind === 'tag' ? 'tag' : 'today', tag }, { replace: true }); $('#home').onclick = () => go('home');

  function solve(it) {
    return new Promise(done => {
      const own = it.own, row = it.lib, moves = own ? [own.best] : row[2].split(' ').slice(1), c = new Chess(own ? own.fen : row[1]);
      const color = own ? c.turn() : c.turn() === 'w' ? 'b' : 'w';
      let step = 0, failed = false, lastU = null, hints = 0, locked = false;
      $('#bd').innerHTML = '';
      const b = makeBoard($('#bd'), { color, onMove: tryMove });
      const ready = () => b.show(c, { free: true, last: lastU });
      $('#who').textContent = `${color === 'w' ? 'White' : 'Black'} to move`; $('#src').textContent = own ? 'From your own game' : `Puzzle ${row[3]}`;
      const intro = own ? `<p class="head">You had this position in a game</p><p>You played ${esc(K.san(own.fen, own.played))}. Find something better.</p>` : `<p class="head">Your turn</p><p>Find the best move for ${full(color)}.</p>`;
      const buttons = () => ctl(`<button data-a="hint">${icon('bulb')}Hint</button><button data-a="sol">${icon('eye')}Show answer</button>`);
      async function begin() {
        talk(intro); buttons();
        if (!own) { b.show(c); locked = true; await wait(700); if (!alive()) return; lastU = row[2].split(' ')[0]; moveSound(c.move(K.parse(lastU))); locked = false; }
        ready();
      }
      function fail() { if (!failed) { failed = true; score(false); } }
      function score(ok) {
        const key = own ? own.tag : it.tag || Object.keys(K.TAGS).find(k => K.TAGS[k].themes.some(x => row[4].split(' ').includes(x)));
        if (key) { const s = (P.themes[key] ??= { ok: 0, n: 0 }); s.n++; s.ok += ok; }
        if (own) { const k = S.mistakes.findIndex(m => m.id === own.id); if (k >= 0) S.mistakes[k] = K.reschedule(S.mistakes[k], ok); DB.saveMistakes(); }
        else { P.puzzle = K.newRating(P.puzzle, row[3], ok ? 1 : 0, P.puzzled++ < 20 ? 40 : 20); P.seen = [...P.seen, row[0]].slice(-4000); }
        $('#pr').textContent = P.puzzle; credit('p');
      }
      function finish(text) {
        locked = true;
        if (!failed) score(true);
        sound('good');
        const f = own ? own.fen : null, why = text || (own ? '' : themeText(row[4], it.tag));
        talk(`<p class="head">${badge(failed ? 'good' : 'best')}${failed ? 'That\'s the idea' : 'Correct!'}</p><p>${esc(why)}</p>`, failed ? 'happy' : 'wow');
        ctl(`${own ? `<button data-a="game">${icon('games')}See the game</button>` : ''}<button class="main" data-a="next">Next</button>`);
      }
      async function tryMove(u) {
        if (locked) return ready();
        locked = true;
        const fen = c.fen(), m = c.move(K.parse(u)); moveSound(m); b.show(c, { last: u });
        let ok = u === moves[step] || c.isCheckmate(), text = '';
        if (!ok || own) { talk('<p>Let me see...</p>'); const r = await check(fen, u, moves[step]).catch(() => ({ ok: false, text: 'There is something stronger.' })); if (!alive()) return; if (own) ok = r.ok; text = r.text; if (!own && r.ok) text = 'That is a decent move, but there is one that wins more.'; }
        if (!ok) {
          fail(); sound('bad'); b.shapes([mark(u, 'mistake')]); talk(`<p class="head">${badge('mistake')}Not quite</p><p>${esc(text)}</p>`, 'hmm');
          await wait(1500); if (!alive()) return;
          c.undo(); locked = false; return ready();
        }
        lastU = u; b.show(c, { last: u, shapes: [mark(u, 'best')] }); step++;
        if (own || step >= moves.length || c.isCheckmate()) return finish(text);
        talk('<p>Good. Keep going!</p>'); await wait(600); if (!alive()) return;
        lastU = moves[step++]; moveSound(c.move(K.parse(lastU))); hints = 0; locked = false; ready();
      }
      async function solution() {
        fail(); locked = true; const fen = c.fen(), first = moves[step];
        ctl('');
        for (; step < moves.length; step++) { await wait(step ? 700 : 200); if (!alive()) return; lastU = moves[step]; moveSound(c.move(K.parse(lastU))); b.show(c, { last: lastU }); }
        const why = K.describe(fen, first);
        finish(`The answer was ${K.san(fen, first)}${why ? `. It ${why}` : ''}.`);
      }
      $('#ctl').onclick = e => {
        const a = e.target.closest('[data-a]')?.dataset.a;
        if (a === 'next') done(!failed);
        if (a === 'game') go('steps', { id: own.gameId, ply: own.ply + 1 });
        if (locked) return;
        if (a === 'sol') solution();
        if (a === 'hint') {
          const u = moves[step];
          if (hints++ === 0) { talk(`<p>${esc(own && K.TAGS[own.tag] ? K.TAGS[own.tag].habit : 'Look at every check, then every capture.')}</p><p class="small">Tap Hint again to see which piece to move.</p>`); }
          else { fail(); talk(`<p>Use your ${K.NAME[c.get(u.slice(0, 2)).type]} on ${u.slice(0, 2)}.</p>`); b.show(c, { free: true, last: lastU, hint: u.slice(0, 2) }); }
        }
      };
      begin();
    });
  }
};
const THEME_TEXT = {
  mateIn1: 'Checkmate in one. Always look at checks first.', mateIn2: 'A checkmate in two. Checks leave few answers, so they are easy to plan.', mateIn3: 'A three-move checkmate. You planned far ahead.',
  backRankMate: 'The king was stuck behind its own pawns. That is a back rank checkmate.', fork: 'A fork: one piece attacked two things at once.', skewer: 'A skewer: the front piece had to move, and the one behind it fell.',
  pin: 'A pin: the piece could not move without losing something bigger.', discoveredAttack: 'A discovered attack: one piece moved and the one behind it did the damage.', trappedPiece: 'That piece had nowhere to run.',
  hangingPiece: 'That piece had no protection. Free captures win games.', capturingDefender: 'You removed the defender, and everything behind it fell.', defensiveMove: 'A strong defensive move. Good defence wins games too.',
  advancedPawn: 'A pawn close to the last rank is worth a lot.', pawnEndgame: 'In pawn endings, every single king step matters.', rookEndgame: 'Rook endings are the most common ones. Good to know.', exposedKing: 'A king without cover is always a target.', quietMove: 'No check, no capture, and still winning. Those are the hardest to see.', opening: 'Traps like this happen in real openings.',
};
const themeText = (t, tag) => THEME_TEXT[[...(K.TAGS[tag]?.themes || []), ...Object.keys(THEME_TEXT)].find(k => THEME_TEXT[k] && t.split(' ').includes(k))] || 'Well found.';

// ---------- progress ----------
function chart(pts) {
  if (pts.length < 2) return '<p class="dim small">Your level chart starts after your first game.</p>';
  const v = pts.map(p => p[1]), lo = Math.min(...v) - 20, hi = Math.max(...v) + 20, x = i => i / (v.length - 1) * 300, y = n => 90 - (n - lo) / (hi - lo) * 80, d = v.map((n, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(n).toFixed(1)}`).join('');
  return `<svg viewBox="0 0 300 100" style="width:100%;display:block" role="img" aria-label="Your level went from ${v[0]} to ${v.at(-1)}"><path d="${d}L300 100L0 100z" fill="#81b64c" opacity=".15"/><path d="${d}" fill="none" stroke="#81b64c" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${x(v.length - 1) - 3}" cy="${y(v.at(-1))}" r="4" fill="#81b64c"/></svg>`;
}
SCREENS.progress = () => {
  const w = weak(), g = S.games.filter(x => x.sum), rec = g.slice(0, 10), avg = a => a.reduce((s, x) => s + x, 0) / a.length, ph = {};
  for (const k of ['opening', 'middlegame', 'endgame']) { const a = g.slice(0, 20).map(x => x.sum.phases[k]).filter(x => x != null); if (a.length) ph[k] = avg(a); }
  const first = S.P.hist[0]?.[1] ?? S.P.level, d = S.P.level - first, worst = Object.entries(ph).sort((a, b) => a[1] - b[1])[0];
  view.innerHTML = `<div class="stack"><h1>Your progress</h1>
    <div class="card stack"><div class="row between stat"><span><b class="num">${S.P.level}</b><span class="dim small">Your level</span></span><span class="pill num ${d >= 0 ? 'up' : 'down'}">${d >= 0 ? '+' : ''}${d} since you started</span></div>${chart(S.P.hist.slice(-60))}</div>
    ${rec.length ? `<div class="row"><div class="card stat grow"><b class="num">${avg(rec.map(x => x.sum.acc)).toFixed(0)}%</b><span class="dim small">Accuracy, last ${rec.length}</span></div><div class="card stat grow"><b class="num">${g.length}</b><span class="dim small">Games reviewed</span></div></div>` : ''}
    <h2>What to work on</h2>
    ${w.length ? '' : say(study ? '<p>I\'m still studying your games. Come back in a few minutes.</p>' : '<p>Review a game and I\'ll show you your weak spots here.</p>')}
    ${w.slice(0, 5).map((s, i) => { const T = K.TAGS[s.tag], ex = S.mistakes.find(m => m.tag === s.tag && S.games.some(x => x.id === m.gameId)); return `<details class="card" ${i ? '' : 'open'}><summary><div class="row between"><b>${i + 1}. ${T.title}</b>${s.trend === 'better' ? '<span class="pill up">Improving</span>' : s.trend === 'worse' ? '<span class="pill down">More often lately</span>' : ''}</div><p class="dim small">${s.n} time${s.n > 1 ? 's' : ''} in your last ${Math.min(g.length, 25)} game${g.length > 1 ? 's' : ''}, ${Math.round(s.share * 100)}% of what your mistakes cost you</p><div class="bar" style="margin-top:8px"><i style="width:${s.share * 100}%;background:var(--red)"></i></div></summary>
      <ol>${T.steps.map(x => `<li>${x}</li>`).join('')}</ol><div class="row"><button class="btn go sm" data-tr="${s.tag}">Train this</button>${ex ? `<button class="btn sm" data-ex="${esc(ex.gameId)}" data-ply="${ex.ply + 1}">See example</button>` : ''}</div></details>`; }).join('')}
    ${worst ? `<div class="card"><b>Accuracy by part of the game</b>${phaseBars(ph)}${Object.keys(ph).length > 1 ? `<p class="dim small" style="margin-top:12px">Your ${worst[0]} needs the most work.</p>` : ''}</div>` : ''}</div>`;
  tap('[data-tr]', b => go('session', { kind: 'tag', tag: b.dataset.tr }));
  tap('[data-ex]', b => go('steps', { id: b.dataset.ex, ply: +b.dataset.ply }));
};

// ---------- settings ----------
SCREENS.settings = async (_, alive) => {
  const allowed = await R.hasPermission().catch(() => false);
  if (!alive()) return;
  view.innerHTML = `<div class="stack"><div class="row"><button class="icon-btn" id="back" aria-label="Back">${icon('back')}</button><h2>Settings</h2></div>
    <div class="card stack" ${R.canRemind() ? '' : 'hidden'}><label class="row between"><b>Daily reminder</b><input type="checkbox" class="switch" id="rem" ${S.P.remind.on && (allowed || !R.canRemind()) ? 'checked' : ''}></label><input class="field" id="time" type="time" value="${S.P.remind.time}" aria-label="Reminder time"><p class="dim small">If you already trained that day, I won't disturb you.</p></div>
    <div class="card stack"><b>chess.com username</b><input class="field" id="cc" value="${esc(S.P.ccUser)}" placeholder="Username" aria-label="chess.com username" autocapitalize="off" autocomplete="off" spellcheck="false" maxlength="40"><button class="btn sm" id="ccs">Save and get games</button><p class="dim small">Only reads your public games.</p></div>
    <div class="card"><label class="row between"><b>Sounds</b><input type="checkbox" class="switch" id="snd" ${S.P.sound ? 'checked' : ''}></label></div>
    <div class="card stack"><b>Your level</b><div class="row"><button class="btn sm" style="width:96px" id="lm" aria-label="Lower level">−50</button><b class="num grow" style="text-align:center;font-size:24px" id="lv">${S.P.level}</b><button class="btn sm" style="width:96px" id="lp" aria-label="Raise level">+50</button></div><p class="dim small">I change this after every game. Only touch it if I got you wrong.</p></div>
    <div class="card stack"><div class="row between"><b>Version ${ver}</b><button class="btn sm" style="width:auto" id="chk" ${UP() ? '' : 'hidden'}>Check for updates</button></div><p class="dim small">${UP() ? 'I update myself when you open the app with internet.' : 'Close and reopen the app to get the newest version.'}</p></div>
    <button class="btn" id="wipe">Delete everything and start over</button>
    <p class="dim small">Built with Stockfish, chessground and chess.js. Puzzles and opening names from Lichess. Everything stays on this device.</p></div>`;
  $('#back').onclick = goBack;
  $('#chk').onclick = async e => { const b = e.target; b.disabled = true; b.textContent = 'Checking...'; await checkUpdate(true); b.disabled = false; b.textContent = 'Check for updates'; if (update !== 'latest' && alive()) go('home'); };
  $('#rem').onchange = async e => {
    S.P.remind.on = e.target.checked;
    if (S.P.remind.on && R.canRemind() && !(await R.askPermission())) { e.target.checked = S.P.remind.on = false; toast('Allow notifications for Chess Coach in your phone settings first.'); }
    DB.saveP(); remindSoon();
  };
  $('#time').onchange = e => { if (e.target.value) { S.P.remind.time = e.target.value; DB.saveP(); remindSoon(); toast(`Reminder set for ${e.target.value}`); } };
  $('#snd').onchange = e => { S.P.sound = e.target.checked; DB.saveP(); sound('good'); };
  const lvl = n => () => { S.P.level = Math.max(200, Math.min(2600, S.P.level + n)); $('#lv').textContent = S.P.level; DB.saveP(); };
  $('#lm').onclick = lvl(-50); $('#lp').onclick = lvl(50);
  $('#ccs').onclick = async () => {
    const u = $('#cc').value.trim();
    try { if (u) await fetchRating(u); } catch (e) { return toast(e.message); }
    if (u.toLowerCase() !== S.P.ccUser.toLowerCase()) { S.games = S.games.filter(g => g.source !== 'chess.com'); S.mistakes = S.mistakes.filter(m => !m.gameId.startsWith('cc')); await DB.saveGames(); await DB.saveMistakes(); }
    S.P.ccUser = u; await DB.saveP();
    if (u) syncChessCom(true); else toast('chess.com disconnected');
  };
  $('#wipe').onclick = async () => { if (await sheet('<h2>Delete all your games and progress?</h2><p class="dim">This can\'t be undone.</p><button class="btn go" data-v="no">Keep my progress</button><button class="btn" data-v="yes">Delete everything</button>') === 'yes') { await DB.wipe(); location.reload(); } };
};

// ---------- start ----------
addEventListener('unhandledrejection', e => { console.error(e.reason); toast(e.reason?.message || 'Something went wrong.'); });
async function start() {
  await DB.load();
  ver = (await fetch('version.json').then(r => r.json())).v;
  [lib, openings] = await Promise.all(['puzzles', 'openings'].map(f => fetch(`data/${f}.json`).then(r => r.json())));
  eng = Engine.worker('engine/stockfish.js');
  tabs.innerHTML = TABS.map(([n, t, i]) => `<button data-t="${n}">${icon(i)}${t}</button>`).join('');
  tap('button', b => go(b.dataset.t), tabs);
  const App = window.Capacitor?.Plugins?.App;
  App?.addListener?.('backButton', goBack);
  App?.addListener?.('appStateChange', onResume);
  R.onTap(() => S.P.onboarded && go('session', { kind: 'today' }));
  go(S.P.onboarded ? 'home' : 'welcome');
  UP()?.ok();
  if (S.P.ver && S.P.ver < ver) toast(`Updated to version ${ver}`);
  if (S.P.ver !== ver) { S.P.ver = ver; DB.saveP(); }
  checkUpdate();
  if (S.P.onboarded) {
    remindSoon();
    if (Date.now() - S.P.ccChecked > 6 * 36e5) syncChessCom(false); else studyGames();
  }
}
start().catch(e => { console.error(e); view.innerHTML = `<p style="padding:24px">The app could not start: ${esc(e.message)}</p>`; });
