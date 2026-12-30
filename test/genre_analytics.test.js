'use strict';
// Genre dashboard and performance-driven production weights, from a temporary register.
// Every metric here is a labelled synthetic test fixture, never real audience data.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {VideoRegister}=require('../core/production/video-register');
const {contentFingerprint}=require('../core/production/video-identity');
const {genreFor}=require('../core/production/genre-taxonomy');
const {genreReport,verdict}=require('../core/analytics/genre-report');
const {performanceWeights,weightedSequence,FLOOR,CEILING}=require('../core/analytics/genre-weights');
const {schedule}=require('../scripts/lib/mixed-duration-plan');
const {writeReport}=require('../scripts/analytics-report');

function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'genre-analytics-'));
  const reg=new VideoRegister({dir:root});
  t.after(()=>{reg.close();fs.rmSync(root,{recursive:true,force:true});});
  let seed=0;
  const video=(game,mode,metrics)=>{
    const id=reg.mint({game,mode,path:'mixed_batch'});seed++;
    reg.plan(id,{fingerprint:contentFingerprint({game,mode,rounds:[{seed,resultHash:'r'+seed}]}),seeds:[seed],
      genre:genreFor({game,mode,durationProfile:'QUICK',durationSeconds:16,musicStyle:'immersive',winCondition:game==='marble_lab'?'most_laps':null,path:'mixed_batch'})});
    if(metrics)for(const [platform,m] of Object.entries(metrics))reg.recordMetrics({videoId:id,platform,capturedAt:'2027-01-10T00:00:00Z',source:'synthetic_test_fixture',...m});
    return id;
  };
  return {root,reg,video};
}

test('with no statistics the report says so and weights stay uniform',t=>{
  const {reg,video}=fixture(t);
  video('brick_breaker',null);video('marble_lab','giant_vs_swarm');
  const r=genreReport(reg);
  assert.equal(r.status,'no_metrics');assert.equal(r.madeVideos,2);assert.equal(r.measuredVideos,0);
  assert(r.dimensions.game.every(g=>g.medianViews===null&&g.viewsVerdict==='keep_testing'));
  const w=performanceWeights(reg,['brick_breaker','marble_lab:giant_vs_swarm']);
  assert.equal(w.status,'uniform_no_data');assert.deepEqual(w.weights,{'brick_breaker':1,'marble_lab:giant_vs_swarm':1});
});

test('groups by every genre label, sums platforms per video and gives Omnipost-style verdicts',t=>{
  const {reg,video}=fixture(t);
  for(let i=0;i<3;i++)video('marble_lab','giant_vs_swarm',{youtube:{views:3000,avgPercentageViewed:80},instagram:{views:1000}});
  for(let i=0;i<3;i++)video('brick_breaker',null,{youtube:{views:400,avgPercentageViewed:30}});
  for(let i=0;i<3;i++)video('suika_game',null,{youtube:{views:1000,avgPercentageViewed:55}});
  video('mega_plinko',null,{youtube:{views:9000,avgPercentageViewed:90}});
  const r=genreReport(reg);
  assert.equal(r.status,'ok');assert.equal(r.measuredVideos,10);
  const game=Object.fromEntries(r.dimensions.game.map(g=>[g.value,g]));
  assert.equal(game.marble_lab.medianViews,4000,'views are summed across platforms');
  assert.equal(game.marble_lab.medianAvgPercentageViewed,80,'retention is views-weighted over platforms that report it');
  assert.equal(game.marble_lab.viewsVerdict,'do_more');assert.equal(game.brick_breaker.viewsVerdict,'rethink');
  assert.equal(game.mega_plinko.viewsVerdict,'keep_testing','one video is not enough for a verdict');
  for(const d of ['mode','format','durationBand','finishType','path','key'])assert(r.dimensions[d].length>0,d);
  assert.equal(verdict(5,150,100),'do_more');assert.equal(verdict(5,50,100),'rethink');assert.equal(verdict(5,100,100),'keep');assert.equal(verdict(2,500,100),'keep_testing');
});

test('weights favour formats that keep viewers, within bounds, and leave thin data uniform',t=>{
  const {reg,video}=fixture(t);
  for(let i=0;i<4;i++)video('marble_lab','giant_vs_swarm',{youtube:{views:5000,avgPercentageViewed:90}});
  for(let i=0;i<4;i++)video('brick_breaker',null,{youtube:{views:100,avgPercentageViewed:20}});
  for(let i=0;i<4;i++)video('suika_game',null,{youtube:{views:1000,avgPercentageViewed:50}});
  video('mega_plinko',null,{youtube:{views:99999,avgPercentageViewed:99}});
  const w=performanceWeights(reg,['marble_lab:giant_vs_swarm','brick_breaker','suika_game','mega_plinko','multi_race']);
  assert.equal(w.status,'weighted');
  assert(w.weights['marble_lab:giant_vs_swarm']>1&&w.weights['marble_lab:giant_vs_swarm']<=CEILING);
  assert.equal(w.weights.brick_breaker,FLOOR,'a weak format keeps being tested at the exploration floor');
  assert.equal(w.weights.mega_plinko,1,'one measured video does not move the weights');
  assert.equal(w.weights.multi_race,1);
  const sched=schedule({count:40,seed:5,candidates:2,weights:w.weights});
  const n=k=>sched.filter(j=>(j.experience||j.game)===k).length;
  assert(n('giant_vs_swarm')>n('brick_breaker'));assert(n('brick_breaker')>0);
});

test('weighted rotation is deterministic and equals the fixed rotation with equal weights',()=>{
  assert.deepEqual(weightedSequence([1,1,1],7,1),[1,2,0,1,2,0,1]);
  assert.deepEqual(weightedSequence([1,0,3],8,0).filter(i=>i===1),[],'a zero weight is never scheduled');
  assert.deepEqual(weightedSequence([2,1],6),weightedSequence([2,1],6));
  assert.throws(()=>weightedSequence([0,0],3));
  assert.deepEqual(schedule({count:90,seed:1337,candidates:12}),schedule({count:90,seed:1337,candidates:12,weights:{}}));
  assert.throws(()=>schedule({count:4,seed:1,candidates:1,weights:{brick_breaker:-1}}),/weights/);
});

test('the dashboard writes HTML, CSV and JSON and never shows numbers it does not have',t=>{
  const {root,reg,video}=fixture(t);
  video('marble_lab','giant_vs_swarm');
  let out=writeReport(reg,path.join(root,'a'));
  assert.equal(out.status,'no_metrics');
  const page=fs.readFileSync(path.join(root,'a','genre-report.html'),'utf8');
  assert.match(page,/No platform statistics imported yet/);assert.match(page,/no data/);assert.doesNotMatch(page,/NaN|undefined/);
  for(let i=0;i<3;i++)video('suika_game',null,{youtube:{views:700+i,avgPercentageViewed:60}});
  out=writeReport(reg,path.join(root,'b'));
  assert.equal(out.status,'ok');
  const csv=fs.readFileSync(path.join(root,'b','genre-report.csv'),'utf8').split('\n');
  assert.equal(csv[0],'dimension,value,made,measured,median_views,total_views,median_avg_percentage_viewed,mean_stayed_to_watch_pct,mean_avg_view_duration_s,views_verdict,retention_verdict');
  assert(csv.some(l=>l.startsWith('game,suika_game,3,3,701,')));
  const json=JSON.parse(fs.readFileSync(path.join(root,'b','genre-report.json'),'utf8'));
  assert.equal(json.schema,'burstpoint.genre-report/v1');assert.equal(json.weights.status,'weighted');
});
