// Core Media Validator
// Performs byte-level, bitstream, codec, container duration, exact frame count, and loudness verification using FFmpeg argument arrays and streaming SHA-256 hashing.

const fs = require('fs');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

class MediaValidator {
  // Streams SHA-256 calculation for large video files without loading entire buffer into RAM
  static calculateSha256(filePath) {
    return new Promise((resolve, reject) => {
      const hash = crypto.createHash('sha256');
      const stream = fs.createReadStream(filePath);
      stream.on('data', chunk => hash.update(chunk));
      stream.on('end', () => resolve(hash.digest('hex')));
      stream.on('error', reject);
    });
  }

  // Verifies that FFmpeg can decode every video and audio packet in the MP4 without error using argument arrays
  static verifyBitstream(filePath) {
    if (!fs.existsSync(filePath)) {
      return { decodable: false, error: `File not found: ${filePath}` };
    }

    try {
      const res = spawnSync('ffmpeg', ['-nostdin','-xerror','-v', 'error', '-i', filePath, '-f', 'null', '-'], { encoding: 'utf8',timeout:300000,maxBuffer:8*1024*1024 });
      if (res.error || res.status !== 0 || (res.stderr && res.stderr.trim().length > 0)) {
        return {
          decodable: false,
          error: `FFmpeg decode failed: ${res.stderr || `exit code ${res.status}`}`
        };
      }
      return { decodable: true, error: null };
    } catch (err) {
      return {
        decodable: false,
        error: `FFmpeg execution error: ${err.message}`
      };
    }
  }

  // A decodable stream can contain black frames. The Marble Lab production
  // contract disallows fades to black, including single-frame interruptions.
  static parseBlackIntervals(log) {
    const intervals=[];
    const re=/black_start:([-+\d.eE]+)\s+black_end:([-+\d.eE]+)\s+black_duration:([-+\d.eE]+)/g;
    for (const m of String(log||'').matchAll(re)) {
      const [start,end,duration]=m.slice(1).map(Number);
      if ([start,end,duration].every(Number.isFinite)) intervals.push({start,end,duration});
    }
    return intervals;
  }

  static scanBlackFrames(filePath) {
    return this.scanVisualDiagnostics(filePath, { black: true }).blackFrameScan;
  }

  // Near-static pixels are a creative-review signal, not proof of a frozen simulation.
  static parseLowMotionIntervals(log, videoDuration) {
    const intervals = [];
    let start = null;
    for (const match of String(log || '').matchAll(/lavfi\.freezedetect\.freeze_(start|end):\s*([-+\d.eE]+)/g)) {
      const time = Number(match[2]);
      if (!Number.isFinite(time)) continue;
      if (match[1] === 'start') start = time;
      else if (start !== null && time >= start) {
        intervals.push({ start, end: time, duration: time - start });
        start = null;
      }
    }
    if (start !== null && Number.isFinite(videoDuration) && videoDuration >= start) {
      intervals.push({ start, end: videoDuration, duration: videoDuration - start });
    }
    return intervals;
  }

  static scanLowMotion(filePath, videoDuration) {
    return this.scanVisualDiagnostics(filePath, { motion: true, videoDuration }).lowMotionScan;
  }

  static parseProgressFrames(output) {
    const lines=String(output||'').trim().split(/\r?\n/);
    if(lines.at(-1)!=='progress=end')return null;
    const values=lines.filter(l=>/^frame=\s*\d+$/.test(l));
    return values.length?Number(values.at(-1).split('=')[1]):null;
  }

  static parseLoudness(log){
    const loud=String(log||'').match(/Integrated loudness:\s+I:\s+([-0-9.]+)\s+LUFS/i);
    const peak=String(log||'').match(/True peak:\s+Peak:\s+([-0-9.]+)\s+dBFS/i);
    return {loudnessLufs:loud?Number(loud[1]):null,truePeakDbtp:peak?Number(peak[1]):null,loudnessStatus:loud?'MEASURED':'NOT_MEASURED'};
  }

  // Both detectors are pass-through filters. For an exact one-video/one-audio
  // container, decode both streams and measure loudness in that same strict pass.
  static scanVisualDiagnostics(filePath, { black = false, motion = false, videoDuration, fps, audio = false } = {}) {
    if (!black && !motion) return { blackFrameScan: null, lowMotionScan: null };
    const filters = [];
    if (black) filters.push('blackdetect=d=0:pix_th=0.025:pic_th=0.98');
    if (motion) filters.push('freezedetect=n=-50dB:d=0.7');
    const res = spawnSync('ffmpeg', ['-hide_banner','-nostdin','-xerror', '-nostats', '-loglevel', 'level+info', '-i', filePath,
      '-map', '0:v:0', ...(audio?['-map','0:a:0','-af','ebur128=peak=true:framelog=verbose']:['-an']),
      '-vf', filters.join(','), '-progress','pipe:1','-f', 'null', '-'],
      { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, timeout: 180000 });
    if (res.status !== 0 || res.error || /\[(?:error|fatal|panic)\]/i.test(res.stderr||'')) throw new Error('Visual diagnostics scan failed: ' + (res.error?.message || res.stderr || res.status));
    const exactFrameCount=this.parseProgressFrames(res.stdout);
    if(!Number.isInteger(exactFrameCount)||exactFrameCount<1)throw new Error('Visual diagnostics missing completed frame count');
    if(!Number.isFinite(videoDuration)&&Number.isFinite(fps)&&fps>0)videoDuration=exactFrameCount/fps;
    return {
      exactFrameCount,
      ...(audio?{audioDiagnostics:this.parseLoudness(res.stderr)}:{}),
      blackFrameScan: black ? { verified: true, intervals: this.parseBlackIntervals(res.stderr),
        pixelThreshold: 0.025, pictureThreshold: 0.98 } : null,
      lowMotionScan: motion ? { verified: true, intervals: this.parseLowMotionIntervals(res.stderr, videoDuration),
        noiseDb: -50, minimumSeconds: 0.7, interpretation: 'CREATIVE_REVIEW_SIGNAL' } : null
    };
  }

  // Inspects FFmpeg container metadata, streams, exact decoded frames, and loudness
  static inspectMedia(filePath,{black=false,motion=false,combine=false}={}) {
    if (!fs.existsSync(filePath)) {
      throw new Error(`Cannot inspect non-existent media: ${filePath}`);
    }

    let ffprobeJson = null;
    try {
      const probeRes = spawnSync('ffprobe', [
        '-v', 'quiet',
        '-print_format', 'json',
        '-show_format',
        '-show_streams',
        filePath
      ], { encoding: 'utf8',timeout:30000,maxBuffer:8*1024*1024 });
      if (probeRes.status === 0 && probeRes.stdout) {
        ffprobeJson = JSON.parse(probeRes.stdout);
      }
    } catch (e) {
      // ffprobe unavailable; fallback to ffmpeg banner inspection
    }

    let durationSeconds = null;
    let videoCodec = null;
    let width = null;
    let height = null;
    let fps = null;
    let audioCodec = null;
    let audioRate = null;
    let audioChannels = null;
    let hasAudio = false;
    let containerFormat = null;
    let timeBase = null;
    let streamStartTime = 0.0;

    if (ffprobeJson) {
      const format = ffprobeJson.format || {};
      containerFormat = format.format_name || 'mp4';
      durationSeconds = format.duration ? parseFloat(format.duration) : null;
      streamStartTime = format.start_time ? parseFloat(format.start_time) : 0.0;

      const videoStream = (ffprobeJson.streams || []).find(s => s.codec_type === 'video');
      if (videoStream) {
        videoCodec = videoStream.codec_name;
        width = videoStream.width;
        height = videoStream.height;
        timeBase = videoStream.time_base;
        if (videoStream.avg_frame_rate && videoStream.avg_frame_rate !== '0/0') {
          const [num, den] = videoStream.avg_frame_rate.split('/').map(Number);
          if (den) fps = num / den;
        } else if (videoStream.r_frame_rate && videoStream.r_frame_rate !== '0/0') {
          const [num, den] = videoStream.r_frame_rate.split('/').map(Number);
          if (den) fps = num / den;
        }
      }

      const audioStream = (ffprobeJson.streams || []).find(s => s.codec_type === 'audio');
      if (audioStream) {
        hasAudio = true;
        audioCodec = audioStream.codec_name;
        audioRate = audioStream.sample_rate ? parseInt(audioStream.sample_rate, 10) : null;
        audioChannels = audioStream.channels === 2 ? 'stereo' : (audioStream.channels === 1 ? 'mono' : `${audioStream.channels}ch`);
      }
    } else {
      // 1. Stream & container metadata inspection via FFmpeg
      const res = spawnSync('ffmpeg', ['-nostdin','-i', filePath], { encoding: 'utf8',timeout:30000,maxBuffer:8*1024*1024 });
      const text = (res.stderr || '') + (res.stdout || '');

      const durMatch = text.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
      durationSeconds = durMatch
        ? Number((parseInt(durMatch[1], 10) * 3600 + parseInt(durMatch[2], 10) * 60 + parseFloat(durMatch[3])).toFixed(2))
        : null;

      // Video stream match: Video: <codec> ... <width>x<height> ... <fps> fps
      const vidMatch = text.match(/Stream\s+#\d+:\d+(?:\[0x\w+\])?(?:\([^)]*\))?:\s*Video:\s*([a-zA-Z0-9_-]+)[^,]*,\s*[^,]+,\s*(\d{3,4})x(\d{3,4})[^,]*,\s*[^,]*\s*(\d+(?:\.\d+)?)\s*fps/i)
        || text.match(/Video:\s*([a-zA-Z0-9_-]+).*?(\d{3,4})x(\d{3,4}).*?(\d+(?:\.\d+)?)\s*fps/i);

      videoCodec = vidMatch ? vidMatch[1].toLowerCase() : null;
      width = vidMatch ? parseInt(vidMatch[2], 10) : null;
      height = vidMatch ? parseInt(vidMatch[3], 10) : null;
      // Strict fps extraction: NEVER default missing fps to 60
      fps = vidMatch ? parseFloat(vidMatch[4]) : null;

      // Audio stream match: Audio: <codec> ... <rate> Hz, <channels>
      const audMatch = text.match(/Stream\s+#\d+:\d+(?:\[0x\w+\])?(?:\([^)]*\))?:\s*Audio:\s*([a-zA-Z0-9_-]+)[^,]*,\s*(\d+)\s*Hz,\s*([a-zA-Z0-9_]+)/i)
        || text.match(/Audio:\s*([a-zA-Z0-9_-]+).*?(\d+)\s*Hz,\s*([a-zA-Z0-9_]+)/i);

      audioCodec = audMatch ? audMatch[1].toLowerCase() : null;
      audioRate = audMatch ? parseInt(audMatch[2], 10) : null;
      audioChannels = audMatch ? audMatch[3] : null;
      hasAudio = !!audMatch;

      // Extract time base, stream start time, container format from ffmpeg text
      const tbnMatch = text.match(/(\d+(?:\.\d+)?)\s*tbn/i);
      timeBase = tbnMatch ? `1/${tbnMatch[1]}` : null;

      const startMatch = text.match(/start:\s*([0-9.]+)/i);
      streamStartTime = startMatch ? parseFloat(startMatch[1]) : 0.0;

      const formatMatch = text.match(/Input #\d+,\s*([^,]+)/i);
      containerFormat = formatMatch ? formatMatch[1].trim() : 'mp4';
    }

    // A strict visual scan already decodes all video frames; count those same frames.
    // Only a known simple stream layout is eligible for the combined decode.
    // Unknown/multiple streams retain the legacy independent integrity pass.
    const streams=ffprobeJson?.streams;
    const combined=combine&&(black||motion)&&Array.isArray(streams)&&streams.length===(hasAudio?2:1)&&
      streams.filter(s=>s.codec_type==='video').length===1&&streams.filter(s=>s.codec_type==='audio').length===(hasAudio?1:0);
    let exactFrameCount=null,fullDecodeVerified=false,visual=null;
    if(black||motion){
      visual=this.scanVisualDiagnostics(filePath,{black,motion,fps,audio:combined&&hasAudio});
      exactFrameCount=visual.exactFrameCount;fullDecodeVerified=true;
    }else{
      const counted=spawnSync('ffmpeg',['-nostdin','-xerror','-v','error','-nostats','-i',filePath,
        '-map','0:v:0','-an','-progress','pipe:1','-f','null','-'],
        {encoding:'utf8',timeout:300000,maxBuffer:8*1024*1024});
      if(counted.status===0&&!counted.error){
        exactFrameCount=this.parseProgressFrames(counted.stdout);
        fullDecodeVerified=Number.isInteger(exactFrameCount)&&exactFrameCount>0;
      }
    }

    // EBU R128 is unchanged. Avoid redundant audio processing for the combined
    // path; no-audio files need no audio-only FFmpeg invocation.
    let loud=visual?.audioDiagnostics||this.parseLoudness(''),loudnessError=null;
    if(hasAudio&&!combined){
      // Only the summary is parsed. A failed measurement is reported as
      // such, not as a loud file.
      const res=spawnSync('ffmpeg',['-nostdin','-xerror','-nostats','-i',filePath,'-map','0:a:0','-vn',
        '-af','ebur128=peak=true','-f','null','-'],{encoding:'utf8',timeout:180000,maxBuffer:8*1024*1024});
      if(res.status===0&&!res.error)loud=this.parseLoudness(res.stderr);
      else loudnessError=res.error?.code||res.error?.message||'ffmpeg exit '+res.status;
    }

    return {
      durationSeconds,
      videoCodec,
      width,
      height,
      fps,
      exactFrameCount,
      fullDecodeVerified,
      fullBitstreamVerified:!!combined&&fullDecodeVerified,
      validationPass:combined?'combined_av':'separate',
      ...(visual?{blackFrameScan:visual.blackFrameScan,lowMotionScan:visual.lowMotionScan}:{}),
      containerFormat,
      timeBase,
      streamStartTime,
      hasAudio,
      audioCodec,
      audioRate,
      audioChannels,
      ...loud,
      ...(loudnessError?{loudnessError}:{})
    };
  }

  // Comprehensive inspection against expected container specifications
  static async validateVideoFile(filePath, expected = {}) {
    if (!fs.existsSync(filePath)) {
      throw new Error(`Media validation failed: File does not exist at ${filePath}`);
    }

    const stat = fs.statSync(filePath);
    if (stat.size < (expected.minSizeBytes || 50000)) {
      throw new Error(`Media validation failed: File size too small (${stat.size} bytes).`);
    }

    const info=this.inspectMedia(filePath,{black:!!expected.rejectBlackFrames,motion:!!expected.scanLowMotion,combine:true});
    if(!info.fullBitstreamVerified){
      const bitstream=this.verifyBitstream(filePath);
      if(!bitstream.decodable)throw new Error('Media validation failed: Corrupted bitstream: '+bitstream.error);
    }
    if(!info.fullDecodeVerified)throw new Error('Media validation failed: incomplete decoded frame count');

    // Strict Frame Rate Verification (Never defaulted)
    if (info.fps === null) {
      throw new Error(`Media validation failed: Could not determine valid video frame rate.`);
    }
    if (expected.fps && Math.abs(info.fps - expected.fps) > 0.5) {
      throw new Error(`Media validation failed: FPS ${info.fps} deviates from expected ${expected.fps}`);
    }

    // Video Codec Verification
    if (expected.videoCodec) {
      const expVc = expected.videoCodec.toLowerCase();
      const actualVc = (info.videoCodec || '').toLowerCase();
      const matches = actualVc.includes(expVc) || (expVc === 'h264' && actualVc.includes('avc1'));
      if (!matches) {
        throw new Error(`Media validation failed: Video codec "${info.videoCodec}" does not match expected "${expected.videoCodec}"`);
      }
    }

    // Audio Codec & Presence Verification
    if (expected.requireAudio) {
      if (!info.hasAudio) {
        throw new Error(`Media validation failed: Expected audio stream, but no audio stream found.`);
      }
      if (expected.audioCodec) {
        const expAc = expected.audioCodec.toLowerCase();
        const actualAc = (info.audioCodec || '').toLowerCase();
        const matches = actualAc.includes(expAc) || (expAc === 'aac' && actualAc.includes('mp4a'));
        if (!matches) {
          throw new Error(`Media validation failed: Audio codec "${info.audioCodec}" does not match expected "${expected.audioCodec}"`);
        }
      }
      if (expected.minAudioRate && (!Number.isFinite(info.audioRate) || info.audioRate < expected.minAudioRate)) {
        throw new Error(`Media validation failed: Audio sample rate ${info.audioRate}Hz is below minimum ${expected.minAudioRate}Hz`);
      }
    }

    // Duration Contract Verification
    if (expected.targetDuration) {
      if (!Number.isFinite(info.durationSeconds)) {
        throw new Error('Media validation failed: Could not determine valid container duration.');
      }
      const tol = expected.durationTolerance || 0.6;
      if (Math.abs(info.durationSeconds - expected.targetDuration) > tol) {
        throw new Error(
          `Media validation failed: Output duration ${info.durationSeconds}s deviates from target ${expected.targetDuration}s (tolerance: ±${tol}s)`
        );
      }
    }

    // Exact Decoded Frame Count Verification
    if (expected.minFrames) {
      if (info.exactFrameCount === null) {
        throw new Error(`Media validation failed: Could not count decoded frames in video bitstream.`);
      }
      if (info.exactFrameCount < expected.minFrames) {
        throw new Error(
          `Media validation failed: Decoded frame count ${info.exactFrameCount} is below minimum requirement of ${expected.minFrames} frames`
        );
      }
    }

    // Resolution Verification
    if (expected.resolution) {
      const [expW, expH] = expected.resolution.split('x').map(Number);
      if (info.width !== expW || info.height !== expH) {
        throw new Error(
          `Media validation failed: Resolution ${info.width}x${info.height} does not match expected ${expected.resolution}`
        );
      }
    }

    // Loudness Measurement Requirement
    if (expected.requireLoudness && (info.loudnessStatus !== 'MEASURED' || !Number.isFinite(info.loudnessLufs))) {
      throw new Error(`Media validation failed: Audio loudness could not be measured via EBU R128.`);
    }

    if (expected.requireTruePeak && !Number.isFinite(info.truePeakDbtp)) {
      throw new Error('Media validation failed: true peak could not be measured' + (info.loudnessError ? ' (' + info.loudnessError + ')' : ''));
    }
    if (expected.requireTruePeak && info.truePeakDbtp > -1) {
      throw new Error('Media validation failed: true peak ' + info.truePeakDbtp + ' dBTP is above -1 dBTP');
    }
    const {blackFrameScan,lowMotionScan}=info;
    if (blackFrameScan?.intervals.length) throw new Error('Unexpected black frames: '+JSON.stringify(blackFrameScan.intervals));
    const sha256 = await this.calculateSha256(filePath);

    return {
      valid: true,
      filePath,
      fileSizeBytes: stat.size,
      fileSizeMb: Number((stat.size / 1024 / 1024).toFixed(2)),
      durationSeconds: info.durationSeconds,
      videoCodec: info.videoCodec,
      width: info.width,
      height: info.height,
      fps: info.fps,
      exactFrameCount: info.exactFrameCount,
      containerFormat: info.containerFormat,
      timeBase: info.timeBase,
      streamStartTime: info.streamStartTime,
      hasAudio: info.hasAudio,
      audioCodec: info.audioCodec,
      audioRate: info.audioRate,
      audioChannels: info.audioChannels,
      loudnessLufs: info.loudnessLufs,
      truePeakDbtp: info.truePeakDbtp,
      loudnessStatus: info.loudnessStatus,
      sha256,
      bitstreamVerified: true,
      validationPass:info.validationPass,
      ...(blackFrameScan ? { blackFrameScan } : {}),
      ...(lowMotionScan ? { lowMotionScan } : {})
    };
  }
}

module.exports = { MediaValidator };
