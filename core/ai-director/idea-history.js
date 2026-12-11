// Permanent idea/video history and the idea queue — plain JSON-lines files, one record per line.
//
//   <DATA_DIR>/history.jsonl     every finished video: teams, winner, look, timings, files. Append-only.
//   <DATA_DIR>/idea-queue.jsonl  ideas waiting to be made. Gemini's spare ideas land here, and you can
//                                append your own (one JSON object per line, same shape as a Gemini idea).
//
// JSON lines survive crashes (a torn last line is skipped), need no database server, diff cleanly and
// are easy to inspect or import elsewhere. Reads are cheap at this scale (one line per video).

const fs = require('fs');
const path = require('path');

function normName(s) {
  return String(s || '').toUpperCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z0-9]+/g, ' ').trim();
}

// Same pair regardless of which side each team was on
function pairKey(a, b) {
  return [normName(a), normName(b)].sort().join(' VS ');
}

function readJsonl(file) {
  if (!fs.existsSync(file)) return [];
  const out = [];
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch (e) { /* torn or hand-edited line: skip */ }
  }
  return out;
}

class IdeaHistory {
  constructor(dataDir = process.env.DATA_DIR || path.resolve(__dirname, '../../data')) {
    this.dir = path.resolve(dataDir);
    fs.mkdirSync(this.dir, { recursive: true });
    this.historyFile = path.join(this.dir, 'history.jsonl');
    this.queueFile = path.join(this.dir, 'idea-queue.jsonl');
    this._cache = null;
  }

  all() {
    if (!this._cache) this._cache = readJsonl(this.historyFile);
    return this._cache;
  }

  recent(n = 50) { return this.all().slice(-n); }

  count() { return this.all().length; }

  append(record) {
    const rec = Object.assign({ pairKey: record.left && record.right ? pairKey(record.left.name, record.right.name) : undefined }, record);
    // Isolate a torn final line before appending so the next valid record is not lost.
    let separator='';
    if(fs.existsSync(this.historyFile)){
      const fd=fs.openSync(this.historyFile,'r');
      try{const size=fs.fstatSync(fd).size;
        if(size){const last=Buffer.alloc(1);fs.readSync(fd,last,0,1,size-1);if(last[0]!==10)separator='\n';}}
      finally{fs.closeSync(fd);}
    }
    fs.appendFileSync(this.historyFile, separator + JSON.stringify(rec) + '\n');
    if (this._cache) this._cache.push(rec);
    return rec;
  }

  // Videos since this pair last raced (Infinity if never)
  gapSincePair(key) {
    const all = this.all();
    for (let i = all.length - 1; i >= 0; i--) if (all[i].pairKey === key) return all.length - 1 - i;
    return Infinity;
  }

  // Wins per normalised team name in previous races of this pair
  pairRecord(key) {
    const wins = {};
    for (const r of this.all()) {
      if (r.pairKey !== key || !r.winner || !r.winner.name) continue;
      const n = normName(r.winner.name);
      wins[n] = (wins[n] || 0) + 1;
    }
    return wins;
  }

  titleUsed(title, within = 300) {
    const t = normName(title);
    return this.recent(within).some(r => normName(r.title) === t);
  }

  // ---- queue -------------------------------------------------------------------------------
  queue() { return readJsonl(this.queueFile); }

  enqueue(ideas, max = 40) {
    const q = this.queue().concat(ideas).slice(-max);
    this._writeQueue(q);
  }

  // Removes and returns the first idea accepted by `accept(idea)`; rejected ideas are dropped.
  takeFromQueue(accept) {
    const q = this.queue();
    let taken = null;
    let i = 0;
    for (; i < q.length; i++) {
      if (accept(q[i])) { taken = q[i]; i++; break; }
    }
    this._writeQueue(q.slice(i));
    return taken;
  }

  _writeQueue(items) {
    const tmp = this.queueFile + '.tmp';
    fs.writeFileSync(tmp, items.map(x => JSON.stringify(x)).join('\n') + (items.length ? '\n' : ''));
    fs.renameSync(tmp, this.queueFile);
  }
}

module.exports = { IdeaHistory, pairKey, normName, readJsonl };
