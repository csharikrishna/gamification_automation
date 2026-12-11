'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const http=require('node:http');
const {createStudioServer,listenLocal,requestPath}=require('../scripts/lib/studio-http');
test('local studio serves only declared assets and survives malformed requests',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'studio-http-'));
  fs.mkdirSync(path.join(root,'core'));
  fs.mkdirSync(path.join(root,'src'));
  fs.writeFileSync(path.join(root,'src/game_manager.js'),'window.GameManager={};');
  fs.writeFileSync(path.join(root,'src/private.js'),'private');
  fs.writeFileSync(path.join(root,'index.html'),'<script src="core/public.js"></script><script src="src/game_manager.js"></script>');
  fs.writeFileSync(path.join(root,'core/public.js'),'window.ready=true;');
  fs.writeFileSync(path.join(root,'.env'),'secret');
  fs.writeFileSync(path.join(root,'core/private.js'),'private');
  const {server,port}=await listenLocal(createStudioServer(root,{frame:(req,res)=>{res.writeHead(204);res.end();}}));
  t.after(async()=>{server.closeAllConnections?.();await new Promise(resolve=>server.close(resolve));fs.rmSync(root,{recursive:true,force:true});});
  function request(target,method='GET',headers={}){
    return new Promise((resolve,reject)=>{
      const req=http.request({host:'127.0.0.1',port,path:target,method,headers},res=>{
        let body='';res.on('data',c=>body+=c);res.on('end',()=>resolve({status:res.statusCode,body,headers:res.headers}));
      });req.on('error',reject);req.end();
    });
  }
  assert.equal((await request('/')).status,200);
  assert.equal((await request('/core/public.js?cache=1')).body,'window.ready=true;');
  assert.equal((await request('/core/public.js','HEAD')).body,'');
  assert.equal((await request('/.env')).status,404);
  assert.equal((await request('/core/private.js')).status,404);
  assert.equal((await request('/src/game_manager.js')).status,200);
  assert.equal((await request('/src/private.js')).status,404);
  assert.equal((await request('/%ZZ')).status,400);
  assert.equal((await request('/core/%2e%2e/.env')).status,400);
  assert.equal((await request('/core%5cpublic.js')).status,400);
  assert.equal((await request('/','GET',{Host:'untrusted.example:'+port})).status,403);
  assert.equal((await request('/frame','POST',{Origin:'https://untrusted.example'})).status,403);
  assert.equal((await request('/frame','POST',{Origin:'http://127.0.0.1:'+port})).status,204);
  assert.equal((await request('/core/public.js','POST')).status,405);
  assert.equal((await request('/')).status,200);
});
test('path parser rejects malformed and non-local targets',()=>{
  for(const name of ['/%','//other','http://other/','/../x','/a/%00','/a/%5c'])
    assert.throws(()=>requestPath(name));
  assert.equal(requestPath('/assets/file?x=1'),'assets/file');
});

test('production shell is served only by a render server and excludes preview code',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'studio-render-shell-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  fs.writeFileSync(path.join(root,'index.html'),'<canvas id="simCanvas"></canvas><script src="core/registry.js"></script><script src="studio/studio.js"></script>');
  const a=await listenLocal(createStudioServer(root));
  const b=await listenLocal(createStudioServer(root,{frame(){},finish(){}}));
  try{
    assert.equal((await fetch('http://127.0.0.1:'+a.port+'/render.html')).status,404);
    const url='http://127.0.0.1:'+b.port+'/render.html';
    const res=await fetch(url);assert.equal(res.status,200);
    const html=await res.text();assert.ok(html.includes('core/registry.js'));
    assert.ok(!html.includes('simCanvas'));assert.ok(!html.includes('studio/studio.js'));
    assert.equal((await fetch(url,{method:'HEAD'})).status,200);
  }finally{
    for(const {server} of [a,b]){server.closeAllConnections?.();await new Promise(resolve=>server.close(resolve));}
  }
});
