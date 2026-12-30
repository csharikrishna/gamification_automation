'use strict';
// Genre performance dashboard from the video register.
//
//   npm run analytics:genres [-- --out output/analytics]
//
// Writes genre-report.html (open in a browser), genre-report.csv and genre-report.json.
// Numbers come only from imported platform statistics (npm run omnipost -- stats);
// with none imported the page says so instead of showing estimates.
const fs=require('node:fs');
const path=require('node:path');
const {loadEnv}=require('../core/utilities/env');
const {VideoRegister}=require('../core/production/video-register');
const {genreReport}=require('../core/analytics/genre-report');
const {performanceWeights}=require('../core/analytics/genre-weights');
const {formats}=require('./lib/mixed-duration-plan');

const LABELS={game:'Game',mode:'Mode',format:'Format',durationProfile:'Duration profile',durationBand:'Length',rounds:'Rounds',
  hookStyle:'Hook style',musicStyle:'Music',finishType:'Finish type',path:'Production path',key:'Full genre'};
const VERDICT={do_more:'Do more',keep:'Keep',rethink:'Rethink',keep_testing:'Keep testing'};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(v,d=0)=>Number.isFinite(v)?v.toLocaleString('en-US',{maximumFractionDigits:d,minimumFractionDigits:d}):'—';
const csvCell=v=>{const s=v==null?'':String(v);return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};

function bar(value,max,label){
  if(!Number.isFinite(value)||!(max>0))return '<span class="none">no data</span>';
  const w=Math.max(1,Math.round(value/max*100));
  return `<span class="bar" title="${esc(label)}"><span style="width:${w}%"></span></span>`;
}
function section(dim,rows){
  const maxViews=Math.max(0,...rows.map(r=>r.medianViews).filter(Number.isFinite));
  const maxPct=Math.max(0,...rows.map(r=>r.medianAvgPercentageViewed).filter(Number.isFinite));
  return `<section><h2>${esc(LABELS[dim]||dim)}</h2><table><thead><tr><th>${esc(LABELS[dim]||dim)}</th><th class="n">Made</th><th class="n">Measured</th>
<th>Median views</th><th class="n"></th><th>Median avg. % viewed</th><th class="n"></th><th class="n">Stayed to watch</th><th class="n">Avg. view (s)</th><th>Views</th><th>Retention</th></tr></thead><tbody>
${rows.map(r=>`<tr><td>${esc(r.value)}</td><td class="n">${r.made}</td><td class="n">${r.measured}</td>
<td>${bar(r.medianViews,maxViews,`${r.value}: median ${fmt(r.medianViews)} views over ${r.measured} measured videos`)}</td><td class="n">${fmt(r.medianViews)}</td>
<td>${bar(r.medianAvgPercentageViewed,maxPct,`${r.value}: median ${fmt(r.medianAvgPercentageViewed,1)}% viewed`)}</td><td class="n">${fmt(r.medianAvgPercentageViewed,1)}${Number.isFinite(r.medianAvgPercentageViewed)?'%':''}</td>
<td class="n">${fmt(r.meanStayedToWatchPct,1)}${Number.isFinite(r.meanStayedToWatchPct)?'%':''}</td><td class="n">${fmt(r.meanAvgViewDurationSec,1)}</td>
<td>${VERDICT[r.viewsVerdict]}</td><td>${VERDICT[r.retentionVerdict]}</td></tr>`).join('\n')}
</tbody></table></section>`;
}
function html(report,weights){
  const status={ok:`${report.measuredVideos} measured videos.`,insufficient_data:`Only ${report.measuredVideos} measured videos; verdicts need ${report.minSamples} per group.`,
    no_metrics:'No platform statistics imported yet. Import them with npm run omnipost -- stats, then run this again.'}[report.status];
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Burstpoint genre performance</title><style>
.viz-root{color-scheme:light;--surface-1:#ffffff;--text-primary:#191919;--text-secondary:#666666;--rule:#e4e4e4;--series-1:#257de0}
@media (prefers-color-scheme:dark){:root:where(:not([data-theme="light"])) .viz-root{color-scheme:dark;--surface-1:#191919;--text-primary:#efefef;--text-secondary:#9c9c9c;--rule:#333333;--series-1:#338ced}}
:root[data-theme="dark"] .viz-root{color-scheme:dark;--surface-1:#191919;--text-primary:#efefef;--text-secondary:#9c9c9c;--rule:#333333;--series-1:#338ced}
body{margin:0}.viz-root{background:var(--surface-1);color:var(--text-primary);font:14px/1.45 system-ui,sans-serif;padding:24px;min-height:100vh}
h1{font-size:20px;margin:0 0 4px}h2{font-size:16px;margin:28px 0 8px}.sub{color:var(--text-secondary);margin:0 0 4px}
table{border-collapse:collapse;width:100%;max-width:1200px}th,td{text-align:left;padding:6px 10px;border-bottom:1px solid var(--rule);vertical-align:middle}
th{color:var(--text-secondary);font-weight:600;font-size:12px}td.n,th.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.bar{display:block;width:180px;height:10px}.bar span{display:block;height:10px;background:var(--series-1);border-radius:0 4px 4px 0}
.none{color:var(--text-secondary);font-size:12px}
</style></head><body><main class="viz-root">
<h1>Genre performance</h1>
<p class="sub">Generated ${esc(report.generatedAt)} from the video register. ${report.madeVideos} videos made. ${esc(status)}</p>
<p class="sub">Each post's latest statistics snapshot, summed per video across platforms. Verdicts compare a group's median with the median of all measured videos: Do more at 1.5× or more, Rethink at 0.5× or less, Keep testing under ${report.minSamples} measured videos.</p>
<p class="sub">Production weights for the next batch: ${esc(weights.status==='uniform_no_data'?'uniform (not enough measured videos yet)':Object.entries(weights.weights).map(([k,w])=>k+' '+w).join(', '))}</p>
${Object.entries(report.dimensions).map(([d,rows])=>section(d,rows)).join('\n')}
</main></body></html>
`;
}
function csv(report){
  const head=['dimension','value','made','measured','median_views','total_views','median_avg_percentage_viewed','mean_stayed_to_watch_pct','mean_avg_view_duration_s','views_verdict','retention_verdict'];
  const rows=[head.join(',')];
  for(const [d,list] of Object.entries(report.dimensions))for(const r of list)
    rows.push([d,r.value,r.made,r.measured,r.medianViews,r.totalViews,r.medianAvgPercentageViewed,r.meanStayedToWatchPct,r.meanAvgViewDurationSec,r.viewsVerdict,r.retentionVerdict].map(csvCell).join(','));
  return rows.join('\n')+'\n';
}
function writeReport(register,out){
  const report=genreReport(register);
  const weights=performanceWeights(register,[...new Set(formats().map(f=>f.game==='marble_lab'?'marble_lab:'+f.experience:f.game))]);
  fs.mkdirSync(out,{recursive:true});
  fs.writeFileSync(path.join(out,'genre-report.json'),JSON.stringify({...report,weights},null,2)+'\n');
  fs.writeFileSync(path.join(out,'genre-report.csv'),csv(report));
  fs.writeFileSync(path.join(out,'genre-report.html'),html(report,weights));
  return {out,status:report.status,madeVideos:report.madeVideos,measuredVideos:report.measuredVideos,weights:weights.status};
}
if(require.main===module){
  loadEnv();
  const i=process.argv.indexOf('--out'),out=path.resolve(i>0?process.argv[i+1]:'output/analytics');
  const reg=new VideoRegister();
  try{console.log(JSON.stringify(writeReport(reg,out),null,2));}finally{reg.close();}
}
module.exports={writeReport,html,csv};
