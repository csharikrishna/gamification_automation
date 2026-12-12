'use strict';
const { createHash } = require('crypto');
const { execFileSync } = require('child_process');
const path = require('path');

function hashJSON(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function sourceIdentity(root) {
  const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  return { commit: git(['rev-parse', 'HEAD']), tree: git(['rev-parse', 'HEAD^{tree}']),
    dirty: git(['status', '--porcelain', '--untracked-files=normal']).length > 0 };
}

function isHexHash(value, length) {
  return typeof value === 'string' && new RegExp(`^[a-f0-9]{${length}}$`, 'i').test(value);
}

function buildRenderEvidence({ identity, conceptSpec, adapterConfig, normalizedConfig, events, result, timeline,
    qualityReport, validation, browserProof, fps, frameCount, theme, competitionTrace = [], presentation, musicPolicy, audioDirection, frameTransport, performance, cover }) {
  if (!identity || !isHexHash(identity.commit, 40) || !isHexHash(identity.tree, 40) || typeof identity.dirty !== 'boolean') {
    throw new Error('Missing or invalid git source identity');
  }
  if (!conceptSpec?.mode || !Number.isInteger(conceptSpec?.seed)) {
    throw new Error('Missing or invalid conceptSpec');
  }
  if (adapterConfig?.seed !== conceptSpec.seed || normalizedConfig?.seed !== conceptSpec.seed) {
    throw new Error('Inconsistent seed across conceptSpec, adapterConfig, and normalizedConfig');
  }
  if (!Array.isArray(events) || events.length < 2) {
    throw new Error('Missing or incomplete simulation events');
  }
  if (!result?.isFinished || (!result.isDraw && !result.winnerId) ||
      !Number.isFinite(result.winningScore) || !Number.isFinite(result.losingScore) ||
      result.winningScore < result.losingScore) {
    throw new Error('Missing or invalid authoritative simulation result');
  }
  const finishEvent = events.findLast(ev => ev && ev.type === 'finish');
  if (!finishEvent || finishEvent.data?.winnerId !== result.winnerId ||
      finishEvent.data?.winningScore !== result.winningScore ||
      finishEvent.data?.losingScore !== result.losingScore) {
    throw new Error('Finish event disagrees with simulation result');
  }
  if (!Array.isArray(timeline?.segments) || !timeline.segments.length) {
    throw new Error('Missing or empty editorial timeline');
  }
  if (!qualityReport || typeof qualityReport.passed !== 'boolean' || !Array.isArray(qualityReport.issues)) {
    throw new Error('Missing or invalid qualityReport');
  }
  if (!Number.isInteger(fps) || fps <= 0 || !Number.isInteger(frameCount) || frameCount <= 0) {
    throw new Error('Invalid fps or frameCount');
  }
  if (!validation?.valid || frameCount !== validation.exactFrameCount ||
      typeof validation.filePath !== 'string' || !validation.filePath) {
    throw new Error('Cannot certify render with missing or inconsistent media validation');
  }

  if(cover && (!Number.isInteger(cover.frameIndex)||cover.frameIndex<0||cover.frameIndex>=frameCount||
      cover.videoTime!==cover.frameIndex/fps||!Number.isFinite(timeline.finishVideoTime)||
      cover.videoTime>=timeline.finishVideoTime||!isHexHash(cover.sha256,64)||
      typeof cover.file!=='string'||path.basename(cover.file)!==cover.file)) {
    throw new Error('Invalid spoiler-free cover evidence');
  }

  const eventHash = hashJSON(events);
  if (eventHash !== browserProof?.eventHash || hashJSON(result) !== hashJSON(browserProof?.result)) {
    throw new Error('Cannot certify render: browser replay mismatch');
  }

  const renderer = browserProof?.renderer;
  const prod = renderer?.production;
  if (!prod || prod.frames !== frameCount || !(prod.materialDraws > 0) || prod.fallbackDraws !== 0 ||
      !(renderer.cachedSprites > 0) || !(prod.cameraFrames > 0) ||
      !prod.materialTypes || !Object.keys(prod.materialTypes).length ||
      !Number.isFinite(prod.minScale) || !Number.isFinite(prod.maxScale)) {
    throw new Error('Missing material or camera production diagnostics');
  }

  if (conceptSpec.rules?.arenaRevision === 4) {
    if (!Array.isArray(competitionTrace) || competitionTrace.length < 2 || hashJSON(competitionTrace) !== browserProof.traceHash || !qualityReport.metrics?.competition?.valid) {
      throw new Error('V4 competition telemetry missing or mismatched');
    }
    if (conceptSpec.mode !== 'giant_vs_swarm' && (!(prod.machineDraws > 0) || !(prod.machineReactionDraws > 0))) {
      throw new Error('V4 requires actual machine and reaction rendering proof');
    }
    if (conceptSpec.mode === 'giant_vs_swarm' && events.some(e => e.type === 'barrier_break') && !(prod.fragmentDraws > 0)) {
      throw new Error('V4 fortress break rendering proof missing');
    }
    if (!Number.isFinite(timeline.finishVideoTime) ||
        (timeline.captionOverlays || []).some(o => o.kind === 'payoff_loop' && o.startTime < timeline.finishVideoTime - 1e-6)) {
      throw new Error('Premature result caption');
    }
  }
  if (presentation !== undefined) {
    if(!['classic','cinematic'].includes(presentation)||!['off','subtle','full'].includes(musicPolicy)||
       validation.blackFrameScan?.verified!==true||validation.blackFrameScan.intervals.length!==0||
       !frameTransport?.finished||frameTransport.failed||frameTransport.acceptedCount!==frameCount)
      throw new Error('Missing V5 presentation or frame-integrity evidence');
    if(presentation==='cinematic'&&conceptSpec.rules?.arenaRevision===4&&prod.cinematicFrames!==frameCount)
      throw new Error('Cinematic HUD was not applied to every frame');
    if(conceptSpec.rules?.courseLayout&&(!prod.courseFrames||Object.keys(prod.courseStages||{}).length<3||
       prod.maxCourseY-prod.minCourseY<1000))throw new Error('Incomplete scrolling course presentation');
  }
  const materialDiagnostics = browserProof.materialDiagnostics || {
    materialDraws: prod.materialDraws,
    fallbackDraws: prod.fallbackDraws,
    cachedSprites: renderer.cachedSprites,
    materialTypes: prod.materialTypes
  };
  const cameraDiagnostics = browserProof.cameraDiagnostics || {
    cameraFrames: prod.cameraFrames,
    minScale: prod.minScale,
    maxScale: prod.maxScale,
    maxPan: prod.maxPan,
    lastDirective: renderer.camera || null
  };

  return {
    schemaVersion: 3,
    source: identity,
    mode: conceptSpec.mode,
    seed: conceptSpec.seed,
    conceptSpec,
    adapterConfig,
    normalizedConfig,
    theme,
    ...(presentation !== undefined ? { presentation, musicPolicy, frameTransport, experience: conceptSpec.rules?.courseLayout || 'arena' } : {}),
    ...(performance ? {performance} : {}),
    ...(audioDirection ? {audioDirection} : {}),
    ...(cover ? {cover} : {}),
    fps,
    dt: 1 / fps,
    frameCount,
    result,
    events,
    eventHash,
    browserEventHash: browserProof.eventHash,
    competitionTrace,
    traceHash: hashJSON(competitionTrace),
    browserTraceHash: browserProof.traceHash || null,
    timeline,
    qualityReport,
    renderer,
    materialDiagnostics,
    cameraDiagnostics,
    validation: { ...validation, filePath: path.basename(validation.filePath) }
  };
}

module.exports = { hashJSON, sourceIdentity, buildRenderEvidence };
