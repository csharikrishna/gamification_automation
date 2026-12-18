'use strict';
// AAC can introduce inter-sample overshoots even when the input is limited.
// Leave headroom after final resampling instead of boosting the loudnorm output.
// Final decoded EBU R128/true-peak validation remains mandatory.
const IMMERSIVE_MASTER_FILTER='acompressor=threshold=0.125:ratio=3:attack=4:release=120:makeup=1,'+
  'loudnorm=I=-14:TP=-3:LRA=9,aresample=48000,alimiter=limit=0.54:attack=5:release=60:level=false:latency=true';
module.exports={IMMERSIVE_MASTER_FILTER};
