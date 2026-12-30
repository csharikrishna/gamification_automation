// Batch index: one row per video in a batch (e.g. the 60 videos for "2026-12"), with all post text
// and a suggested posting slot. Kept in DATA_DIR/batches/<batch>.json; exported as CSV and JSON next
// to the videos (and to the batch's Drive folder) after every video, so a posting automation can read
// a single file instead of opening each sidecar.
//
// Suggested slots: BATCH_POST_TIMES per day (default "12:30,19:30"), in BATCH_TZ (default "+05:30", IST),
// starting on the 1st of the batch month when the batch is named YYYY-MM, otherwise tomorrow.
// 60 videos at 2 a day = one month. Order = creation order, so rematches always follow the first race.

const fs = require('fs');
const path = require('path');

const COLUMNS = [
  ['order', e => e.order],
  ['id', e => e.id],
  ['suggested_post_at', e => e.suggestedPostAt],
  ['video_file', e => e.files.video],
  ['metadata_file', e => e.files.metadata],
  ['cover_file', e => e.files.cover],
  ['video_drive_id', e => (e.drive && e.drive.videoId) || ''],
  ['kit_drive_id', e => (e.drive && e.drive.metadataId) || ''],
  ['cover_drive_id', e => (e.drive && e.drive.coverId) || ''],
  ['youtube_title', e => e.kit.youtube.title],
  ['youtube_description', e => e.kit.youtube.description],
  ['youtube_tags', e => e.kit.youtube.tags.join(', ')],
  ['youtube_hashtags', e => (e.kit.youtube.hashtags||[]).join(' ')],
  ['pinned_comment', e => e.kit.youtube.pinnedComment],
  ['instagram_caption', e => e.kit.instagram.caption],
  ['instagram_first_comment', e => e.kit.instagram.firstComment],
  ['instagram_hashtags', e => (e.kit.instagram.hashtags||[]).join(' ')],
  ['on_screen_hook', e => e.kit.hook],
  ['caption_style', e => e.kit.publishing?.captionStyle],
  ['metadata_source', e => e.kit.metadataSource],
  ['trend_status', e => e.kit.publishing?.trendStatus||'not_verified'],
  ['trend_observed_at_utc', e => e.kit.publishing?.trendObservedAt],
  ['trend_region', e => e.kit.publishing?.trendRegion],
  ['trend_source', e => e.kit.publishing?.trendSource],
  ['trend_evidence_urls', e => (e.kit.publishing?.trendEvidence||[]).flatMap(t=>t.videoIds.map(id=>t.tag+': https://www.youtube.com/watch?v='+id)).join(' ; ')],
  ['teams', e => e.kit.teams?.left&&e.kit.teams?.right?`${e.kit.teams.left} vs ${e.kit.teams.right}`:''],
  ['watch_score', e => e.kit.watchScore],
  ['attention_score_method', e => e.kit.attention?.method||'legacy_heuristic'],
  ['first_payoff_s', e => e.kit.attention?.firstPayoffSeconds],
  ['longest_action_gap_s', e => e.kit.attention?.longestGapSeconds],
  ['lead_changes', e => e.kit.attention?.leadChanges],
  ['margin_ratio', e => e.kit.attention?.marginRatio],
  ['actual_metrics_status', e => e.kit.attention?.actualRetention?'measured':'not_measured'],
  ['actual_stayed_to_watch_pct', e => e.kit.attention?.actualRetention?.stayedToWatch],
  ['actual_avg_view_duration_s', e => e.kit.attention?.actualRetention?.avgViewDurationSec],
  ['actual_avg_percentage_viewed', e => e.kit.attention?.actualRetention?.avgPercentageViewed],
  ['actual_views', e => e.kit.attention?.actualRetention?.views],
  ['music_style', e => e.kit.audio?.style],
  ['music_policy', e => e.kit.audio?.musicPolicy],
  ['music_source', e => e.kit.audio?.source],
  ['integrated_lufs', e => e.kit.audio?.integratedLufs],
  ['true_peak_dbtp', e => e.kit.audio?.truePeakDbtp],
  ['real_people', e => (e.kit.realPeople ? 'yes' : 'no')],
  ['duration_s', e => e.kit.durationSeconds],
  ['winner_spoiler', e => e.kit.result.winner],
  ['duration_profile', e => e.kit.durationProfile],
  ['round_count', e => e.kit.roundCount],
  // Permanent identity and genre labels (empty for videos made before IDs existed).
  ['video_id', e => e.kit.videoId],
  ['genre_key', e => e.kit.genre?.key],
  ['genre_game', e => e.kit.genre?.game],
  ['genre_mode', e => e.kit.genre?.mode],
  ['genre_format', e => e.kit.genre?.format],
  ['genre_duration_band', e => e.kit.genre?.durationBand],
  ['genre_hook_style', e => e.kit.genre?.hookStyle],
  ['genre_finish_type', e => e.kit.genre?.finishType],
  ['content_fingerprint', e => e.kit.contentFingerprint],
  ['audio_review', e => e.kit.review?.audio || e.kit.audio?.listeningStatus]
];

const csvCell = (v) => {
  let s = v === undefined || v === null ? '' : String(v);
  // User/AI text must not execute as a spreadsheet formula on opening the index.
  if(typeof v==='string' && /^[\s]*[=+@-]/.test(s))s="'"+s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function slotTimes(env = process.env) {
  const times=String(env.BATCH_POST_TIMES || '12:30,19:30').split(',').map(t => t.trim());
  if(!times.every(t=>/^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(t)))throw new Error('Invalid BATCH_POST_TIMES');
  return times;
}

// ISO time with offset for slot i of the batch
function suggestedSlot(batch, i, env = process.env, now = new Date()) {
  const times = slotTimes(env);
  const tz=env.BATCH_TZ||'+05:30';
  if(!/^[+-](?:0\d|1[0-3]):[0-5]\d$|^[+-]14:00$/.test(tz))throw new Error('Invalid BATCH_TZ');
  let start;
  const m = /^(\d{4})-(\d{2})$/.exec(batch);
  if (m) start = { y: +m[1], mo: +m[2], d: 1 };
  else { const t = new Date(now.getTime() + 86400000); start = { y: t.getUTCFullYear(), mo: t.getUTCMonth() + 1, d: t.getUTCDate() }; }
  const day = new Date(Date.UTC(start.y, start.mo - 1, start.d + Math.floor(i / times.length)));
  const [hh, mm] = times[i % times.length].split(':');
  const p = (n) => String(n).padStart(2, '0');
  return `${day.getUTCFullYear()}-${p(day.getUTCMonth() + 1)}-${p(day.getUTCDate())}T${p(hh)}:${mm}:00${tz}`;
}

function validateBatchName(name){
  if(typeof name!=='string'||!/^[A-Za-z0-9._-]{1,40}$/.test(name)||name==='.'||name==='..'||name.endsWith('.')||/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(name)||
      (/^\d{4}-\d{2}$/.test(name)&&!(+name.slice(5)>=1&&+name.slice(5)<=12)))throw new Error('Invalid batch name');
  return name;
}
class BatchIndex {
  constructor(name, { dataDir }) {
    validateBatchName(name);
    this.name = name;
    this.file = path.join(dataDir, 'batches', `${name}.json`);
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    try { this.data = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch (e) { if(e.code!=='ENOENT')throw e; this.data = { batch: name, createdAt: new Date().toISOString(), drive: {}, entries: [] }; }
    if(this.data.batch!==name||!Array.isArray(this.data.entries)||!this.data.drive||new Set(this.data.entries.map(e=>e.id)).size!==this.data.entries.length)throw new Error('Invalid batch index; refusing to reset');
  }

  get count() { return this.data.entries.length; }

  add({ id, files, drive, kit }) {
    const existing=this.data.entries.find(e=>e.id===id);
    if(existing){if(JSON.stringify({files:existing.files,drive:existing.drive,kit:existing.kit})!==JSON.stringify({files,drive,kit}))throw new Error('Conflicting batch entry '+id);return existing.order;}
    const order = this.count + 1;
    this.data.entries.push({ order, id, createdAt: new Date().toISOString(), suggestedPostAt: suggestedSlot(this.name, order - 1), files, drive, kit });
    this.save();
    return order;
  }

  save() {
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }

  toCsv() { return entriesCsv(this.data.entries); }
  exportTo(dir,name=this.name) { return exportPublishingEntries(dir,name,this.data.entries); }
}
function entriesCsv(entries){
  const rows=[COLUMNS.map(([h])=>h).join(',')];
  for(const e of entries)rows.push(COLUMNS.map(([,f])=>csvCell(f(e))).join(','));
  return '\uFEFF'+rows.join('\r\n')+'\r\n';
}
function atomicWrite(file,data){
  const tmp=file+'.'+process.pid+'.tmp';
  try{fs.writeFileSync(tmp,data);fs.renameSync(tmp,file);}
  finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
}
function exportPublishingEntries(dir,name,entries){
  validateBatchName(name);fs.mkdirSync(dir,{recursive:true});
  const csv=path.join(dir,name+'_index.csv'),json=path.join(dir,name+'_index.json');
  atomicWrite(csv,entriesCsv(entries));
  atomicWrite(json,JSON.stringify({batch:name,videos:entries.length,updatedAt:new Date().toISOString(),
    entries:entries.map(e=>({order:e.order,id:e.id,suggestedPostAt:e.suggestedPostAt||null,files:e.files,drive:e.drive,
      youtube:e.kit.youtube,instagram:e.kit.instagram,teams:e.kit.teams,series:e.kit.series,watchScore:e.kit.watchScore,
      realPeople:e.kit.realPeople,durationSeconds:e.kit.durationSeconds,durationProfile:e.kit.durationProfile,roundCount:e.kit.roundCount,result:e.kit.result,hook:e.kit.hook,
      attention:e.kit.attention,publishing:e.kit.publishing,metadataSource:e.kit.metadataSource,audio:e.kit.audio,
      ...(e.kit.creativeIdentity?{creativeIdentity:e.kit.creativeIdentity}:{}),
      ...(e.kit.videoId?{videoId:e.kit.videoId,genre:e.kit.genre,contentFingerprint:e.kit.contentFingerprint,review:e.kit.review,batchRef:e.kit.batch}:{}),
      ...(e.kit.cover?{cover:e.kit.cover,coverFrameSeconds:e.kit.coverFrameSeconds}:{}),
      ...(e.kit.script?{script:e.kit.script}:{})}))},null,2));
  return {csv,json};
}

module.exports = { BatchIndex, suggestedSlot, slotTimes, validateBatchName, exportPublishingEntries, entriesCsv };
