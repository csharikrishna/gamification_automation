'use strict';
// Optional low-frequency diagnostics. No dependencies, no change to encoder or scheduling.
// Samples are observations, not process-tree or true peak measurements.
const os=require('node:os');
const {execFile}=require('node:child_process');
function cpuTotals(cpus=os.cpus()){
  let idle=0,total=0;
  for(const c of cpus){idle+=c.times.idle;for(const v of Object.values(c.times))total+=v;}
  return {idle,total};
}
function cpuPercent(before,after){
  const total=after.total-before.total,idle=after.idle-before.idle;
  return total>0&&idle>=0&&idle<=total?100*(1-idle/total):null;
}
function parseGpuSamples(stdout){
  const rows=[];
  for(const line of String(stdout).trim().split(/\r?\n/)){
    const values=line.split(',').map(v=>v.trim());
    if(values.length!==5||!/^\d+$/.test(values[0]))continue;
    const number=v=>v==='[N/A]'||v==='N/A'||!v||!Number.isFinite(Number(v))?null:Number(v);
    rows.push({index:Number(values[0]),gpuPercent:number(values[1]),encoderPercent:number(values[2]),
      usedMiB:number(values[3]),totalMiB:number(values[4])});
  }
  return rows;
}
function gpuQuery(){
  return new Promise(resolve=>execFile('nvidia-smi',['--query-gpu=index,utilization.gpu,utilization.encoder,memory.used,memory.total',
    '--format=csv,noheader,nounits'],{timeout:1500,maxBuffer:16384,windowsHide:true},(error,stdout)=>resolve(error?null:parseGpuSamples(stdout))));
}
function startResourceSampler({enabled=process.env.RENDER_PROFILE_RESOURCES==='1',intervalMs=2000,queryGpu=gpuQuery}={}){
  if(!enabled)return {mark(){},stop:async()=>null};
  const started=Date.now(),initialCpu=process.cpuUsage();
  let prev=cpuTotals(),timer=null,inflight=null,stopped=false,gpuAvailable=true,final=null;
  const MAX_TIMELINE=512,events=[],observations=[];let phase='startup',droppedSamples=0,intervalWeight=0,weightedCpu=0;
  const append=(list,value)=>{if(list.length<MAX_TIMELINE)list.push(value);else droppedSamples++;};
  const summary={samples:0,cpuIntervals:0,cpuPercentSum:0,maxSystemCpuPercent:0,minFreeRamBytes:os.freemem(),
    maxSampledNodeRssBytes:0,gpus:{},gpuSamples:0};
  function sample(){
    const next=cpuTotals(),pct=cpuPercent(prev,next),weight=next.total-prev.total;prev=next;
    if(pct!==null&&weight>0){weightedCpu+=pct*weight;intervalWeight+=weight;}
    const record={elapsedMs:Date.now()-started,phase,cpuPercent:pct,freeRamBytes:os.freemem(),nodeRssBytes:process.memoryUsage().rss,gpus:null};
    append(observations,record);
    if(pct!==null){summary.cpuIntervals++;summary.cpuPercentSum+=pct;summary.maxSystemCpuPercent=Math.max(summary.maxSystemCpuPercent,pct);}
    summary.samples++;summary.minFreeRamBytes=Math.min(summary.minFreeRamBytes,os.freemem());
    summary.maxSampledNodeRssBytes=Math.max(summary.maxSampledNodeRssBytes,process.memoryUsage().rss);
    if(gpuAvailable&&!inflight){
      inflight=Promise.resolve().then(queryGpu).then(rows=>{
        if(!rows?.length){gpuAvailable=false;return;}
        record.gpus=rows;summary.gpuSamples++;
        for(const r of rows){
          const g=summary.gpus[r.index]||(summary.gpus[r.index]={maxGpuPercent:null,maxEncoderPercent:null,maxUsedMiB:null,totalMiB:r.totalMiB});
          for(const [key,value] of [['maxGpuPercent',r.gpuPercent],['maxEncoderPercent',r.encoderPercent],['maxUsedMiB',r.usedMiB]])
            if(value!==null)g[key]=Math.max(g[key]??0,value);
        }
      }).catch(()=>{gpuAvailable=false;}).finally(()=>{inflight=null;});
    }
  }
  sample();timer=setInterval(sample,Math.max(1000,intervalMs));timer.unref?.();
  return {mark(name){if(!stopped&&typeof name==='string'&&name.length<=80){phase=name;append(events,{phase,elapsedMs:Date.now()-started});}},async stop(){
    if(final)return final;
    if(!stopped){stopped=true;clearInterval(timer);sample();}
    if(inflight)await inflight;
    final={elapsedMs:Date.now()-started,samples:summary.samples,cpuIntervals:summary.cpuIntervals,
      meanSampledSystemCpuPercent:intervalWeight?weightedCpu/intervalWeight:null,
      phaseEvents:events,observations,droppedSamples,
      maxSampledSystemCpuPercent:summary.cpuIntervals?summary.maxSystemCpuPercent:null,
      totalRamBytes:os.totalmem(),minSampledFreeRamBytes:summary.minFreeRamBytes,maxSampledNodeRssBytes:summary.maxSampledNodeRssBytes,
      nodeCpuDeltaMicros:process.cpuUsage(initialCpu),gpuSamples:summary.gpuSamples,gpus:summary.gpus,
      scope:'System-wide CPU/RAM and NVIDIA device-wide GPU observations, Node-only RSS/CPU. Sampling can miss peaks and synchronous phases.'};
    return final;
  }};
}
module.exports={startResourceSampler,cpuTotals,cpuPercent,parseGpuSamples};
