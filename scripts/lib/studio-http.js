'use strict';
// Shared local-only Studio and renderer HTTP boundary. Never serve a repository directory.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const MIME = Object.freeze({'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8','.jsonl':'application/x-ndjson; charset=utf-8','.woff2':'font/woff2'});
function publicFiles(root) {
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
  const files=new Set(['index.html','data/history.jsonl',
    'assets/fonts/inter-latin-wght-normal.woff2','assets/fonts/inter-latin-ext-wght-normal.woff2']);
  for(const m of html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)=["']([^"']+)["']/gi)){
    const name=m[1];
    if((name==='src/game_manager.js'||/^(?:core|games|studio)\/[a-zA-Z0-9_./-]+\.(?:js|css)$/.test(name)) &&
      name.split('/').every(part=>part && part!=='.' && part!=='..')) files.add(name);
  }
  return files;
}
// Build the production shell from the same synchronized script manifest as Studio.
// Do not initialize a second interactive simulation, audio context or animation loop.
function renderDocument(html,allowed){
  const scripts=[];
  for(const match of html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>\s*<\/script>/gi)){
    const name=match[1];
    if(name==='studio/studio.js')continue;
    if(!allowed.has(name))throw new Error('Unregistered production script: '+name);
    scripts.push('<script src="'+name+'"></script>');
  }
  if(!scripts.length)throw new Error('Missing production scripts');
  const css=allowed.has('studio/studio.css')?'<link rel="stylesheet" href="studio/studio.css">':'';
  return '<!doctype html><html lang="en"><head><meta charset="UTF-8">'+css+
    '</head><body>'+scripts.join('\n')+'</body></html>';
}
function requestPath(url) {
  if(typeof url!=='string'||!url.startsWith('/')||url.startsWith('//')) throw new Error('Invalid request target');
  const name=decodeURIComponent(url.split('?')[0].slice(1));
  if(/[\\\x00-\x1f\x7f]/.test(name) || name.split('/').some(part=>part==='.'||part==='..'))
    throw new Error('Invalid request path');
  return name||'index.html';
}
function localHost(host, port) {
  return typeof host==='string' && (host==='127.0.0.1:'+port || host==='localhost:'+port);
}
function createStudioServer(rootDir, routes={}) {
  const root=fs.realpathSync(rootDir);
  const allowed=publicFiles(root);
  const production=typeof routes.frame==='function'&&typeof routes.finish==='function';
  const shell=production?Buffer.from(renderDocument(fs.readFileSync(path.join(root,'index.html'),'utf8'),allowed)):null;
  return http.createServer((req,res)=>{
    const send=(status,body='')=>{res.writeHead(status,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(body);};
    if(!localHost(req.headers.host,req.socket.localPort)) return send(403,'Forbidden host');
    let name;
    try{name=requestPath(req.url);}catch{return send(400,'Bad request');}
    if(req.method==='POST' && Object.hasOwn(routes,name)){
      if(req.headers['sec-fetch-site']==='cross-site' ||
        (req.headers.origin && req.headers.origin!=='http://'+req.headers.host)) return send(403,'Forbidden origin');
      Promise.resolve().then(()=>routes[name](req,res)).catch(()=>{
        if(!res.headersSent) send(500,'Request failed'); else res.destroy();
      });
      return;
    }
    if(req.method!=='GET' && req.method!=='HEAD') return send(405,'Method not allowed');
    if(name==='favicon.ico') return send(204);
    if(name==='render.html'&&shell){
      res.writeHead(200,{'Content-Type':MIME['.html'],'Content-Length':shell.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
      res.end(req.method==='HEAD'?undefined:shell);return;
    }
    if(!allowed.has(name)) return send(404,'Not found');
    const file=path.resolve(root,name);
    let stat;
    try{
      // Reject symlink aliases, including a symlinked parent directory.
      if(fs.realpathSync(file)!==file) return send(403,'Forbidden');
      stat=fs.statSync(file);
      if(!stat.isFile()) return send(404,'Not found');
    }catch{return send(404,'Not found');}
    const headers={'Content-Type':MIME[path.extname(file)]||'application/octet-stream',
      'Content-Length':stat.size,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
    if(req.method==='HEAD'){res.writeHead(200,headers);res.end();return;}
    const stream=fs.createReadStream(file);
    stream.once('error',()=>{if(!res.headersSent)send(500,'Read failed');else res.destroy();});
    res.once('close',()=>stream.destroy());
    stream.once('open',()=>{res.writeHead(200,headers);stream.pipe(res);});
  });
}
function listenLocal(server,port=0){
  return new Promise((resolve,reject)=>{
    const onError=error=>reject(error);
    server.once('error',onError);
    server.listen(port,'127.0.0.1',()=>{server.removeListener('error',onError);resolve({server,port:server.address().port});});
  });
}
module.exports={createStudioServer,listenLocal,publicFiles,requestPath,localHost,renderDocument};
