// Post kit, batch index and Drive batch folders (no network: Drive is mocked)
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bp_batch_'));
process.env.DATA_DIR = tmp;

const { buildPostKit, postKitText, stripTags } = require('../core/publishing/post-kit');
const { BatchIndex, suggestedSlot } = require('../core/publishing/batch-index');
const { GoogleDriveUploader } = require('../core/publishing/google-drive');

let n = 0;
const ok = (name) => console.log(`  ✓ ${++n}. ${name}`);

const plan = {
  concept: {
    title: 'KOHLI OR DHONI?',
    meta: {
      youtubeTitle: 'Kohli vs Dhoni Marble Race! #shorts #cricket',
      description: 'Who takes it? #cricket #ipl\nPick a side!',
      hashtags: ['#shorts', '#cricket', '#ipl', '#kohli', '#dhoni', 'csk'],
      pinnedComment: 'Team Kohli or Team Dhoni?'
    }
  },
  record: {
    game: 'multi_race', left: { name: 'KOHLI' }, right: { name: 'DHONI' }, realPeople: true, watchScore: 88,
    series: { left: 1, right: 0, meeting: 2 }, winner: { name: 'DHONI', side: 'right' }
  },
  config: { durationSeconds: 31 }
};
const policy = { disclaimerRealPeople: 'Fan-made simulation.', disclaimerAlways: 'Results are random.' };
const branding = { channelHandle: '@testchannel', hashtags: { always: ['#marblerace'], youtube: ['#satisfying'], instagram: ['#reels'] }, keywords: ['marble race'] };

console.log('Batch publishing');

const kit = buildPostKit({ id: 'race_x_00001', plan, policy, branding });
assert.strictEqual((kit.youtube.title.match(/#shorts/g) || []).length, 1, 'exactly one #shorts in the YouTube title');
assert(kit.youtube.title.length <= 100);
assert(!/#cricket\b.*#cricket\b/s.test(kit.youtube.description), 'no duplicated hashtags');
assert(kit.youtube.description.includes('Rematch #2'), 'series line');
assert(kit.youtube.description.includes('Fan-made simulation.'), 'real-people disclaimer');
assert(kit.youtube.description.includes('@testchannel'), 'follow line uses the handle');
assert(kit.youtube.tags.join(',').length <= 450, 'YouTube tags within limit');
ok('YouTube title, description, tags');

assert(!kit.instagram.caption.includes('#shorts'), 'no #shorts on Instagram');
assert(kit.instagram.hashtags.length <= 5, 'Instagram 5 hashtags max');
assert.strictEqual(kit.instagram.caption.split('#cricket').length - 1, 1, 'each Instagram hashtag once');
assert(kit.instagram.hashtags.includes('#marblerace') && kit.instagram.hashtags.includes('#reels'), 'branding hashtags');
ok('Instagram caption: 3–5 tags, no #shorts, no duplicates');

for (const text of [kit.youtube.title, kit.youtube.description, kit.instagram.caption]) assert(!/DHONI wins/i.test(text), 'post text never reveals the winner');
assert.strictEqual(kit.result.winner, 'DHONI');
assert(postKitText(kit).includes('=== INSTAGRAM REELS ==='));
assert.strictEqual(stripTags('Hello #a #bc world'), 'Hello world');
const q = (pinnedComment) => buildPostKit({ id: 'q', plan: Object.assign({}, plan, { concept: { title: 'T', meta: Object.assign({}, plan.concept.meta, { pinnedComment }) } }), policy, branding }).question;
assert.strictEqual(q('Who is the GOAT? 👇 👇'), 'Who is the GOAT?', 'trailing pointers removed');
assert.strictEqual(q('Cats or Dogs'), 'Cats or Dogs', 'words ending in s untouched');
ok('spoiler-free text, result kept separately, text version');

assert.strictEqual(suggestedSlot('2026-12', 0, {}), '2026-12-01T12:30:00+05:30');
assert.strictEqual(suggestedSlot('2026-12', 1, {}), '2026-12-01T19:30:00+05:30');
assert.strictEqual(suggestedSlot('2026-12', 59, {}), '2026-12-30T19:30:00+05:30');
assert.strictEqual(suggestedSlot('2026-12', 2, { BATCH_POST_TIMES: '09:00', BATCH_TZ: '+00:00' }), '2026-12-03T09:00:00+00:00');
ok('suggested slots: 60 videos at 2/day fill December');

const b = new BatchIndex('2026-12', { dataDir: tmp });
b.add({ id: 'race_x_00001', files: { video: 'race_x_00001.mp4' }, drive: { videoId: 'v1', metadataId: 'm1', coverId: 'c1' }, kit });
b.add({ id: 'race_x_00002', files: { video: 'race_x_00002.mp4' }, drive: null, kit });
const again = new BatchIndex('2026-12', { dataDir: tmp });
assert.strictEqual(again.count, 2, 'batch resumes from disk');
const { csv, json } = again.exportTo(path.join(tmp, 'out'));
const csvText = fs.readFileSync(csv, 'utf8');
assert(csvText.startsWith('﻿order,id,suggested_post_at'), 'CSV header with BOM');
assert.strictEqual(csvText.trim().split('\r\n').length >= 3, true);
assert(csvText.includes('"'), 'multi-line fields are quoted');
assert.strictEqual(JSON.parse(fs.readFileSync(json, 'utf8')).entries[1].order, 2);
assert.throws(() => new BatchIndex('../evil', { dataDir: tmp }), /batch name/);
ok('batch index: resumes, CSV + JSON export, safe names');

(async () => {
  const calls = [];
  const transport = async (req) => {
    calls.push(req);
    if (req.url.includes('oauth2')) return { status: 200, json: { access_token: 't', expires_in: 3600 } };
    if (req.method === 'GET') return { status: 200, json: { files: req.url.includes('in%20parents') ? [] : [{ id: 'root1' }] } };
    if (req.method === 'POST' && req.url.includes('/drive/v3/files?fields=id')) return { status: 200, json: { id: 'sub1' } };
    if (req.method === 'POST') return { status: 200, headers: { location: 'https://upload/session' } };
    if (req.method === 'PUT') return { status: 200, json: { id: 'file1' } };
    if (req.method === 'PATCH') return { status: 200, json: { id: 'csv1' } };
    return { status: 500, text: 'unexpected' };
  };
  const d = new GoogleDriveUploader({ clientId: 'a', clientSecret: 'b', refreshToken: 'c', transport, backoffMs: 0 });
  const sub = await d.ensureSubfolder('2026-12');
  assert.strictEqual(sub, 'sub1');
  assert.strictEqual(await d.ensureSubfolder('2026-12'), 'sub1', 'cached');
  const created = calls.find(c => c.method === 'POST' && c.url.includes('fields=id') && c.body && c.body.includes('2026-12'));
  assert(created && JSON.parse(created.body).parents[0] === 'root1', 'subfolder created inside the main folder');
  await d.uploadFile(csv, { name: 'i.csv', mimeType: 'text/csv', folderId: sub });
  const init = calls.filter(c => c.url.includes('uploadType=resumable')).pop();
  assert.strictEqual(JSON.parse(init.body).parents[0], 'sub1', 'upload goes to the batch folder');
  assert.strictEqual((await d.updateFile('csv1', csv, { mimeType: 'text/csv' })).id, 'csv1');
  ok('Drive: batch subfolder inside the main folder, uploads into it, index updated in place');

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`ALL ${n} BATCH PUBLISHING TESTS PASSED`);
})().catch((e) => { console.error(e); process.exit(1); });
