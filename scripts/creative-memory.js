'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {backup}=require('node:sqlite');
const {loadEnv}=require('../core/utilities/env');
const {CreativeMemory,marbleIdentity,hash}=require('../core/ai-director/creative-memory');
async function main(args){
  loadEnv();
  if(args.length!==0&&!(args.length===2&&['--backup','--import-marble'].includes(args[0])))throw new Error('Use ideas:status, ideas:backup -- PATH.sqlite or ideas:import-marble -- EVIDENCE_DIR');
  const memory=new CreativeMemory();
  try{
    if(args[0]==='--import-marble'){
      const dir=path.resolve(args[1]);let imported=0,skipped=0;
      for(const name of fs.readdirSync(dir).filter(n=>n.endsWith('.json'))){
        const file=path.join(dir,name);
        if(!fs.lstatSync(file).isFile())continue;
        const evidence=JSON.parse(fs.readFileSync(file,'utf8'));
        const c=evidence.conceptSpec;
        if(!c?.openingHook?.headline||!c?.mode||!Array.isArray(c.competitors)){skipped++;continue;}
        const keys=marbleIdentity(c);
        memory.add({family:'marble',source:'historical',category:c.rules?.courseLayout==='factory_run'?'factory_run':c.mode,
          title:c.openingHook.headline,payload:c,keys,status:'preview',jobKey:'marble-legacy:'+hash(keys),historical:true});
        imported++;
      }
      console.log(JSON.stringify({registered:imported,skipped,note:'Imported as seen concepts, not fresh media certification'},null,2));
    }else if(args.length){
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
