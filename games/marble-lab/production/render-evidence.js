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

function buildRenderEvidence({ identity, conceptSpec, adapterConfig, normalizedConfig, events, result, timeline,
    qualityReport, validation, browserProof, fps, frameCount, theme }) {
  const eventHash = hashJSON(events);
  if (!result?.isFinished || !validation?.valid || eventHash !== browserProof?.eventHash ||
      hashJSON(result) !== hashJSON(browserProof.result) || frameCount !== validation.exactFrameCount) {
    throw new Error('Cannot certify render with missing or inconsistent evidence');
  }
  if (!identity?.commit || !identity?.tree || !Array.isArray(events) || !events.length) {
    throw new Error('Missing source or simulation evidence');
  }
  return { schemaVersion: 3, source: identity, mode: conceptSpec.mode, seed: conceptSpec.seed,
    conceptSpec, adapterConfig, normalizedConfig, theme, fps, dt: 1 / fps, frameCount, result, events, eventHash,
    browserEventHash: browserProof.eventHash, timeline, qualityReport,
    renderer: browserProof.renderer,
    validation: { ...validation, filePath: path.basename(validation.filePath) } };
}

module.exports = { hashJSON, sourceIdentity, buildRenderEvidence };
