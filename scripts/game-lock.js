#!/usr/bin/env node
// Game lock: freezes a finished game so it can't change by accident.
//
//   node scripts/game-lock.js verify [folder]   fails if any locked file changed or a golden race replays differently
//   node scripts/game-lock.js update [folder]   re-locks after a deliberate change (bump the manifest version first)
//   node scripts/game-lock.js status            lists every game and whether it is locked
//
// The lock lives in games/<folder>/LOCK.json:
//   files   sha256 of every file in the game folder (line endings normalised, so Windows/Linux agree)
//   golden  the exact outcome (winner, finish time, marble counts) of each configs/golden/*.json race,
//           so a behaviour change is caught even if it comes from shared code outside the folder.
// Editable settings (config/*.json, config/*.md, .env) are deliberately NOT locked.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const GAMES = path.join(ROOT, 'games');
const LOCK_NAME = 'LOCK.json';

function listFiles(dir, base = dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === LOCK_NAME && dir === base) continue;
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listFiles(p, base));
    else out.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return out.sort();
}

function hashFile(file) {
  const buf = fs.readFileSync(file);
  const text = /\.(js|json|md|html|css|txt)$/i.test(file) ? Buffer.from(buf.toString('utf8').replace(/\r\n/g, '\n')) : buf;
  return crypto.createHash('sha256').update(text).digest('hex');
}

// Replays each golden race headlessly through the game's own simulator
function goldenResults(folder) {
  const dir = path.join(GAMES, folder, 'configs', 'golden');
  if (!fs.existsSync(dir)) return {};
  const simFile = path.join(GAMES, folder, 'production', 'balancer.js');
  if (!fs.existsSync(simFile)) return {};
  const { simulate } = require(simFile);
  const out = {};
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.json')).sort()) {
    const r = simulate(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
    out[f] = { winner: r.winner, finishTime: r.finishTime, leftMarbles: r.leftMarbles, rightMarbles: r.rightMarbles, leadChanges: r.leadChanges };
  }
  return out;
}

function manifestOf(folder) {
  const m = path.join(GAMES, folder, 'manifest.js');
  return fs.existsSync(m) ? require(m) : {};
}

function build(folder) {
  const dir = path.join(GAMES, folder);
  const files = {};
  for (const f of listFiles(dir)) files[f] = hashFile(path.join(dir, f));
  const m = manifestOf(folder);
  return { game: m.id || folder, displayName: m.displayName || folder, version: m.version || '0.0.0', files, golden: goldenResults(folder) };
}

function verify(folder) {
  const lockFile = path.join(GAMES, folder, LOCK_NAME);
  if (!fs.existsSync(lockFile)) return { locked: false, problems: [] };
  const lock = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
  const now = build(folder);
  const problems = [];
  for (const f of Object.keys(lock.files)) {
    if (!(f in now.files)) problems.push(`removed: ${f}`);
    else if (now.files[f] !== lock.files[f]) problems.push(`changed: ${f}`);
  }
  for (const f of Object.keys(now.files)) if (!(f in lock.files)) problems.push(`added: ${f}`);
  if (now.version !== lock.version) problems.push(`manifest version ${now.version} ≠ locked ${lock.version}`);
  for (const [g, want] of Object.entries(lock.golden || {})) {
    const got = now.golden[g];
    if (!got) problems.push(`golden race missing: ${g}`);
    else if (JSON.stringify(got) !== JSON.stringify(want)) problems.push(`golden race ${g} replays differently: ${JSON.stringify(got)} (locked ${JSON.stringify(want)})`);
  }
  return { locked: true, lock, problems };
}

function lockedFolders() {
  return fs.readdirSync(GAMES).filter(f => fs.existsSync(path.join(GAMES, f, LOCK_NAME)));
}

function main() {
  const [cmd = 'verify', folderArg] = process.argv.slice(2);
  if (cmd === 'status') {
    for (const f of fs.readdirSync(GAMES).filter(f => fs.existsSync(path.join(GAMES, f, 'manifest.js')))) {
      const m = manifestOf(f);
      const lf = path.join(GAMES, f, LOCK_NAME);
      const l = fs.existsSync(lf) ? JSON.parse(fs.readFileSync(lf, 'utf8')) : null;
      console.log(`${l ? '🔒' : '  '} ${f.padEnd(24)} ${String(m.version || '-').padEnd(8)} ${l ? `locked ${l.lockedAt.slice(0, 10)}` : 'open'}`);
    }
    return;
  }
  if (cmd === 'update') {
    if (!folderArg) { console.error('usage: node scripts/game-lock.js update <game-folder>'); process.exit(2); }
    const lock = Object.assign(build(folderArg), { lockedAt: new Date().toISOString() });
    const ordered = { game: lock.game, displayName: lock.displayName, version: lock.version, lockedAt: lock.lockedAt,
      note: 'Locked game. Do not edit files in this folder; see README.md → "Lock". Re-lock with: npm run lock:update -- ' + folderArg,
      golden: lock.golden, files: lock.files };
    fs.writeFileSync(path.join(GAMES, folderArg, LOCK_NAME), JSON.stringify(ordered, null, 2) + '\n');
    console.log(`🔒 locked ${folderArg} v${lock.version}: ${Object.keys(lock.files).length} files, ${Object.keys(lock.golden).length} golden races`);
    return;
  }
  if (cmd === 'verify') {
    const folders = folderArg ? [folderArg] : lockedFolders();
    let failed = false;
    for (const f of folders) {
      const r = verify(f);
      if (!r.locked) { console.log(`   ${f}: not locked`); continue; }
      if (r.problems.length) {
        failed = true;
        console.error(`❌ ${f} v${r.lock.version} is LOCKED but differs from its lock:`);
        for (const p of r.problems) console.error(`   - ${p}`);
        console.error(`   If this change is intended: bump "version" in games/${f}/manifest.js, then run: npm run lock:update -- ${f}`);
      } else {
        console.log(`🔒 ${f} v${r.lock.version}: ${Object.keys(r.lock.files).length} files and ${Object.keys(r.lock.golden || {}).length} golden races match the lock`);
      }
    }
    if (failed) process.exit(1);
    return;
  }
  console.error(`unknown command "${cmd}" (verify | update | status)`);
  process.exit(2);
}

if (require.main === module) main();
module.exports = { build, verify, lockedFolders };
