// Burstpoint production worker — unattended video factory.
//
//   node scripts/production-worker.js                 run forever (SIGTERM — docker stop, systemd, pm2 — or Ctrl+C
//                                                     finishes the current video, then exits; Ctrl+C twice forces)
//   node scripts/production-worker.js --count 5       make 5 videos, then exit
//   node scripts/production-worker.js --no-upload     keep videos local (no Drive)
//   node scripts/production-worker.js --plan-only 3   plan 3 videos (idea, winner, look, balance) without rendering
//   node scripts/production-worker.js --batch 2026-12 --count 60
//                                                     a monthly batch: 60 videos in their own folder (local + Drive),
//                                                     with a live <batch>_index.csv/json listing every video's post
//                                                     text and a suggested posting slot. Re-running resumes the batch.
//   options: --game multi_race  --theme <name>  --out output/production  --keep 30  --pause 0  --no-plan-ahead
//
// Speed: the next video is planned in a thread while the current one renders (PLAN_AHEAD=off to disable),
//        and one Chrome is reused for the whole run.
// Per video: producer.plan() (idea → winner/shape/look → balanced race) → verify replay → render 1080×1920@60
//            → quality checks → post kit (<id>.json, <id>.txt) + cover (<id>.jpg) → upload kit, cover, then mp4
//            → history (→ batch index) → prune old local files.
// Game-specific planning lives in the game's producer (manifest.production); this loop is generic.
// Data that must survive restarts lives in DATA_DIR (default ./data): history.jsonl, idea-queue.jsonl,
// state.json, heartbeat.json.

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { Worker } = require('worker_threads');
const { loadEnv } = require('../core/utilities/env');
loadEnv();

const { GameRegistry } = require('../core/engine/registry');
const { IdeaHistory } = require('../core/ai-director/idea-history');
const { GeminiClient } = require('../core/ai-director/gemini-client');
const { CreativeMemory } = require('../core/ai-director/creative-memory');
const { MediaValidator }=require('../core/production/media-validator');
const { renderVideo, createRenderBrowser, closeRenderBrowser } = require('../core/production/render-manager');
const { GoogleDriveUploader } = require('../core/publishing/google-drive');
const { buildPostKit, postKitText, withVideoIdentity } = require('../core/publishing/post-kit');
const { VideoRegister } = require('../core/production/video-register');
const { contentFingerprint } = require('../core/production/video-identity');
const { genreFor } = require('../core/production/genre-taxonomy');
const { stampVideo, readStamp } = require('../core/production/video-stamp');
const { sourceIdentity } = require('../core/production/source-identity');
const { BatchIndex, validateBatchName } = require('../core/publishing/batch-index');
const {loadTrendSnapshot}=require('../core/publishing/trend-evidence');
const {createHash}=require('node:crypto');
const policyMod = require('../core/ai-director/content-policy');

function parseArgs(argv) {
  const o = { count: Infinity, upload: process.env.UPLOAD !== 'off', game: process.env.GAME || 'multi_race', theme: null, out: process.env.OUTPUT_DIR || 'output/production', keep: parseInt(process.env.KEEP_LOCAL, 10) || 30, pause: 0, planOnly: 0, batch: process.env.BATCH || null, planAhead: process.env.PLAN_AHEAD !== 'off' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], v = argv[i + 1];
    if (a === '--count') { o.count = Number(v); i++; }
    else if (a === '--no-upload') o.upload = false;
    else if (a === '--no-plan-ahead') o.planAhead = false;
    else if (a === '--game') { o.game = v; i++; }
    else if (a === '--theme') { o.theme = v; i++; }
    else if (a === '--out') { o.out = v; i++; }
    else if (a === '--keep') { o.keep = Number(v); i++; }
    else if (a === '--pause') { o.pause = parseFloat(v); i++; }
    else if (a === '--plan-only') { o.planOnly = Number(v); i++; }
    else if (a === '--batch') { o.batch = v; i++; }
    else throw new Error('Unknown option '+a);
  }
  if(o.batch!==null)validateBatchName(o.batch);
  if((o.count!==Infinity&&(!Number.isInteger(o.count)||o.count<1))||!Number.isInteger(o.keep)||o.keep<0||!Number.isFinite(o.pause)||o.pause<0||!Number.isInteger(o.planOnly)||o.planOnly<0||!o.game||!o.out)throw new Error('Invalid worker options');
  return o;
}

const opts = parseArgs(process.argv.slice(2));
if (opts.batch && !Number.isFinite(opts.count)) {
  opts.count=Number(process.env.BATCH_SIZE||60);
  if(!Number.isInteger(opts.count)||opts.count<1)throw new Error('Invalid BATCH_SIZE');
}
// A batch keeps all its videos together in output/production/<batch>/ (never pruned)
const OUT = path.resolve(opts.out, opts.batch || '');
fs.mkdirSync(OUT, { recursive: true });
const history = new IdeaHistory();
// One factory process per history/queue/state directory. Avoid duplicate plans and lost updates.
const workerLock=path.join(history.dir,'production-worker.lock');
// A lock left by a killed worker is reclaimed; a running worker's lock is respected.
require('../core/production/process-lock').acquireLock(workerLock);
process.once('exit',()=>{try{require('../core/production/process-lock').releaseLock(workerLock);}catch{}});
const STATE_FILE = path.join(history.dir, 'state.json');
// The permanent video register lives with the rest of the factory's durable data.
const register = new VideoRegister({ dir: history.dir });
process.once('exit', () => { try { register.close(); } catch {} });
const SOURCE_COMMIT = (() => { try { return sourceIdentity(path.resolve(__dirname, '..')).commit; } catch { return null; } })();
const hashOf = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const HEARTBEAT_FILE = path.join(history.dir, 'heartbeat.json');
const LOG_FILE = path.join(OUT, 'worker.log');

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  try { fs.appendFileSync(LOG_FILE, line + '\n'); } catch (e) { /* disk issues must not kill the loop */ }
}

function heartbeat(stage, extra = {}) {
  try { fs.writeFileSync(HEARTBEAT_FILE, JSON.stringify(Object.assign({ at: new Date().toISOString(), pid: process.pid, stage }, extra))); } catch (e) { /* ignore */ }
}

function loadState() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch (e) { if(e.code!=='ENOENT')throw e; return { counter: history.count(), made: history.count(), failures: 0 }; }
}
function saveState(s) {
  const tmp = STATE_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2));
  fs.renameSync(tmp, STATE_FILE);
}

function run(cmd, args) {
  return new Promise((resolve) => {
    execFile(cmd, args, { maxBuffer: 8 * 1024 * 1024,timeout:300000 }, (err, stdout, stderr) => resolve({ err, stdout: stdout || '', stderr: stderr || '' }));
  });
}

// Full decode (catches corrupt frames) + container checks: duration, video and audio streams, size
async function qualityCheck(file,expectedSeconds,expectedFrames){
  const v=await MediaValidator.validateVideoFile(file,{minSizeBytes:1048576,targetDuration:expectedSeconds,
    durationTolerance:.6,minFrames:expectedFrames,resolution:'1080x1920',fps:60,videoCodec:'h264',audioCodec:'aac',
    requireAudio:true,requireLoudness:true,requireTruePeak:true,rejectBlackFrames:true});
  if(v.exactFrameCount!==expectedFrames)throw new Error('Unexpected decoded frame count');
  return {seconds:v.durationSeconds,sizeMb:v.fileSizeMb,loudnessLufs:v.loudnessLufs,truePeakDbtp:v.truePeakDbtp};
}

function prune(keep) {
  // Only files already uploaded to Drive are pruned (see the caller); BP- names are permanent video IDs.
  const files = fs.readdirSync(OUT).filter(f => /^(?:[a-z_]+_\d{8}_.*|BP-\d{8}-\d{6}-[A-Z]{2}-[A-Z]{3}-[0-9A-Z]{6})\.(mp4|json)$/.test(f))
    .map(f => ({ f, t: fs.statSync(path.join(OUT, f)).mtimeMs })).sort((a, b) => b.t - a.t);
  for (const { f } of files.slice(keep * 2)) { try { fs.unlinkSync(path.join(OUT, f)); } catch (e) { /* ignore */ } }
}

function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}_${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
}

let stopping = false;
process.on('SIGINT', () => { if (stopping) process.exit(1); stopping = true; log('Stop requested — finishing current video.'); });
process.on('SIGTERM', () => { stopping = true; log('SIGTERM — finishing current video.'); });

function loadProducer(gameId) {
  const m = GameRegistry.get(gameId);
  if (!m) throw new Error(`Unknown game "${gameId}". Known: ${GameRegistry.list().map(x => x.id).join(', ')}`);
  if (!m.production) throw new Error(`Game "${m.id}" has no production module in its manifest.`);
  const Producer = require(path.join(m.absDir, m.production.file))[m.production.export];
  return { manifest: m, Producer };
}

// Planning runs in a worker thread (scripts/lib/planner-thread.js): its simulations would otherwise block
// the frame server mid-render. One long-lived thread keeps the producer's state (e.g. Gemini disabled).
class Planner {
  constructor(manifest) {
    this.manifest = manifest;
    this.seq = 0;
    this.waiters = new Map();
    this._start();
  }
  _start() {
    const m = this.manifest;
    this.thread = new Worker(path.join(__dirname, 'lib', 'planner-thread.js'), {
      workerData: { dataDir: history.dir, absDir: m.absDir, file: m.production.file, export: m.production.export }
    });
    this.ready = new Promise((resolve, reject) => { this._readyRes = resolve; this._readyRej = reject; });
    this.thread.on('message', (msg) => {
      if (msg.type === 'ready') return this._readyRes(msg.gameId);
      if (msg.type === 'log') return log(msg.msg);
      const w = this.waiters.get(msg.seq);
      if (!w) return;
      this.waiters.delete(msg.seq);
      if (msg.type === 'plan') w.resolve(msg);
      else w.reject(Object.assign(new Error(msg.message), { fatal: msg.fatal }));
    });
    const fail = (err) => {
      this.dead = true;
      this._readyRej(err);
      for (const w of this.waiters.values()) w.reject(err);
      this.waiters.clear();
    };
    this.thread.on('error', (err) => fail(new Error(`planner thread crashed: ${err.message}`)));
    this.thread.on('exit', (code) => { if (!this.closing) fail(new Error(`planner thread exited (${code})`)); });
    this.ready.catch(() => {});
  }
  async plan(seed, pendingRecords, jobId) {
    if (this.dead) { this.dead = false; this._start(); }
    await this.ready;
    const seq = ++this.seq;
    return new Promise((resolve, reject) => {
      this.waiters.set(seq, { resolve, reject });
      this.thread.postMessage({ seq, seed, pendingRecords, jobId });
    });
  }
  close() { this.closing = true; return this.thread.terminate(); }
}

// pendingRecords: videos planned but not finished yet (the one rendering now), treated as already made
async function planVideo(planner, state, gameId, pendingRecords = []) {
  state.counter++;
  // A real run mints the permanent ID now; a plan-only preview never enters the register.
  const id = opts.planOnly ? `preview_${stamp()}_${String(state.counter).padStart(5, '0')}`
    : register.mint({ game: gameId, mode: null, path: 'production_worker', batchId: opts.batch, sourceCommit: SOURCE_COMMIT });
  const seed = (Date.now() ^ (state.counter * 2654435761)) >>> 0;

  // 1. Plan + verify that the exact config replays (in the planner thread)
  if (!pendingRecords.length) heartbeat('plan', { id });
  const { plan, ms } = await planner.plan(seed, pendingRecords,id);
  if (opts.theme) plan.config.theme = plan.record.theme = opts.theme;
  plan.config.id = id;
  for (const n of plan.notes.slice(-3)) log(`${id}: note — ${n}`);
  const r = plan.record;
  log(`${id}: "${r.title}" (${r.source}${r.realPeople ? ', real people' : ''}) ${r.left.name} ${r.left.start} [${r.left.gates.join(' ')}] vs ${r.right.name} ${r.right.start} [${r.right.gates.join(' ')}]`);
  log(`${id}: ${r.winner.name} wins (${r.winner.side}, planned ${r.plannedWinner}: ${r.winnerReason}) @${r.finishTime}s · watch score ${r.watchScore} · ${r.shape} fit ${r.shapeFit} · ${r.leadChanges} lead changes · ${r.theme} ${r.palette.join('/')} · ${r.intro} intro · planned in ${(ms / 1000).toFixed(0)}s${pendingRecords.length ? ' (during the previous render)' : ''}`);
  if (!opts.planOnly) {
    const { id: _id, ...setup } = plan.config;
    plan.identity = {
      fingerprint: contentFingerprint({ game: gameId, rounds: [{ seed: plan.config.seed, setupHash: hashOf(setup), resultHash: hashOf({ winner: r.winner.name, side: r.winner.side, finishTime: r.finishTime }) }] }),
      seeds: [plan.config.seed], hook: r.title || null, claimSeeds: false,
      genre: genreFor({ game: gameId, durationProfile: 'FIXED', durationSeconds: plan.config.durationSeconds, roundCount: 1, hookStyle: 'none',
        musicStyle: process.env.PRODUCTION_MUSIC_STYLE || 'auto', path: 'production_worker' })
    };
    try { register.plan(id, plan.identity); }
    catch (e) { register.abandon(id, e.message); throw e; }
  }
  return { id, plan };
}

// One Chrome for the whole run (a fresh launch per video costs seconds); relaunched after any failure
// Per-game render quality from the manifest (render: { jpegQuality, crf, preset })
let RENDER = {};

let sharedBrowser = null;
async function getBrowser() {
  if (sharedBrowser && sharedBrowser.connected) return sharedBrowser;
  if (sharedBrowser) await closeRenderBrowser(sharedBrowser);
  sharedBrowser = await createRenderBrowser(null, { handleSignals: false });
  return sharedBrowser;
}
async function dropBrowser() {
  const b = sharedBrowser;
  sharedBrowser = null;
  await closeRenderBrowser(b);
}

async function makeOne(state, job, drive, batch,localIndex) {
  const { id, plan } = job;
  const r = plan.record;

  // 2. Render + quality checks
  heartbeat('render', { id });
  const mp4 = path.join(OUT, `${id}.mp4`), rendered = path.join(OUT, `${id}.render.mp4`);
  const t1 = Date.now();
  let rr;
  try {
    rr = await renderVideo({ config: plan.config, output: rendered, theme: plan.config.theme, fps: 60, quality: RENDER.jpegQuality || 0.92, crf: RENDER.crf, preset: RENDER.preset, handleSignals: false, browser: await getBrowser(),musicStyle:process.env.PRODUCTION_MUSIC_STYLE||'auto' });
  } catch (err) {
    await dropBrowser();
    throw err;
  }
  // Stamp the permanent ID into the delivered file, then check that file.
  let qc;
  try{
    stampVideo(rendered,mp4,id);fs.unlinkSync(rendered);
    qc=await qualityCheck(mp4,plan.config.durationSeconds,rr.telemetry.totalFrames);
    if(readStamp(mp4)!==id)throw new Error('Video ID stamp did not read back');
  }
  catch(error){for(const f of [mp4,rendered])try{fs.unlinkSync(f);}catch{}throw error;}
  // The video must show the race that was planned (guards against simulation drift between Node and Chrome)
  const shown = rr.result && rr.result.winner && (typeof rr.result.winner === 'object' ? rr.result.winner.name : rr.result.winner);
  if (shown !== r.winner.name) {
    try { fs.unlinkSync(mp4); } catch (e) { /* ignore */ }
    throw new Error(`rendered winner "${shown}" differs from planned "${r.winner.name}" — video discarded`);
  }
  log(`${id}: rendered in ${((Date.now() - t1) / 1000).toFixed(0)}s (${rr.encoder || 'encoder?'}, ${qc.sizeMb.toFixed(1)} MB, ${qc.seconds.toFixed(1)}s) · rss ${(process.memoryUsage().rss / 1048576).toFixed(0)} MB`);

  // 4. Post kit + sidecar for posting automations (no personal data)
  const trend=await loadTrendSnapshot({dataDir:history.dir}).catch(()=>null);
  const genre = { ...plan.identity.genre, musicStyle: rr.telemetry.audioDirection?.style || plan.identity.genre.musicStyle };
  const kit = withVideoIdentity(buildPostKit({ id, plan, policy: policyMod.loadPolicy(),trend,
    audio:{...(rr.telemetry.audioDirection||{}),integratedLufs:qc.loudnessLufs,truePeakDbtp:qc.truePeakDbtp,listeningStatus:'NOT_LISTENED'} }),
    { videoId: id, genre, contentFingerprint: plan.identity.fingerprint, batch: batch ? { id: batch.name, order: batch.count + 1 } : null });
  const meta = Object.assign({ id, createdAt: new Date().toISOString(), game: r.game, durationSeconds: qc.seconds }, plan.meta, {
    caption: kit.instagram.caption,
    youtubeTitle:kit.youtube.title,description:kit.youtube.description,hashtags:kit.youtube.hashtags,tags:kit.youtube.tags,pinnedComment:kit.youtube.pinnedComment,
    post: kit,
    batch: batch ? batch.name : null,
    result: { winner: r.winner.name, side: r.winner.side, finishTime: r.finishTime, leadChanges: r.leadChanges },
    teams: { left: r.left, right: r.right },
    look: { theme: r.theme, palette: r.palette, intro: r.intro, shape: r.shape },
    source: r.source,
    config: plan.config
  });
  const jsonPath = path.join(OUT, `${id}.json`);
  fs.writeFileSync(jsonPath, JSON.stringify(meta, null, 2));
  const txtPath = path.join(OUT, `${id}.txt`);
  fs.writeFileSync(txtPath, postKitText(kit));
  // Cover image: the opening VS/question card (Reels cover, thumbnail, or a preview in Drive)
  const jpgPath = path.join(OUT, `${id}.jpg`);
  const cover = await run('ffmpeg', ['-v', 'error', '-y', '-ss', String(kit.coverFrameSeconds), '-i', mp4, '-frames:v', '1', '-q:v', '2', jpgPath]);
  if (cover.err) log(`${id}: cover frame failed (${cover.stderr.slice(0, 120)}); continuing without it`);

  // 5. Upload: metadata first, so it already exists when the video's arrival triggers posting
  let driveIds = null;
  if (drive) {
    try{
    heartbeat('upload', { id });
    const folderId = batch ? await drive.ensureSubfolder(batch.name) : undefined;
    const j = await drive.uploadFile(jsonPath, { name: `${id}.json`, mimeType: 'application/json', folderId });
    const t = await drive.uploadFile(txtPath, { name: `${id}.txt`, mimeType: 'text/plain', folderId });
    const c = fs.existsSync(jpgPath) ? await drive.uploadFile(jpgPath, { name: `${id}.jpg`, mimeType: 'image/jpeg', folderId }) : null;
    // The video goes last: when an automation sees the .mp4, its kit and cover are already there
    const v = await drive.uploadFile(mp4, {
      name: `${id}.mp4`, mimeType: 'video/mp4', folderId,
      description: `${kit.youtube.title}\n\n${kit.youtube.description}`.slice(0, 4000),
      appProperties: { raceId: id, videoId: id, metadataFileId: j.id, textFileId: t.id, coverFileId: c ? c.id : '' }
    });
    driveIds = { videoId: v.id, metadataId: j.id, textId: t.id, coverId: c ? c.id : null };
    log(`${id}: uploaded to Drive (video ${v.id})`);
    }catch(error){throw Object.assign(new Error('Upload incomplete for '+id+'; local files preserved. Reconcile Drive before restarting.'),{fatal:true,cause:error});}
  }

  // 6. History (permanent) + local housekeeping
  const files = { video: path.basename(mp4), metadata: path.basename(jsonPath), text: path.basename(txtPath), cover: fs.existsSync(jpgPath) ? path.basename(jpgPath) : null };
  // Drive is storage, not release: the video waits for a person to listen before any posting path accepts it.
  register.finalize(id, { dir: OUT, files, fileSha256: createHash('sha256').update(fs.readFileSync(mp4)).digest('hex'), kit, durationSeconds: qc.seconds,
    integratedLufs: qc.loudnessLufs, truePeakDbtp: qc.truePeakDbtp, stamped: true });
  history.append(Object.assign({ id, createdAt: meta.createdAt, batch: batch ? batch.name : null, files, drive: driveIds, publishing:kit.publishing,audio:kit.audio }, r));
  state.made++;
  saveState(state);
  if (batch) await updateBatchIndex(batch, { id, files, drive: driveIds, kit }, drive);
  else {
    localIndex.add({id,files,drive:driveIds,kit});localIndex.exportTo(OUT,'production');
    if(drive)prune(opts.keep); // Never delete the only local copy.
  }
  return { id, plan };
}

// Adds the video to the batch, rewrites <batch>_index.csv/json locally and (create once, then update) on Drive
async function updateBatchIndex(batch, entry, drive) {
  const order = batch.add(entry);
  const { csv, json } = batch.exportTo(OUT);
  log(`${entry.id}: batch ${batch.name} video ${order}/${opts.count} · suggested post ${batch.data.entries[order - 1].suggestedPostAt}`);
  if (!drive) return;
  try {
    const folderId = await drive.ensureSubfolder(batch.name);
    const d = batch.data.drive;
    if (d.csvId) await drive.updateFile(d.csvId, csv, { mimeType: 'text/csv' });
    else d.csvId = (await drive.uploadFile(csv, { name: path.basename(csv), mimeType: 'text/csv', folderId })).id;
    if (d.jsonId) await drive.updateFile(d.jsonId, json, { mimeType: 'application/json' });
    else d.jsonId = (await drive.uploadFile(json, { name: path.basename(json), mimeType: 'application/json', folderId })).id;
    batch.save();
  } catch (err) {
    if (err.fatal) throw err;
    log(`${entry.id}: batch index upload failed (${err.message}); will retry after the next video`);
  }
}

async function main() {
  const { manifest, Producer } = loadProducer(opts.game);
  RENDER = manifest.render || {};
  let drive = null;
  if (opts.upload && !opts.planOnly) {
    const missing = GoogleDriveUploader.missingConfig();
    if (missing.length) {
      console.error(`Drive upload needs ${missing.join(', ')} in .env (run "npm run drive:auth"), or pass --no-upload.`);
      process.exit(2);
    }
    drive = new GoogleDriveUploader();
    await drive.ensureFolder();
    log(`Drive folder ready (${drive.folderId})`);
  }
  const gemini = new GeminiClient({ log });
  const planner = new Planner(manifest);
  const gameId = await planner.ready;
  log(`Worker started · ${manifest.displayName} · ideas: ${gemini.available ? 'Gemini + queue + procedural fallback' : 'queue + procedural (no GEMINI_API_KEY)'} · upload: ${drive ? 'Drive' : 'off'} · plan ahead: ${opts.planAhead ? 'on' : 'off'} · history: ${history.count()} videos in ${history.dir}`);

  const memory=new CreativeMemory(history.dir);
  const state = loadState();
  const batch = opts.batch && !opts.planOnly ? new BatchIndex(opts.batch, { dataDir: history.dir }) : null;
  const localIndex=!batch&&!opts.planOnly?new BatchIndex('local-'+createHash('sha256').update(OUT).digest('hex').slice(0,20),{dataDir:history.dir}):null;
  // A batch resumes: --count is the batch's total size, and videos already made count toward it
  const target = opts.planOnly || (batch ? Math.max(0, opts.count - batch.count) : opts.count);
  if (batch) log(`Batch ${batch.name}: ${batch.count}/${opts.count} already made, ${target} to go · folder ${OUT}`);
  let made = 0, consecutiveFailures = 0;
  // The next video's plan, started while the current one renders (a promise, or null)
  let next = null,current=null;
  const finishIdea=(job,to,reason)=>{
    if(job?.plan?.ideaId!=null)memory.transition(job.plan.ideaId,'qualified',to,{reason,record:job.plan.record,id:job.id},job.plan.record.watchScore);
    // A plan that will not be made retires its ID. A finished video keeps it.
    const row=job&&register.get(job.id);
    if(to!=='completed'&&row&&['minted','planned','failed'].includes(row.status))register.abandon(job.id,reason);
  };
  const startPlan = (pending) => { const p = planVideo(planner, state, gameId, pending); p.catch(() => {}); return p; };
  while (!stopping && made < target) {
    try {
      const job = await (next || startPlan([]));
      current=job;next = null;
      if (opts.planOnly) { finishIdea(job,'preview','plan-only');current=null;made++; continue; }
      if (opts.planAhead && made + 1 < target) next = startPlan([job.plan.record]);
      await makeOne(state, job, drive, batch,localIndex);
      finishIdea(job,'completed','verified production');current=null;
      made++;
      consecutiveFailures = 0;
      heartbeat('idle', { made: state.made });
    } catch (err) {
      // A plan made ahead assumed this video would exist; drop it and plan afresh
      if(current&&history.recent(2).some(r=>r.id===current.id))finishIdea(current,'completed','verified production recorded; downstream bookkeeping failed');
      else finishIdea(current,'rejected',String(err.message).slice(0,300));
      current=null;
      if(next){try{finishIdea(await next,'preview','speculative plan discarded after prior failure');}catch{}}
      next = null;
      consecutiveFailures++;
      state.failures = (state.failures || 0) + 1;
      try { saveState(state); } catch (e) { /* ignore */ }
      log(`ERROR (${consecutiveFailures} in a row): ${err.message}`);
      heartbeat('error', { error: err.message.slice(0, 200) });
      if (err.fatal || (Number.isFinite(target)&&consecutiveFailures>=3)) { log('Batch stopped after fatal or repeated failure; inspect preserved local files.');process.exitCode=3;break; }
      if (opts.planOnly) continue;
      const wait = Math.min(600, 15 * 2 ** Math.min(consecutiveFailures - 1, 6));
      log(`Retrying in ${wait}s`);
      for (let s = 0; s < wait && !stopping; s++) await new Promise(r => setTimeout(r, 1000));
      continue;
    }
    if (opts.pause > 0) for (let s = 0; s < opts.pause && !stopping; s++) await new Promise(r => setTimeout(r, 1000));
  }
  log(`Worker stopped · ${made} video(s) this run · ${state.made} total`);
  heartbeat('stopped', { made: state.made });
  if(next){try{finishIdea(await next,'preview','worker stopped before render');}catch{}}
  await dropBrowser();
  await planner.close();
  memory.close();
}

main().catch((e) => { log(`Worker crashed: ${e.stack || e.message}`); process.exit(1); });
