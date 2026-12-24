// Everything is saved on the phone (IndexedDB). P = profile, games = newest first, mistakes = practice positions.
let db;
const open = () => new Promise((ok, no) => {
  const r = indexedDB.open('chess-coach', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const req = (mode, f) => new Promise((ok, no) => {
  const t = db.transaction('kv', mode), r = f(t.objectStore('kv'));
  t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error);
});
export const get = k => req('readonly', s => s.get(k));
export const set = (k, v) => req('readwrite', s => s.put(v, k));
export const wipe = () => req('readwrite', s => s.clear());

export const S = { P: null, games: [], mistakes: [] };
const FRESH = {
  onboarded: false, level: 800, played: 0, puzzle: 900, puzzled: 0, seen: [], ccUser: '', ccChecked: 0,
  remind: { on: true, time: '18:00' }, days: {}, hist: [], coach: 'full', sound: true, themes: {}, current: null,
  setup: { color: 'random', diff: 0 },
  topics: {}, focus: null, redo: [], // topic -> { r, last, taught, solid }; redo = library puzzles to try again
};
export async function load() {
  db = await open();
  navigator.storage?.persist?.();
  S.P = { ...FRESH, ...(await get('profile')) };
  S.games = (await get('games')) || [];
  S.mistakes = (await get('mistakes')) || [];
}
export const saveP = () => set('profile', S.P);
export const saveGames = () => set('games', S.games);
export const saveMistakes = () => set('mistakes', S.mistakes);

export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const today = () => (S.P.days[dayKey()] ??= { p: 0, g: 0, r: 0 });
export const active = d => !!d && (d.p >= 5 || d.g > 0 || d.r > 0);
export function streak(days = S.P.days, now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  let n = 0;
  if (!active(days[dayKey(d)])) d.setDate(d.getDate() - 1); // today is still open
  while (active(days[dayKey(d)])) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
