'use strict';
const {compileStory,validateScript}=require('../narrative/shorts-script');
// Shared Gemini client and persisted daily API budget. No API request unless
// the mixed-batch operator explicitly enables AI script direction.
function createScriptWriter(mode,{client,memory}={}){
  if(!['local','ai'].includes(mode))throw Error('Invalid script mode');
  let owned=null,remaining=6,disabled=false;
  if(mode==='ai'&&!client&&process.env.GEMINI_API_KEY){
    try{
      const {GeminiClient}=require('./gemini-client');
      const {CreativeMemory}=require('./creative-memory');
      const {budgetedClient}=require('./creative-director');
      if(!memory){owned=new CreativeMemory();memory=owned;}
      client=budgetedClient(new GeminiClient({timeoutMs:12000}),memory);
    }catch{disabled=true;}
  }
  return {
    async write(rounds,history=[]){
      const fallback=compileStory(rounds,null,'procedural',history);
      if(mode!=='ai'||disabled||!client?.available||remaining<=0)return fallback;
      remaining--;
      try{
        const choices=rounds.map(r=>r.story.slots.map(s=>({kind:s.kind,options:s.options})));
        // No arbitrary model-authored text enters a video or command line.
        // Select approved alternatives to shape the script without false claims.
        const prompt='Direct a short vertical gameplay video. Choose the clearest opening for a first-time viewer: a concrete challenge, plain words, natural reactions and a truthful ending. Prefer options that name what the numbers count. Avoid unexplained jargon. Avoid repeated lines across rounds. Choose only zero-based option indices for every slot in each round. Never add facts, text, timing or events. Return {"choices":[[0,1,...],...]}. Recent openings: '+JSON.stringify(history.slice(-12))+' Options: '+JSON.stringify(choices);
        const response=await client.generateJsonWithRetry(prompt,{temperature:.7,maxOutputTokens:512,
          schema:{type:'OBJECT',properties:{choices:{type:'ARRAY',items:{type:'ARRAY',items:{type:'INTEGER'}}}},required:['choices']}},1);
        if(!Array.isArray(response?.choices)||response.choices.length!==rounds.length||response.choices.some((a,i)=>!Array.isArray(a)||a.length!==choices[i].length))throw Error('Invalid script response');
        const script=compileStory(rounds,response.choices,'gemini');validateScript(rounds,script);
        if(history.includes(script.hook)&&!history.includes(fallback.hook))return fallback;
        return script;
      }catch(e){if(e.fatal||e.budget||!client.available)disabled=true;return fallback;}
    },
    close(){if(owned)owned.close();}
  };
}
module.exports={createScriptWriter};
