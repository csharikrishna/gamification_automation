'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {backup}=require('node:sqlite');
const {loadEnv}=require('../core/utilities/env');
const {CreativeMemory}=require('../core/ai-director/creative-memory');
async function main(args){
  loadEnv();
  if(args.length!==0&&!(args.length===2&&args[0]==='--backup'))throw new Error('Use ideas:status or ideas:backup -- PATH.sqlite');
  const memory=new CreativeMemory();
  try{
    if(args.length){
      const destination=path.resolve(args[1]);
      if(destination===path.resolve(memory.file)||fs.existsSync(destination))throw new Error('Backup destination must be new');
      fs.mkdirSync(path.dirname(destination),{recursive:true});
      const fd=fs.openSync(destination,'wx');fs.closeSync(fd);
      try{await backup(memory.db,destination);
        const {DatabaseSync}=require('node:sqlite');const verify=new DatabaseSync(destination);
        try{if(verify.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw new Error('Backup integrity check failed');}finally{verify.close();}
        console.log('Verified creative memory backup: '+destination);
      }catch(e){try{fs.unlinkSync(destination);}catch{}throw e;}
    }else console.log(JSON.stringify({database:memory.file,...memory.stats(),recentRace:memory.recent('race',10),recentMarble:memory.recent('marble',10)},null,2));
  }finally{memory.close();}
}
main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1;});
