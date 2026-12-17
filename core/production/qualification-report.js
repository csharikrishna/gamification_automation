'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {sourceIdentity}=require('./source-identity');
const REPORT_NAME='qualification_report.json';
const scope='locked_multi_race_12_gate';
function matchesSource(report,identity){
  if(!report||!identity||identity.dirty!==false||report.schemaVersion!==1||report.scope!==scope)return false;
  const start=report.sourceStart,end=report.sourceEnd;
  return [start,end].every(s=>s?.dirty===false&&s.commit===identity.commit&&s.tree===identity.tree)&&
    /^[0-9a-f]{40}$/i.test(identity.commit)&&/^[0-9a-f]{40}$/i.test(identity.tree);
}
function writeQualificationReport(workDir,outputDir,report){
  const text=JSON.stringify({schemaVersion:1,scope,...report},null,2)+'\n';
  fs.writeFileSync(path.join(workDir,REPORT_NAME),text,{flag:'wx'});
  // This compatibility summary is intentionally replaced; the run record is not.
  const file=path.join(outputDir,REPORT_NAME),tmp=file+'.'+randomUUID()+'.tmp';
  try{fs.writeFileSync(tmp,text,{flag:'wx'});fs.renameSync(tmp,file);}
  finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
}
function readQualificationReport(outputDir,identity){
  try{
    const report=JSON.parse(fs.readFileSync(path.join(outputDir,REPORT_NAME),'utf8'));
    const current=identity||sourceIdentity(path.resolve(__dirname,'../..'));
    if(!matchesSource(report,current)||!['PASSED','FAILED'].includes(report.verdict))return null;
    if(report.verdict==='PASSED'&&(report.totalChecks!==12||report.passedChecks!==12||
      Object.keys(report.checklist||{}).length!==12||Object.values(report.checklist).some(v=>v!=='PASSED')))return null;
    return report;
  }catch{return null;}
}
module.exports={writeQualificationReport,readQualificationReport,matchesSource};
