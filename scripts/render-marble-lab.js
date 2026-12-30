// Marble Lab End-to-End Editorial Render CLI
// Pipeline: ConceptGenerator -> MarbleLabAdapter -> NarrativeDirector -> EditorialEngine
// -> Headless Chrome + FFmpeg 1080x1920 MP4 + AudioDirector WAV mux -> MediaValidator.
//
// Usage:
//   node scripts/render-marble-lab.js --mode multiplication_vs_speed --seed 1337 --out output/marble-lab

const fs = require('fs');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const { createHash } = require('crypto');
const { evaluateQuality } = require('../games/marble-lab/production/quality');

const { EditorialEngine } = require('../core/production/editorial-engine');
const { TimelineExporter } = require('../core/production/timeline-exporter');
const { MediaValidator } = require('../core/production/media-validator');
const { createFrameTransport } = require('../core/production/frame-transport');
const {
  createRenderBrowser,
  prepareRenderPage,
  closeRenderBrowser,
  detectNvenc
} = require('../core/production/render-manager');

const OUTPUT_WIDTH = 1080;
const OUTPUT_HEIGHT = 1920;
const DEFAULT_FPS = 60;
const DEFAULT_JPEG_QUALITY = 0.84;
const POST_FINISH_HOLD_SECONDS = 0.75;
const REPLAY_TICK_EPSILON = 1e-8;
const { buildRenderEvidence, sourceIdentity } = require('../games/marble-lab/production/render-evidence');

const {selectMusicStyle}=require('../core/audio/music-direction');
// Classic and per-mode music styles. The limiter ceiling is a parameter so the
// true-peak guard can lower it (both stages together) if AAC overshoots.
const CLASSIC_MASTER = { name: 'classic_marble', limit: 0.58, chain: (limit) =>
  'acompressor=threshold=0.125:ratio=3:attack=4:release=120:makeup=1,' +
  'loudnorm=I=-13.5:TP=-2.5:LRA=11,aresample=192000,' +
  `alimiter=limit=${limit}:attack=5:release=50:level=false,aresample=48000,alimiter=limit=${Number((limit * 60 / 58).toFixed(4))}:attack=5:release=50:level=false` };

function parseArgs(argv = process.argv.slice(2)) {
  const opts = {
    mode: 'multiplication_vs_speed',
    seed: 1337,
    out: path.resolve('output/marble-lab'),
    profile: 'QUICK',
    theme: 'dark_arcade',
    fps: DEFAULT_FPS,
    quality: DEFAULT_JPEG_QUALITY,
    noAudio: false,
    dryRun: false,
    strictQuality: false,
    arenaRevision: 4,
    experience: 'arena',
    presentation: 'cinematic',
    music: 'subtle',
    musicStyle: 'auto',
    capture:'jpeg',
    canvasBackend:'auto',
    storyCamera:'priority',
    finishRule:'timer'
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--mode' && argv[i + 1]) opts.mode = argv[++i];
    else if (a === '--seed' && argv[i + 1]) opts.seed = Number(argv[++i]);
    else if (a === '--out' && argv[i + 1]) opts.out = path.resolve(argv[++i]);
    else if (a === '--profile' && argv[i + 1]) opts.profile = String(argv[++i]).toUpperCase();
    else if (a === '--theme' && argv[i + 1]) opts.theme = argv[++i];
    else if (a === '--fps' && argv[i + 1]) opts.fps = Number(argv[++i]);
    else if (a === '--quality' && argv[i + 1]) opts.quality = Number(argv[++i]);
    else if (a === '--no-audio') opts.noAudio = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--strict-quality') opts.strictQuality = true;
    else if (a === '--arena-revision' && argv[i + 1]) opts.arenaRevision = Number(argv[++i]);
    else if (a === '--experience' && argv[i + 1]) opts.experience = argv[++i];
    else if (a === '--presentation' && argv[i + 1]) opts.presentation = argv[++i];
    else if (a === '--music' && argv[i + 1]) opts.music = argv[++i];
    else if (a === '--music-style' && argv[i + 1]) opts.musicStyle = argv[++i];
    else if (a === '--hook-style' && argv[i + 1]) opts.hookStyle = argv[++i];
    else if (a === '--finish-rule' && argv[i + 1]) opts.finishRule = argv[++i];
    else if (a === '--capture' && argv[i + 1]) opts.capture = argv[++i];
    else if (a === '--canvas-backend' && argv[i + 1]) opts.canvasBackend = argv[++i];
    else if (a === '--story-camera' && argv[i + 1]) opts.storyCamera = argv[++i];
    else throw new Error('Unknown option or missing value: '+a);
  }

  return opts;
}

function loadConceptGenerator() {
  const mod = require('../core/content/concept-generator');
  if (typeof mod.ConceptGenerator === 'function') return mod.ConceptGenerator;
  if (typeof mod === 'function') return mod;
  throw new Error('ConceptGenerator export not found in core/content/concept-generator.js');
}

function loadMarbleLabAdapter() {
  const mod = require('../games/marble-lab/game-adapter');
  if (typeof mod.MarbleLabAdapter === 'function') return mod.MarbleLabAdapter;
  if (typeof mod === 'function') return mod;
  throw new Error('MarbleLabAdapter export not found in games/marble-lab/game-adapter.js');
}

function loadNarrativeDirector() {
  const mod = require('../core/narrative/narrative-director');
  if (typeof mod.NarrativeDirector === 'function') return mod.NarrativeDirector;
  if (typeof mod === 'function') return mod;
  throw new Error('NarrativeDirector export not found in core/narrative/narrative-director.js');
}

function generateConcept(ConceptGenerator, { mode, seed, profile, arenaRevision, experience, hookStyle, finishRule }) {
  if (typeof ConceptGenerator.generate === 'function') {
    return ConceptGenerator.generate({ mode, seed, durationProfile: profile, arenaRevision, experience, hookStyle, finishRule });
  }
  const gen = new ConceptGenerator();
  if (typeof gen.generate === 'function') {
    return gen.generate({ mode, seed, durationProfile: profile, arenaRevision, experience, hookStyle, finishRule });
  }
  throw new Error('ConceptGenerator must provide generate({ mode, seed, durationProfile })');
}

function generateNarrative(NarrativeDirector, conceptSpec, events) {
  if (typeof NarrativeDirector.analyze === 'function') {
    return NarrativeDirector.analyze(conceptSpec, events);
  }
  const dir = new NarrativeDirector();
  if (typeof dir.analyze === 'function') return dir.analyze(conceptSpec, events);
  if (typeof dir.direct === 'function') return dir.direct(conceptSpec, events);
  if (typeof dir.buildPlan === 'function') return dir.buildPlan(conceptSpec, events);
  throw new Error('NarrativeDirector must provide analyze/direct/buildPlan');
}

function runHeadlessSimulation(MarbleLabAdapter, conceptSpec, fps) {
  const adapterConfig = {
    gameType: 'marble_lab',
    concept: conceptSpec,
    conceptSpec,
    mode: conceptSpec.mode,
    seed: conceptSpec.seed,
    fps,
    durationSeconds: (conceptSpec.rules && conceptSpec.rules.targetDurationSeconds) || 28
  };

  const game = new MarbleLabAdapter(adapterConfig);
  const dt = 1 / fps;
  const maxSeconds = Math.max(10, adapterConfig.durationSeconds + 5);
  const maxFrames = Math.ceil(maxSeconds * fps);

  let framesRun = 0;
  for (let f = 0; f < maxFrames; f++) {
    if (typeof game.update === 'function') game.update(dt);
    else if (typeof game.step === 'function') game.step(dt);
    framesRun++;
    if (game.isFinished()) break;
  }

  const events = typeof game.getEvents === 'function'
    ? game.getEvents()
    : (game.events || (game.engine && game.engine.events) || []);

  if (!game.isFinished()) throw new Error('Simulation did not finish within its time budget');
  // The result stays visible during a short editorial hold; physics never advances after finish.
  const simDuration = framesRun * dt + POST_FINISH_HOLD_SECONDS;
  const result = typeof game.getResult === 'function' ? game.getResult() : { winner: game.winner || null };

  return { events, simDuration, result, adapterConfig, normalizedConfig: game.engine.config,
    competitionTrace: game.engine.getCompetitionTrace?.() || [] };
}

function startStaticServer(rootDir,onFrame,onFinish) {
  const { createStudioServer,listenLocal } = require('../core/production/studio-http');
  return listenLocal(createStudioServer(rootDir,{frame:onFrame,finish:onFinish}));
}

async function synthesizeAudio(events, narrativePlan, timeline, outputDuration, tempWavPath, musicPolicy = 'subtle', musicStyle='classic', musicSeed=0, bridge=false) {
  try {
    const mod = require('../core/audio/audio-director');
    const AudioDirector = mod.AudioDirector || mod;
    const director = new AudioDirector();
    if (typeof director.renderWav === 'function') {
      await director.renderWav(events, outputDuration, tempWavPath, {
        editorialTimeline: timeline,
        narrativePlan,
        music: musicPolicy,
        musicStyle,musicSeed,bridge,
        musicGain: musicPolicy === 'full' ? 1 : musicPolicy === 'off' ? 0 : musicStyle.startsWith('immersive_') ? 0.48 : 0.28
      });
      if (fs.existsSync(tempWavPath)) return director.lastMixStats || null;
    }
  } catch (err) {
    throw new Error('Canonical AudioDirector failed: ' + err.message);
  }

  throw new Error('AudioDirector produced no WAV');
}

async function runMarbleLabRender(options = {}) {
  const started=performance.now();
  const opts = Object.assign(parseArgs([]), options);
  if (!['arena','factory_run'].includes(opts.experience || 'arena')) throw new Error('Unknown experience');
  if (!['classic','cinematic'].includes(opts.presentation || 'cinematic')) throw new Error('Unknown presentation');
  if (opts.experience === 'factory_run' && opts.presentation === 'classic') throw new Error('Factory course requires cinematic presentation with the offscreen ledger');
  if (opts.hookStyle && !['simple_competition','unexpected_mechanics','direct_prediction'].includes(opts.hookStyle)) throw new Error('Unknown hook style');
  if (!['off','subtle','full'].includes(opts.music || 'subtle')) throw new Error('Unknown music policy');
  const musicStyle=selectMusicStyle(opts.musicStyle||'auto',opts.experience==='factory_run'?'factory_run':opts.mode,opts.seed);
  const audioDirection={style:opts.noAudio||opts.music==='off'?'off':musicStyle,seed:opts.seed,source:'original_procedural',musicPolicy:opts.noAudio?'off':opts.music||'subtle'};
  if(!['priority','legacy'].includes(opts.storyCamera))throw new Error('Unknown story camera treatment');
  if(!['jpeg','rgba'].includes(opts.capture)||!['auto','software'].includes(opts.canvasBackend))throw new Error('Unknown capture or Canvas backend');
  if (![2, 3, 4].includes(opts.arenaRevision)) throw new Error('Unknown arena revision');
  if (!['timer','target'].includes(opts.finishRule || 'timer')) throw new Error('Unknown finish rule');
  if (![30, 60].includes(opts.fps)) throw new Error('fps must be 30 or 60');
  if (!Number.isInteger(opts.seed) || opts.seed < 0 || opts.seed > 0xffffffff) throw new Error('seed must be an unsigned 32-bit integer');
  if (!['QUICK', 'STANDARD', 'EXTENDED'].includes(opts.profile)) throw new Error('Unknown duration profile');
  if (!Number.isFinite(opts.quality) || opts.quality <= 0 || opts.quality > 1) throw new Error('quality must be in (0, 1]');
  fs.mkdirSync(opts.out, { recursive: true });

  const identity = opts.dryRun ? null : sourceIdentity(path.resolve(__dirname, '..'));
  if(identity?.dirty)throw new Error('Production render requires a clean source revision');
  const ConceptGenerator = loadConceptGenerator();
  const MarbleLabAdapter = loadMarbleLabAdapter();
  const NarrativeDirector = loadNarrativeDirector();

  console.log(`[1/6] Generating ConceptSpec (mode=${opts.mode}, seed=${opts.seed}, profile=${opts.profile})...`);
  const conceptSpec = generateConcept(ConceptGenerator, opts);

  console.log(`[2/6] Running headless MarbleLab simulation...`);
  const { events, simDuration, result, adapterConfig, normalizedConfig, competitionTrace } = runHeadlessSimulation(MarbleLabAdapter, conceptSpec, opts.fps);
  console.log(`      Captured ${events.length} events over ${simDuration.toFixed(2)}s simTime.`);

  console.log(`[3/6] Generating NarrativePlan...`);
  const narrativePlan = generateNarrative(NarrativeDirector, conceptSpec, events);

  console.log(`[4/6] Building EditorialTimeline...`);
  const editorial = new EditorialEngine();
  const timeline = editorial.buildTimeline(conceptSpec, events, narrativePlan, {
    totalSimSeconds: simDuration,
    competitionTrace,
    storyCamera:opts.storyCamera==='priority',
    durationProfile: opts.profile,
    // Both presentation profiles share the same ending for controlled A/B.
    enableLoopTransition: false
  });

  const baseName = `${conceptSpec.id || opts.mode}_seed${opts.seed}_${opts.profile.toLowerCase()}_${opts.fps}fps_${conceptSpec.openingHook.style}${opts.presentation === 'classic' ? '_classic' : '_cinematic'}_music_${opts.music || 'subtle'}${musicStyle==='classic'?'':'_'+musicStyle}${opts.capture==='jpeg'&&opts.canvasBackend==='auto'?'':'_'+opts.capture+'_'+opts.canvasBackend}${opts.storyCamera==='legacy'?'_legacy_camera':''}`;
  // The same seed with a different profile is a different competition. Do not
  // overwrite already verified footage or its sidecars during another review.
  const finalMp4Path=path.join(opts.out,baseName+'.mp4');
  const evidencePath=path.join(opts.out,baseName+'_evidence.json');
  const reportPath=path.join(opts.out,baseName+'_report.json');
  const coverPath=path.join(opts.out,baseName+'_cover.jpg');
  if([finalMp4Path,evidencePath,reportPath,coverPath].some(p=>fs.existsSync(p)))throw Error('Render output already exists; choose a fresh --out directory');
  const timelinePath = path.join(opts.out, `${baseName}_timeline.json`);
  TimelineExporter.exportToFile(timeline, timelinePath);
  const outputDuration = TimelineExporter.getOutputDuration(timeline);
  if(audioDirection.style.startsWith('immersive_'))audioDirection.arrangement=require('../core/audio/immersive-score').arrangement(outputDuration,timeline.finishVideoTime,opts.seed);
  console.log(`      Timeline exported -> ${timelinePath} (${outputDuration.toFixed(2)}s output, cover=${timeline.coverFrameSeconds}s)`);

  const qualityReport = evaluateQuality({ concept: conceptSpec, events, result, timeline, outputDuration, competitionTrace });
  const qualityPath = path.join(opts.out, baseName + '_quality.json');
  fs.writeFileSync(qualityPath, JSON.stringify(qualityReport, null, 2));
  if (!qualityReport.passed) {
    console.warn('Creative preflight: ' + qualityReport.issues.map(issue => issue.code).join(', '));
    if (opts.strictQuality) throw new Error('Creative preflight failed; inspect ' + qualityPath);
  }
  if (opts.dryRun) {
    return {
      qualityReport,
      qualityPath,
      dryRun: true,
      conceptSpec,
      narrativePlan,
      timeline,
      timelinePath,
      outputDuration,
      eventCount: events.length,
      events,
      competitionTrace,
      result
    };
  }

  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  } catch (err) {
    throw new Error(`FFmpeg is required for MP4 rendering: ${err.message}`);
  }

  const renderStarted=performance.now();
  const tempVideoMp4 = path.join(opts.out, `.tmp_${baseName}_video.mp4`);
  const tempWavPath = path.join(opts.out, `.tmp_${baseName}_audio.wav`);
  const atomicFinalPath = path.join(opts.out, `.tmp_${baseName}_atomic.mp4`);
  const tempCoverPath = path.join(opts.out, `.tmp_${baseName}_cover.jpg`);

  const fps = opts.fps || DEFAULT_FPS;
  const totalOutputFrames = Math.max(1, Math.ceil(outputDuration * fps));
  const frameDuration = totalOutputFrames / fps;
  const useNvenc = detectNvenc();
  const gop = String(fps * 2);

  const encoderArgs = useNvenc
    ? ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', '24', '-b:v', '0', '-maxrate', '10M', '-bufsize', '20M', '-profile:v', 'high', '-g', gop]
    : ['-c:v', 'libx264', '-preset', 'medium', '-tune', 'animation', '-crf', '20', '-maxrate', '12M', '-bufsize', '24M', '-profile:v', 'high', '-level', '4.2', '-g', gop];

  let ffmpegProc = null;
  let browser = opts.browser || null;
  const ownsBrowser=!opts.browser;
  let page = null;
  let server = null;
  const sampler=require('../core/production/resource-profiler').startResourceSampler();

  try {
    sampler.mark('encoder_and_browser_setup');
    ffmpegProc = spawn('ffmpeg', [
      '-y',
      ...(opts.capture==='rgba'?['-f','rawvideo','-pixel_format','rgba','-video_size',OUTPUT_WIDTH+'x'+OUTPUT_HEIGHT,'-framerate',String(fps)]:
        ['-f','image2pipe','-vcodec','mjpeg','-r',String(fps)]),
      '-i', 'pipe:0',
      '-vf', (opts.capture==='rgba'?'scale=in_range=pc:out_range=tv:out_color_matrix=bt709':
        'scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709')+
        ':flags=bicubic+accurate_rnd+full_chroma_int,setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709',
      '-pix_fmt', 'yuv420p',
      '-colorspace', 'bt709',
      '-color_primaries', 'bt709',
      '-color_trc', 'bt709',
      '-color_range', 'tv',
      ...encoderArgs,
      tempVideoMp4
    ]);

    let ffmpegStderr = '';
    ffmpegProc.stderr.on('data', chunk => {
      ffmpegStderr = (ffmpegStderr + chunk.toString()).slice(-12000);
    });
    ffmpegProc.stdin.on('error', () => {});

    const ffmpegClosed = new Promise((resolve, reject) => {
      ffmpegProc.on('close', code => {
        if (code === 0) resolve();
        else reject(new Error(`FFmpeg video encode failed (code ${code}): ${ffmpegStderr.slice(-600)}`));
      });
      ffmpegProc.on('error', err => reject(err));
    });
    ffmpegClosed.catch(() => {});

    const rootDir = path.resolve(__dirname, '..');
    const transport = createFrameTransport(ffmpegProc.stdin,totalOutputFrames,{rawFrameBytes:opts.capture==='rgba'?OUTPUT_WIDTH*OUTPUT_HEIGHT*4:null});
    const srv = await startStaticServer(rootDir,
      (req,res)=>transport.frame(req,res),
      (req,res)=>transport.finish(req,res));
    server = srv.server;

    console.log(`[5/6] Rendering ${totalOutputFrames} frames (${OUTPUT_WIDTH}x${OUTPUT_HEIGHT} @ ${fps}fps) in Headless Chrome...`);
    if(!browser)browser = await createRenderBrowser();
    const prepared=await prepareRenderPage(browser,{port:srv.port,width:OUTPUT_WIDTH,height:OUTPUT_HEIGHT});
    page=prepared.page;

    // The official manifest must load materials before the renderer. No
    // late-script fallback is permitted in the production renderer.
    const ready = await page.evaluate(() => !!window.MarbleLabMaterials?.drawMarble &&
      !!window.MarbleLabRenderer && !!window.TimelineExporter?.videoTimeToSimTime);
    if (!ready) throw new Error('Browser production dependencies missing: check games:sync');

    sampler.mark('frame_generation');
    const browserReadyAt=performance.now();
    const browserProof = await page.evaluate(async (cfg, tl, frameCount, outFps, jpegQual, renderTheme, outW, outH, tickEps, presentation,capture,canvasBackend,episode) => {
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d', { alpha: false,...(canvasBackend==='software'?{willReadFrequently:true}:{}) });
      if(!ctx)throw new Error('Canvas context unavailable');
      const checkCanvas = capture==='jpeg'?document.createElement('canvas'):null;
      if(checkCanvas){checkCanvas.width=32;checkCanvas.height=56;}
      const checkCtx=checkCanvas?.getContext('2d',{willReadFrequently:true});
      // The video canvas is off-DOM: no compositor/layout work for a hidden preview.

      const gameCfg = Object.assign({}, cfg, { theme: renderTheme });
      const game = (typeof GameManager !== 'undefined' && GameManager.createGame)
        ? GameManager.createGame(gameCfg)
        : new window.MarbleLabAdapter(gameCfg);
      if (typeof game.setTheme === 'function') game.setTheme(renderTheme);

      const videoToSim = (videoTime) => {
        if (window.TimelineExporter && typeof window.TimelineExporter.videoTimeToSimTime === 'function') {
          return Math.min(tl.totalSimSeconds, window.TimelineExporter.videoTimeToSimTime(tl, videoTime));
        }
        throw new Error('Canonical TimelineExporter is unavailable in browser');
      };

      // Editorial speed changes alter presentation time, never physics dt.
      // Both the planning pass and the render pass use exactly 1/fps steps.
      const baseDt = 1 / outFps;
      let ticks = 0;
      let pendingUpload = null;
      const work={simulationMs:0,drawMs:0,blankCheckMs:0,jpegMs:0,readbackMs:0,backpressureMs:0,jpegBytes:0,maxJpegBytes:0,frameBytes:0,maxFrameBytes:0};
      const windows=[];const loopStarted=performance.now();let previous={...work};const stride=Math.max(60,Math.ceil(frameCount/240));
      for (let f = 0; f < frameCount; f++) {
        const videoTime = f * baseDt;
        // Sample only physics ticks already reached at this presentation time.
        // A score or winner must never appear one frame in the future.
        let measuredAt=performance.now();
        const targetTicks = Math.floor(videoToSim(videoTime) * outFps + tickEps);
        while (ticks < targetTicks && !game.isFinished()) {
          game.step(baseDt);
          ticks++;
        }

        work.simulationMs+=performance.now()-measuredAt;measuredAt=performance.now();
        // Restore canonical canvas state before each frame, preventing a
        // leaked transform, clip (reset where supported) or alpha from hiding gameplay.
        if (typeof ctx.reset === 'function') ctx.reset();
        else { ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over'; }
        game.render(ctx, {
          theme: renderTheme,
          timeline: tl,
          episode,
          cameraMarkers: tl.cameraMarkers || [],
          videoTime,
          dt: baseDt,
          requirePremium: true,
          presentation
        });

        if(episode)window.drawEpisodeCue(ctx,episode,videoTime);
        work.drawMs+=performance.now()-measuredAt;measuredAt=performance.now();
        let body,size;
        if(capture==='rgba'){
          // One full readback; inspect those exact pixels before sending them.
          // Same 2% lit threshold, but full-resolution instead of a reduced proxy.
          const pixels=ctx.getImageData(0,0,outW,outH).data;
          work.readbackMs+=performance.now()-measuredAt;measuredAt=performance.now();
          const threshold=Math.ceil(outW*outH*.02);let lit=0;
          for(let i=0;i<pixels.length&&lit<threshold;i+=4)
            if(pixels[i]>16||pixels[i+1]>16||pixels[i+2]>16)lit++;
          if(lit<threshold)throw new Error('Blank RGBA canvas frame '+f);
          work.blankCheckMs+=performance.now()-measuredAt;
          body=pixels;size=pixels.byteLength;
        }else{
          checkCtx.drawImage(canvas,0,0,32,56);
          const pixels=checkCtx.getImageData(0,0,32,56).data;
          let lit=0;
          for(let i=0;i<pixels.length;i+=4)if(Math.max(pixels[i],pixels[i+1],pixels[i+2])>16)lit++;
          if(lit<32*56*0.02)throw new Error('Blank canvas frame '+f);
          work.blankCheckMs+=performance.now()-measuredAt;measuredAt=performance.now();
          const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',jpegQual));
          if(!blob||blob.type!=='image/jpeg')throw new Error('Canvas JPEG encoding failed');
          work.jpegMs+=performance.now()-measuredAt;work.jpegBytes+=blob.size;work.maxJpegBytes=Math.max(work.maxJpegBytes,blob.size);
          body=blob;size=blob.size;
        }
        work.frameBytes+=size;work.maxFrameBytes=Math.max(work.maxFrameBytes,size);
        measuredAt=performance.now();
        if(pendingUpload)await pendingUpload;
        work.backpressureMs+=performance.now()-measuredAt;
        pendingUpload=fetch('/frame',{method:'POST',headers:{'X-Frame-Index':String(f)},body,signal:AbortSignal.timeout(60000)}).then(response=>{
          if(!response.ok)throw new Error('Frame upload failed: '+response.status);
        });
        if((f+1)%stride===0||f+1===frameCount){
          const delta={};for(const key of ['simulationMs','drawMs','blankCheckMs','jpegMs','readbackMs','backpressureMs','frameBytes'])delta[key]=work[key]-previous[key];
          windows.push({throughFrame:f+1,videoSeconds:(f+1)/outFps,elapsedMs:performance.now()-loopStarted,...delta});
          previous={...work};
        }
        pendingUpload.catch(()=>{});
      }

      const drainStarted=performance.now();
      if (pendingUpload) await pendingUpload;
      work.finalUploadMs=performance.now()-drainStarted;
      const finishResponse = await fetch('/finish', { method: 'POST', body: '{}', signal:AbortSignal.timeout(60000) });
      if (!finishResponse.ok) throw new Error('Finish upload failed');
      const digestJSON = async value => {
        const bytes = new TextEncoder().encode(JSON.stringify(value));
        const digest = await crypto.subtle.digest('SHA-256', bytes);
        return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
      };
      return {
        work:{...work,capture,canvasBackend,canvasAttributes:ctx.getContextAttributes?.()||null,windows,typography:window.HUDRenderer?.typographyStats?.(ctx)||null},
        result: game.getResult(),
        renderer: (typeof game.getRenderDiagnostics === 'function' ? game.getRenderDiagnostics() : null) || game.renderer?.getStats?.() || null,
        cameraDiagnostics: game.renderer?.cameraDirector?.getDiagnostics?.() || null,
        materialDiagnostics: window.MarbleLabMaterials?.getDiagnostics?.() || null,
        eventHash: await digestJSON(game.getEvents()),
        traceHash: await digestJSON(game.engine.getCompetitionTrace?.() || [])
      };
    }, adapterConfig, timeline, totalOutputFrames, fps, opts.quality, opts.theme, OUTPUT_WIDTH, OUTPUT_HEIGHT, REPLAY_TICK_EPSILON, opts.presentation || 'cinematic',opts.capture,opts.canvasBackend,opts.episode);

    prepared.assertHealthy();
    sampler.mark('encoder_drain');
    const browserFinishedAt=performance.now();
    await ffmpegClosed;
    const encodedAt=performance.now();
    const browserMetrics=await page.metrics().catch(()=>null);
    // Free the full-size browser canvas before audio synthesis/validation.
    await page.close();page=null;
    const frameTransport=transport.stats();
    if(transport.metrics().bytes!==browserProof.work.frameBytes)throw new Error('Browser/encoder byte count mismatch');
    if(frameTransport.failed||!frameTransport.finished||frameTransport.acceptedCount!==totalOutputFrames)throw new Error('Frame transport mismatch');
    const expectedHash = createHash('sha256').update(JSON.stringify(events)).digest('hex');
    if (browserProof.eventHash !== expectedHash || JSON.stringify(browserProof.result) !== JSON.stringify(result)) {
      throw new Error('Browser replay differs from planning simulation; refusing to export mismatched audio or outcome');
    }

    const expectedTraceHash = createHash('sha256').update(JSON.stringify(competitionTrace)).digest('hex');
    if (browserProof.traceHash !== expectedTraceHash) throw new Error('Browser competition trace diverged from planning');
    const renderStats = browserProof.renderer?.production;
    if (!renderStats || renderStats.frames !== totalOutputFrames || !renderStats.materialDraws ||
        renderStats.fallbackDraws !== 0 || !browserProof.renderer.cachedSprites) {
      throw new Error('Production material rendering proof missing or fallback detected');
    }

    sampler.mark('audio_and_mux');
    if (!opts.noAudio) {
      console.log(`[6/6] Synthesizing synchronized audio & muxing MP4...`);
      audioDirection.mix = await synthesizeAudio(events, narrativePlan, timeline, frameDuration, tempWavPath, opts.music || 'subtle',musicStyle,opts.seed,opts.episode?.bridge);
      const mux = (af) => execFileSync('ffmpeg', ['-y', '-i', tempVideoMp4, '-i', tempWavPath,
        '-c:v', 'copy', '-af', af, '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', atomicFinalPath], { stdio: 'pipe' });
      if (musicStyle.startsWith('immersive_')) {
        audioDirection.master = require('../core/audio/immersive-master').encodeMastered({
          style: 'linear', input: ['-i', tempWavPath], encode: mux, output: atomicFinalPath });
      } else {
        audioDirection.master = require('../core/audio/immersive-master').encodeMastered({
          style: CLASSIC_MASTER, input: null, encode: mux, output: atomicFinalPath });
      }
    } else {
      fs.copyFileSync(tempVideoMp4, atomicFinalPath);
    }

    sampler.mark('media_validation');
    const muxedAt=performance.now();
    const validation = await MediaValidator.validateVideoFile(atomicFinalPath, {
      resolution: `${OUTPUT_WIDTH}x${OUTPUT_HEIGHT}`,
      fps,
      videoCodec: 'h264',
      requireAudio: !opts.noAudio,
      audioCodec: 'aac',
      targetDuration: frameDuration,
      durationTolerance: 0.15,
      minFrames: totalOutputFrames,
      requireLoudness: !opts.noAudio,
      requireTruePeak: !opts.noAudio,
      rejectBlackFrames: true,
      scanLowMotion: true
    });

    if (validation.exactFrameCount !== totalOutputFrames) throw new Error('Unexpected decoded frame count');
    validation.filePath = finalMp4Path;
    // Export the actual encoded opening frame, not a fabricated or separate scene.
    let cover=null;
    if(timeline.coverPolicy==='live_opening_no_spoiler'){
      const {chooseOpeningCover,validateOpeningSelection}=require('./lib/opening-cover');
      const selected=chooseOpeningCover(atomicFinalPath,{fps,frameCount:totalOutputFrames,
        finishVideoTime:timeline.finishVideoTime,colors:conceptSpec.competitors.map(c=>c.color)});
      const frameIndex=selected.frameIndex;
      if(!Number.isFinite(timeline.finishVideoTime)||frameIndex/fps>=timeline.finishVideoTime)throw Error('Cover would reveal the result');
      execFileSync('ffmpeg',['-v','error','-y','-i',atomicFinalPath,'-vf',
        'select=eq(n\\,'+frameIndex+')','-frames:v','1','-q:v','2','-update','1',tempCoverPath],{stdio:'pipe',timeout:30000});
      const bytes=fs.readFileSync(tempCoverPath);
      if(!bytes.length)throw Error('Opening cover extraction failed');
      cover={file:path.basename(coverPath),frameIndex,videoTime:frameIndex/fps,sha256:createHash('sha256').update(bytes).digest('hex'),
        selectionPolicy:selected.policy,candidates:selected.candidates};
      validateOpeningSelection(cover,{fps,frameCount:totalOutputFrames,finishVideoTime:timeline.finishVideoTime});
      timeline.coverFrameVideoSeconds=frameIndex/fps;
      timeline.coverFrameSeconds=TimelineExporter.videoTimeToSimTime(timeline,frameIndex/fps);
      TimelineExporter.exportToFile(timeline,timelinePath);
    }
    const finalIdentity = sourceIdentity(path.resolve(__dirname, '..'));
    if (JSON.stringify(identity) !== JSON.stringify(finalIdentity)) throw new Error('Source changed during render');
    const completedAt=performance.now();
    const resourceProfile=await sampler.stop();
    const performanceReport={totalMs:completedAt-started,renderMs:completedAt-renderStarted,
      stages:{planningMs:renderStarted-started,browserSetupMs:browserReadyAt-renderStarted,browserWorkMs:browserFinishedAt-browserReadyAt,
        encoderDrainMs:encodedAt-browserFinishedAt,postEncodeAudioMuxMs:muxedAt-encodedAt,validationAndEvidenceMs:completedAt-muxedAt},
      browserWork:browserProof.work,transportWork:transport.metrics(),browserJsHeapUsedBytes:browserMetrics?.JSHeapUsedSize??null,browserJsHeapTotalBytes:browserMetrics?.JSHeapTotalSize??null,
      nodeResourceUsage:process.resourceUsage(),resourceProfile,
      frames:totalOutputFrames,framesPerSecond:totalOutputFrames/Math.max(0.001,(completedAt-renderStarted)/1000),
      nodeRssBytes:process.memoryUsage().rss, nodeHeapUsedBytes:process.memoryUsage().heapUsed,
      captureSettings:{capture:opts.capture,canvasBackend:opts.canvasBackend,jpegQuality:opts.capture==='jpeg'?opts.quality:null},
      encoder:useNvenc?'h264_nvenc':'libx264', scope:'Browser JS heap snapshot excludes GPU/native buffers; Node RSS/end heap and cumulative process resourceUsage are not system peak; draw timings measure JS submission; stages overlap encoder work'};
    const evidence = buildRenderEvidence({ identity, conceptSpec, adapterConfig, normalizedConfig, events, result, timeline, competitionTrace,
      qualityReport, validation, browserProof, fps, frameCount: totalOutputFrames, theme: opts.theme,
      presentation: opts.presentation || 'cinematic', musicPolicy: opts.music || 'subtle', audioDirection, frameTransport, performance:performanceReport, cover });
    fs.renameSync(atomicFinalPath, finalMp4Path);
    if(cover)fs.renameSync(tempCoverPath,coverPath);
    fs.writeFileSync(evidencePath, JSON.stringify(evidence, null, 2) + '\n');
    fs.writeFileSync(reportPath, JSON.stringify({
      conceptId: conceptSpec.id,
      mode: opts.mode,
      seed: opts.seed,
      mp4Path: finalMp4Path,
      timelinePath,
      coverFrameSeconds: timeline.coverFrameSeconds,
      coverFrameVideoSeconds: timeline.coverFrameVideoSeconds,
      ...(cover ? {coverPath,cover} : {}),
      outputDuration,
      frameDuration,
      qualityPath,
      qualityReport,
      replayVerified: true,
      evidencePath,
      result,
      conceptSpec,
      validation
    }, null, 2));

    console.log(`✅ Render & validation passed: ${finalMp4Path} (${validation.fileSizeMb} MB)`);
    return { mp4Path: finalMp4Path, timelinePath, reportPath, evidencePath, validation, timeline, ...(cover?{coverPath,cover}:{}) };
  } finally {
    await sampler.stop();
    if (ffmpegProc && ffmpegProc.exitCode === null && ffmpegProc.signalCode === null) {
      try { ffmpegProc.stdin.destroy(); } catch (e) {}
      try { ffmpegProc.kill('SIGKILL'); } catch (e) {}
      await new Promise(resolve => {
        ffmpegProc.once('close', resolve);
        setTimeout(resolve, 3000);
      });
    }
    if (page && !page.isClosed()) { try { await page.close(); } catch (e) {} }
    if(ownsBrowser)await closeRenderBrowser(browser);
    if (server) {
      try {
        if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
        await new Promise(resolve => server.close(() => resolve()));
      } catch (e) {}
    }
    for (const f of [tempVideoMp4, tempWavPath, atomicFinalPath, tempCoverPath]) {
      if (fs.existsSync(f)) { try { fs.unlinkSync(f); } catch (e) {} }
    }
  }
}

if (require.main === module) {
  const opts = parseArgs();
  runMarbleLabRender(opts).catch(err => {
    console.error('❌ Render failed:', err);
    process.exit(1);
  });
}

module.exports = { runMarbleLabRender, parseArgs };
