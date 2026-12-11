'use strict';
// Persistent creative memory. Node 22.13+ built-in SQLite; no new npm dependency.
// SQLite owns idea identity, claims and API budget; legacy JSONL remains the video-history export.
const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {createHash}=require('node:crypto');
const {normName}=require('./idea-history');
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
function canonicalGate(g){return String(typeof g==='object'?g?.label:g).trim().replace(/^[xX*]/,'×').replace(/\s+/g,'');}
function raceIdentity(c){
  const lanes=[c.left,c.right];
  const counts=lanes.map(l=>Number(l?.startBalls??l?.start));
  if(!lanes.every(l=>normName(l?.name)&&Array.isArray(l.gates)&&l.gates.length)||
     !counts.every(n=>Number.isInteger(n)&&n>0)||!normName(c.title))throw new Error('Invalid race identity');
  const mechanics=lanes.map((l,i)=>JSON.stringify([counts[i],l.gates.map(canonicalGate)])).sort();
  return {title:normName(c.title),pair:lanes.map(l=>normName(l.name)).sort().join('|'),mechanics:hash(mechanics)};
}
function marbleIdentity(c){
  if(!c?.mode||!Number.isInteger(c.seed)||!Array.isArray(c.competitors)||c.competitors.length!==2)throw new Error('Invalid Marble Lab identity');
  const layout=c.rules?.courseLayout||'arena';
  const lanes=c.competitors.map(l=>[l.initialCount,l.radius,l.mass,l.speedMultiplier,[...l.abilities].sort()]);
  // Ignore cosmetics, headline, seed and ordering of sides; distinguish genuine physical configurations.
  return {seed:hash([c.mode,layout,c.seed]),mechanics:hash([c.mode,layout,c.rules?.arenaRevision,
    c.rules?.winCondition,c.rules?.targetDurationSeconds,lanes.map(l=>JSON.stringify(l)).sort()])};
}
class CreativeMemory{
  constructor(dir=process.env.DATA_DIR||path.resolve(__dirname,'../../data')){
    fs.mkdirSync(dir,{recursive:true});
    this.file=path.join(dir,'creative-memory.sqlite');
    this.db=new DatabaseSync(this.file);
    try{
      this.db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;');
      const version=this.db.prepare('PRAGMA user_version').get().user_version;
      if(version>1)throw new Error('Unsupported creative memory schema');
      this.db.exec(`CREATE TABLE IF NOT EXISTS ideas (
        id INTEGER PRIMARY KEY, family TEXT NOT NULL, source TEXT NOT NULL, category TEXT NOT NULL,
        title TEXT NOT NULL, payload TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN
        ('queued','claimed','qualified','completed','rejected','preview')),
        job_key TEXT UNIQUE, score REAL, result TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS idea_keys (family TEXT NOT NULL, kind TEXT NOT NULL, value TEXT NOT NULL,
          idea_id INTEGER NOT NULL REFERENCES ideas(id), PRIMARY KEY(family,kind,value));
        CREATE INDEX IF NOT EXISTS idea_queue_idx ON ideas(family,status,id);
        CREATE INDEX IF NOT EXISTS idea_category_idx ON ideas(family,category,status);
        CREATE TABLE IF NOT EXISTS daily_api (day TEXT PRIMARY KEY, requests INTEGER NOT NULL);
        PRAGMA user_version=1;`);
    }catch(e){this.db.close();throw e;}
  }
  close(){this.db.close();}
  transaction(fn){
    this.db.exec('BEGIN IMMEDIATE');
    try{const result=fn();this.db.exec('COMMIT');return result;}
    catch(e){this.db.exec('ROLLBACK');throw e;}
  }
  duplicate(family,keys){
    const q=this.db.prepare('SELECT idea_id FROM idea_keys WHERE family=? AND kind=? AND value=?');
    for(const [kind,value] of Object.entries(keys))if(q.get(family,kind,value))return kind;
    return null;
  }
  add({family,source,category,title,payload,keys,status='queued',jobKey=null,historical=false}){
    if(!family||!source||!title||!keys||!Object.keys(keys).length||!Object.values(keys).every(v=>typeof v==='string'&&v))throw new Error('Invalid idea entry');
    return this.transaction(()=>{
      if(jobKey){const existing=this.db.prepare('SELECT id,status FROM ideas WHERE job_key=?').get(jobKey);if(existing)return historical?existing.id:null;}
      if(!historical&&this.duplicate(family,keys))return null;
      const now=Date.now();
      if(historical){
        const invalidate=this.db.prepare("UPDATE ideas SET status='rejected',result=?,updated_at=? WHERE status='queued' AND id IN (SELECT idea_id FROM idea_keys WHERE family=? AND kind=? AND value=?)");
        for(const [kind,value] of Object.entries(keys))invalidate.run(JSON.stringify({reason:'Already produced in imported history'}),now,family,kind,value);
      }
      const id=Number(this.db.prepare('INSERT INTO ideas(family,source,category,title,payload,status,job_key,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)')
        .run(family,source,category||'other',title,JSON.stringify(payload),status,jobKey,now,now).lastInsertRowid);
      const insert=this.db.prepare('INSERT OR IGNORE INTO idea_keys(family,kind,value,idea_id) VALUES(?,?,?,?)');
      for(const [kind,value] of Object.entries(keys))insert.run(family,kind,value,id);
      return id;
    });
  }
  importHistory(records){
    let count=0,skipped=0;
    for(const r of records){
      if(!r||!r.left||!r.right||!r.title){skipped++;continue;}
      let keys;
      try{keys=raceIdentity(r);}catch{ // Older rows may lack mechanics but still prevent duplicate titles/pairs.
        const title=normName(r.title),pair=[normName(r.left.name),normName(r.right.name)].sort();
        if(!title||pair.some(n=>!n)){skipped++;continue;}keys={title,pair:pair.join('|')};
      }
      const existing=r.id?this.byJob('race:'+r.id):null;
      if(existing){if(existing.status==='qualified')this.transition(existing.id,'qualified','completed',r,r.watchScore);count++;continue;}
      this.add({family:'race',source:'historical',category:r.category,title:r.title,payload:r,keys,status:'completed',
        jobKey:'legacy:'+String(r.id||hash(r)),historical:true});count++;
    }
    return {count,skipped};
  }
  queued(family){return this.db.prepare("SELECT count(*) AS n FROM ideas WHERE family=? AND status='queued'").get(family).n;}
  claim(family,jobKey){
    return this.transaction(()=>{
      const row=this.db.prepare("SELECT * FROM ideas WHERE family=? AND status='queued' ORDER BY CASE source WHEN 'manual' THEN 0 ELSE 1 END, (SELECT count(*) FROM (SELECT category FROM ideas WHERE family=? AND status IN ('claimed','qualified','completed','preview') ORDER BY updated_at DESC,id DESC LIMIT 30) recent WHERE recent.category=ideas.category), CASE source WHEN 'gemini' THEN 0 ELSE 1 END,id LIMIT 1").get(family,family);
      if(!row)return null;
      this.db.prepare("UPDATE ideas SET status='claimed',job_key=?,updated_at=? WHERE id=?").run(jobKey,Date.now(),row.id);
      return {...row,status:'claimed',payload:JSON.parse(row.payload),job_key:jobKey};
    });
  }
  transition(id,from,to,result=null,score=null){
    const allowed={claimed:['qualified','rejected','preview'],qualified:['completed','rejected','preview']};
    if(!allowed[from]?.includes(to))throw new Error('Invalid idea transition');
    const change=this.db.prepare('UPDATE ideas SET status=?,result=?,score=?,updated_at=? WHERE id=? AND status=?')
      .run(to,JSON.stringify(result),Number.isFinite(score)?score:null,Date.now(),id,from);
    return change.changes===1;
  }
  row(id){const row=this.db.prepare('SELECT * FROM ideas WHERE id=?').get(id);return row?{...row,payload:JSON.parse(row.payload),result:row.result?JSON.parse(row.result):null}:null;}
  byJob(jobKey){const row=this.db.prepare('SELECT id FROM ideas WHERE job_key=?').get(jobKey);return row?this.row(row.id):null;}
  recent(family,limit=40){return this.db.prepare('SELECT title,category,status FROM ideas WHERE family=? ORDER BY id DESC LIMIT ?').all(family,Math.max(1,Math.min(100,limit)));}
  categoryCounts(family){return this.db.prepare('SELECT category,count(*) AS n FROM ideas WHERE family=? GROUP BY category ORDER BY n,category').all(family);}
  stats(){return {ideas:this.db.prepare('SELECT family,status,count(*) AS n FROM ideas GROUP BY family,status').all(),api:this.db.prepare('SELECT day,requests FROM daily_api ORDER BY day DESC LIMIT 7').all()};}
  apiRemaining(max,day=new Date().toISOString().slice(0,10)){
    return Math.max(0,max-(this.db.prepare('SELECT requests FROM daily_api WHERE day=?').get(day)?.requests||0));
  }
  reserveApiRequest(max,day=new Date().toISOString().slice(0,10)){
    if(!Number.isInteger(max)||max<0||max>1000)throw new Error('Invalid GEMINI_DAILY_REQUESTS');
    return this.transaction(()=>{
      const used=this.db.prepare('SELECT requests FROM daily_api WHERE day=?').get(day)?.requests||0;
      if(used>=max)return false;
      this.db.prepare('INSERT INTO daily_api(day,requests) VALUES(?,1) ON CONFLICT(day) DO UPDATE SET requests=requests+1').run(day);
      return true;
    });
  }
}
module.exports={CreativeMemory,raceIdentity,marbleIdentity,hash};
