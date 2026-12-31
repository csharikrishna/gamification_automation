// Core Render Manager
// Coordinates Headless Chrome frame stepping, canvas streaming, and FFmpeg video encoding.
// Includes security hardening against directory traversal on the local loopback server.

const fs = require('fs');
const path = require('path');
const { createStudioServer, listenLocal } = require('./studio-http');
const { createFrameTransport } = require('./frame-transport');
const crypto = require('crypto');
const { spawn, execSync, execFileSync } = require('child_process');
const puppeteer = require('puppeteer-core');
const { AudioSynthesizer } = require('../audio/audio-mixer');
const { PremiumAudio } = require('../audio/premium-mixer');
const {selectMusicStyle}=require('../audio/music-direction');

// Measured on rendered races: ≈ -14 LUFS integrated, true peak ≤ -1.4 dBTP after AAC. The limiter runs at
// 192 kHz so inter-sample peaks from click transients are caught before encoding.
// The ceiling is a parameter so the true-peak guard can lower it if AAC overshoots.
const CLASSIC_MASTER = {name:'classic_race',limit:0.7,chain:limit=>'acompressor=threshold=0.125:ratio=3:attack=4:release=120:makeup=1,loudnorm=I=-12:TP=-2:LRA=11,volume=1.6dB,aresample=192000,alimiter=limit='+limit+':attack=5:release=50:level=false,aresample=48000'};

// CHROME_BIN wins when set (containers, servers); then the usual install locations.
const CHROME_PATHS = [
  process.env.CHROME_BIN,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].filter(Boolean);

function findChrome() {
  for (const p of CHROME_PATHS) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Google Chrome executable not found. Please install Chrome or set CHROME_BIN.');
}

function chromeArgs() {
  const common = [
    '--window-size=1080,1920',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--font-render-hinting=none'          // identical glyph shapes across machines
  ];
  if (process.platform === 'win32') {
    return common.concat(['--disable-gpu-sandbox', '--use-gl=angle', '--use-angle=d3d11', '--enable-gpu-rasterization', '--enable-zero-copy']);
  }
  // Linux servers/containers: no GPU, small /dev/shm, the container is the sandbox
  return common.concat(['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']);
}

// handleSignals=false: the caller (a long-running worker) owns shutdown, so Puppeteer must not close
// Chrome on SIGTERM/SIGINT — the video in progress has to finish first.
async function createRenderBrowser(customChromePath = null, { handleSignals = true } = {}) {
  const chromePath = customChromePath || findChrome();
  return await puppeteer.launch({
    executablePath: chromePath,
    handleSIGINT: handleSignals,
    handleSIGTERM: handleSignals,
    handleSIGHUP: handleSignals,
    headless: 'new',
    // The whole video is drawn inside one browser call; on CPU-only servers a 40 s video can take
    // well over 5 minutes, so allow up to an hour before Puppeteer gives up.
    protocolTimeout: 60 * 60 * 1000,
    args: chromeArgs()
  });
}

async function closeRenderBrowser(browser) {
  if (browser) {
    try { await browser.close(); } catch (e) {}
  }
}

// One boot contract for both video pipelines. Keep renderer setup independent of UI.
async function prepareRenderPage(browser,{port,width=1080,height=1920,logConsole=false}){
  const page=await browser.newPage(),errors=[];
  const remember=message=>{if(errors.length<8)errors.push(String(message).slice(0,300));};
  page.on('pageerror',error=>remember(error.message));
  page.on('requestfailed',req=>remember('Request failed: '+req.url()));
  page.on('response',res=>{if(res.status()>=400)remember('HTTP '+res.status()+': '+res.url());});
  if(logConsole)page.on('console',msg=>console.log('BROWSER CONSOLE:',msg.text()));
  const assertHealthy=()=>{if(errors.length)throw new Error('Production browser errors: '+errors.join('; '));};
  try{
    await page.setViewport({width,height,deviceScaleFactor:1});
    await page.setCacheEnabled(false);
    const response=await page.goto('http://127.0.0.1:'+port+'/render.html',{waitUntil:'domcontentloaded'});
    if(!response?.ok())throw new Error('Production render page failed to load');
    await page.evaluate(async()=>{
      if(document.fonts?.load){
        await Promise.all(['400','700','800','900'].map(wt=>document.fonts.load(wt+' 48px Inter','AZaz09×+·—')));
        await document.fonts.ready;
      }
    });
    assertHealthy();
    return {page,assertHealthy};
  }catch(error){await page.close().catch(()=>{});throw error;}
}

let _nvencAvailable = null;
let _nvencReason = '';

function detectNvenc() {
  if (_nvencAvailable !== null) return _nvencAvailable;
  try {
    const res = execSync('ffmpeg -encoders', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    if (!res.includes('h264_nvenc')) {
      _nvencAvailable = false;
      _nvencReason = 'h264_nvenc not supported by current FFmpeg build';
      return false;
    }
    // Verify hardware encoding actually succeeds with a real hardware capability probe.
    // A cold GPU on a busy machine can take several seconds to open a session, so allow time and
    // retry once; a spurious failure would silently drop a long-running worker to CPU encoding.
    const probe = () => execSync('ffmpeg -y -f lavfi -i color=c=black:s=256x256:d=0.04 -c:v h264_nvenc -f null -', {
      stdio: 'ignore',
      timeout: 20000
    });
    try { probe(); } catch (first) { probe(); }
    _nvencAvailable = true;
    _nvencReason = 'NVIDIA GPU Accelerated (h264_nvenc verified by hardware probe)';
  } catch (e) {
    _nvencAvailable = false;
    _nvencReason = `h264_nvenc capability probe failed: ${e.message}`;
  }
  return _nvencAvailable;
}

async function renderVideo(options = {}) {
  const productionStarted=Date.now();
  let config = null;

  const stages = [];
  const startStage = (name) => {
    const s = { stage: name, startTime: Date.now(), endTime: null, durationMs: null, status: 'running' };
    stages.push(s);
    return (status = 'ok') => {
      s.endTime = Date.now();
      s.durationMs = s.endTime - s.startTime;
      s.status = status;
    };
  };

  const endConfigStage = startStage('config_prep');

  if (options.config && typeof options.config === 'object') {
    config = { ...options.config };
  } else {
    const configPath = path.resolve(options.config);
    if (!fs.existsSync(configPath)) {
      throw new Error(`Configuration file not found: ${configPath}`);
    }
    config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  }

  if (options.duration) config.durationSeconds = options.duration;
  if (options.fps) config.fps = options.fps;

  const clipStartTime = options.startTime || 0;
  const clipDuration = options.clipDurationSeconds ?? options.duration ?? (config.durationSeconds - clipStartTime);
  if(options.clipDurationSeconds!==undefined&&(options.duration!==undefined||clipStartTime+clipDuration>config.durationSeconds+(options.expectedReplay?1.5:0)+1e-6))throw new Error("Clip duration must not change the simulation deadline");
  if (!Number.isFinite(clipStartTime) || clipStartTime<0 || !Number.isFinite(clipDuration) || clipDuration<=0 ||
      !Number.isInteger(config.fps||60) || (config.fps||60)<1 || (config.fps||60)>120) throw new Error('Invalid render timing');
  const totalFrames = Math.ceil(clipDuration * (config.fps || 60)-(options.clipDurationSeconds!==undefined?1e-7:0));

  const jobId = options.jobId || `job_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
  const configHash = crypto.createHash('sha256').update(JSON.stringify(config)).digest('hex').substring(0, 16);
  const renderProfile = config.durationProfile || (clipDuration <= 15 ? 'QUICK' : clipDuration <= 30 ? 'STANDARD' : 'EXTENDED');

  endConfigStage();

  const outputDir = path.resolve('output');
  if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });

  const outputBaseName = config.id || `sim_${Date.now()}`;
  if(!options.output && (typeof outputBaseName!=='string'||/[\\/\x00-\x1f]/.test(outputBaseName)||outputBaseName==='.'||outputBaseName==='..'))throw new Error('Unsafe default output name');
  const finalMp4Path = options.output
    ? path.resolve(options.output)
    : path.join(outputDir, `${outputBaseName}_1080x1920.mp4`);

  const finalOutputDir = path.dirname(finalMp4Path);
  if (!fs.existsSync(finalOutputDir)) fs.mkdirSync(finalOutputDir, { recursive: true });

  try {
    execSync('ffmpeg -version', { stdio: 'ignore' });
  } catch (err) {
    throw new Error(`FFmpeg is not installed or not in PATH: ${err.message}`);
  }

  const tempVideoMp4 = path.join(outputDir, `temp_${Date.now()}_${Math.random().toString(36).substring(2, 6)}_video.mp4`);
  const tempWavPath = path.join(outputDir, `temp_${Date.now()}_${Math.random().toString(36).substring(2, 6)}_audio.wav`);

  // Encoder. Default is x264 (CPU): measured against a lossless master it gives the same visual quality
  // as the GPU encoder at less than half the file size (CRF 20 medium/animation ≈ VMAF 96, ~5 Mbps vs
  // NVENC ~11 Mbps), and it keeps up with Chrome's frame rate on a multi-core CPU. VIDEO_ENCODER=nvenc
  // trades size for speed on an NVIDIA machine; 'auto' uses NVENC when present.
  const encoderPref = String(options.encoder || process.env.VIDEO_ENCODER || 'x264').toLowerCase();
  const useNvenc = !options.noGpu && (encoderPref === 'nvenc' || encoderPref === 'auto') && detectNvenc();
  if (!useNvenc && encoderPref === 'x264') _nvencReason = 'x264 selected (smaller files at equal quality; VIDEO_ENCODER=nvenc for GPU)';
  const num = (v, d) => (v === undefined || v === null || v === '' ? d : String(v));
  const fpsOut = config.fps || 60;
  const gop = String(fpsOut * 2);                                    // keyframe every 2 s: clean seeking/preview
  const x264Tune = String(options.tune || process.env.VIDEO_TUNE || 'animation');
  const x264Params = options.x264Params || process.env.VIDEO_X264_PARAMS || '';
  const encoderArgs = useNvenc
    ? ['-c:v', 'h264_nvenc', '-preset', 'p7', '-tune', 'hq', '-multipass', 'fullres', '-rc', 'vbr',
       '-cq', num(options.cq ?? process.env.VIDEO_CQ, 26), '-b:v', '0', '-maxrate', options.maxrate || '10M', '-bufsize', '20M',
       '-rc-lookahead', '32', '-bf', '3', '-b_ref_mode', 'middle', '-spatial_aq', '1', '-temporal_aq', '1',
       '-profile:v', 'high', '-g', gop]
    : ['-c:v', 'libx264', '-preset', options.preset || process.env.VIDEO_PRESET || 'medium',
       ...(x264Tune && x264Tune !== 'none' ? ['-tune', x264Tune] : []),
       '-crf', num(options.crf ?? process.env.VIDEO_CRF, 20), '-maxrate', options.maxrate || '12M', '-bufsize', '24M',
       ...(x264Params ? ['-x264-params', x264Params] : []),
       '-profile:v', 'high', '-level', '4.2', '-g', gop];
  // Frames travel from Chrome as JPEG (canvas.toBlob at `quality`). Raw RGBA was measured as an
  // alternative: 8 MB per frame takes 36–370 ms to leave Chrome (fetch or WebSocket) against ~13 ms for
  // the JPEG encode, so it made renders ~10× slower.
  const inputArgs = ['-f', 'image2pipe', '-vcodec', 'mjpeg', '-r', String(fpsOut), '-i', 'pipe:0'];
  // Canvas JPEGs are full-range BT.601; publish standard limited-range BT.709 with matching tags so
  // YouTube/Instagram transcoders and phone players show the exact colours (no washed-out/crushed look).
  const colorArgs = ['-vf', 'scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709:flags=bicubic+accurate_rnd+full_chroma_int,setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709',
    '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];

  console.log('='.repeat(65));
  console.log(`🎬 BURSTPOINT 1080x1920 UNIVERSAL VIDEO RENDERER`);
  console.log(`Job ID:    ${jobId}`);
  console.log(`Game Mode: ${config.gameType || config.type || 'multi_race'}`);
  console.log(`Title:     ${config.title}`);
  console.log(`Duration:  ${clipDuration.toFixed(2)}s (${totalFrames} frames @ ${config.fps || 60} FPS, start: ${clipStartTime}s)`);
  console.log(`Encoder:   ${useNvenc ? 'NVIDIA GPU (h264_nvenc)' : 'CPU x264'}`);
  if (!useNvenc) console.log(`Fallback Reason: ${_nvencReason}`);
  console.log(`Output:    ${finalMp4Path}`);
  console.log('='.repeat(65));

  const endPipelineInit = startStage('pipeline_init');

  const ffmpegVideoProc = spawn('ffmpeg', [
    '-y',
    ...inputArgs,
    ...colorArgs,
    ...encoderArgs,
    tempVideoMp4
  ], {
    // Own process group on Linux/macOS so a terminal Ctrl+C reaches only the worker, which then lets
    // this video finish. If the worker dies, ffmpeg still exits when its stdin pipe closes.
    detached: options.handleSignals === false && process.platform !== 'win32'
  });

  let ffmpegStderr = '';
  ffmpegVideoProc.stderr.on('data', chunk => {
    ffmpegStderr = (ffmpegStderr + chunk.toString()).slice(-16000);   // bounded: long renders log a lot
  });

  // Guard against EPIPE when FFmpeg terminates prematurely
  ffmpegVideoProc.stdin.on('error', () => {});

  const ffmpegVideoClosed = new Promise((resolve, reject) => {
    ffmpegVideoProc.on('close', code => {
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg video encode failed with code ${code}: ${ffmpegStderr.slice(-800)}`));
    });
    ffmpegVideoProc.on('error', err => reject(new Error(`FFmpeg spawn error: ${err.message}`)));
  });
  // If frame generation fails first, this rejects after cleanup kills ffmpeg; nobody awaits it then,
  // and an unhandled rejection would crash a long-running worker.
  ffmpegVideoClosed.catch(() => {});

  let browser = options.browser || null;
  const ownsBrowser = !options.browser;
  let page = null;
  let server = null;

  const cleanupAll = () => {
    try { if (ffmpegVideoProc && !ffmpegVideoProc.killed) ffmpegVideoProc.kill(); } catch (e) {}
    try { if (page && !page.isClosed()) page.close(); } catch (e) {}
    try { if (ownsBrowser && browser) browser.close(); } catch (e) {}
    try { if (server) server.close(); } catch (e) {}
    try { if (fs.existsSync(tempVideoMp4)) fs.unlinkSync(tempVideoMp4); } catch (e) {}
    try { if (fs.existsSync(tempWavPath)) fs.unlinkSync(tempWavPath); } catch (e) {}
  };

  const onSignal = () => {
    cleanupAll();
    process.exit(1);
  };
  // Long-running workers handle signals themselves (finish the current video, then exit)
  const handleSignals = options.handleSignals !== false;
  if (handleSignals) {
    process.on('SIGINT', onSignal);
    process.on('SIGTERM', onSignal);
  }
  const rootDir = path.resolve(__dirname, '../../');

  const sampler=require('./resource-profiler').startResourceSampler();
  try {
    sampler.mark('encoder_and_browser_setup');
    const transport = createFrameTransport(ffmpegVideoProc.stdin,totalFrames);
    server=createStudioServer(rootDir,{frame:(req,res)=>transport.frame(req,res),finish:(req,res)=>transport.finish(req,res)});
    const {port:serverPort}=await listenLocal(server);
    endPipelineInit();

    const endBrowserInit = startStage('browser_init');
    const startTime = Date.now();

    if (!browser) {
      browser = await createRenderBrowser(null, { handleSignals });
    }

    const prepared=await prepareRenderPage(browser,{port:serverPort,logConsole:true});
    page=prepared.page;
    endBrowserInit();

    sampler.mark('frame_generation');
    const endFrameStream = startStage('frame_stream');
    // Run deterministic frame generation in browser via GameManager with bounded backpressure streaming
    const finishData=await page.evaluate(async (simConfig, jpegQuality, clipStartSec, clipDurationSec, renderTheme, requestedFrames, episode) => {
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1920;
      const ctx = canvas.getContext('2d');
      // Off-DOM canvas; the production page has no interactive Studio loop.

      const simConfigWithTheme = { ...simConfig, theme: renderTheme || simConfig.theme || 'dark_arcade' };
      const game = GameManager.createGame(simConfigWithTheme);
      if (typeof game.setTheme === 'function') {
        game.setTheme(simConfigWithTheme.theme);
      }

      const fps = simConfig.fps || 60;
      const dt = 1 / fps;
      const startFrame = Math.floor(clipStartSec * fps);
      const endFrame = startFrame + requestedFrames;

      let pendingUpload = null;
      const work={simulationMs:0,drawMs:0,jpegMs:0,backpressureMs:0,jpegBytes:0,maxJpegBytes:0};

      for (let f = 0; f < endFrame; f++) {
        let measuredAt=performance.now();
        if (typeof game.update === 'function') game.update(dt);
        else if (typeof game.step === 'function') game.step(dt);
        work.simulationMs+=performance.now()-measuredAt;
        if (f >= startFrame) {
          measuredAt=performance.now();
          const local=(f-startFrame)/fps;
          const cue=episode?.cues.find(c=>c.startMs<=local*1000&&local*1000<c.endMs);
          game.render(ctx, { theme: simConfigWithTheme.theme, episode, cue, videoTime:local });
          if(episode)window.drawEpisodeCue(ctx,episode,local,game);

          work.drawMs+=performance.now()-measuredAt;measuredAt=performance.now();
          const blob = await new Promise(resolve => {
            canvas.toBlob(resolve, 'image/jpeg', jpegQuality || 0.82);
          });

          if(!blob)throw new Error('Canvas JPEG encoding failed');
          work.jpegMs+=performance.now()-measuredAt;work.jpegBytes+=blob.size;work.maxJpegBytes=Math.max(work.maxJpegBytes,blob.size);
          measuredAt=performance.now();
          // Enforce bounded backpressure: await previous frame upload before proceeding
          if (pendingUpload) {
            await pendingUpload;
          }

          work.backpressureMs+=performance.now()-measuredAt;
          pendingUpload = fetch('/frame', { method: 'POST', headers:{'X-Frame-Index':String(f-startFrame)}, body: blob,signal:AbortSignal.timeout(60000) })
            .then(res=>{if(!res.ok)throw new Error('Frame upload failed: '+res.status);});
          pendingUpload.catch(()=>{});
        }
      }

      const drainStarted=performance.now();
      if (pendingUpload) {
        await pendingUpload;
      }
      work.finalUploadMs=performance.now()-drainStarted;

      const response=await fetch('/finish',{method:'POST',body:'{}',signal:AbortSignal.timeout(60000)});
      if(!response.ok)throw new Error('Finish upload failed: '+response.status);
      return {
        work,
        events: (typeof game.getEvents === 'function' ? game.getEvents() : (game.events || (game.engine && game.engine.events) || [])),
        winner: (typeof game.getResult === 'function' ? game.getResult()?.winner : game.winner) || null,
        authoritativeResult: typeof game.getResult === 'function' ? game.getResult() : null
      };
    }, config, options.quality || 0.82, clipStartTime, clipDuration, options.theme || config.theme || 'dark_arcade',totalFrames,options.episode);

    prepared.assertHealthy();
    if(options.expectedReplay){
      const hash=v=>crypto.createHash("sha256").update(JSON.stringify(v)).digest("hex");
      if(hash(finishData.events)!==options.expectedReplay.eventHash||hash(finishData.authoritativeResult)!==options.expectedReplay.resultHash)throw Error("Browser replay mismatch against planned game");
    }
    const frameTransport=transport.stats();
    if(frameTransport.failed||!frameTransport.finished||frameTransport.acceptedCount!==totalFrames)throw new Error('Incomplete frame sequence');
    const receivedFrames=frameTransport.acceptedCount;
    sampler.mark('encoder_drain');
    await ffmpegVideoClosed;
    const browserMetrics=await page.metrics().catch(()=>null);
    await page.close();page=null;
    endFrameStream();

    const renderTimeSec = ((Date.now() - startTime) / 1000).toFixed(1);
    sampler.mark('audio_and_mux');
    const audioEvts = finishData?.events || finishData?.audioEvents || [];
    console.log(`\n✅ Frame rendering complete! Captured ${audioEvts.length} audio events.`);
    console.log(`🏆 Result: ${typeof finishData?.winner === 'object' ? finishData?.winner?.name : finishData?.winner || 'Completed'}`);

    let audioDirection=null;
    if (!options.noAudio && audioEvts.length > 0) {
      const endAudio = startStage('audio_synth');
      console.log('🎵 Synthesizing synchronized procedural audio...');
      const audioEvents = audioEvts.map(e => ({
        ...e,
        time: (e.time !== undefined ? e.time : (e.t !== undefined ? e.t : 0)) - clipStartTime
      })).filter(e => e.time >= 0 && e.time <= clipDuration);

      // Games declare their mix in the manifest: audio: 'premium' → modelled impacts, music bed, room
      let audioKind = 'classic';
      try {
        const m = require('../engine/registry').GameRegistry.get(config.gameType);
        if (m && m.audio === 'premium') audioKind = 'premium';
      } catch (err) {
        console.warn(`[RenderManager] Audio profile lookup failed for "${config.gameType}": ${err.message}`);
      }

      const audioOptions={...(config.audio && typeof config.audio==='object'?config.audio:{})};
      if(options.musicStyle){
        audioOptions.musicStyle=selectMusicStyle(options.musicStyle,config.gameType,config.seed);
        audioOptions.musicSeed=config.seed??0;
        if(audioOptions.music===undefined)audioOptions.music='subtle';
      }
      const immersive=typeof audioOptions.musicStyle==='string'&&audioOptions.musicStyle.startsWith('immersive_');
      if(immersive){audioKind='premium';audioOptions.bridge=options.episode?.bridge===true;}
      const synth = audioKind === 'premium' ? new PremiumAudio(48000) : new AudioSynthesizer(44100);
      const hasMusic=audioOptions.music!==false&&audioOptions.music!=='off'&&(audioKind==='premium'||(audioOptions.musicStyle&&audioOptions.musicStyle!=='classic'));
      audioDirection={engine:audioKind,style:hasMusic?(audioOptions.musicStyle||'classic'):'sfx_only',
        seed:audioOptions.musicSeed??null,source:'original_procedural',musicPolicy:hasMusic?(audioOptions.music||'legacy'):'off'};
      if(immersive)audioDirection.arrangement=require('../audio/immersive-score').arrangement(clipDuration,finishData.authoritativeResult?.finishTime-clipStartTime,audioOptions.musicSeed);
      synth.generateWav(immersive?require('../audio/immersive-events').immersiveEvents(audioEvents,finishData.authoritativeResult,clipDuration,clipStartTime,config.gameType):audioEvents,clipDuration,tempWavPath,audioOptions);
      endAudio();

      const endMux = startStage('video_mux_and_finalize');
      console.log('🎞️  Muxing video + audio into final MP4 (atomic staging)...');
      const atomicFinalPath = `${finalMp4Path}.${Date.now()}.atomic.tmp.mp4`;
      try {
        // Platform-ready loudness: gentle bus compression, then EBU R128 normalisation to ~-14 LUFS with a
        // -1.5 dBTP ceiling (Shorts/Reels play at about -14; the raw mix sits near -25 with clicky peaks).
        const mux=audioFilter=>execFileSync('ffmpeg',['-y','-i',tempVideoMp4,'-i',tempWavPath,'-c:v','copy',
          ...(audioFilter?['-af',audioFilter]:[]),'-c:a','aac','-b:a','160k','-shortest','-movflags','+faststart',atomicFinalPath],
          {stdio:'pipe',timeout:300000});
        if(options.audioFilter!==undefined)mux(options.audioFilter);
        else if(immersive)audioDirection.master=require('../audio/immersive-master').encodeMastered({style:'levelled',input:['-i',tempWavPath],encode:mux,output:atomicFinalPath});
        else audioDirection.master=require('../audio/immersive-master').encodeMastered({style:CLASSIC_MASTER,input:null,encode:mux,output:atomicFinalPath});
        fs.renameSync(atomicFinalPath,finalMp4Path);
      } finally {
        if (fs.existsSync(atomicFinalPath)) { try { fs.unlinkSync(atomicFinalPath); } catch (e) {} }
        if (fs.existsSync(tempVideoMp4)) { try { fs.unlinkSync(tempVideoMp4); } catch (e) {} }
        if (fs.existsSync(tempWavPath)) { try { fs.unlinkSync(tempWavPath); } catch (e) {} }
      }
      endMux();
    } else {
      const endFinalize = startStage('video_atomic_finalize');
      const staged=finalMp4Path+'.'+crypto.randomUUID()+'.tmp.mp4';
      try{fs.copyFileSync(tempVideoMp4,staged);fs.renameSync(staged,finalMp4Path);}
      finally{if(fs.existsSync(staged))fs.unlinkSync(staged);}
      fs.unlinkSync(tempVideoMp4);
      endFinalize();
    }

    const fileSizeMb = (fs.statSync(finalMp4Path).size / (1024 * 1024)).toFixed(2);
    console.log('='.repeat(65));
    console.log(`🎉 VIDEO RENDERED SUCCESSFULLY in ${renderTimeSec}s!`);
    console.log(`📁 File: ${finalMp4Path} (${fileSizeMb} MB)`);
    console.log(`Encoder: ${useNvenc ? 'h264_nvenc (NVIDIA GPU)' : 'libx264 (CPU)'}`);
    console.log(`Resolution: 1080x1920 | ${(config.fps || 60).toFixed(2)} FPS | YouTube Shorts Optimized`);
    console.log('='.repeat(65));

    return {
      outputMp4: finalMp4Path,
      fileSizeMb: Number(fileSizeMb),
      duration: clipDuration,
      encoder: useNvenc ? 'h264_nvenc' : 'libx264',
      encoderReason: _nvencReason,
      result: finishData,
      telemetry: {
        jobId,
        scenarioId: config.id || 'unnamed',
        configHash,
        seed: config.seed ?? 1337,
        theme: options.theme || config.theme || 'dark_arcade',
        renderProfile,
        fps: config.fps || 60,
        dimensions: '1080x1920',
        totalFrames,
        receivedFrames,
        frameTransport,
        browserWork:finishData.work,transportWork:transport.metrics(),browserJsHeapUsedBytes:browserMetrics?.JSHeapUsedSize??null,
        browserJsHeapTotalBytes:browserMetrics?.JSHeapTotalSize??null,
        nodeResourceUsage:process.resourceUsage(),resourceProfile:await sampler.stop(),
        audioDirection,
        stages,
        encoder: useNvenc ? 'h264_nvenc' : 'libx264',
        totalProductionTimeSec: (Date.now()-productionStarted)/1000,
        failureReason: null
      }
    };
  } finally {
    await sampler.stop();
    // A render that failed mid-stream leaves ffmpeg waiting on stdin forever: stop it
    if (ffmpegVideoProc.exitCode === null && ffmpegVideoProc.signalCode === null) {
      try { ffmpegVideoProc.stdin.destroy(); } catch (e) {}
      try { ffmpegVideoProc.kill('SIGKILL'); } catch (e) {}
      await new Promise(r => { ffmpegVideoProc.once('close', r); setTimeout(r, 3000); });
    }
    process.removeListener('SIGINT', onSignal);
    process.removeListener('SIGTERM', onSignal);
    if (page && !page.isClosed()) {
      try { await page.close(); } catch (e) {}
    }
    if (ownsBrowser && browser) {
      try { await browser.close(); } catch (e) {}
    }
    if (server) {
      try { server.closeAllConnections?.(); await new Promise(resolve=>server.close(resolve)); } catch (e) {}
    }
    if (fs.existsSync(tempVideoMp4)) { try { fs.unlinkSync(tempVideoMp4); } catch (e) {} }
    if (fs.existsSync(tempWavPath)) { try { fs.unlinkSync(tempWavPath); } catch (e) {} }
  }
}

module.exports = {
  renderVideo,
  createRenderBrowser,
  prepareRenderPage,
  closeRenderBrowser,
  detectNvenc
};
