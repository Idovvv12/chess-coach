import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { Engine } from '../www/js/engine.js';
export function nodeEngine() {
  const p = spawn(process.execPath, ['node_modules/stockfish/bin/stockfish-19-lite-single.js'], { stdio: 'pipe' });
  const e = new Engine(c => p.stdin.write(c + '\n'));
  createInterface({ input: p.stdout }).on('line', l => e.line(l));
  e.quit = () => p.kill();
  return e;
}
