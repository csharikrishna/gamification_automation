'use strict';
// The permanent register of every video Burstpoint has ever made.
// Node 22 built-in SQLite (no npm dependency), in DATA_DIR/video-register.sqlite.
//
// One row per video ID. Every production path writes here, and every release
// path reads here, so the register is also where the production step order is
// enforced: a video moves only along TRANSITIONS, and each move is journaled.
//
//   minted → planned → awaiting_review → approved → handed_off → posted
//                  ↘ failed ↗        ↘ rejected (reopen → awaiting_review)
//   minted/planned/failed → abandoned (the content was replaced; its seeds are released)
//
// approved is only ever set by review() with a named human reviewer who has
// listened to the audio. Nothing in the pipeline approves a video by itself.
const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {isVideoId,mintVideoId,FINGERPRINT_PATTERN,parseVideoId}=require('./video-identity');
const {DIMENSIONS,PATHS}=require('./genre-taxonomy');

const STATUSES=Object.freeze(['minted','planned','awaiting_review','approved','rejected','handed_off','posted','failed','abandoned']);
const TRANSITIONS=Object.freeze({
  minted:['planned','abandoned'],
  planned:['awaiting_review','failed','abandoned'],
  failed:['planned','awaiting_review','abandoned'],
  awaiting_review:['approved','rejected'],
  rejected:['awaiting_review'],
  approved:['handed_off','rejected'],
  handed_off:['posted','approved'],
  posted:['posted']
});
const RELEASABLE=Object.freeze(['approved','handed_off','posted']);
const PLATFORMS=Object.freeze(['youtube','instagram','facebook','tiktok','threads','x','linkedin','other']);
const METRIC_FIELDS=Object.freeze(['views','avgViewDurationSec','avgPercentageViewed','stayedToWatchPct','likes','comments','shares','subscribersGained','impressions']);
const COLUMN={views:'views',avgViewDurationSec:'avg_view_duration_s',avgPercentageViewed:'avg_percentage_viewed',stayedToWatchPct:'stayed_to_watch_pct',
  likes:'likes',comments:'comments',shares:'shares',subscribersGained:'subscribers_gained',impressions:'impressions'};
const GENRE_COLUMN={game:'game',mode:'mode',format:'format',durationProfile:'duration_profile',durationBand:'duration_band',rounds:'rounds',
  hookStyle:'hook_style',musicStyle:'music_style',finishType:'finish_type',path:'path',key:'genre_key'};
const SCHEMA_VERSION=1;

class RegisterError extends Error{constructor(code,message){super(message);this.code=code;}}

function defaultDir(){return process.env.DATA_DIR||path.resolve(__dirname,'../../data');}

class VideoRegister{
  constructor({dir=defaultDir(),file=null,now=()=>Date.now()}={}){
    if(!file){fs.mkdirSync(dir,{recursive:true});file=path.join(dir,'video-register.sqlite');}
    this.file=file;this.now=now;
    this.db=new DatabaseSync(file);
    try{
      this.db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;');
      const version=this.db.prepare('PRAGMA user_version').get().user_version;
      if(version>SCHEMA_VERSION)throw new Error('Unsupported video register schema '+version);
      this.db.exec(`CREATE TABLE IF NOT EXISTS videos (
          video_id TEXT PRIMARY KEY, status TEXT NOT NULL, path TEXT NOT NULL,
          game TEXT NOT NULL, mode TEXT, batch_id TEXT, batch_order INTEGER, source_commit TEXT,
          content_fingerprint TEXT, file_sha256 TEXT, files TEXT, kit TEXT, hook TEXT, seeds TEXT,
          format TEXT, duration_profile TEXT, duration_band TEXT, duration_s REAL, rounds TEXT, round_count INTEGER,
          hook_style TEXT, music_style TEXT, finish_type TEXT, genre_key TEXT,
          integrated_lufs REAL, true_peak_dbtp REAL, stamped INTEGER NOT NULL DEFAULT 0,
          audio_review TEXT NOT NULL DEFAULT 'NOT_LISTENED', audio_reviewer TEXT, audio_reviewed_at INTEGER, audio_note TEXT,
          created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
        CREATE UNIQUE INDEX IF NOT EXISTS videos_fingerprint ON videos(content_fingerprint)
          WHERE content_fingerprint IS NOT NULL AND status<>'abandoned';
        CREATE INDEX IF NOT EXISTS videos_status ON videos(status,created_at);
        CREATE INDEX IF NOT EXISTS videos_genre ON videos(genre_key,created_at);
        CREATE TABLE IF NOT EXISTS seed_claims (game TEXT NOT NULL, mode TEXT NOT NULL, seed INTEGER NOT NULL,
          video_id TEXT NOT NULL REFERENCES videos(video_id), PRIMARY KEY(game,mode,seed));
        CREATE TABLE IF NOT EXISTS aliases (alias TEXT PRIMARY KEY, video_id TEXT NOT NULL REFERENCES videos(video_id));
        CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, video_id TEXT NOT NULL REFERENCES videos(video_id),
          at INTEGER NOT NULL, from_status TEXT, to_status TEXT NOT NULL, actor TEXT NOT NULL, note TEXT);
        CREATE TABLE IF NOT EXISTS posts (id INTEGER PRIMARY KEY, video_id TEXT NOT NULL REFERENCES videos(video_id),
          platform TEXT NOT NULL, platform_post_id TEXT, url TEXT, posted_at TEXT, transport TEXT NOT NULL,
          omnipost_job_id TEXT, omnipost_content_id TEXT, idempotency_key TEXT UNIQUE, recorded_at INTEGER NOT NULL,
          UNIQUE(platform,platform_post_id));
        CREATE TABLE IF NOT EXISTS metrics (id INTEGER PRIMARY KEY, video_id TEXT NOT NULL REFERENCES videos(video_id),
          platform TEXT NOT NULL, platform_post_id TEXT, captured_at TEXT NOT NULL, source TEXT NOT NULL,
          views REAL, avg_view_duration_s REAL, avg_percentage_viewed REAL, stayed_to_watch_pct REAL,
          likes REAL, comments REAL, shares REAL, subscribers_gained REAL, impressions REAL, imported_at INTEGER NOT NULL,
          UNIQUE(video_id,platform,captured_at,source));
        PRAGMA user_version=${SCHEMA_VERSION};`);
    }catch(e){this.db.close();throw e;}
  }
  close(){this.db.close();}
  transaction(fn){
    this.db.exec('BEGIN IMMEDIATE');
    try{const r=fn();this.db.exec('COMMIT');return r;}catch(e){this.db.exec('ROLLBACK');throw e;}
  }
  _row(videoId){return this.db.prepare('SELECT * FROM videos WHERE video_id=?').get(videoId)||null;}
  _decode(row){
    if(!row)return null;
    const parse=v=>v==null?null:JSON.parse(v);
    const genre={};for(const d of DIMENSIONS)genre[d]=row[GENRE_COLUMN[d]]??null;
    return {videoId:row.video_id,status:row.status,path:row.path,game:row.game,mode:row.mode,batchId:row.batch_id,batchOrder:row.batch_order,
      sourceCommit:row.source_commit,contentFingerprint:row.content_fingerprint,fileSha256:row.file_sha256,files:parse(row.files),
      kit:parse(row.kit),hook:row.hook,seeds:parse(row.seeds),genre:row.genre_key?genre:null,durationSeconds:row.duration_s,roundCount:row.round_count,
      integratedLufs:row.integrated_lufs,truePeakDbtp:row.true_peak_dbtp,stamped:row.stamped===1,
      audioReview:{status:row.audio_review,reviewer:row.audio_reviewer,reviewedAt:row.audio_reviewed_at,note:row.audio_note},
      createdAt:row.created_at,updatedAt:row.updated_at};
  }
  _move(videoId,to,actor,note,extra={}){
    const row=this._row(videoId);
    if(!row)throw new RegisterError('NOT_FOUND','Unknown video '+videoId);
    if(!TRANSITIONS[row.status]?.includes(to))throw new RegisterError('INVALID_TRANSITION',`Video ${videoId} cannot move from ${row.status} to ${to}`);
    const now=this.now(),cols=Object.keys(extra);
    this.db.prepare(`UPDATE videos SET status=?,updated_at=?${cols.map(c=>','+c+'=?').join('')} WHERE video_id=? AND status=?`)
      .run(to,now,...cols.map(c=>extra[c]),videoId,row.status);
    this.db.prepare('INSERT INTO events(video_id,at,from_status,to_status,actor,note) VALUES(?,?,?,?,?,?)').run(videoId,now,row.status,to,actor,note??null);
    return row.status;
  }
  // Reserve a new ID for one piece of content.
  mint({game,mode=null,path:productionPath,batchId=null,batchOrder=null,sourceCommit=null,videoId=null,now=null}){
    if(!PATHS.includes(productionPath))throw new RegisterError('INVALID','Unknown production path '+productionPath);
    return this.transaction(()=>{
      for(let attempt=0;attempt<8;attempt++){
        const id=videoId||mintVideoId({game,mode,now:now||new Date(this.now())});
        if(!isVideoId(id))throw new RegisterError('INVALID','Invalid video ID '+id);
        if(this._row(id)||this.db.prepare('SELECT 1 FROM aliases WHERE alias=?').get(id)){if(videoId)throw new RegisterError('DUPLICATE','Video ID already registered '+id);continue;}
        const t=this.now();
        this.db.prepare('INSERT INTO videos(video_id,status,path,game,mode,batch_id,batch_order,source_commit,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
          .run(id,'minted',productionPath,game,mode,batchId,batchOrder,sourceCommit,t,t);
        this.db.prepare('INSERT INTO events(video_id,at,from_status,to_status,actor,note) VALUES(?,?,?,?,?,?)').run(id,t,null,'minted',productionPath,null);
        return id;
      }
      throw new RegisterError('ID_EXHAUSTED','Could not mint a unique video ID');
    });
  }
  seedOwner(game,mode,seed){return this.db.prepare('SELECT video_id FROM seed_claims WHERE game=? AND mode=? AND seed=?').get(game,mode||'standard',seed)?.video_id||null;}
  seedAvailable(game,mode,seed,videoId=null){const owner=this.seedOwner(game,mode,seed);return owner===null||owner===videoId;}
  fingerprintOwner(fp){return this.db.prepare("SELECT video_id FROM videos WHERE content_fingerprint=? AND status<>'abandoned'").get(fp)?.video_id||null;}
  // The content is chosen. Claims its fingerprint, and its seeds, permanently.
  // claimSeeds=false is for paths where a seed alone does not define the content
  // (the race worker pairs one seed with many different team setups); the
  // fingerprint still prevents a repeat there.
  plan(videoId,{fingerprint,seeds,genre,hook=null,claimSeeds=true}){
    if(!FINGERPRINT_PATTERN.test(fingerprint||''))throw new RegisterError('INVALID','Invalid content fingerprint');
    if(!Array.isArray(seeds)||(claimSeeds&&!seeds.length)||!seeds.every(Number.isInteger))throw new RegisterError('INVALID','Invalid seeds');
    if(genre?.schema!=='burstpoint.genre/v1')throw new RegisterError('INVALID','Invalid genre');
    return this.transaction(()=>{
      const row=this._row(videoId);
      if(!row)throw new RegisterError('NOT_FOUND','Unknown video '+videoId);
      if(row.status==='planned'&&row.content_fingerprint===fingerprint)return this._decode(row);
      const owner=this.fingerprintOwner(fingerprint);
      if(owner&&owner!==videoId)throw new RegisterError('DUPLICATE_CONTENT',`Content already registered as ${owner}`);
      const mode=row.mode||'standard';
      if(claimSeeds)for(const s of seeds){const o=this.seedOwner(row.game,mode,s);if(o&&o!==videoId)throw new RegisterError('DUPLICATE_SEED',`Seed ${s} already used by ${o}`);}
      this._move(videoId,'planned',row.path,null,{content_fingerprint:fingerprint,seeds:JSON.stringify(seeds),hook,
        ...Object.fromEntries(DIMENSIONS.map(d=>[GENRE_COLUMN[d],genre[d]])),round_count:genre.roundCount});
      const claim=this.db.prepare('INSERT OR IGNORE INTO seed_claims(game,mode,seed,video_id) VALUES(?,?,?,?)');
      if(claimSeeds)for(const s of seeds)claim.run(row.game,mode,s,videoId);
      return this._decode(this._row(videoId));
    });
  }
  // The content will never be made under this ID. Its seeds become free again.
  abandon(videoId,reason){
    return this.transaction(()=>{
      const row=this._row(videoId);
      if(!row)throw new RegisterError('NOT_FOUND','Unknown video '+videoId);
      if(row.status==='abandoned')return;
      this._move(videoId,'abandoned',row.path,reason);
      this.db.prepare('DELETE FROM seed_claims WHERE video_id=?').run(videoId);
    });
  }
  fail(videoId,reason){return this.transaction(()=>{const row=this._row(videoId);if(row?.status==='failed')return;this._move(videoId,'failed',row?.path||'unknown',String(reason).slice(0,500));});}
  // The final, stamped and validated file exists. It now waits for a person to listen.
  // dir is the folder that holds the files on this machine (the register is local data).
  finalize(videoId,{dir=null,files,fileSha256,kit,durationSeconds,integratedLufs=null,truePeakDbtp=null,stamped}){
    if(dir!==null)files={...files,dir:path.resolve(dir)};
    if(!files?.video||!/^[0-9a-f]{64}$/.test(fileSha256||'')||!Number.isFinite(durationSeconds)||typeof stamped!=='boolean')
      throw new RegisterError('INVALID','Invalid final video record');
    return this.transaction(()=>{
      const row=this._row(videoId);
      if(!row)throw new RegisterError('NOT_FOUND','Unknown video '+videoId);
      const extra={files:JSON.stringify(files),file_sha256:fileSha256,kit:JSON.stringify(kit??null),duration_s:durationSeconds,
        integrated_lufs:integratedLufs,true_peak_dbtp:truePeakDbtp,stamped:stamped?1:0};
      if(row.status==='awaiting_review'){
        if(row.file_sha256!==fileSha256)throw new RegisterError('CONFLICT','Video '+videoId+' was already finalized with another file');
        return this._decode(row);
      }
      this._move(videoId,'awaiting_review',row.path,null,extra);
      return this._decode(this._row(videoId));
    });
  }
  // Human audio review. The only way a video becomes releasable.
  review(videoId,{decision,reviewer,listened,note=null}){
    if(!['approved','rejected'].includes(decision))throw new RegisterError('INVALID','Review decision must be approved or rejected');
    if(typeof reviewer!=='string'||!reviewer.trim()||reviewer.length>80)throw new RegisterError('INVALID','A named human reviewer is required');
    if(decision==='approved'&&listened!==true)throw new RegisterError('NOT_LISTENED','Approval requires that the reviewer listened to the full audio');
    return this.transaction(()=>{
      const row=this._row(videoId);
      if(!row)throw new RegisterError('NOT_FOUND','Unknown video '+videoId);
      if(row.status==='rejected'&&decision==='approved')this._move(videoId,'awaiting_review','review','reopened by '+reviewer.trim());
      this._move(videoId,decision,'human:'+reviewer.trim(),note,{audio_review:decision==='approved'?'LISTENED_APPROVED':listened?'LISTENED_REJECTED':'REJECTED',
        audio_reviewer:reviewer.trim(),audio_reviewed_at:this.now(),audio_note:note});
      return this._decode(this._row(videoId));
    });
  }
  // Every release path calls this first.
  assertReleasable(videoId){
    const row=this._row(videoId);
    if(!row)throw new RegisterError('NOT_REGISTERED','Video '+videoId+' is not in the register');
    if(!RELEASABLE.includes(row.status)||row.audio_review!=='LISTENED_APPROVED')
      throw new RegisterError('REVIEW_REQUIRED',`Video ${videoId} is ${row.status}; a person must listen to and approve its audio first`);
    return this._decode(row);
  }
  markHandedOff(videoId,{transport,note=null}){
    return this.transaction(()=>{this.assertReleasable(videoId);const row=this._row(videoId);if(row.status==='approved')this._move(videoId,'handed_off',transport,note);return this._decode(this._row(videoId));});
  }
  withdrawHandoff(videoId,reason){return this.transaction(()=>{const row=this._row(videoId);if(row?.status==='handed_off')this._move(videoId,'approved','handoff',reason);});}
  recordPost(videoId,{platform,platformPostId=null,url=null,postedAt=null,transport,omnipostJobId=null,omnipostContentId=null,idempotencyKey=null}){
    if(!PLATFORMS.includes(platform))throw new RegisterError('INVALID','Unknown platform '+platform);
    if(!transport)throw new RegisterError('INVALID','A post needs its transport');
    return this.transaction(()=>{
      this.assertReleasable(videoId);
      if(idempotencyKey){const prior=this.db.prepare('SELECT * FROM posts WHERE idempotency_key=?').get(idempotencyKey);
        if(prior){
          if(prior.video_id!==videoId||prior.platform!==platform)throw new RegisterError('CONFLICT','Idempotency key belongs to another post');
          // A receipt may arrive later with the platform's own post ID.
          this.db.prepare('UPDATE posts SET platform_post_id=COALESCE(?,platform_post_id),url=COALESCE(?,url),posted_at=COALESCE(?,posted_at),omnipost_job_id=COALESCE(?,omnipost_job_id),omnipost_content_id=COALESCE(?,omnipost_content_id) WHERE id=?')
            .run(platformPostId,url,postedAt,omnipostJobId,omnipostContentId,prior.id);
          if(platformPostId&&this._row(videoId).status!=='posted')this._move(videoId,'posted',transport,platform+':'+platformPostId);
          return prior.id;}}
      if(platformPostId){const other=this.db.prepare('SELECT video_id FROM posts WHERE platform=? AND platform_post_id=?').get(platform,platformPostId);
        if(other){if(other.video_id!==videoId)throw new RegisterError('CONFLICT',`${platform} post ${platformPostId} belongs to ${other.video_id}`);return null;}}
      const id=Number(this.db.prepare('INSERT INTO posts(video_id,platform,platform_post_id,url,posted_at,transport,omnipost_job_id,omnipost_content_id,idempotency_key,recorded_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
        .run(videoId,platform,platformPostId,url,postedAt,transport,omnipostJobId,omnipostContentId,idempotencyKey,this.now()).lastInsertRowid);
      const status=this._row(videoId).status;
      if(platformPostId&&status!=='posted'){if(status==='approved')this._move(videoId,'handed_off',transport,null);this._move(videoId,'posted',transport,platform+':'+platformPostId);}
      return id;
    });
  }
  // Posts scheduled through Omnipost that have no platform post ID yet.
  pendingPosts(){return this.db.prepare("SELECT * FROM posts WHERE platform_post_id IS NULL AND omnipost_job_id IS NOT NULL AND omnipost_job_id NOT LIKE 'approval:%' ORDER BY id").all();}
  posts(videoId){return this.db.prepare('SELECT * FROM posts WHERE video_id=? ORDER BY id').all(videoId);}
  videoForPost(platform,platformPostId){return this.db.prepare('SELECT video_id FROM posts WHERE platform=? AND platform_post_id=?').get(platform,String(platformPostId))?.video_id||null;}
  // A timestamped snapshot. Never overwrites an earlier one; the dashboard uses the latest per post.
  recordMetrics({videoId,platform,platformPostId=null,capturedAt,source,...values}){
    if(!this._row(videoId))throw new RegisterError('NOT_REGISTERED','Video '+videoId+' is not in the register');
    if(!PLATFORMS.includes(platform))throw new RegisterError('INVALID','Unknown platform '+platform);
    if(!capturedAt||!Number.isFinite(Date.parse(capturedAt)))throw new RegisterError('INVALID','Metrics need capturedAt');
    if(typeof source!=='string'||!source)throw new RegisterError('INVALID','Metrics need a source');
    const nums=METRIC_FIELDS.map(f=>{const v=values[f];if(v==null||v==='')return null;const n=Number(v);if(!Number.isFinite(n)||n<0)throw new RegisterError('INVALID','Invalid metric '+f);return n;});
    if(nums.every(v=>v===null))throw new RegisterError('INVALID','Metrics snapshot has no values');
    const r=this.db.prepare(`INSERT OR IGNORE INTO metrics(video_id,platform,platform_post_id,captured_at,source,${METRIC_FIELDS.map(f=>COLUMN[f]).join(',')},imported_at)
      VALUES(?,?,?,?,?,${METRIC_FIELDS.map(()=>'?').join(',')},?)`).run(videoId,platform,platformPostId,new Date(capturedAt).toISOString(),source,...nums,this.now());
    return r.changes===1;
  }
  // Latest snapshot per (video, platform).
  latestMetrics(){
    return this.db.prepare(`SELECT m.* FROM metrics m JOIN (SELECT video_id,platform,MAX(captured_at) AS at FROM metrics GROUP BY video_id,platform) l
      ON m.video_id=l.video_id AND m.platform=l.platform AND m.captured_at=l.at ORDER BY m.video_id,m.platform,m.id`).all()
      .filter((r,i,a)=>!(a[i+1]&&a[i+1].video_id===r.video_id&&a[i+1].platform===r.platform));
  }
  addAlias(alias,videoId){
    if(typeof alias!=='string'||!alias||alias.length>200)throw new RegisterError('INVALID','Invalid alias');
    const prior=this.db.prepare('SELECT video_id FROM aliases WHERE alias=?').get(alias);
    if(prior){if(prior.video_id!==videoId)throw new RegisterError('CONFLICT','Alias '+alias+' belongs to '+prior.video_id);return;}
    this.db.prepare('INSERT INTO aliases(alias,video_id) VALUES(?,?)').run(alias,videoId);
  }
  resolve(idOrAlias){
    if(this._row(idOrAlias))return idOrAlias;
    return this.db.prepare('SELECT video_id FROM aliases WHERE alias=?').get(idOrAlias)?.video_id||null;
  }
  get(idOrAlias){const id=this.resolve(idOrAlias);return id?this._decode(this._row(id)):null;}
  byFileSha256(sha){const r=this.db.prepare("SELECT * FROM videos WHERE file_sha256=? AND status<>'abandoned' ORDER BY created_at DESC LIMIT 1").get(String(sha));return this._decode(r||null);}
  list({status=null,limit=1000}={}){
    const rows=status?this.db.prepare('SELECT * FROM videos WHERE status=? ORDER BY video_id LIMIT ?').all(status,limit)
      :this.db.prepare('SELECT * FROM videos ORDER BY video_id LIMIT ?').all(limit);
    return rows.map(r=>this._decode(r));
  }
  events(videoId){return this.db.prepare('SELECT at,from_status,to_status,actor,note FROM events WHERE video_id=? ORDER BY id').all(videoId);}
  // Hooks of the most recent planned videos, for a cooldown, not a permanent ban:
  // hook templates are finite, so a permanent ban would stop production eventually.
  recentHooks(limit=60){return this.db.prepare("SELECT hook FROM videos WHERE hook IS NOT NULL AND status<>'abandoned' ORDER BY created_at DESC,video_id DESC LIMIT ?").all(limit).map(r=>r.hook);}
  // Videos with content chosen since a time (abandoned ones do not count against limits).
  countSince(sinceMs,{game=null,genreKey=null}={}){
    let sql="SELECT count(*) AS n FROM videos WHERE created_at>=? AND status NOT IN ('abandoned','minted')";const args=[sinceMs];
    if(game){sql+=' AND game=?';args.push(game);}if(genreKey){sql+=' AND genre_key=?';args.push(genreKey);}
    return this.db.prepare(sql).get(...args).n;
  }
  stats(){return {videos:this.db.prepare('SELECT status,count(*) AS n FROM videos GROUP BY status ORDER BY status').all(),
    posts:this.db.prepare('SELECT platform,count(*) AS n FROM posts GROUP BY platform').all(),
    metrics:this.db.prepare('SELECT count(*) AS n FROM metrics').get().n};}
}
module.exports={VideoRegister,RegisterError,STATUSES,TRANSITIONS,RELEASABLE,PLATFORMS,METRIC_FIELDS,parseVideoId};
