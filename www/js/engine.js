// Small UCI wrapper around Stockfish. Searches run one at a time, in order.
export class Engine {
  constructor(send) { this.send = send; this.queue = []; this.cur = null; this.send('uci'); }

  static worker(url) {
    const w = new Worker(url), e = new Engine(c => w.postMessage(c));
    w.onmessage = ev => String(ev.data).split('\n').forEach(l => e.line(l));
    w.onerror = () => e.fail(new Error('The chess engine stopped working. Restart the app.'));
    return e;
  }

  // -> { lines: [{ pv: [uci], cp } | { pv, mate }], best }   scores are from the side to move
  go({ fen, depth = 12, movetime = 400, multipv = 1 }) {
    return new Promise((resolve, reject) => {
      this.queue.push({ fen, depth, movetime, multipv, resolve, reject, lines: [] });
      this.next();
    });
  }

  next() {
    if (this.cur || !this.queue.length) return;
    const j = this.cur = this.queue.shift();
    this.send('setoption name MultiPV value ' + j.multipv);
    this.send('position fen ' + j.fen);
    this.send(`go depth ${j.depth} movetime ${j.movetime}`);
  }

  // Ends the running search early; it still resolves with what it found so far.
  stop() { if (this.cur) this.send('stop'); }

  fail(err) {
    [this.cur, ...this.queue].forEach(j => j?.reject(err));
    this.cur = null; this.queue = [];
  }

  line(l) {
    const j = this.cur;
    if (!j) return;
    if (l.startsWith('info') && !/(lower|upper)bound/.test(l)) {
      const m = l.match(/multipv (\d+) .*?score (cp|mate) (-?\d+).*? pv (.+)/);
      if (m) j.lines[m[1] - 1] = { [m[2]]: +m[3], pv: m[4].trim().split(/\s+/) };
    } else if (l.startsWith('bestmove')) {
      this.cur = null;
      j.resolve({ lines: j.lines.filter(Boolean), best: l.split(' ')[1] });
      this.next();
    }
  }
}
