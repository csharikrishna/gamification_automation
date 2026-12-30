'use strict';
// Omnipost handoff: release checks, outbox package, API contract, receipts and statistics.
// The Omnipost API is a fake fetch; nothing leaves the machine.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {VideoRegister}=require('../core/production/video-register');
const {contentFingerprint}=require('../core/production/video-identity');
const {genreFor}=require('../core/production/genre-taxonomy');
const {withVideoIdentity}=require('../core/publishing/post-kit');
const {preflight,srtCues}=require('../core/publishing/release-checks');
const {buildHandoff,OmnipostClient,platformPostFrom,metricsFromAnalytics}=require('../core/publishing/omnipost');
const cli=require('../scripts/omnipost');

// Smallest valid JPEG header with a 1080x1920 frame.
const jpeg=()=>Buffer.from([0xff,0xd8,0xff,0xc0,0x00,0x11,0x08,0x07,0x80,0x04,0x38,0x03,0x01,0x22,0x00,0x02,0x11,0x01,0x03,0x11,0x01,0xff,0xd9]);
function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'omnipost-'));
  const reg=new VideoRegister({dir:path.join(root,'data')});
  t.after(()=>{reg.close();fs.rmSync(root,{recursive:true,force:true});});
  const make=(seed,{approve=true,stampOk=true}={})=>{
    const id=reg.mint({game:'suika_game',path:'mixed_batch'});
    const genre=genreFor({game:'suika_game',durationProfile:'QUICK',durationSeconds:16,musicStyle:'immersive_airy',path:'mixed_batch'});
    const fingerprint=contentFingerprint({game:'suika_game',rounds:[{seed,resultHash:'r'+seed}]});
    reg.plan(id,{fingerprint,seeds:[seed],genre,hook:'hook '+seed});
    const dir=path.join(root,'out',String(seed));fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(dir,id+'.mp4'),'video '+seed+(stampOk?'\nstamp:'+id:''));
    fs.writeFileSync(path.join(dir,id+'.jpg'),jpeg());
    fs.writeFileSync(path.join(dir,id+'.srt'),'1\n00:00:00,500 --> 00:00:02,000\nGrow a melon.\n\n2\n00:00:10,000 --> 00:00:12,000\nIt lands!\n');
    const kit=withVideoIdentity({youtube:{title:'Melon sprint #shorts',description:'Match fruit.',tags:['suika'],hashtags:['#shorts'],pinnedComment:'How far?',categoryId:'24',madeForKids:false},
      instagram:{caption:'Match fruit. #gaming',hashtags:['#gaming'],firstComment:'How far?'},hook:'Grow a melon'},{videoId:id,genre,contentFingerprint:fingerprint});
    const sha=require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(dir,id+'.mp4'))).digest('hex');
    reg.finalize(id,{dir,files:{video:id+'.mp4',cover:id+'.jpg',captions:id+'.srt'},fileSha256:sha,kit,durationSeconds:16,integratedLufs:-14,truePeakDbtp:-2,stamped:true});
    if(approve)reg.review(id,{decision:'approved',reviewer:'Test reviewer',listened:true});
    return id;
  };
  return {root,reg,make};
}
const readId=f=>{const m=/stamp:(BP-[A-Z0-9-]+)$/.exec(fs.readFileSync(f,'utf8'));return m?m[1]:null;};

test('release checks re-verify the file, stamp, cover, captions and post text',t=>{
  const {reg,make}=fixture(t);
  const id=make(1);
  assert.deepEqual(preflight(reg.get(id),{readId}),{ok:true,problems:[]});
  const v=reg.get(id);
  fs.appendFileSync(path.join(v.files.dir,v.files.video),'x');
  assert.match(preflight(v,{readId}).problems.join(),/differs from the registered file/);
  const bad={...reg.get(make(2,{stampOk:false})),kit:{...v.kit,youtube:{...v.kit.youtube,title:'x'.repeat(101),description:'Seed undefined'}}};
  const problems=preflight(bad,{readId}).problems.join();
  assert.match(problems,/stamp/);assert.match(problems,/title missing or too long/);assert.match(problems,/template leftovers/);assert.match(problems,/another video/);
  assert.equal(srtCues('nonsense'),null);
});

test('handoff writes a checksummed outbox package only for approved videos, once',async t=>{
  const {root,reg,make}=fixture(t);
  const ok=make(3),waiting=make(4,{approve:false});
  assert.throws(()=>buildHandoff(reg.get(waiting)),/not approved/);
  const outbox=path.join(root,'outbox'),logs=[];
  // The fixture's stamp is a trailer line: check it the same way the real stamp is checked.
  const check=v=>preflight(v,{readId});
  {
    const r=await cli.handoff(reg,cli.parse(['handoff','--outbox',outbox,'--schedule-from','2027-01-05T12:30:00+05:30','--every-hours','12','--timezone','Asia/Kolkata']),{log:m=>logs.push(m),check});
    assert.deepEqual(r.handedOff.map(x=>x.videoId),[ok]);
    const m=JSON.parse(fs.readFileSync(path.join(outbox,ok,'handoff.json'),'utf8'));
    assert.equal(m.schema,'burstpoint.omnipost.handoff/v1');assert.equal(m.labels.burstpointVideoId,ok);assert.equal(m.labels.concept,'suika_game/standard/QUICK/target_score');
    assert.deepEqual(m.posts.map(p=>p.idempotencyKey),[ok+':youtube',ok+':instagram']);
    assert.equal(m.scheduledAt,'2027-01-05T12:30:00+05:30');assert.equal(m.review.reviewer,'Test reviewer');
    assert.match(fs.readFileSync(path.join(outbox,ok,'SHA256SUMS'),'utf8'),new RegExp(m.media.video.sha256+'  '+ok+'.mp4'));
    assert.equal(reg.get(ok).status,'handed_off');assert.equal(reg.get(waiting).status,'awaiting_review');
    const again=await cli.handoff(reg,cli.parse(['handoff','--outbox',outbox]),{log:()=>{},check});
    assert.equal(again.handedOff.length,0,'a handed-off video is not handed off twice');
  }
  assert.equal(cli.slot('2027-01-05T12:30:00+05:30',12,3),'2027-01-07T00:30:00+05:30');
});

test('the API client follows the documented Omnipost contract and records receipts',async t=>{
  const {reg,make}=fixture(t);
  const id=make(5);
  const calls=[];
  const fetchImpl=async(url,init)=>{
    calls.push({url,init});
    if(url.endsWith('/api/v2/media/stage'))return {ok:true,status:200,json:async()=>({url:'drive:file-'+calls.length})};
    const body=JSON.parse(init.body);
    if(body.tool==='schedule_distribution')return {ok:true,status:201,json:async()=>({success:true,result:{scheduled:true,jobId:'job_'+body.arguments.platforms[0],contentId:'P-1'}})};
    if(body.tool==='get_publishing_status')return {ok:true,status:200,json:async()=>({success:true,result:{job:{platformStates:{youtube:{state:'published',platformPostId:'yt123',url:'https://youtu.be/yt123'}}}}})};
    if(body.tool==='get_distribution_analytics')return {ok:true,status:200,json:async()=>({success:true,result:{contentBreakdown:{metric:'views',groups:[{label:id,posts:2,measuredPosts:2,total:900},{label:'other',total:5}]}}})};
    throw new Error('unexpected '+url);
  };
  const client=new OmnipostClient({apiUrl:'https://omnipost.example',apiKey:'opk_ws_test_'+'0'.repeat(48),workspaceId:'ws_test',fetchImpl});
  assert.throws(()=>new OmnipostClient({apiUrl:'http://omnipost.example',apiKey:'k',workspaceId:'w'}),/https/);
  assert.throws(()=>new OmnipostClient({apiUrl:'',apiKey:'',workspaceId:''}),/OMNIPOST_API_URL/);
  const r=await cli.handoff(reg,cli.parse(['handoff','--outbox',path.join(path.dirname(reg.file),'..','outbox'),'--send']),{client,log:()=>{},check:v=>preflight(v,{readId})});
  assert.equal(r.handedOff.length,1);
  const schedules=calls.filter(c=>c.url.endsWith('/agent/execute')).map(c=>JSON.parse(c.init.body));
  assert.deepEqual(schedules.map(s=>s.tool),['schedule_distribution','schedule_distribution']);
  assert.equal(schedules[0].arguments.idempotencyKey,id+':youtube');assert.equal(schedules[0].arguments.labels.burstpointVideoId,id);
  assert.equal(schedules[0].arguments.mediaUrl,'drive:file-1');assert.equal(schedules[0].arguments.thumbnailUrl,'drive:file-2');
  assert.equal(schedules[0].workspaceId,'ws_test');assert.equal(calls[0].init.headers['x-workspace-id'],'ws_test');
  assert.match(calls[0].init.headers.Authorization,/^Bearer opk_/);
  assert.equal(reg.posts(id).length,2);assert.equal(reg.get(id).status,'handed_off');
  const s=await cli.sync(reg,{client,log:()=>{}});
  assert.deepEqual(s,{checked:2,posted:1});
  assert.equal(reg.get(id).status,'posted');assert.equal(reg.videoForPost('youtube','yt123'),id);
  const stats=await cli.stats(reg,cli.parse(['stats','--from-omnipost']),{client});
  assert.equal(stats.recorded,1);assert.deepEqual(stats.unmatched,[]);
  assert.equal(reg.latestMetrics().find(m=>m.video_id===id).views,900);
  assert.equal(platformPostFrom({job:{platformStates:{instagram:{state:'retry_wait'}}}},'instagram').done,false);
  assert.deepEqual(metricsFromAnalytics({}),[]);
});

test('receipts and statistics import join on the video ID or the platform post ID',async t=>{
  const {root,reg,make}=fixture(t);
  const id=make(6);reg.markHandedOff(id,{transport:'omnipost_outbox'});
  const receipts=path.join(root,'receipts.csv');
  fs.writeFileSync(receipts,'video_id,platform,platform_post_id,url,posted_at\n'+id+',youtube,ytABC,https://youtu.be/ytABC,2027-01-05T07:00:00Z\nBP-unknown,youtube,x,,\n');
  const r=cli.receipts(reg,receipts);
  assert.equal(r.recorded,1);assert.equal(r.errors.length,1);assert.equal(reg.get(id).status,'posted');
  const stats=path.join(root,'stats.csv');
  fs.writeFileSync(stats,'platform,platform_post_id,captured_at,views,avg_view_duration_s,avg_percentage_viewed,stayed_to_watch_pct,likes\n'+
    'youtube,ytABC,2027-01-08T00:00:00Z,"1,250",11.5,72%,64,40\nyoutube,nope,2027-01-08T00:00:00Z,5,,,,\n');
  const out=await cli.stats(reg,cli.parse(['stats',stats,'--source','studio']));
  assert.equal(out.recorded,1);assert.deepEqual(out.unmatched,['nope']);
  const m=reg.latestMetrics()[0];
  assert.equal(m.views,1250);assert.equal(m.avg_percentage_viewed,72);assert.equal(m.stayed_to_watch_pct,64);assert.equal(m.source,'studio');
  const yt=path.join(root,'studio.csv');
  fs.writeFileSync(yt,'Content,Video title,Views,Average view duration,Average percentage viewed (%),Stayed to watch (%),Likes\nytABC,Melon,2000,0:00:12,75.5,66.2,90\n');
  const y=await cli.stats(reg,cli.parse(['stats','--youtube-csv',yt,'--captured-at','2027-01-09T00:00:00Z']));
  assert.equal(y.recorded,1);
  const latest=reg.latestMetrics()[0];
  assert.equal(latest.views,2000);assert.equal(latest.source,'youtube_studio_csv');assert(Math.abs(latest.avg_percentage_viewed-75.5)<.01);
  // A file without captured_at is stamped with --captured-at, or with the import time.
  const plain=path.join(root,'plain.json');
  fs.writeFileSync(plain,JSON.stringify([{video_id:id,platform:'youtube',views:2100}]));
  assert.equal((await cli.stats(reg,cli.parse(['stats',plain,'--captured-at','2027-01-10T00:00:00Z']))).recorded,1);
  const before=Date.now(),now=await cli.stats(reg,cli.parse(['stats',plain,'--source','manual']));
  assert.deepEqual(now.errors,[]);assert.equal(now.recorded,1);
  const stamped=reg.db.prepare("SELECT captured_at FROM metrics WHERE source='manual'").get();
  assert(Date.parse(stamped.captured_at)>=before-1000,'stamped with the import time');
});
