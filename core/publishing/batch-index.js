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
  ['video_drive_id', e => (e.drive && e.drive.videoId) || ''],
  ['kit_drive_id', e => (e.drive && e.drive.metadataId) || ''],
  ['cover_drive_id', e => (e.drive && e.drive.coverId) || ''],
  ['youtube_title', e => e.kit.youtube.title],
  ['youtube_description', e => e.kit.youtube.description],
  ['youtube_tags', e => e.kit.youtube.tags.join(', ')],
  ['pinned_comment', e => e.kit.youtube.pinnedComment],
  ['instagram_caption', e => e.kit.instagram.caption],
  ['instagram_first_comment', e => e.kit.instagram.firstComment],
  ['teams', e => `${e.kit.teams.left} vs ${e.kit.teams.right}`],
  ['watch_score', e => e.kit.watchScore],
  ['real_people', e => (e.kit.realPeople ? 'yes' : 'no')],
  ['duration_s', e => e.kit.durationSeconds],
  ['winner_spoiler', e => e.kit.result.winner]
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

  toCsv() {
    const rows = [COLUMNS.map(([h]) => h).join(',')];
    for (const e of this.data.entries) rows.push(COLUMNS.map(([, f]) => csvCell(f(e))).join(','));
    return '﻿' + rows.join('\r\n') + '\r\n';      // BOM so Excel/Sheets read emoji and Hindi correctly
  }

  // Writes index.csv + index.json into dir; returns their paths
  exportTo(dir) {
    fs.mkdirSync(dir, { recursive: true });
    const csv = path.join(dir, `${this.name}_index.csv`);
    const json = path.join(dir, `${this.name}_index.json`);
    fs.writeFileSync(csv, this.toCsv());
    fs.writeFileSync(json, JSON.stringify({
      batch: this.name, videos: this.count, updatedAt: new Date().toISOString(),
      entries: this.data.entries.map(e => ({ order: e.order, id: e.id, suggestedPostAt: e.suggestedPostAt, files: e.files, drive: e.drive, youtube: e.kit.youtube, instagram: e.kit.instagram, teams: e.kit.teams, series: e.kit.series, watchScore: e.kit.watchScore, realPeople: e.kit.realPeople, durationSeconds: e.kit.durationSeconds, result: e.kit.result }))
    }, null, 2));
    return { csv, json };
  }
}

module.exports = { BatchIndex, suggestedSlot, slotTimes, validateBatchName };
