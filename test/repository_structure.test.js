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
