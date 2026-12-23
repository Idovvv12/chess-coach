// Reads public games from chess.com's open API. No login or password.
import { Chess } from '../vendor/chess.js';
import { toUci } from './coach.js';
const API = 'https://api.chess.com/pub/player/';
async function getJson(url) {
  let r;
  const http = window.Capacitor?.isNativePlatform?.() && window.Capacitor.Plugins.CapacitorHttp;
  try {
    if (http) { // chess.com asks apps to name themselves, which a web page can't do
      const x = await http.get({ url, headers: { 'User-Agent': 'ChessCoachApp/1.0' }, connectTimeout: 15000, readTimeout: 30000 });
      r = { status: x.status, ok: x.status < 300, json: () => (typeof x.data === 'string' ? JSON.parse(x.data) : x.data) };
    } else r = await fetch(url.replace('https://api.chess.com', '')); // on a PC, scripts/serve.mjs passes it on
  } catch { throw new Error("Can't reach chess.com. Check your internet connection."); }
  if (r.status === 404) throw new Error('No chess.com player with that username.');
  if (!r.ok) throw new Error(`chess.com is busy right now (${r.status}). Try again in a minute.`);
  return r.json();
}
export async function fetchRating(user) {
  const s = await getJson(API + encodeURIComponent(user.toLowerCase()) + '/stats');
  return ['chess_rapid', 'chess_blitz', 'chess_bullet', 'chess_daily'].map(k => s[k]?.last?.rating).find(Boolean) || null;
}
export async function fetchGames(user, known, max = 20) {
  const me = user.toLowerCase(), { archives = [] } = await getJson(API + encodeURIComponent(me) + '/games/archives'), out = [];
  for (const url of archives.slice(-4).reverse()) {
    if (out.length >= max) break;
    const { games = [] } = await getJson(url.replace('http:', 'https:'));
    for (const g of games.reverse()) {
      if (out.length >= max) break;
      const id = 'cc' + (g.uuid || g.url);
      if (known.has(id)) return out; // everything older is already here
      if (g.rules !== 'chess' || !g.pgn || /\[SetUp "1"\]/.test(g.pgn)) continue;
      const c = new Chess();
      try { c.loadPgn(g.pgn); } catch { continue; }
      const moves = c.history({ verbose: true }).map(toUci);
      if (moves.length < 10) continue;
      const color = g.white.username.toLowerCase() === me ? 'w' : 'b', my = color === 'w' ? g.white : g.black, op = color === 'w' ? g.black : g.white;
      out.push({ id, source: 'chess.com', date: g.end_time * 1000, moves, color, result: my.result === 'win' ? 1 : op.result === 'win' ? 0 : 0.5, opp: op.username, oppRating: op.rating, myRating: my.rating });
    }
  }
  return out;
}
