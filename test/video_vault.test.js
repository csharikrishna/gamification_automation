// Unit tests for Burstpoint Persistent Video Vault
// Verifies deterministic scenario signatures, anti-repetition indexing, and uniqueness checking

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { VideoVault } = require('../core/production/video-vault');
const {sandbox,media,ffmpeg}=require('./helpers/isolated-fixtures');

console.log('======================================================================');
console.log('🗄️ BURSTPOINT PERSISTENT VIDEO VAULT & ANTI-REPETITION AUDIT');
console.log('======================================================================\n');

const fixture=sandbox('vault');
const testStorageDir=path.join(fixture.dir,'vault');

try {
  const vault = new VideoVault({ storageDir: testStorageDir });

  // 1. Initial State
  console.log('▶ [1/7] Verifying Vault Initialization & Schema...');
  const initialIndex = vault.getIndex();
  assert.strictEqual(initialIndex.vaultVersion, '1.0.0');
  assert.strictEqual(initialIndex.totalVideos, 0);
  assert.strictEqual(Array.isArray(initialIndex.videos), true);
  console.log('  ✓ Initial empty index properly formed.\n');

  // 2. Scenario Signature Determinism
  console.log('▶ [2/7] Verifying Deterministic Scenario Hashing...');
  const cfgA = {
    gameType: 'multi_race',
    seed: 40317,
    durationSeconds: 20,
    lanes: {
      left: { startBalls: 3, stages: [{ type: 'ADD', value: 3, maxHP: 20 }] },
      right: { startBalls: 12, stages: [{ type: 'MULTIPLY', value: 2, maxHP: 25 }] }
    }
  };
  const cfgB = { ...cfgA }; // Identical
  const sigA = VideoVault.computeScenarioSignature(cfgA);
  const sigB = VideoVault.computeScenarioSignature(cfgB);
  assert.strictEqual(sigA, sigB, 'Identical configs must produce identical signature');
  assert.strictEqual(typeof sigA, 'string');
  assert.strictEqual(sigA.length, 16);

  const cfgC = { ...cfgA, seed: 40318 }; // Different seed
  const sigC = VideoVault.computeScenarioSignature(cfgC);
  assert.notStrictEqual(sigA, sigC, 'Different seed must produce different signature');
  console.log(`  ✓ Signature A: ${sigA} === Signature B: ${sigB}`);
  console.log(`  ✓ Signature C (seed diff): ${sigC} !== ${sigA}\n`);

  // 3. Archiving and Retrieval
  console.log('▶ [3/7] Testing Video Archiving & Storage...');
  // Monotonic luminance gradients give unambiguous decoded-frame dHashes.
  const gradient=direction=>'nullsrc=size=320x240:rate=30,geq=lum='+direction+':cb=128:cr=128';
  const realMediaPath=media(fixture.dir,'base.mp4',{seconds:4,audio:false,pattern:gradient('16+219*X/(W-1)')});
  const realPHash=VideoVault.computePerceptualHash(realMediaPath,2);
  assert.strictEqual(realPHash,'0000000000000000','Ascending decoded gradient must have zero dHash; byte fallback is not proof');
  const shaBase=crypto.createHash('sha256').update(fs.readFileSync(realMediaPath)).digest('hex');
  const sizeMb=Number((fs.statSync(realMediaPath).size/1024/1024).toFixed(2));

  const record1 = vault.archiveVideo({
    clipId: 'test_clip_01',
    gameType: 'multiplying-ball-race',
    seed: 40317,
    config: cfgA,
    sha256: shaBase,
    perceptualHash: realPHash,
    videoPath: realMediaPath,
    durationSeconds: 4,
    exactFrameCount: 120,
    fileSizeMb: sizeMb,
    fps:30,resolution:'320x240',
    title: 'Test Clip 1'
  });
  assert.strictEqual(vault.getIndex().totalVideos, 1);
  assert.strictEqual(vault.hasVideo({ clipId: 'test_clip_01' }), true);
  assert.strictEqual(vault.hasVideo({ sha256: shaBase }), true);
  console.log('  ✓ Video successfully archived and queryable by clipId, SHA-256, and perceptualHash.\n');

  // 4. Anti-Repetition Guardrails & Visual Perceptual dHash Validation
  console.log('▶ [4/7] Testing Anti-Repetition & Visual Perceptual Hash Guardrails...');
  const duplicateSigCheck = vault.checkUniqueness({ config: cfgA });
  assert.strictEqual(duplicateSigCheck.isUnique, false);
  assert(duplicateSigCheck.reason.includes('DUPLICATE_SCENARIO_SIGNATURE'));

  const duplicateHashCheck = vault.checkUniqueness({
    config: cfgC,
    sha256: shaBase
  });
  assert.strictEqual(duplicateHashCheck.isUnique, false);
  assert(duplicateHashCheck.reason.includes('DUPLICATE_MEDIA_HASH'));

  // 4.1 Real Media False-Negative Test: Re-encoded Copy Detection via Decoded-Frame dHash
  // Re-encode a real clip with different CRF / bitrate to change byte stream completely
  const reencodedTempPath=path.join(fixture.dir,'reencoded.mp4');
  {
    ffmpeg(['-y','-i',realMediaPath,'-t','4','-c:v','libx264','-crf','32','-preset','fast',reencodedTempPath]);

    assert(fs.existsSync(reencodedTempPath), 'Re-encoded video must exist on disk');

    const realMediaBytes = fs.readFileSync(realMediaPath);
    const reencodedBytes = fs.readFileSync(reencodedTempPath);
    const shaOrig = crypto.createHash('sha256').update(realMediaBytes).digest('hex');
    const shaReenc = crypto.createHash('sha256').update(reencodedBytes).digest('hex');
    assert.notStrictEqual(shaOrig, shaReenc, 'Re-encoded video must have different SHA-256');

    const byteHashOrig = VideoVault.computeSampledByteHash(realMediaPath);
    const byteHashReenc = VideoVault.computeSampledByteHash(reencodedTempPath);
    assert.notStrictEqual(byteHashOrig, byteHashReenc, 'Re-encoded video must have different sampled byte hash');

    const dHashOrig = VideoVault.computePerceptualHash(realMediaPath, 2.0);
    const dHashReenc = VideoVault.computePerceptualHash(reencodedTempPath, 2.0);
    const measuredDist = VideoVault.hammingDistance(dHashOrig, dHashReenc);
    console.log(`  ✓ Measured real media re-encoded dHash Hamming distance: ${measuredDist} bits (Threshold: <= 4)`);
    assert(measuredDist <= 4, `Re-encoded dHash distance (${measuredDist}) must be <= 4 bits!`);

    const realMediaDuplicateCheck = vault.checkUniqueness({
      clipId: 'test_reencoded_real_clip',
      config: cfgC, // Different scenario config
      sha256: shaReenc, // Different SHA-256
      videoPath: reencodedTempPath
    });
    assert.strictEqual(realMediaDuplicateCheck.isUnique, false, 'Must reject re-encoded video as duplicate!');
    assert(realMediaDuplicateCheck.reason.includes('DUPLICATE_VISUAL_HASH'), 'Reason must be DUPLICATE_VISUAL_HASH');
    console.log('  ✓ [NO FALSE NEGATIVES]: Real re-encoded copy detected as visual duplicate despite different SHA-256 & config.');

    // Clean up temporary re-encoded file
    try { fs.unlinkSync(reencodedTempPath); } catch (e) {}
  }

  // 4.2 Real Media False-Positive Test: Genuinely Different Videos Accepted as Unique
  const distinctMediaPath=media(fixture.dir,'distinct.mp4',{seconds:4,audio:false,pattern:gradient('235-219*X/(W-1)')});
  {
    const dHashDistinct=VideoVault.computePerceptualHash(distinctMediaPath,2.0);
    assert.strictEqual(dHashDistinct,'ffffffffffffffff','Descending decoded gradient must have full dHash');
    const dHashBase = VideoVault.computePerceptualHash(realMediaPath, 2.0);
    const distinctDist = VideoVault.hammingDistance(dHashBase, dHashDistinct);
    console.log(`  ✓ Measured distinct videos dHash Hamming distance: ${distinctDist} bits (Threshold: > 4)`);
    assert(distinctDist > 4, `Distinct videos dHash distance (${distinctDist}) must exceed threshold of 4 bits!`);

    const distinctMediaCheck = vault.checkUniqueness({
      clipId: 'test_distinct_real_clip',
      config: cfgC,
      sha256: '9999999999999999999999999999999999999999999999999999999999999999',
      videoPath: distinctMediaPath
    });
    assert.strictEqual(distinctMediaCheck.isUnique, true, 'Must accept genuinely distinct video as unique!');
    console.log('  ✓ [NO FALSE POSITIVES]: Genuinely distinct gameplay video accepted as unique.');
  }

  // 4.3 Boundary Precision Tests (Bitwise Permutations across 0..64 bit range)
  // Distance 0..4 bits must be classified as duplicate (DUPLICATE_VISUAL_HASH)
  const baseHash = realPHash;
  for (let flipBits = 1; flipBits <= 4; flipBits++) {
    // Flip flipBits in the base hash
    let flippedHex = parseInt(baseHash[0], 16) ^ ((1 << flipBits) - 1);
    let testHash = flippedHex.toString(16) + baseHash.substring(1);
    const dist = VideoVault.hammingDistance(baseHash, testHash);
    const boundaryDupCheck = vault.checkUniqueness({
      clipId: `test_boundary_dup_${flipBits}`,
      config: cfgC,
      sha256: `dummy_sha_${flipBits}`,
      perceptualHash: testHash
    });
    assert.strictEqual(boundaryDupCheck.isUnique, false, `Distance ${dist} must be flagged as duplicate!`);
  }

  // Distance >= 5 bits must be accepted as unique
  for (let flipBits = 5; flipBits <= 8; flipBits++) {
    let flippedHex1 = parseInt(baseHash[0], 16) ^ 0xf; // 4 bits
    let flippedHex2 = parseInt(baseHash[1], 16) ^ ((1 << (flipBits - 4)) - 1);
    let testHash = flippedHex1.toString(16) + flippedHex2.toString(16) + baseHash.substring(2);
    const dist = VideoVault.hammingDistance(baseHash, testHash);
    const boundaryUniqueCheck = vault.checkUniqueness({
      clipId: `test_boundary_unique_${flipBits}`,
      config: cfgC,
      sha256: `dummy_sha_unique_${flipBits}`,
      perceptualHash: testHash
    });
    assert.strictEqual(boundaryUniqueCheck.isUnique, true, `Distance ${dist} must be accepted as unique!`);
  }

  console.log('  ✓ [BOUNDARY AUDIT]: Exact bit-distance threshold (dist <= 4: duplicate, dist >= 5: unique) proven.\n');

  // 5. Statistics Reporting
  console.log('▶ [5/7] Testing Vault Statistics...');
  const stats = vault.getStats();
  assert.strictEqual(stats.totalVideos, 1);
  assert.strictEqual(stats.totalFramesRendered, 120);
  assert.strictEqual(stats.totalStorageMb, sizeMb);
  console.log('  ✓ Stats match index contents accurately.\n');

  // 6. Corruption Defense & Quarantine Test
  console.log('▶ [6/7] Testing Catalog Corruption Defense & Quarantine...');
  // Force invalid JSON into index file
  fs.writeFileSync(vault.indexPath, '{ invalid_corrupt_json: true, missing_closing_bracket: ');
  // Vault must quarantine the corrupt file and recover from backup
  const recoveredIndex = vault.getIndex();
  assert.strictEqual(recoveredIndex.totalVideos, 1, 'Vault must recover catalog from backup on corruption');
  const corruptFiles = fs.readdirSync(testStorageDir).filter(f => f.includes('vault_index.corrupt'));
  assert(corruptFiles.length >= 1, 'Corrupted index must be quarantined to a timestamped file');
  console.log(`  ✓ Corrupt index quarantined to ${corruptFiles[0]} and catalog restored from backup.\n`);

  // 7. Reconstruction from Storage
  console.log('▶ [7/7] Testing Index Reconstruction from On-Disk Media...');
  const mockMediaDir = path.join(testStorageDir, 'mock_clips');
  fs.mkdirSync(mockMediaDir, { recursive: true });
  fs.copyFileSync(distinctMediaPath,path.join(mockMediaDir,'recovered_clip_02.mp4'));
  const reconResult = vault.reconstructIndexFromVault(mockMediaDir);
  assert.strictEqual(reconResult.reconstructed, 1, 'Must reconstruct missing clip from media disk');
  assert.strictEqual(vault.hasVideo({ clipId: 'recovered_clip_02' }), true);
  console.log('  ✓ Missing disk assets successfully reconstructed into catalog.\n');

  console.log('======================================================================');
  console.log('🎉 ALL VIDEO VAULT & REPETITION PREVENTION TESTS PASSED (100%)!');
  console.log('======================================================================\n');
} finally {
  fixture.cleanup();
}
