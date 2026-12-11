'use strict';
// Manual publication mapping: videoId + exact evidence path, never seed-only.
// Reuse existing importer and analytics engine; no fake metrics or auto-upload.
const fs=require('fs');
const path=require('path');
const {YouTubeCSVImporter}=require('../core/analytics/youtube-csv-importer');
const {AnalyticsEngine}=require('../core/analytics/analytics-engine');
function loadMappings(file){
  const data=JSON.parse(fs.readFileSync(file,'utf8'));
  if(!Array.isArray(data)||!data.length)throw new Error('Expected nonempty publication mapping array');
  const ids=new Set();
  return data.map(row=>{
    if(typeof row.videoId!=='string'||!row.videoId.trim()||ids.has(row.videoId))throw new Error('Missing or duplicate videoId');
    ids.add(row.videoId);
    const e=JSON.parse(fs.readFileSync(path.resolve(path.dirname(file),row.evidence),'utf8'));
    if(!e.validation?.valid||!e.conceptSpec?.id||!e.presentation||!e.musicPolicy||!e.source?.tree||
       !e.eventHash||!e.validation.sha256)throw new Error('Incomplete render evidence for '+row.videoId);
    return {videoId:row.videoId,conceptId:e.conceptSpec.id,seed:e.seed,mode:e.mode,
      experience:e.experience||'arena',presentation:e.presentation,musicPolicy:e.musicPolicy,
      hookStyle:e.conceptSpec.openingHook?.style,durationProfile:e.conceptSpec.rules?.durationProfile,
      series:e.conceptSpec.series,sourceTree:e.source.tree,eventHash:e.eventHash,
      sha256:e.validation.sha256,renderDuration:e.validation.durationSeconds};
  });
}
function analyze(records,mappings){
  const byId=new Map(mappings.map(m=>[m.videoId,m]));
  const matched=records.filter(r=>byId.has(r.videoId)).map(r=>({...r,...byId.get(r.videoId)}));
  const engine=new AnalyticsEngine();
  const factors=['experience','presentation','musicPolicy','hookStyle'].map(factor=>
    engine.analyzeFactor(matched,factor,{minGroupSize:3}));
  return {matched:matched.length,unmatched:records.filter(r=>!byId.has(r.videoId)).map(r=>r.videoId),
    mappedVideos:mappings.length,factors,
    note:'Observational data only. Compare consistent observation windows and avoid repeated uploads merely to manufacture A/B samples. No causal or retention forecast.'};
}
if(require.main===module){
  try{
    const [csv,mapping,output]=process.argv.slice(2);
    if(!csv||!mapping||!output)throw new Error('Usage: analyze-marble-lab-experiment.js studio.csv publications.json report.json');
    const records=new YouTubeCSVImporter().parseCSV(fs.readFileSync(csv,'utf8'));
    const report=analyze(records,loadMappings(mapping));
    fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
    console.log('Matched actual analytics rows: '+report.matched);
  }catch(error){console.error(error.message);process.exitCode=1;}
}
module.exports={analyze,loadMappings};
