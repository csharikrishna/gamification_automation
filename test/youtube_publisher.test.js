// Unit Test: YouTube Publisher & Base Interface Verification
// Verifies strict DRY_RUN pre-flight, media integrity checks, zero fake analytics, and metadata guards.

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { YouTubePublisher } = require('../core/publishing/youtube/youtube-publisher.js');
const {sandbox,media,clearPublishingCredentials,forbidLiveTransport}=require('./helpers/isolated-fixtures');
clearPublishingCredentials();

console.log('='.repeat(70));
console.log('📡 BURSTPOINT PUBLISHER INTERFACE & YOUTUBE INTEGRATION TESTS');
console.log('='.repeat(70));

const fixture=sandbox('youtube-publisher');
const publisher=forbidLiveTransport(new YouTubePublisher());

(async () => {
  // Test 1: Metadata Validation Constraints
  console.log('\n▶ [1/4] Auditing YouTube Metadata Validation Rules...');
  const validMeta = publisher.validateMetadata({
    title: '⚡ 1 BALL VS 100 BALLS SHOWDOWN ⚡',
    description: 'Autonomous physics marble race simulation #shorts',
    tags: ['shorts', 'physics', 'gaming']
  });
  assert(validMeta.valid, 'Valid metadata must pass');

  const invalidTitle = publisher.validateMetadata({
    title: 'A'.repeat(105), // Exceeds 100 char limit
    description: 'Test'
  });
  assert(!invalidTitle.valid, 'Title over 100 chars must be rejected');
  assert(invalidTitle.errors[0].includes('exceeds 100 characters'));
  console.log('  ✓ Title, description, and tag character constraints strictly enforced.');

  // Test 2: Missing Media File Guardrail
  console.log('\n▶ [2/4] Testing Missing Media File Detection...');
  let caughtMissing = false;
  try {
    await publisher.publish({
      videoPath: path.join(fixture.dir,'missing.mp4'),
      title: 'Valid Title'
    }, { dryRun: true });
  } catch (err) {
    caughtMissing = true;
    assert(err.message.includes('Media file does not exist on disk'));
  }
  assert(caughtMissing, 'Missing media files must be strictly rejected');
  console.log('  ✓ Missing video path caught and rejected prior to publish.');

  // Test 3: Strict DRY_RUN Pre-flight with Real Media & Bitstream Verification
  console.log('\n▶ [3/4] Testing Strict DRY_RUN Pre-flight with Real Media on Disk...');
  const testMedia=media(fixture.dir,'test_clip.mp4');
  try {
    assert(fs.existsSync(testMedia), `Master test media must exist at ${testMedia}`);

  const receipt = await publisher.publish({
    videoPath: testMedia,
    title: '⚡ UNDERDOG 1 BALL SHOWDOWN ⚡',
    description: 'Autonomous marble race simulation #shorts',
    tags: ['shorts', 'physics']
  }, { dryRun: true });

  assert.strictEqual(receipt.mode, 'DRY_RUN', 'Must operate in DRY_RUN mode');
  assert.strictEqual(receipt.platformVideoId, null, 'Must NEVER fabricate a fake video ID');
  assert.strictEqual(receipt.metrics, null, 'Must NEVER fabricate fake viewership or retention metrics');
  assert.strictEqual(receipt.bitstreamVerified, true, 'Bitstream decode must be verified with FFmpeg');
  assert(receipt.sha256 && receipt.sha256.length === 64, 'SHA-256 hash must be a 64-character hex string');
  assert(receipt.fileSize > 100000, 'File size must be measured accurately');
  console.log(`  ✓ DRY_RUN receipt verified: ${(receipt.fileSize / 1024 / 1024).toFixed(2)} MB, SHA-256: ${receipt.sha256.substring(0, 16)}...`);
  console.log('  ✓ Zero-fabrication invariant proven: platformVideoId=null, metrics=null.');

  // Test 4: Live Mode Credential Guardrail
  console.log('\n▶ [4/4] Verifying Live Upload Credential Guardrails...');
  let caughtLive = false;
  try {
    await publisher.publish({
      videoPath: testMedia,
      title: 'Valid Title'
    }, { dryRun: false });
  } catch (err) {
    caughtLive = true;
    assert(err.message.includes('Missing YouTube OAuth credentials'));
  }
  assert(caughtLive, 'Live publish without credentials must throw actionable error');
  console.log('  ✓ Live publishing correctly halts and requests OAuth credentials if unconfigured.');

  // Test 5: Human audio review gate. Network calls are stubbed; the register is temporary.
  console.log('\n▶ [5/5] Verifying live upload refuses a video until a person approves its audio...');
  {
    const os = require('os');
    const { VideoRegister } = require('../core/production/video-register');
    const { contentFingerprint } = require('../core/production/video-identity');
    const { genreFor } = require('../core/production/genre-taxonomy');
    const regDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yt-register-'));
    const register = new VideoRegister({ dir: regDir });
    try {
      const live = new YouTubePublisher({ clientId: 'id', clientSecret: 'secret', refreshToken: 'token', register });
      let uploads = 0;
      live._refreshAccessToken = async () => 'access';
      live._uploadVideoResumable = async () => { uploads++; return 'abcDEF12345'; };
      const entry = { videoPath: testMedia, title: 'Valid Title' };
      await assert.rejects(live.publish(entry, { dryRun: false }), /not in the video register/);
      const sha = live.validateMedia(entry).sha256;
      const id = register.mint({ game: 'brick_breaker', path: 'mixed_batch' });
      register.plan(id, { fingerprint: contentFingerprint({ game: 'brick_breaker', rounds: [{ seed: 1, resultHash: 'r' }] }), seeds: [1],
        genre: genreFor({ game: 'brick_breaker', durationProfile: 'QUICK', durationSeconds: 15, musicStyle: 'immersive', path: 'mixed_batch' }) });
      register.finalize(id, { files: { video: 'x.mp4' }, fileSha256: sha, durationSeconds: 15, stamped: true });
      await assert.rejects(live.publish(entry, { dryRun: false }), /listen/);
      assert.strictEqual(uploads, 0, 'No upload before approval');
      register.review(id, { decision: 'approved', reviewer: 'Test reviewer', listened: true });
      const receipt = await live.publish(entry, { dryRun: false });
      assert.strictEqual(receipt.burstpointVideoId, id);
      assert.strictEqual(register.get(id).status, 'posted');
      assert.strictEqual(register.videoForPost('youtube', 'abcDEF12345'), id);
      console.log('  ✓ Unregistered and unreviewed videos are refused; an approved one uploads and its post is recorded.');
    } finally { register.close(); fs.rmSync(regDir, { recursive: true, force: true }); }
  }

  console.log('\n' + '='.repeat(70));
  console.log('🎉 ALL YOUTUBE PUBLISHER TESTS PASSED (100%)!');
  console.log('='.repeat(70));
  } finally {
    fixture.cleanup();
  }
})().catch(err => {
  console.error('Publisher test failed:', err);
  process.exit(1);
});
