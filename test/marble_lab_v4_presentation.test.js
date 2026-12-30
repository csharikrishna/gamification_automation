'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ConceptGenerator } = require('../core/content/concept-generator');
const { MarbleLabAdapter } = require('../games/marble-lab/game-adapter');
const { MarbleLabRenderer } = require('../games/marble-lab/rendering/renderer');
const Mobile={layout:require('../core/visual/camera-director').CameraDirector.marbleLayout,
  currentMoment:require('../core/visual/hud-renderer').HUDRenderer.marbleMoment,
  drawHUD:require('../core/visual/hud-renderer').HUDRenderer.drawMobileMarbleHUD};
const Art = require('../games/marble-lab/rendering/machine-renderer');
const R = require('../games/marble-lab/engine/reactive-tiles');
const { EditorialEngine } = require('../core/production/editorial-engine');
const { TimelineExporter } = require('../core/production/timeline-exporter');
const { AudioDirector } = require('../core/audio/audio-director');

function canvasMock() {
  const texts = [], calls = [];
  const gradient = { addColorStop() {} };
  const target = {
    fillText(value) { texts.push(String(value)); },
    measureText(value) { return { width: String(value).length * 18 }; },
    createLinearGradient() { return gradient; }, createRadialGradient() { return gradient; }
  };
  const ctx = new Proxy(target, { get(t,k) {
    if (k in t) return t[k];
    return (...args) => calls.push([String(k), ...args]);
  } });
  return { ctx, texts, calls };
}
function create(mode='multiplication_vs_speed', seed=1027) {
  const concept = ConceptGenerator.generate({ mode, seed, durationProfile:'QUICK', arenaRevision:4 });
  return new MarbleLabAdapter({ conceptSpec:concept, mode, seed, fps:60 });
}

test('all V4 production modules precede their browser consumers', () => {
  const manifest = require('../games/marble-lab/manifest');
  const html = fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
  for (const [dependency, consumer] of [
    ['engine/reactive-tiles.js','engine/mechanics.js'],
    ['rendering/machine-renderer.js','rendering/renderer.js'],
    ['rendering/materials.js','rendering/renderer.js']
  ]) {
    assert.ok(manifest.browserScripts.includes(dependency));
    assert.ok(manifest.browserScripts.indexOf(dependency) < manifest.browserScripts.indexOf(consumer));
    assert.ok(html.includes('games/marble-lab/'+dependency));
    assert.ok(html.indexOf('games/marble-lab/'+dependency) < html.indexOf('games/marble-lab/'+consumer));
  }
});

test('mechanical art uses actual collision center and does not mutate state', () => {
  const tile = R.createTile({ id:'a', type:'motor', x:300, y:500 });
  tile.x += 6; tile.y -= 3; tile.pulse = 0.8;
  const before = JSON.stringify(tile);
  const {ctx,calls} = canvasMock();
  assert.equal(Art.drawMachine(ctx,tile),true);
  assert.ok(calls.some(c => c[0]==='translate' && c[1]===306 && c[2]===497));
  assert.ok(calls.some(c => c[0]==='arc' && c[1]===0 && c[2]===0 && c[3]===tile.radius));
  assert.equal(JSON.stringify(tile),before);
});

test('sensor is an open trigger plane and its visible reward follows real activation', () => {
  const g={ id:'a',kind:'multiply',x:300,y:600,width:190 };
  R.initializeGate(g);
  const m=canvasMock();
  Art.drawSensor(m.ctx,g,1,false);
  assert.ok(m.texts.includes('CLONE'));
  R.recordGate(g,1,{teamId:'left'},'clone',1);
  Art.drawSensor(m.ctx,g,1.1,false);
  assert.ok(m.texts.includes('+1'));
});

test('fragment rendering is bounded and only occurs after an authoritative break', () => {
  const m=canvasMock();
  const block={id:'wall',kind:'barrier',x:300,y:600,width:166,height:48,broken:false};
  assert.equal(Art.drawFragments(m.ctx,block,5,false),0);
  block.broken=true; block.brokenAt=5;
  assert.equal(Art.drawFragments(m.ctx,block,4.9,false),0);
  assert.equal(Art.drawFragments(m.ctx,block,5.2,false),12);
  assert.equal(Art.drawFragments(m.ctx,block,5.9,false),0);
});

test('sparse survival focus enlarges action while keeping every live ball visible', () => {
  const state={arena:{leftX:60,rightX:1020,topY:280,bottomY:1740},
    winCondition:'last_standing',simTime:12,
    balls:[{x:500,y:900,radius:18},{x:560,y:1000,radius:16}]};
  const view=Mobile.layout(state,1080,1920,{zoom:1});
  assert.ok(view.focus);
  for(const b of state.balls){
    const x=view.x+(b.x-view.left)*view.scale,y=view.y+(b.y-view.top)*view.scale,r=b.radius*view.scale;
    assert.ok(x-r>=view.viewport.x && x+r<=view.viewport.x+view.viewport.width);
    assert.ok(y-r>=view.viewport.y && y+r<=view.viewport.y+view.viewport.height);
  }
});

test('HUD does not show a predicted winner before game.isFinished', () => {
  const game=create();
  const state=game.observe();state.result={winnerId:'left'};
  state.events=[{id:'future',type:'finish',time:10,data:{winner:'LEFT'}}];
  const {ctx,texts}=canvasMock();
  Mobile.drawHUD(ctx,state,1080,1920,0,'dark_arcade');
  assert.ok(!texts.includes('CLONES — WINNER'));
  assert.ok(!texts.includes('FINAL RESULT'));
  while(!game.isFinished())game.step(1/60);
  Mobile.drawHUD(ctx,game.observe(),1080,1920,15,'dark_arcade');
  assert.ok(texts.includes('FINAL RESULT'));
});

test('one authoritative event caption wins; future events never appear', () => {
  const state={simTime:2,isFinished:false,teams:[{id:'left',color:'#fff'}],
    events:[{id:'a',type:'tile_boost',time:1.8,teamId:'left'},
      {id:'b',type:'comeback_trigger',time:1.9,teamId:'left'},
      {id:'future',type:'finish',time:9}]};
  assert.equal(Mobile.currentMoment(state).eventId,'b');
  assert.equal(Mobile.currentMoment({...state,isFinished:true}),null);
});

test('renderer uses machine art and material draws on actual observed states', () => {
  const game=create(), renderer=new MarbleLabRenderer({requirePremium:true});
  const m=canvasMock();
  renderer.render(m.ctx,{...game.observe(),events:game.getEvents()},{videoTime:0});
  for(let i=0;i<180;i++){game.step(1/60);if(i%10===0)renderer.render(m.ctx,{...game.observe(),events:game.getEvents()},{videoTime:i/60});}
  const proof=renderer.getStats().production;
  assert.ok(proof.machineDraws>0);
  assert.ok(proof.machineReactionDraws>0);
  assert.ok(proof.sensorDraws>0);
  assert.ok(proof.materialDraws>0);
  assert.equal(proof.fallbackDraws,0);
  assert.ok(proof.minArenaFraction>0.35);
});

function editorialFixture(withFinish=true){
  const events=[{id:'intro',type:'intro',time:0,intensity:0.8},
    {id:'impact',type:'tile_break',time:4,intensity:0.8}];
  if(withFinish)events.push({id:'result',type:'finish',time:9,intensity:1,data:{winner:'CLONES',winnerId:'left'}});
  const beats=[{beatType:'payoff_loop',startTime:7,endTime:10,headline:'FUTURE WINS',anchorEventId:'result',intensity:1}];
  const narrative={durationSeconds:10,beats,deadZones:[]};
  const timeline=new EditorialEngine().buildTimeline({id:'fixture',seed:42,openingHook:{headline:'WHO WINS?'}},events,narrative,{totalSimSeconds:10});
  return{events,narrative,timeline};
}
test('result caption starts at the actual remapped finish and requires live finish state', () => {
  const {events,timeline}=editorialFixture();
  const result=timeline.captionOverlays.find(o=>o.kind==='payoff_loop');
  assert.equal(result.text,'CLONES — WINNER');
  assert.equal(result.startTime,TimelineExporter.simTimeToVideoTime(timeline,9));
  assert.equal(TimelineExporter.selectVisibleCaption(timeline,result.startTime+0.05,{isFinished:false,events}),null);
  assert.equal(TimelineExporter.selectVisibleCaption(timeline,result.startTime+0.05,{isFinished:true,events:events.slice(0,2)}),null);
  assert.equal(TimelineExporter.selectVisibleCaption(timeline,result.startTime+0.05,{isFinished:true,events}).text,'CLONES — WINNER');
});
test('unresolved simulation cannot schedule a result caption, loop or victory cue', () => {
  const {events,narrative,timeline}=editorialFixture(false);
  assert.ok(!timeline.captionOverlays.some(o=>o.kind==='payoff_loop'));
  assert.equal(timeline.loopTransition.enabled,false);
  assert.ok(!new AudioDirector().direct(events,narrative,timeline).some(d=>d.cue==='payoff'));
});
test('exactly one victory cue occurs at the authoritative finish, never the narrative window', () => {
  const {events,narrative,timeline}=editorialFixture();
  const cues=new AudioDirector().direct(events,narrative,timeline).filter(d=>d.cue==='payoff');
  assert.equal(cues.length,1);
  assert.ok(Math.abs(cues[0].time-timeline.finishVideoTime)<1e-5);
});

test('V4 narrowing jaw and toothed gear rotator render without mutating state', () => {
  const jaw = { id: 'narrow_gate_0', kind: 'narrowing', x: 540, y: 620, width: 160, height: 22 };
  const rot = { id: 'survival_paddle_0', kind: 'rotator', x: 335, y: 1350, length: 240, thickness: 24, angle: 0.4, pulse: 0.6 };
  const jawBefore = JSON.stringify(jaw);
  const rotBefore = JSON.stringify(rot);
  const m = canvasMock();
  const tok = { isDark: true, obstacleShadow: '#000', jawFill: '#334', obstacleStroke: '#667', jawStripe: '#fbbf24', obstacleBevel: '#fff', gateText: '#fff', obstacleTop: '#456', obstacleBottom: '#123', pegFill: '#9ab', pegCore: '#cde' };
  assert.equal(Art.drawJaw(m.ctx, jaw, 60, 1020, 0.2, tok), true);
  assert.ok(m.texts.includes('160'));
  assert.equal(Art.drawGearRotator(m.ctx, rot, tok, 0.2), true);
  assert.equal(JSON.stringify(jaw), jawBefore);
  assert.equal(JSON.stringify(rot), rotBefore);
});

test('mobile 360x640 layout preserves full arena and marble character cues render cleanly', () => {
  const game = create('split_vs_shield', 6002);
  const renderer = new MarbleLabRenderer({ requirePremium: true, width: 360, height: 640 });
  const m = canvasMock();
  for (let i = 0; i < 60; i++) game.step(1 / 60);
  renderer.render(m.ctx, { ...game.observe(), events: game.getEvents() }, { width: 360, height: 640, videoTime: 1 });
  const proof = renderer.getStats().production;
  assert.equal(proof.fallbackDraws, 0);
  assert.ok(proof.materialDraws > 0);
  assert.ok(proof.machineDraws > 0);
});
