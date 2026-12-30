'use strict';
// A lock file holding the owner's PID. A lock left behind by a process that
// no longer exists (a hard kill, a power cut) is reclaimed, so unattended
// runs recover by themselves; a lock held by a live process is respected.
const fs=require('node:fs');

function alive(pid){
  if(!Number.isInteger(pid)||pid<=0)return false;
  try{process.kill(pid,0);return true;}catch(e){return e.code==='EPERM';}
}
function acquireLock(file,{isAlive=alive}={}){
  for(let attempt=0;attempt<2;attempt++){
    try{const fd=fs.openSync(file,'wx');fs.writeSync(fd,String(process.pid));fs.closeSync(fd);return {file,reclaimed:attempt>0};}
    catch(e){
      if(e.code!=='EEXIST')throw e;
      const pid=Number(String(fs.readFileSync(file,'utf8')).trim());
      if(pid===process.pid||isAlive(pid))throw Object.assign(new Error(`Locked by running process ${pid}: ${file}`),{code:'LOCKED'});
      fs.unlinkSync(file);
    }
  }
  throw Object.assign(new Error('Could not acquire lock '+file),{code:'LOCKED'});
}
function releaseLock(file){
  try{if(String(fs.readFileSync(file,'utf8')).trim()===String(process.pid))fs.unlinkSync(file);}catch(e){if(e.code!=='ENOENT')throw e;}
}
module.exports={acquireLock,releaseLock,alive};
