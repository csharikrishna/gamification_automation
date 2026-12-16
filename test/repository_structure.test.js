'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:16*1024*1024});
function forbiddenImports(file,source){
  const invalid=[];
  for(const match of source.matchAll(/\brequire\(\s*['"]([^'"]+)['"]\s*\)/g)){
    if(!match[1].startsWith('.'))continue;
    const target=path.posix.normalize(path.posix.join(path.posix.dirname(file),match[1]));
    if(/^(games|scripts|src)(\/|$)/.test(target))invalid.push(file+' -> '+target);
  }
  return invalid;
}
test('tracked tree has no orphaned nested repository links',()=>{
  const entries=git('ls-files','--stage','-z').split('\0').filter(Boolean);
  const links=entries.filter(e=>e.startsWith('160000 '));
  assert.deepEqual(links,[],'Unexpected Git links: document and review any intended submodule first');
});
test('shared core has no direct imports of game, CLI or compatibility layers',()=>{
  const files=git('ls-files','-z','core').split('\0').filter(p=>p.endsWith('.js'));
  assert.ok(files.length>0,'No tracked core modules found');
  const invalid=files.flatMap(file=>forbiddenImports(file,fs.readFileSync(path.join(root,file),'utf8')));
  assert.deepEqual(invalid,[]);
  assert.deepEqual(forbiddenImports('core/production/example.js',"require('../../games/example/engine')"),['core/production/example.js -> games/example/engine']);
  assert.deepEqual(forbiddenImports('core/production/example.js',"require('./frame-transport')"),[]);
});
test('legacy HTTP entry point is exactly the canonical shared implementation',()=>{
  assert.strictEqual(require('../scripts/lib/studio-http'),require('../core/production/studio-http'));
});

test('qualification summaries are isolated, replaceable and bound to clean current source',t=>{
  const os=require('node:os');
  const {writeQualificationReport,readQualificationReport}=require('../core/production/qualification-report');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'qualification-report-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const identity={commit:'a'.repeat(40),tree:'b'.repeat(40),dirty:false};
  const a=fs.mkdtempSync(path.join(dir,'run-')), b=fs.mkdtempSync(path.join(dir,'run-'));
  const report={sourceStart:identity,sourceEnd:identity,verdict:'PASSED',totalChecks:12,passedChecks:12,
    checklist:Object.fromEntries(Array.from({length:12},(_,i)=>['gate'+i,'PASSED']))};
  writeQualificationReport(a,dir,report);
  assert.equal(readQualificationReport(dir,identity).verdict,'PASSED');
  assert.equal(readQualificationReport(dir,{...identity,dirty:true}),null);
  assert.equal(readQualificationReport(dir,{...identity,tree:'c'.repeat(40)}),null);
  assert.throws(()=>writeQualificationReport(a,dir,report),/EEXIST/);
  writeQualificationReport(b,dir,{...report,verdict:'FAILED',passedChecks:1});
  assert.equal(readQualificationReport(dir,identity).verdict,'FAILED');
  assert.equal(JSON.parse(fs.readFileSync(path.join(a,'qualification_report.json'))).verdict,'PASSED');
  fs.writeFileSync(path.join(dir,'qualification_report.json'),JSON.stringify({verdict:'PASSED'}));
  assert.equal(readQualificationReport(dir,identity),null);
});

test('component audit recognizes declared runtime entry points without hiding unknown modules',()=>{
  const {analyze}=require('../scripts/audit-components');
  const r=analyze({
    'package.json':JSON.stringify({scripts:{run:'node scripts/run.js',legacy:'node scripts/legacy/old.js'}}),
    'Dockerfile':'HEALTHCHECK CMD ["node","scripts/healthcheck.js"]',
    'scripts/run.js':"const worker=new Worker(path.join(__dirname,'lib','planner-thread.js')); GameRegistry.getProductionModule('toy','policy');",
    'scripts/lib/planner-thread.js':'',
    'scripts/legacy/old.js':'',
    'scripts/healthcheck.js':'',
    'games/toy/manifest.js':"const manifest={id:'toy',adapter:{file:'game-adapter.js'}};",
    'games/toy/production/policy.js':'',
    'src/old.js':"module.exports=require('../core/example');",
    'core/example.js':'',
    'core/unknown.js':''
  });
  const byFile=new Map(r.modules.map(x=>[x.file,x]));
  for(const file of ['scripts/lib/planner-thread.js','scripts/legacy/old.js','scripts/healthcheck.js','games/toy/production/policy.js','src/old.js','core/example.js'])
    assert.equal(byFile.get(file).reachableFromKnownRoot,true,file);
  assert.equal(byFile.get('core/unknown.js').reachableFromKnownRoot,false);
});
