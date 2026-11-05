// Core Render Manager
// Coordinates Headless Chrome frame stepping, canvas streaming, and FFmpeg video encoding.
// Includes security hardening against directory traversal on the local loopback server.

const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawn, execSync } = require('child_process');
const puppeteer = require('puppeteer-core');
const { AudioSynthesizer } = require('../audio/audio-mixer');

const CHROME_PATHS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  process.env.CHROME_BIN
].filter(Boolean);

function findChrome() {
  for (const p of CHROME_PATHS) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Google Chrome executable not found. Please install Chrome or set CHROME_BIN.');
}

async function createRenderBrowser(customChromePath = null) {
  const chromePath = customChromePath || findChrome();
  return await puppeteer.launch({
    executablePath: chromePath,
    headless: 'new',
    protocolTimeout: 300000,
    args: [
      '--window-size=1080,1920',
      '--disable-gpu-sandbox',
      '--use-gl=angle',
      '--use-angle=d3d11',
      '--enable-gpu-rasterization',
      '--enable-zero-copy',
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding'
    ]
  });
}

async function closeRenderBrowser(browser) {
  if (browser) {
    try { await browser.close(); } catch (e) {}
  }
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
    // Verify hardware encoding actually succeeds with a real hardware capability probe
    execSync('ffmpeg -y -f lavfi -i color=c=black:s=64x64:d=0.04 -c:v h264_nvenc -f null -', {
      stdio: 'ignore',
      timeout: 3000
    });
    _nvencAvailable = true;
    _nvencReason = 'NVIDIA GPU Accelerated (h264_nvenc verified by hardware probe)';
  } catch (e) {
    _nvencAvailable = false;
    _nvencReason = `h264_nvenc capability probe failed: ${e.message}`;
  }
  return _nvencAvailable;
}

async function renderVideo(options = {}) {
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

  if (typeof options.config === 'object') {
    config = options.config;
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
  const clipDuration = options.duration || (config.durationSeconds - clipStartTime);
  const totalFrames = Math.ceil(clipDuration * (config.fps || 60));

  const jobId = options.jobId || `job_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
  const configHash = crypto.createHash('sha256').update(JSON.stringify(config)).digest('hex').substring(0, 16);
  const renderProfile = config.durationProfile || (clipDuration <= 15 ? 'QUICK' : clipDuration <= 30 ? 'STANDARD' : 'EXTENDED');

  endConfigStage();

  const outputDir = path.resolve('output');
  if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });

  const outputBaseName = config.id || `sim_${Date.now()}`;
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

  const useNvenc = !options.noGpu && detectNvenc();
  const targetBitrate = options.bitrate || '8M';
  const maxBitrate = options.maxrate || '12M';
  const encoderArgs = useNvenc
    ? ['-c:v', 'h264_nvenc', '-preset', 'p4', '-rc', 'vbr', '-cq', String(options.cq || 23), '-b:v', targetBitrate, '-maxrate', maxBitrate, '-bufsize', '16M', '-spatial_aq', '1', '-temporal_aq', '1']
    : ['-c:v', 'libx264', '-preset', 'fast', '-crf', String(options.crf || 22)];

  console.log('='.repeat(65));
  console.log(`🎬 BURSTPOINT 1080x1920 UNIVERSAL VIDEO RENDERER`);
  console.log(`Job ID:    ${jobId}`);
  console.log(`Game Mode: ${config.gameType || config.type || 'multi_race'}`);
  console.log(`Title:     ${config.title}`);
  console.log(`Duration:  ${clipDuration.toFixed(2)}s (${totalFrames} frames @ ${config.fps || 60} FPS, start: ${clipStartTime}s)`);
  console.log(`Encoder:   ${useNvenc ? 'NVIDIA GPU Accelerated (h264_nvenc)' : 'CPU Software (libx264 fallback)'}`);
  if (!useNvenc) console.log(`Fallback Reason: ${_nvencReason}`);
  console.log(`Output:    ${finalMp4Path}`);
  console.log('='.repeat(65));

  const endPipelineInit = startStage('pipeline_init');

  const ffmpegVideoProc = spawn('ffmpeg', [
    '-y',
    '-f', 'image2pipe',
    '-vcodec', 'mjpeg',
    '-r', String(config.fps || 60),
    '-i', 'pipe:0',
    ...encoderArgs,
    '-pix_fmt', 'yuv420p',
    tempVideoMp4
  ]);

  let ffmpegStderr = '';
  ffmpegVideoProc.stderr.on('data', chunk => {
    ffmpegStderr += chunk.toString();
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
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);
  const rootDir = path.resolve(__dirname, '../../');

  try {
    let finishData = null;
    let receivedFrames = 0;
    let resolveFinish = null;
    const finishPromise = new Promise(res => { resolveFinish = res; });

    server = http.createServer((req, res) => {
      const url = req.url.split('?')[0];

      if (req.method === 'POST' && url === '/frame') {
        req.pipe(ffmpegVideoProc.stdin, { end: false });
        req.on('end', () => {
          receivedFrames++;
          if (receivedFrames % 120 === 0 || receivedFrames === totalFrames) {
            const pct = ((receivedFrames / totalFrames) * 100).toFixed(1);
            process.stdout.write(`\r⏳ Rendering progress: ${receivedFrames}/${totalFrames} frames (${pct}%)`);
          }
          res.writeHead(200);
          res.end('ok');
        });
      } else if (req.method === 'POST' && url === '/finish') {
        let body = '';
        req.on('data', chunk => { body += chunk; });
        req.on('end', () => {
          try { finishData = JSON.parse(body); } catch (e) {}
          res.writeHead(200);
          res.end('ok');
          ffmpegVideoProc.stdin.end();
          resolveFinish();
        });
      } else {
        // Hardened path resolution: strict path.relative traversal guardrail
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
            '.css': 'text/css'
          };
          res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'text/plain' });
          fs.createReadStream(filePath).pipe(res);
        } else {
          res.writeHead(404);
          res.end('Not Found');
        }
      }
    });

    const serverPort = await new Promise(resolve => {
      server.listen(0, '127.0.0.1', () => resolve(server.address().port));
    });
    endPipelineInit();

    const endBrowserInit = startStage('browser_init');
    const chromePath = findChrome();
    const startTime = Date.now();

    if (!browser) {
      browser = await createRenderBrowser(chromePath);
    }

    page = await browser.newPage();
    page.on('console', msg => console.log('BROWSER CONSOLE:', msg.text()));
    page.on('pageerror', err => console.error('BROWSER PAGE ERROR:', err.message));
    await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 1 });
    await page.setCacheEnabled(false);
    await page.goto(`http://127.0.0.1:${serverPort}/index.html`, { waitUntil: 'domcontentloaded' });
    endBrowserInit();

    const endFrameStream = startStage('frame_stream');
    // Run deterministic frame generation in browser via GameManager with bounded backpressure streaming
    await page.evaluate(async (simConfig, jpegQuality, clipStartSec, clipDurationSec, renderTheme) => {
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1920;
      const ctx = canvas.getContext('2d');
      document.body.appendChild(canvas);

      const simConfigWithTheme = { ...simConfig, theme: renderTheme || simConfig.theme || 'dark_arcade' };
      const game = GameManager.createGame(simConfigWithTheme);
      if (typeof game.setTheme === 'function') {
        game.setTheme(simConfigWithTheme.theme);
      }

      const fps = simConfig.fps || 60;
      const dt = 1 / fps;
      const startFrame = Math.floor(clipStartSec * fps);
      const endFrame = startFrame + Math.ceil(clipDurationSec * fps);

      let pendingUpload = null;

      for (let f = 0; f < endFrame; f++) {
        if (typeof game.update === 'function') game.update(dt);
        else if (typeof game.step === 'function') game.step(dt);
        if (f >= startFrame) {
          game.render(ctx, { theme: simConfigWithTheme.theme });

          const blob = await new Promise(resolve => {
            canvas.toBlob(resolve, 'image/jpeg', jpegQuality || 0.82);
          });

          // Enforce bounded backpressure: await previous frame upload before proceeding
          if (pendingUpload) {
            await pendingUpload;
          }

          pendingUpload = fetch('/frame', { method: 'POST', body: blob });
        }
      }

      if (pendingUpload) {
        await pendingUpload;
      }

      await fetch('/finish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          events: (typeof game.getEvents === 'function' ? game.getEvents() : (game.events || (game.engine && game.engine.events) || [])),
          winner: (typeof game.getResult === 'function' ? game.getResult()?.winner : game.winner) || null
        })
      });
    }, config, options.quality || 0.82, clipStartTime, clipDuration, options.theme || config.theme || 'dark_arcade');

    await finishPromise;
    await ffmpegVideoClosed;
    endFrameStream();

    const renderTimeSec = ((Date.now() - startTime) / 1000).toFixed(1);
    const audioEvts = finishData?.events || finishData?.audioEvents || [];
    console.log(`\n✅ Frame rendering complete! Captured ${audioEvts.length} audio events.`);
    console.log(`🏆 Result: ${typeof finishData?.winner === 'object' ? finishData?.winner?.name : finishData?.winner || 'Completed'}`);

    if (!options.noAudio && audioEvts.length > 0) {
      const endAudio = startStage('audio_synth');
      console.log('🎵 Synthesizing procedural 44.1kHz audio track...');
      const audioEvents = audioEvts.map(e => ({
        ...e,
        time: (e.time !== undefined ? e.time : (e.t !== undefined ? e.t : 0)) - clipStartTime
      })).filter(e => e.time >= 0 && e.time <= clipDuration);

      const synth = new AudioSynthesizer(44100);
      synth.generateWav(audioEvents, clipDuration, tempWavPath);
      endAudio();

      const endMux = startStage('video_mux_and_finalize');
      console.log('🎞️  Muxing video + audio into final MP4 (atomic staging)...');
      const atomicFinalPath = `${finalMp4Path}.${Date.now()}.atomic.tmp.mp4`;
      try {
        execSync(`ffmpeg -y -i "${tempVideoMp4}" -i "${tempWavPath}" -c:v copy -c:a aac -b:a 192k -shortest "${atomicFinalPath}"`, { stdio: 'pipe' });
        if (fs.existsSync(finalMp4Path)) fs.unlinkSync(finalMp4Path);
        fs.copyFileSync(atomicFinalPath, finalMp4Path);
      } finally {
        if (fs.existsSync(atomicFinalPath)) { try { fs.unlinkSync(atomicFinalPath); } catch (e) {} }
        if (fs.existsSync(tempVideoMp4)) { try { fs.unlinkSync(tempVideoMp4); } catch (e) {} }
        if (fs.existsSync(tempWavPath)) { try { fs.unlinkSync(tempWavPath); } catch (e) {} }
      }
      endMux();
    } else {
      const endFinalize = startStage('video_atomic_finalize');
      if (fs.existsSync(finalMp4Path)) fs.unlinkSync(finalMp4Path);
      fs.copyFileSync(tempVideoMp4, finalMp4Path);
      fs.unlinkSync(tempVideoMp4);
      endFinalize();
    }

    const fileSizeMb = (fs.statSync(finalMp4Path).size / (1024 * 1024)).toFixed(2);
    console.log('='.repeat(65));
    console.log(`🎉 VIDEO RENDERED SUCCESSFULLY in ${renderTimeSec}s!`);
    console.log(`📁 File: ${finalMp4Path} (${fileSizeMb} MB)`);
    console.log(`Encoder: ${useNvenc ? 'h264_nvenc (NVIDIA GPU)' : 'libx264 (CPU software fallback)'}`);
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
        stages,
        encoder: useNvenc ? 'h264_nvenc' : 'libx264',
        totalProductionTimeSec: Number(renderTimeSec),
        failureReason: null
      }
    };
  } finally {
    process.removeListener('SIGINT', onSignal);
    process.removeListener('SIGTERM', onSignal);
    if (page && !page.isClosed()) {
      try { await page.close(); } catch (e) {}
    }
    if (ownsBrowser && browser) {
      try { await browser.close(); } catch (e) {}
    }
    if (server) {
      try { server.close(); } catch (e) {}
    }
    if (fs.existsSync(tempVideoMp4)) { try { fs.unlinkSync(tempVideoMp4); } catch (e) {} }
    if (fs.existsSync(tempWavPath)) { try { fs.unlinkSync(tempWavPath); } catch (e) {} }
  }
}

module.exports = {
  renderVideo,
  createRenderBrowser,
  closeRenderBrowser,
  detectNvenc
};
