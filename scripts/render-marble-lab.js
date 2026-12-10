// Marble Lab End-to-End Editorial Render CLI
// Pipeline: ConceptGenerator -> MarbleLabAdapter -> NarrativeDirector -> EditorialEngine
// -> Headless Chrome + FFmpeg 1080x1920 MP4 + AudioDirector WAV mux -> MediaValidator.
//
// Usage:
//   node scripts/render-marble-lab.js --mode multiplication_vs_speed --seed 1337 --out output/marble-lab

const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn, execFileSync } = require('child_process');
const { createHash } = require('crypto');
const { evaluateQuality } = require('../games/marble-lab/production/quality');

const { EditorialEngine } = require('../core/production/editorial-engine');
const { TimelineExporter } = require('../core/production/timeline-exporter');
const { MediaValidator } = require('../core/production/media-validator');
const { createFrameTransport } = require('../core/production/frame-transport');
const {
  createRenderBrowser,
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

const AUDIO_MASTER_FILTER =
  'acompressor=threshold=0.125:ratio=3:attack=4:release=120:makeup=1,' +
  'loudnorm=I=-13.5:TP=-2.5:LRA=11,aresample=192000,' +
  'alimiter=limit=0.65:attack=1:release=40:level=false,aresample=48000,alimiter=limit=0.75:attack=1:release=40:level=false';

function parseArgs(argv = process.argv.slice(2)) {
  const opts = {
    mode: 'multiplication_vs_speed',
    seed: 1337,
    out: path.resolve('output/marble-lab'),
    profile: 'STANDARD',
    theme: 'dark_arcade',
    fps: DEFAULT_FPS,
    quality: DEFAULT_JPEG_QUALITY,
    noAudio: false,
    dryRun: false,
    strictQuality: false,
    arenaRevision: 4,
    experience: 'arena',
    presentation: 'cinematic',
    music: 'subtle'
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--mode' && argv[i + 1]) opts.mode = argv[++i];
    else if (a === '--seed' && argv[i + 1]) opts.seed = parseInt(argv[++i], 10);
    else if (a === '--out' && argv[i + 1]) opts.out = path.resolve(argv[++i]);
    else if (a === '--profile' && argv[i + 1]) opts.profile = String(argv[++i]).toUpperCase();
    else if (a === '--theme' && argv[i + 1]) opts.theme = argv[++i];
    else if (a === '--fps' && argv[i + 1]) opts.fps = parseInt(argv[++i], 10);
    else if (a === '--quality' && argv[i + 1]) opts.quality = parseFloat(argv[++i]);
    else if (a === '--no-audio') opts.noAudio = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--strict-quality') opts.strictQuality = true;
    else if (a === '--arena-revision' && argv[i + 1]) opts.arenaRevision = Number(argv[++i]);
    else if (a === '--experience' && argv[i + 1]) opts.experience = argv[++i];
    else if (a === '--presentation' && argv[i + 1]) opts.presentation = argv[++i];
    else if (a === '--music' && argv[i + 1]) opts.music = argv[++i];
    else if (a === '--hook-style' && argv[i + 1]) opts.hookStyle = argv[++i];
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

function generateConcept(ConceptGenerator, { mode, seed, profile, arenaRevision, experience, hookStyle }) {
  if (typeof ConceptGenerator.generate === 'function') {
    return ConceptGenerator.generate({ mode, seed, durationProfile: profile, arenaRevision, experience, hookStyle });
  }
  const gen = new ConceptGenerator();
  if (typeof gen.generate === 'function') {
    return gen.generate({ mode, seed, durationProfile: profile, arenaRevision, experience, hookStyle });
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

function startStaticServer(rootDir, onFrame, onFinish) {
  const server = http.createServer((req, res) => {
    const url = req.url.split('?')[0];
    if (req.method === 'POST' && url === '/frame') {
      onFrame(req, res);
      return;
    }
    if (req.method === 'POST' && url === '/finish') {
      onFinish(req, res);
      return;
    }

    let relPath = decodeURIComponent(url).replace(/^\//, '');
    if (relPath === 'favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    if (!relPath) relPath = 'index.html';
    const filePath = path.resolve(rootDir, relPath);
    const relBoundary = path.relative(rootDir, filePath);

    if (relBoundary.startsWith('..') || path.isAbsolute(relBoundary)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath);
      const mimeTypes = {
        '.html': 'text/html',
        '.js': 'application/javascript',
        '.json': 'application/json',
        '.css': 'text/css',
        '.woff2': 'font/woff2'
      };
      res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'text/plain' });
      fs.createReadStream(filePath).pipe(res);
    } else {
      res.writeHead(404);
      res.end('Not Found');
    }
  });

  return new Promise(resolve => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

async function synthesizeAudio(events, narrativePlan, timeline, outputDuration, tempWavPath, musicPolicy = 'subtle') {
  try {
    const mod = require('../core/audio/audio-director');
    const AudioDirector = mod.AudioDirector || mod;
    const director = new AudioDirector();
    if (typeof director.renderWav === 'function') {
      await director.renderWav(events, outputDuration, tempWavPath, {
        editorialTimeline: timeline,
        narrativePlan,
        music: musicPolicy !== 'off',
        musicGain: musicPolicy === 'full' ? 1 : musicPolicy === 'off' ? 0 : 0.28
      });
      if (fs.existsSync(tempWavPath)) return;
    }
  } catch (err) {
    throw new Error('Canonical AudioDirector failed: ' + err.message);
  }

  throw new Error('AudioDirector produced no WAV');
}

async function runMarbleLabRender(options = {}) {
  const opts = Object.assign(parseArgs([]), options);
  if (!['arena','factory_run'].includes(opts.experience || 'arena')) throw new Error('Unknown experience');
  if (!['classic','cinematic'].includes(opts.presentation || 'cinematic')) throw new Error('Unknown presentation');
  if (opts.experience === 'factory_run' && opts.presentation === 'classic') throw new Error('Factory course requires cinematic presentation with the offscreen ledger');
  if (opts.hookStyle && !['simple_competition','unexpected_mechanics','direct_prediction'].includes(opts.hookStyle)) throw new Error('Unknown hook style');
  if (!['off','subtle','full'].includes(opts.music || 'subtle')) throw new Error('Unknown music policy');
  if (![2, 3, 4].includes(opts.arenaRevision)) throw new Error('Unknown arena revision');
  if (![30, 60].includes(opts.fps)) throw new Error('fps must be 30 or 60');
  if (!Number.isInteger(opts.seed) || opts.seed < 0 || opts.seed > 0xffffffff) throw new Error('seed must be an unsigned 32-bit integer');
  if (!['QUICK', 'STANDARD', 'EXTENDED'].includes(opts.profile)) throw new Error('Unknown duration profile');
  if (!Number.isFinite(opts.quality) || opts.quality <= 0 || opts.quality > 1) throw new Error('quality must be in (0, 1]');
  fs.mkdirSync(opts.out, { recursive: true });

  const identity = opts.dryRun ? null : sourceIdentity(path.resolve(__dirname, '..'));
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
    durationProfile: opts.profile,
    // Both presentation profiles share the same ending for controlled A/B.
    enableLoopTransition: false
  });

  const baseName = `${conceptSpec.id || opts.mode}_seed${opts.seed}_${conceptSpec.openingHook.style}${opts.presentation === 'classic' ? '_classic' : '_cinematic'}_music_${opts.music || 'subtle'}`;
  const timelinePath = path.join(opts.out, `${baseName}_timeline.json`);
  TimelineExporter.exportToFile(timeline, timelinePath);
  const outputDuration = TimelineExporter.getOutputDuration(timeline);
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
      competitionTrace,
      result
    };
  }

  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  } catch (err) {
    throw new Error(`FFmpeg is required for MP4 rendering: ${err.message}`);
  }

  const finalMp4Path = path.join(opts.out, `${baseName}.mp4`);
  const tempVideoMp4 = path.join(opts.out, `.tmp_${baseName}_video.mp4`);
  const tempWavPath = path.join(opts.out, `.tmp_${baseName}_audio.wav`);
  const atomicFinalPath = path.join(opts.out, `.tmp_${baseName}_atomic.mp4`);

  const fps = opts.fps || DEFAULT_FPS;
  const totalOutputFrames = Math.max(1, Math.ceil(outputDuration * fps));
  const frameDuration = totalOutputFrames / fps;
  const useNvenc = detectNvenc();
  const gop = String(fps * 2);

  const encoderArgs = useNvenc
    ? ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', '24', '-b:v', '0', '-maxrate', '10M', '-bufsize', '20M', '-profile:v', 'high', '-g', gop]
    : ['-c:v', 'libx264', '-preset', 'medium', '-tune', 'animation', '-crf', '20', '-maxrate', '12M', '-bufsize', '24M', '-profile:v', 'high', '-level', '4.2', '-g', gop];

  let ffmpegProc = null;
  let browser = null;
  let page = null;
  let server = null;

  try {
    ffmpegProc = spawn('ffmpeg', [
      '-y',
      '-f', 'image2pipe',
      '-vcodec', 'mjpeg',
      '-r', String(fps),
      '-i', 'pipe:0',
      '-vf', 'scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709:flags=bicubic+accurate_rnd+full_chroma_int,setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709',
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

    let resolveFinish = null;
    const finishPromise = new Promise(r => { resolveFinish = r; });

    const rootDir = path.resolve(__dirname, '..');
    const transport = createFrameTransport(ffmpegProc.stdin,totalOutputFrames);
    const srv = await startStaticServer(rootDir,
      (req,res)=>transport.frame(req,res),
      async (req,res)=>{if(await transport.finish(req,res))resolveFinish();});
    server = srv.server;

    console.log(`[5/6] Rendering ${totalOutputFrames} frames (${OUTPUT_WIDTH}x${OUTPUT_HEIGHT} @ ${fps}fps) in Headless Chrome...`);
    browser = await createRenderBrowser();
    page = await browser.newPage();
    page.on('pageerror', err => console.error('BROWSER PAGE ERROR:', err.message));
    await page.setViewport({ width: OUTPUT_WIDTH, height: OUTPUT_HEIGHT, deviceScaleFactor: 1 });
    await page.setCacheEnabled(false);
    await page.goto(`http://127.0.0.1:${srv.port}/index.html`, { waitUntil: 'domcontentloaded' });

    // The official manifest must load materials before the renderer. No
    // late-script fallback is permitted in the production renderer.
    const ready = await page.evaluate(() => !!window.MarbleLabMaterials?.drawMarble &&
      !!window.MarbleLabRenderer && !!window.TimelineExporter?.videoTimeToSimTime);
    if (!ready) throw new Error('Browser production dependencies missing: check games:sync');

    const browserProof = await page.evaluate(async (cfg, tl, frameCount, outFps, jpegQual, renderTheme, outW, outH, tickEps, presentation) => {
      if (document.fonts && document.fonts.load) {
        await Promise.all(['400', '700', '800', '900'].map(wt => document.fonts.load(`${wt} 48px Inter`, 'AZaz09×+·—')));
        await document.fonts.ready;
      }

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d', { alpha: false });
      const checkCanvas = document.createElement('canvas');
      checkCanvas.width=32; checkCanvas.height=56;
      const checkCtx=checkCanvas.getContext('2d',{willReadFrequently:true});
      document.body.appendChild(canvas);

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
      let markersWired = false;
      const isLightTheme = renderTheme === 'light' || renderTheme === 'light_clean';

      const loopCfg = tl && tl.loopTransition;
      const loopEnabled = !!(loopCfg && loopCfg.enabled && Number.isFinite(loopCfg.fadeSeconds) && loopCfg.fadeSeconds > 0);
      let loopStartCanvas = null;
      if (loopEnabled) {
        loopStartCanvas = document.createElement('canvas');
        loopStartCanvas.width = outW;
        loopStartCanvas.height = outH;
      }

      const drawCaptionPill = (overlay, vt) => {
        if (!overlay || !overlay.text) return;
        const fadeIn = Math.min(1, Math.max(0, (vt - overlay.startTime) / 0.18));
        const fadeOut = Math.min(1, Math.max(0, (overlay.endTime - vt) / 0.18));
        const alpha = Math.min(fadeIn, fadeOut);
        if (alpha <= 0.02) return;

        const safeLeft = outW * 0.045;
        const safeW = outW * 0.81;
        const cx = safeLeft + safeW * 0.5;
        const pillW = Math.min(safeW - 24, 760);
        const pillH = 52;
        const px = cx - pillW * 0.5;
        const py = overlay.position === 'bottom'
          ? Math.round(outH * 0.845 - pillH * 0.5)
          : (overlay.position === 'center' ? Math.round(outH * 0.50 - pillH * 0.5) : Math.round(outH * 0.215 - pillH * 0.5));

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = isLightTheme ? 'rgba(255, 255, 255, 0.92)' : 'rgba(8, 12, 24, 0.88)';
        ctx.strokeStyle = isLightTheme ? 'rgba(15, 23, 42, 0.22)' : 'rgba(250, 204, 21, 0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        const r = 14;
        ctx.moveTo(px + r, py);
        ctx.lineTo(px + pillW - r, py);
        ctx.quadraticCurveTo(px + pillW, py, px + pillW, py + r);
        ctx.lineTo(px + pillW, py + pillH - r);
        ctx.quadraticCurveTo(px + pillW, py + pillH, px + pillW - r, py + pillH);
        ctx.lineTo(px + r, py + pillH);
        ctx.quadraticCurveTo(px, py + pillH, px, py + pillH - r);
        ctx.lineTo(px, py + r);
        ctx.quadraticCurveTo(px, py, px + r, py);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isLightTheme ? '#0f172a' : '#f8fafc';
        ctx.font = '800 24px "Inter", "Segoe UI", Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(overlay.text).slice(0, 56), cx, py + pillH * 0.5, pillW - 32);
        ctx.restore();
      };

      const getLoopState = (vt) => {
        if (window.TimelineExporter && typeof window.TimelineExporter.getLoopTransitionState === 'function') {
          return window.TimelineExporter.getLoopTransitionState(tl, vt);
        }
        if (!loopEnabled) return { active: false, fadeAlpha: 0 };
        const totalOut = frameCount * baseDt;
        const start = Number.isFinite(loopCfg.startVideoTime) ? loopCfg.startVideoTime : Math.max(0, totalOut - loopCfg.fadeSeconds);
        if (vt < start) return { active: false, fadeAlpha: 0 };
        const alpha = Math.max(0, Math.min(1, (vt - start) / loopCfg.fadeSeconds));
        return { active: true, fadeAlpha: alpha };
      };

      for (let f = 0; f < frameCount; f++) {
        const videoTime = f * baseDt;
        // Sample only physics ticks already reached at this presentation time.
        // A score or winner must never appear one frame in the future.
        const targetTicks = Math.floor(videoToSim(videoTime) * outFps + tickEps);
        while (ticks < targetTicks && !game.isFinished()) {
          game.step(baseDt);
          ticks++;
        }

        const camDir = game.renderer && game.renderer.cameraDirector;
        if (camDir) {
          if (!markersWired && typeof camDir.setEditorialMarkers === 'function') {
            camDir.setEditorialMarkers(tl.cameraMarkers || []);
            markersWired = true;
          }
          if (typeof camDir.applyEditorialHint === 'function') {
            camDir.applyEditorialHint(videoTime);
          }
        }

        // Restore canonical canvas state before each frame, preventing a
        // leaked transform, clip (reset where supported) or alpha from hiding gameplay.
        if (typeof ctx.reset === 'function') ctx.reset();
        else { ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over'; }
        game.render(ctx, {
          theme: renderTheme,
          timeline: tl,
          cameraMarkers: tl.cameraMarkers || [],
          videoTime,
          dt: baseDt,
          requirePremium: true,
          presentation
        });

        if (!markersWired && game.renderer && game.renderer.cameraDirector &&
            typeof game.renderer.cameraDirector.setEditorialMarkers === 'function') {
          game.renderer.cameraDirector.setEditorialMarkers(tl.cameraMarkers || []);
          markersWired = true;
        }

        // V4 uses a single event-driven HUD. The legacy HUD already owns its
        // winner and event pill, so external captions are restricted to an
        // explicitly unused position; never overlay a duplicate winner.
        const isV4 = gameCfg.conceptSpec?.rules?.arenaRevision === 4;
        if (!isV4 && !game.isFinished()) {
          const ov = window.TimelineExporter.selectVisibleCaption(tl, videoTime,
            { isFinished: false, events: game.getEvents() });
          if (ov && ov.position === 'bottom') drawCaptionPill(ov, videoTime);
        }

        if (loopStartCanvas) {
          if (f === 0) {
            loopStartCanvas.getContext('2d').drawImage(canvas, 0, 0);
          } else if (game.isFinished() && Number.isFinite(tl.finishVideoTime) && videoTime >= tl.finishVideoTime + 0.7) {
            const loopState = getLoopState(videoTime);
            if (loopState.active && loopState.fadeAlpha > 0.005) {
              const t = loopState.fadeAlpha;
              const smoothAlpha = t * t * (3 - 2 * t);
              ctx.save();
              ctx.globalAlpha = smoothAlpha;
              if (isV4) {
                const vpY = Math.floor(outH * 0.185);
                ctx.beginPath();
                ctx.rect(0, vpY, outW, outH - vpY);
                ctx.clip();
              }
              ctx.drawImage(loopStartCanvas, 0, 0);
              ctx.restore();
            }
          }
        }

        checkCtx.drawImage(canvas,0,0,32,56);
        const pixels=checkCtx.getImageData(0,0,32,56).data;
        let lit=0;
        for(let i=0;i<pixels.length;i+=4)if(Math.max(pixels[i],pixels[i+1],pixels[i+2])>16)lit++;
        if(lit<32*56*0.02)throw new Error('Blank canvas frame '+f);
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', jpegQual));
        if (!blob) throw new Error('Canvas frame encoding failed');
        if (pendingUpload) await pendingUpload;
        pendingUpload = fetch('/frame', { method: 'POST', headers: {'X-Frame-Index':String(f)}, body: blob }).then(response => {
          if (!response.ok) throw new Error('Frame upload failed: ' + response.status);
        });
      }

      if (pendingUpload) await pendingUpload;
      const finishResponse = await fetch('/finish', { method: 'POST', body: '{}' });
      if (!finishResponse.ok) throw new Error('Finish upload failed');
      const digestJSON = async value => {
        const bytes = new TextEncoder().encode(JSON.stringify(value));
        const digest = await crypto.subtle.digest('SHA-256', bytes);
        return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
      };
      return {
        result: game.getResult(),
        renderer: (typeof game.getRenderDiagnostics === 'function' ? game.getRenderDiagnostics() : null) || game.renderer?.getStats?.() || null,
        cameraDiagnostics: game.renderer?.cameraDirector?.getDiagnostics?.() || null,
        materialDiagnostics: window.MarbleLabMaterials?.getDiagnostics?.() || null,
        eventHash: await digestJSON(game.getEvents()),
        traceHash: await digestJSON(game.engine.getCompetitionTrace?.() || [])
      };
    }, adapterConfig, timeline, totalOutputFrames, fps, opts.quality, opts.theme, OUTPUT_WIDTH, OUTPUT_HEIGHT, REPLAY_TICK_EPSILON, opts.presentation || 'cinematic');

    await finishPromise;
    await ffmpegClosed;
    const frameTransport=transport.stats();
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

    if (!opts.noAudio) {
      console.log(`[6/6] Synthesizing synchronized audio & muxing MP4...`);
      await synthesizeAudio(events, narrativePlan, timeline, frameDuration, tempWavPath, opts.music || 'subtle');
      execFileSync('ffmpeg', ['-y', '-i', tempVideoMp4, '-i', tempWavPath,
        '-c:v', 'copy', '-af', AUDIO_MASTER_FILTER, '-c:a', 'aac', '-b:a', '160k',
        '-movflags', '+faststart', atomicFinalPath], { stdio: 'pipe' });
    } else {
      fs.copyFileSync(tempVideoMp4, atomicFinalPath);
    }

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
      rejectBlackFrames: true
    });

    if (validation.exactFrameCount !== totalOutputFrames) throw new Error('Unexpected decoded frame count');
    validation.filePath = finalMp4Path;
    const reportPath = path.join(opts.out, `${baseName}_report.json`);
    const evidencePath = path.join(opts.out, `${baseName}_evidence.json`);
    const finalIdentity = sourceIdentity(path.resolve(__dirname, '..'));
    if (JSON.stringify(identity) !== JSON.stringify(finalIdentity)) throw new Error('Source changed during render');
    const evidence = buildRenderEvidence({ identity, conceptSpec, adapterConfig, normalizedConfig, events, result, timeline, competitionTrace,
      qualityReport, validation, browserProof, fps, frameCount: totalOutputFrames, theme: opts.theme,
      presentation: opts.presentation || 'cinematic', musicPolicy: opts.music || 'subtle', frameTransport });
    fs.renameSync(atomicFinalPath, finalMp4Path);
    fs.writeFileSync(evidencePath, JSON.stringify(evidence, null, 2) + '\n');
    fs.writeFileSync(reportPath, JSON.stringify({
      conceptId: conceptSpec.id,
      mode: opts.mode,
      seed: opts.seed,
      mp4Path: finalMp4Path,
      timelinePath,
      coverFrameSeconds: timeline.coverFrameSeconds,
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
    return { mp4Path: finalMp4Path, timelinePath, reportPath, evidencePath, validation, timeline };
  } finally {
    if (ffmpegProc && ffmpegProc.exitCode === null && ffmpegProc.signalCode === null) {
      try { ffmpegProc.stdin.destroy(); } catch (e) {}
      try { ffmpegProc.kill('SIGKILL'); } catch (e) {}
      await new Promise(resolve => {
        ffmpegProc.once('close', resolve);
        setTimeout(resolve, 3000);
      });
    }
    if (page && !page.isClosed()) { try { await page.close(); } catch (e) {} }
    await closeRenderBrowser(browser);
    if (server) {
      try {
        if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
        await new Promise(resolve => server.close(() => resolve()));
      } catch (e) {}
    }
    for (const f of [tempVideoMp4, tempWavPath, atomicFinalPath]) {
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
