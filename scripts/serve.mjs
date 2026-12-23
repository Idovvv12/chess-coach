// Runs the app on a PC. `node scripts/serve.mjs` = test server on :8123.
// `node scripts/serve.mjs --app` = what the desktop shortcut runs: own window, own saved data, stops when the window closes.
import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process'; import { extname, join, normalize } from 'node:path';
const [, self, mode] = process.argv, WWW = join(import.meta.dirname, '../www');
// The saved games belong to this address, so the port must never change.
const PORT = mode ? 47123 : 8123, URL_ = `http://localhost:${PORT}/`;
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };

function openWindow() {
  const exe = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].flatMap(d => [join(d, 'Google/Chrome/Application/chrome.exe'), join(d, 'Microsoft/Edge/Application/msedge.exe')]).find(existsSync);
  if (!exe) return spawn('explorer', [URL_]);
  return spawn(exe, [`--app=${URL_}`, `--user-data-dir=${join(process.env.LOCALAPPDATA, 'ChessCoach')}`, '--window-size=560,980', '--window-position=570,10', '--no-first-run', '--no-default-browser-check', '--disable-background-mode'], { stdio: 'ignore' });
}

const server = createServer(async (q, r) => {
  const path = new URL(q.url, 'http://x').pathname;
  try {
    if (path.startsWith('/pub/player/')) { // chess.com only answers apps that name themselves, which a page can't do
      const x = await fetch('https://api.chess.com' + path, { headers: { 'User-Agent': 'ChessCoachApp/1.0' }, signal: AbortSignal.timeout(30000) });
      return r.writeHead(x.status, { 'content-type': 'application/json' }).end(Buffer.from(await x.arrayBuffer()));
    }
    const p = normalize(path).replace(/^[\\/]+/, '') || 'index.html', b = await readFile(join(WWW, p));
    r.writeHead(200, { 'content-type': T[extname(p)] || 'application/octet-stream', 'cache-control': 'no-cache' }).end(b);
  } catch { r.writeHead(path.startsWith('/pub/') ? 502 : 404).end(); }
});

if (mode === '--app') spawn(process.execPath, [self, '--hidden'], { detached: true, stdio: 'ignore', windowsHide: true }).unref(); // no console window
else {
  server.on('error', e => { if (mode && e.code === 'EADDRINUSE') openWindow().unref(); else throw e; }); // already running: just open a window
  server.listen(PORT, '127.0.0.1', () => {
    if (!mode) return console.log(URL_);
    const t0 = Date.now();
    // A browser that restarts itself to update exits at once; keep serving its new window.
    openWindow().on('exit', () => { if (Date.now() - t0 > 15000) process.exit(); });
  });
}
