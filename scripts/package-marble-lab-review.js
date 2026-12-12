'use strict';
// Assemble a portable technical or release review directory from actual render evidence.
// Usage: node scripts/package-marble-lab-review.js DEST EVIDENCE1 ... EVIDENCE5 [--artifacts-dir DIR] [--strict-v3]
// Archive with python scripts/archive-marble-review.py SOURCE DEST.zip (portable, verified ZIP).
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { hashJSON } = require('../games/marble-lab/production/render-evidence');
const { validateReleaseEvidence, sha256, portableName } = require('./lib/marble-release-evidence');
const {assessMotion}=require('../core/production/creative-motion-review');

const MODES = ['multiplication_vs_speed', 'giant_vs_swarm', 'gravity_vs_chaos', 'last_marble_standing', 'comeback_machine'];
const EXPERIENCE_MODES = [...MODES, 'impossible_gate', 'split_vs_shield'];
const CORE_DIRS = [
  'videos',
  'evidence',
  'configs',
  'timelines',
  'quality_reports',
  'media_validation',
  'simulation_results',
  'event_logs',
  'material_diagnostics',
  'camera_diagnostics',
  'competition_traces'
];
const SUPPLEMENTAL_DIRS = [
  'individual_contact_sheets',
  'before_after',
  'seed_qualification',
  'benchmarks',
  'test_results',
  'code_review'
];
const ALL_ARCHIVE_DIRS = [...CORE_DIRS, ...SUPPLEMENTAL_DIRS];

function requireCondition(value, message) {
  if (!value) throw new Error(message);
}

function validateEvidence(e) {
  requireCondition(e && typeof e === 'object' && !Array.isArray(e), 'Empty or invalid evidence payload');
  requireCondition(e.schemaVersion === 3, 'Unsupported evidence schema');
  requireCondition(EXPERIENCE_MODES.includes(e.mode), 'Unexpected review mode');
  requireCondition(Number.isInteger(e.seed) && e.conceptSpec?.seed === e.seed &&
    e.conceptSpec?.mode === e.mode && e.adapterConfig?.seed === e.seed &&
    e.normalizedConfig?.seed === e.seed, 'Missing or inconsistent exact configuration');
  requireCondition(e.source?.dirty === false && /^[a-f0-9]{40}$/i.test(e.source.commit) &&
    /^[a-f0-9]{40}$/i.test(e.source.tree), 'Review requires a clean source revision');
  requireCondition(Array.isArray(e.events) && e.events.length > 1 &&
    e.events.every(ev => ev && typeof ev.type === 'string' && Number.isFinite(ev.time)) &&
    hashJSON(e.events) === e.eventHash && e.eventHash === e.browserEventHash, 'Event replay proof mismatch');
  requireCondition(e.result?.isFinished && (e.result.isDraw || e.result.winnerId) &&
    Number.isFinite(e.result.winningScore) && Number.isFinite(e.result.losingScore) &&
    e.result.winningScore >= e.result.losingScore, 'Missing or invalid authoritative result');
  const finish = e.events.findLast(event => event.type === 'finish');
  requireCondition(finish && finish.data?.winnerId === e.result.winnerId &&
    finish.data?.winningScore === e.result.winningScore &&
    finish.data?.losingScore === e.result.losingScore, 'Finish event disagrees with result');
  requireCondition(e.qualityReport?.passed && Array.isArray(e.qualityReport.issues) && !e.qualityReport.issues.length, 'Creative qualification failed');
  const v = e.validation;
  requireCondition(v?.valid && v.bitstreamVerified && v.width === 1080 && v.height === 1920 &&
    v.fps === 60 && e.fps === 60 && e.dt === 1 / 60 &&
    Number.isInteger(e.frameCount) && e.frameCount > 0 && v.exactFrameCount === e.frameCount &&
    v.hasAudio && Number.isFinite(v.loudnessLufs) && Number.isFinite(v.truePeakDbtp) &&
    v.truePeakDbtp <= -1 && /^[a-f0-9]{64}$/i.test(v.sha256), 'Missing or failed media validation');
  requireCondition(portableName(v.filePath) &&
    v.filePath.endsWith('.mp4'), 'Invalid relative video path');
  const p = e.renderer?.production;
  requireCondition(p?.frames === e.frameCount && p.materialDraws > 0 && p.fallbackDraws === 0 &&
    e.renderer.cachedSprites > 0 && p.cameraFrames > 0 &&
    p.materialTypes && typeof p.materialTypes === 'object' && Object.keys(p.materialTypes).length > 0 &&
    Number.isFinite(p.minScale) && Number.isFinite(p.maxScale) && p.maxScale >= p.minScale &&
    Number.isFinite(p.maxPan), 'Missing premium rendering, material, or camera diagnostics');
  requireCondition(Array.isArray(e.timeline?.segments) && e.timeline.segments.length > 0, 'Missing editorial timeline');
  if (e.conceptSpec.rules?.arenaRevision === 4) {
    requireCondition(Array.isArray(e.competitionTrace) && e.competitionTrace.length > 1 &&
      hashJSON(e.competitionTrace) === e.traceHash && e.traceHash === e.browserTraceHash && e.qualityReport.metrics?.competition?.valid, 'V4 competition trace mismatch');
    requireCondition(Number.isFinite(e.timeline.finishVideoTime) && !e.timeline.captionOverlays?.some(o => o.kind === 'payoff_loop' && o.startTime < e.timeline.finishVideoTime - 1e-6), 'Premature result caption');
    requireCondition(e.mode === 'giant_vs_swarm' ? p.fragmentDraws > 0 : p.machineDraws > 0 && p.machineReactionDraws > 0, 'Missing V4 machine rendering evidence');
  }
  return e;
}

function readSample(evidencePath) {
  const raw = fs.readFileSync(evidencePath, 'utf8');
  requireCondition(raw.trim().length > 0, 'Empty evidence file: ' + evidencePath);
  const e = validateEvidence(JSON.parse(raw));
  const videoPath = path.join(path.dirname(evidencePath), e.validation.filePath);
  requireCondition(fs.existsSync(videoPath) && fs.lstatSync(videoPath).isFile(), 'Missing or non-regular video file: ' + videoPath);
  const hash = sha256(videoPath);
  requireCondition(hash === e.validation.sha256.toLowerCase(), 'Video checksum mismatch: ' + e.mode);
  let coverSource=null;
  if(e.timeline.coverPolicy==='live_opening_no_spoiler'){
    const c=e.cover;
    requireCondition(c&&portableName(c.file)&&c.file.endsWith('_cover.jpg')&&
      Number.isInteger(c.frameIndex)&&c.frameIndex>=0&&c.frameIndex<e.frameCount&&
      c.videoTime===c.frameIndex/e.fps&&c.videoTime<e.timeline.finishVideoTime,'Missing or invalid opening cover');
    coverSource=path.join(path.dirname(evidencePath),c.file);
    requireCondition(fs.lstatSync(coverSource).isFile()&&sha256(coverSource)===c.sha256,'Opening cover checksum mismatch');
  }
  return { evidence: e, videoPath, hash, coverSource };
}

function copyValidatedFile(srcPath, destPath) {
  requireCondition(fs.existsSync(srcPath) && fs.lstatSync(srcPath).isFile(), 'Missing artifact file: ' + srcPath);
  requireCondition(portableName(path.basename(destPath)), 'Nonportable artifact name');
  const stat = fs.statSync(srcPath);
  requireCondition(stat.size > 0, 'Empty artifact file: ' + srcPath);
  if (srcPath.toLowerCase().endsWith('.json')) {
    const parsed = JSON.parse(fs.readFileSync(srcPath, 'utf8'));
    requireCondition(parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0, 'Empty JSON artifact: ' + srcPath);
  }
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  requireCondition(!fs.readdirSync(path.dirname(destPath)).some(n=>n.toLowerCase()===path.basename(destPath).toLowerCase()), 'Duplicate artifact: '+destPath);
  fs.copyFileSync(srcPath, destPath);
}

function copySupplementalInto(staged, subdir, items) {
  if (!items) return 0;
  const destDir = path.join(staged, subdir);
  let count = 0;
  const list = Array.isArray(items) ? items : [items];
  for (const item of list) {
    if (!item) continue;
    if (typeof item === 'string' && fs.existsSync(item) && fs.statSync(item).isDirectory()) {
      for (const entry of fs.readdirSync(item)) {
        const full = path.join(item, entry);
        if (fs.statSync(full).isFile()) {
          copyValidatedFile(full, path.join(destDir, entry));
          count++;
        }
      }
    } else if (typeof item === 'string') {
      copyValidatedFile(item, path.join(destDir, path.basename(item)));
      count++;
    } else if (item.src) {
      const name=item.name || path.basename(item.src);
      requireCondition(typeof name==='string' && name===path.basename(name) && !/[\\/]/.test(name) && name!=='.' && name!=='..', 'Unsafe artifact name');
      copyValidatedFile(item.src, path.join(destDir, name));
      count++;
    }
  }
  return count;
}

// Nine distinct decoded frames including the opening and exact final frame.
// Each cell is a 360x640 mobile-resolution view; no unused grid cells.
function contactSheetFrames(count) {
  requireCondition(Number.isInteger(count) && count >= 9, 'Contact sheet requires nine decoded frames');
  return Array.from({length: 9}, (_, i) => Math.round(i * (count - 1) / 8));
}
function generateContactSheet(staged, entry) {
  const frames = contactSheetFrames(entry.frameCount);
  const name = path.basename(entry.video, '.mp4') + '.jpg';
  const output = path.join(staged, 'individual_contact_sheets', name);
  const filter = 'select=' + frames.map(n => 'eq(n\\,' + n + ')').join('+') +
    ',scale=360:640,tile=3x3';
  const result = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-n',
    '-i', path.join(staged, entry.video), '-an', '-vf', filter, '-frames:v', '1',
    '-q:v', '2', output], {encoding: 'utf8', timeout: 180000});
  requireCondition(result.status === 0 && !result.error && fs.existsSync(output) &&
    fs.statSync(output).size > 0, 'Contact sheet generation failed: ' + (result.error?.message || result.stderr || entry.video));
  return {video: entry.video, file: 'individual_contact_sheets/' + name, frameIndices: frames,
    finalFrame: frames.at(-1), cellResolution: '360x640'};
}

function parseCliArgs(argv) {
  const positionals = [];
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--artifacts-dir' && argv[i + 1]) options.artifactsDir = path.resolve(argv[++i]);
    else if (a === '--matched-benchmark-dir' && argv[i + 1] && !argv[i + 1].startsWith('--')) options.matchedBenchmarkDir=path.resolve(argv[++i]);
    else if (a === '--audio-audit' && argv[i + 1]) options.audioAuditPath = path.resolve(argv[++i]);
    else if (a === '--strict-v3') options.requireCompleteV3 = true;
    else if (a === '--experience-review') { options.experienceReview = true; options.requireCompleteV3 = true; }
    else if (a === '--release-review') { options.releaseReview = true; options.experienceReview = true; options.requireCompleteV3 = true; }
    else if (a.startsWith('--')) throw new Error('Unknown or incomplete option: ' + a);
    else positionals.push(a);
  }
  return { destination: positionals[0], inputs: positionals.slice(1), options };
}

function reviewSlots(experienceReview = false) {
  const slots = MODES.map(mode => ({ mode, experience: 'arena' }));
  if (experienceReview) slots.push({mode:'multiplication_vs_speed',experience:'factory_run'},
    {mode:'impossible_gate',experience:'arena'}, {mode:'split_vs_shield',experience:'arena'});
  return slots;
}
function packageReview(destination, evidencePaths, options = {}) {
  if(options.matchedBenchmarkDir&&!options.releaseReview)throw Error('--matched-benchmark-dir requires --release-review');
  if (options.releaseReview) options = { ...options, experienceReview: true, requireCompleteV3: true };
  const slots=reviewSlots(options.experienceReview);
  requireCondition(Array.isArray(evidencePaths)&&evidencePaths.length===slots.length,'Expected '+slots.length+' evidence files');
  const samples=evidencePaths.map(readSample);
  const ordered=slots.map(slot=>{
    const matches=samples.filter(s=>s.evidence.mode===slot.mode&&(s.evidence.conceptSpec.rules?.courseLayout||'arena')===slot.experience);
    requireCondition(matches.length===1,'Expected one '+slot.mode+'/'+slot.experience);
    return matches[0];
  });
  if(options.experienceReview) for(const {evidence:e} of ordered){
    if (options.releaseReview){
      requireCondition(e.validation.lowMotionScan?.verified===true&&Array.isArray(e.validation.lowMotionScan.intervals),'Missing encoded low-motion diagnostics');
      requireCondition(assessMotion(e).status==='PASS_MOTION_SCREEN','Video held for creative motion review: '+e.mode);
    }
    requireCondition(e.presentation==='cinematic'&&e.validation.blackFrameScan?.verified&&
      e.validation.blackFrameScan.intervals.length===0&&e.frameTransport?.finished&&
      !e.frameTransport.failed&&e.frameTransport.acceptedCount===e.frameCount,'Missing V5 production proof');
    if(e.experience==='factory_run')requireCondition(Object.keys(e.renderer.production.courseStages||{}).length===3,'Missing course stages');
  }
  const source = ordered[0].evidence.source;
  requireCondition(ordered.every(s => s.evidence.source.commit === source.commit &&
    s.evidence.source.tree === source.tree), 'All videos must use the same source revision');
  requireCondition(!fs.existsSync(destination), 'Refusing to overwrite existing review directory');
  const parent = path.dirname(path.resolve(destination));
  fs.mkdirSync(parent, { recursive: true });
  const staged = fs.mkdtempSync(path.join(parent, '.marble-review-'));
  const entries = [];
  try {
    for (const folder of ALL_ARCHIVE_DIRS) {
      fs.mkdirSync(path.join(staged, folder), { recursive: true });
    }
    const json = (file, value) => fs.writeFileSync(path.join(staged, file), JSON.stringify(value, null, 2) + '\n');
    ordered.forEach(({ evidence: e, videoPath, hash, coverSource }, i) => {
      const name = String(i + 1).padStart(2, '0') + '_' + e.mode + (e.conceptSpec.rules?.courseLayout ? '_'+e.conceptSpec.rules.courseLayout : '');
      const video = 'videos/' + name + '.mp4';
      const p = e.renderer.production;
      fs.copyFileSync(videoPath, path.join(staged, video));
      requireCondition(sha256(path.join(staged,video))===hash,'Video changed while packaging');
      let cover=null;
      if(coverSource){
        const file='individual_contact_sheets/'+name+'_cover.jpg';
        fs.copyFileSync(coverSource,path.join(staged,file),fs.constants.COPYFILE_EXCL);
        requireCondition(sha256(path.join(staged,file))===e.cover.sha256,'Cover changed while packaging');
        cover={...e.cover,file};
      }
      json('evidence/' + name + '.json', e);
      json('configs/' + name + '.json', e.normalizedConfig);
      json('timelines/' + name + '.json', e.timeline);
      json('quality_reports/' + name + '.json', e.qualityReport);
      json('media_validation/' + name + '.json', { ...e.validation, filePath: video });
      json('simulation_results/' + name + '.json', { result: e.result, eventHash: e.eventHash });
      if (Array.isArray(e.competitionTrace) && e.competitionTrace.length) json('competition_traces/' + name + '.json', {traceHash:e.traceHash, samples:e.competitionTrace});
      json('event_logs/' + name + '.json', {
        mode: e.mode,
        seed: e.seed,
        eventHash: e.eventHash,
        eventCount: e.events.length,
        events: e.events
      });
      json('material_diagnostics/' + name + '.json', e.materialDiagnostics || {
        materialDraws: p.materialDraws,
        fallbackDraws: p.fallbackDraws,
        cachedSprites: e.renderer.cachedSprites,
        materialTypes: p.materialTypes
      });
      json('camera_diagnostics/' + name + '.json', e.cameraDiagnostics || {
        cameraFrames: p.cameraFrames,
        minScale: p.minScale,
        maxScale: p.maxScale,
        maxPan: p.maxPan,
        lastDirective: e.renderer.camera || null
      });
      entries.push({
        mode: e.mode,
        experience: e.experience || 'arena',
        presentation: e.presentation || null,
        musicPolicy: e.musicPolicy || null,
        seed: e.seed,
        video,
        sha256: hash,
        fps: e.fps,
        resolution: '1080x1920',
        durationSeconds: e.validation.durationSeconds,
        frameCount: e.frameCount,
        winner: e.result.winner,
        winnerId: e.result.winnerId,
        winningScore: e.result.winningScore,
        losingScore: e.result.losingScore,
        qualityPassed: true,
        mediaPassed: true,
        loudnessLufs: e.validation.loudnessLufs,
        truePeakDbtp: e.validation.truePeakDbtp,
        blackIntervals: e.validation.blackFrameScan?.intervals?.length ?? null,
        lowMotionScan: e.validation.lowMotionScan || null,
        performance: e.performance || null,
        ...(cover?{cover}:{}),
        evidence: 'evidence/' + name + '.json'
      });
    });

    const contactSheets = options.releaseReview ? entries.map(e => generateContactSheet(staged, e)) : [];
    const supplementalCounts = {};
    for (const dir of SUPPLEMENTAL_DIRS) {
      if (options.releaseReview && dir === 'individual_contact_sheets') {
        supplementalCounts[dir] = contactSheets.length;
        continue; // Strict review regenerates sheets from the verified videos.
      }
      let count = 0;
      if (options.artifactsDir) {
        const candidateDir = path.join(options.artifactsDir, dir);
        if (fs.existsSync(candidateDir) && fs.statSync(candidateDir).isDirectory()) {
          count += copySupplementalInto(staged, dir, candidateDir);
        }
      }
      const optMap = {
        individual_contact_sheets: options.contactSheets,
        before_after: options.beforeAfter,
        seed_qualification: options.seedQualification,
        benchmarks: options.benchmarks,
        test_results: options.testResults,
        code_review: options.codeReview
      };
      if (optMap[dir]) {
        count += copySupplementalInto(staged, dir, optMap[dir]);
      }
      supplementalCounts[dir] = count;
    }

    if (options.audioAuditPath) {
      copyValidatedFile(options.audioAuditPath, path.join(staged, 'code_review', 'AUDIO_AUDIT.md'));
      supplementalCounts.code_review = fs.readdirSync(path.join(staged, 'code_review')).length;
    }

    if (options.experienceReview) {
      requireCondition(ordered.every(({evidence:e})=>Number.isFinite(e.performance?.totalMs) && e.performance.totalMs>0 && Number.isFinite(e.performance?.renderMs) && e.performance.renderMs>0), 'Missing measured render performance');
      json('benchmarks/render_measurements.json',entries.map(e=>({mode:e.mode,experience:e.experience,seed:e.seed,...e.performance})));
      supplementalCounts.benchmarks=fs.readdirSync(path.join(staged,'benchmarks')).length;
    }
    const hasAudioAudit = fs.existsSync(path.join(staged, 'code_review', 'AUDIO_AUDIT.md'));
    const completeV3 = supplementalCounts.individual_contact_sheets > 0 &&
      supplementalCounts.seed_qualification > 0 &&
      supplementalCounts.benchmarks > 0 &&
      supplementalCounts.test_results > 0 &&
      hasAudioAudit;

    if (options.requireCompleteV3) {
      requireCondition(supplementalCounts.individual_contact_sheets >= (options.experienceReview ? slots.length : 1), 'Missing individual_contact_sheets artifacts');
      if(options.experienceReview) for(const entry of entries){
        const stem=path.basename(entry.video,'.mp4');
        requireCondition(fs.readdirSync(path.join(staged,'individual_contact_sheets')).some(n=>path.parse(n).name===stem && /\.(jpg|jpeg|png)$/i.test(n)), 'Missing contact sheet for '+stem);
      }
      requireCondition(supplementalCounts.seed_qualification > 0, 'Missing seed_qualification artifacts');
      requireCondition(supplementalCounts.benchmarks > 0, 'Missing benchmarks artifacts');
      requireCondition(supplementalCounts.test_results > 0, 'Missing test_results artifacts');
      requireCondition(hasAudioAudit, 'Missing code_review/AUDIO_AUDIT.md');
    }

    if(options.matchedBenchmarkDir){
      require('./lib/matched-release').stageMatchedRelease(options.matchedBenchmarkDir,staged,entries,source);
      for(const dir of ['benchmarks','before_after'])supplementalCounts[dir]=fs.readdirSync(path.join(staged,dir)).length;
    }else if(options.releaseReview&&fs.existsSync(path.join(staged,'benchmarks','matched-release.json'))){
      throw Error('Supply original --matched-benchmark-dir to verify all source benchmark media');
    }
    const releaseEvidence = options.releaseReview
      ? validateReleaseEvidence(staged, entries, source)
      : { status: 'TECHNICAL_REVIEW_ONLY', manualReviewRequired: true };
    const fileInventory=[];
    for (const dir of ALL_ARCHIVE_DIRS) for(const name of fs.readdirSync(path.join(staged,dir)).sort()){
      const file=path.join(staged,dir,name);
      requireCondition(portableName(name) && fs.lstatSync(file).isFile(),'Unexpected or nonportable artifact');
      fileInventory.push({path:dir+'/'+name,bytes:fs.statSync(file).size,sha256:sha256(file)});
    }
    json('REVIEW_MANIFEST.json', {
      schemaVersion: 3,
      reviewType: options.releaseReview ? 'V6_RELEASE_REVIEW' : options.experienceReview ? 'V6_EXPERIENCE' : 'V3_TECHNICAL',
      releaseEvidence,
      contactSheets,
      source,
      entries,
      fileInventory,
      directories: ALL_ARCHIVE_DIRS,
      supplementalArtifacts: { ...supplementalCounts, hasAudioAudit },
      visualReview: completeV3 ? 'PENDING_HUMAN_INSPECTION' : 'NOT_CERTIFIED',
      notes: options.releaseReview
        ? 'Release evidence checks passed. Independent audiovisual and semantic review still required; this is not production certification.'
        : options.experienceReview
          ? 'V6 technical & diagnostic archive only. Use --release-review for the stricter release evidence contract.'
          : completeV3 ? 'V3 technical & diagnostic archive. Human review remains required.'
            : 'Technical evidence only. Supplemental artifacts are incomplete.'
    });
    fs.writeFileSync(
      path.join(staged, 'README.md'),
      '# Marble Lab Review Archive\n\nVerified render evidence, event logs, material/camera diagnostics, and review artifacts. Human playback review is still required.\n'
    );
    fs.renameSync(staged, destination);
  } catch (error) {
    fs.rmSync(staged, { recursive: true, force: true });
    throw error;
  }
  return entries;
}

if (require.main === module) {
  try {
    const { destination, inputs, options } = parseCliArgs(process.argv.slice(2));
    if (!destination) throw new Error('Usage: package-marble-lab-review.js DEST EVIDENCE... [--artifacts-dir DIR] [--strict-v3 | --experience-review | --release-review]');
    console.log('Packaged ' + packageReview(destination, inputs, options).length + ' verified samples');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
module.exports = { validateEvidence, readSample, packageReview, reviewSlots, ALL_ARCHIVE_DIRS, contactSheetFrames };
