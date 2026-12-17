'use strict';
// Conservative inventory, not a dead-code oracle. Read-only by design.
// Run from repository checkout: npm run audit:components -- output/component-audit.json
const fs=require('fs');
const path=require('path');
const {execFileSync}=require('child_process');
const root=path.resolve(__dirname,'..');
function analyze(files) {
  const modules=Object.keys(files).filter(p=>(/^(core|games|src|scripts|orchestrator|studio)\/.*\.js$/.test(p)||p==='render.js')&&!p.includes('/vendor/'));
  const references=new Map(modules.map(p=>[p,[]]));
  const add=(target,from,kind)=>{
    if(!references.has(target)||target===from)return;
    const list=references.get(target);
    if(!list.some(x=>x.from===from&&x.kind===kind))list.push({from,kind});
  };
  function resolve(from,request) {
    const base=request.startsWith('.')?path.posix.normalize(path.posix.join(path.posix.dirname(from),request)):request;
    return [base,base+'.js',base+'/index.js'].find(p=>references.has(p));
  }
  const roots=new Set(['index.html','package.json','Dockerfile','src/README.md','scripts/README.md','orchestrator/README.md']);
  // Supported external entry points are not dead code merely because no
  // first-party module currently imports them.
  for(const file of modules.filter(p=>p.startsWith('src/')))
    add(file,'src/README.md','documented-compatibility');
  for(const file of ['scripts/analyze-marble-lab-experiment.js','scripts/find-vs-seeds.js','scripts/inspect_videos.js','scripts/lib/studio-http.js'])
    add(file,'scripts/README.md','documented-entry');
  add('orchestrator/registry.js','orchestrator/README.md','documented-compatibility');
  const manifestDirs=new Map();
  for(const [file,source] of Object.entries(files)){
    if(!file.endsWith('/manifest.js')||typeof source!=='string')continue;
    const id=source.match(/(?:\bid|["']id["'])\s*:\s*['"]([^'"]+)['"]/);
    if(id)manifestDirs.set(id[1],path.posix.dirname(file));
  }
  for(const [from,source] of Object.entries(files)) {
    if(typeof source!=='string')continue;
    for(const m of source.matchAll(/\brequire\(\s*['"]([^'"]+)['"]\s*\)/g)){
      if(m[1].startsWith('.'))add(resolve(from,m[1]),from,from.startsWith('test/')?'test-import':'require');
    }
    for(const m of source.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)){
      const request=m[1];if(!/^(https?:|\/\/)/.test(request))
        add(resolve(from,request.startsWith('/')?request.slice(1):'./'+request),from,'browser-script');
    }
    // Recognize literal registered policy requests and worker paths only.
    // Arbitrary dynamic expressions remain manual-review candidates.
    for(const m of source.matchAll(/\bgetProductionModule\(\s*['"]([^'"]+)['"]\s*,\s*['"]([a-zA-Z0-9_-]+)['"]\s*\)/g)){
      const dir=manifestDirs.get(m[1]);
      if(dir)add(resolve(from,path.posix.join(dir,'production',m[2]+'.js')),from,'registered-production-policy');
    }
    for(const m of source.matchAll(/\bnew\s+Worker\(\s*path\.join\(\s*__dirname\s*,\s*((?:['"][^'"]+['"]\s*,?\s*)+)\)/g)){
      const segments=[...m[1].matchAll(/['"]([^'"]+)['"]/g)].map(x=>x[1]);
      add(resolve(from,'./'+segments.join('/')),from,'worker-entry');
    }
    if(from==='Dockerfile'){
      for(const m of source.matchAll(/["']((?:scripts|core)\/[\w./-]+\.js)["']/g))
        add(resolve(from,m[1]),from,'docker-command');
    }
    if(from.endsWith('/manifest.js')) {
      // Registry loads manifest modules dynamically and loads their listed
      // browser dependencies/adapters. Record this explicit entry point.
      add(from,'core/engine/registry.js','dynamic-manifest');
      for(const m of source.matchAll(/['"]([^'"]+\.js)['"]/g))
        add(resolve(from,'./'+m[1]),from,'manifest');
    }
    if(from==='package.json'){
      const pkg=JSON.parse(source);
      for(const command of Object.values(pkg.scripts||{})){
        for(const m of command.matchAll(/(?:^|\s)([\w./-]+\.js)(?=\s|$)/g))
          add(resolve(from,m[1].replace(/^\.\//,'')),from,'package-script');
      }
      if(pkg.main)add(resolve(from,pkg.main),from,'package-main');
    }
  }
  const reachable=new Set(roots);
  // Propagate from actual registered roots. Inbound cycles alone are not reachability.
  let changed=true;
  while(changed){changed=false;for(const [target,inbound] of references){if(!reachable.has(target)&&inbound.some(r=>reachable.has(r.from))){reachable.add(target);changed=true;}}}
  const rows=modules.sort().map(file=>{
    const inbound=references.get(file);
    const production=inbound.filter(r=>!r.from.startsWith('test/'));
    const classification=production.length?'referenced':inbound.length?'test-only-reference':'needs-manual-review';
    return {file,classification,reachableFromKnownRoot:reachable.has(file),lines:files[file].replace(/\r?\n$/,'').split(/\r?\n/).length,bytes:files[file].length,inbound};
  });
  return {scope:'tracked JS excluding vendor/external; literal imports, browser/manifest, package, Docker, registered policy, worker and documented compatibility roots; unresolved dynamic calls need manual review',oversized:rows.filter(r=>r.lines>1000).map(({file,lines})=>({file,lines})),unreachableFromKnownRoots:rows.filter(r=>!r.reachableFromKnownRoot).map(r=>r.file),counts:rows.reduce((a,r)=>(a[r.classification]=(a[r.classification]||0)+1,a),{}),modules:rows};
}
function main(){
  const tracked=execFileSync('git',['ls-files','-z'],{cwd:root,encoding:'utf8',maxBuffer:16*1024*1024}).split('\0').filter(Boolean);
  const files={};
  for(const p of tracked){
    if(p.startsWith('external/')||p.includes('/vendor/')||!(/\.(js|html)$/.test(p)||p==='package.json'||p==='Dockerfile'))continue;
    const abs=path.join(root,p);
    if(fs.existsSync(abs))files[p]=fs.readFileSync(abs,'utf8');
  }
  const report=analyze(files);const destination=process.argv[2];
  if(destination){const out=path.resolve(destination);fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');}
  console.log(JSON.stringify({counts:report.counts,oversized:report.oversized,unreachableFromKnownRoots:report.unreachableFromKnownRoots.length,manualReviewFiles:report.unreachableFromKnownRoots},null,2));
  console.log('Unreferenced candidates require manual investigation; nothing is deleted.');
}
if(require.main===module)main();
module.exports={analyze};
