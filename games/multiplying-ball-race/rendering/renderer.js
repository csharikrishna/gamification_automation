// Multiplying Ball Race - Canonical Visual Renderer
// Modular 1080x1920 broadcast renderer composing director, themes, and layer renderers.

let _VideoDirector = typeof VideoDirector !== 'undefined' ? VideoDirector : null;
let _THEMES = typeof THEMES !== 'undefined' ? THEMES : null;
let _drawBackground = typeof drawBackground !== 'undefined' ? drawBackground : null;
let _drawHeader = typeof drawHeader !== 'undefined' ? drawHeader : null;
let _drawScoreCard = typeof drawScoreCard !== 'undefined' ? drawScoreCard : null;
let _checkRaceLeader = typeof checkRaceLeader !== 'undefined' ? checkRaceLeader : null;
let _drawTracks = typeof drawTracks !== 'undefined' ? drawTracks : null;
let _drawObstaclesAndTiles = typeof drawObstaclesAndTiles !== 'undefined' ? drawObstaclesAndTiles : null;
let _drawBalls = typeof drawBalls !== 'undefined' ? drawBalls : null;
let _drawParticlesAndTexts = typeof drawParticlesAndTexts !== 'undefined' ? drawParticlesAndTexts : null;
let _drawFinishLineAndProgress = typeof drawFinishLineAndProgress !== 'undefined' ? drawFinishLineAndProgress : null;
let _drawArenaCelebrationGlow = typeof drawArenaCelebrationGlow !== 'undefined' ? drawArenaCelebrationGlow : null;
let _drawCelebration = typeof drawCelebration !== 'undefined' ? drawCelebration : null;
let _drawWinnerBanner = typeof drawWinnerBanner !== 'undefined' ? drawWinnerBanner : null;
let _drawWatermark = typeof drawWatermark !== 'undefined' ? drawWatermark : null;

function loadModule(name, loader) {
  try {
    return loader();
  } catch (err) {
    throw new Error(`[CanvasRenderer] Failed to load rendering module "${name}": ${err.message}`);
  }
}

if (typeof require !== 'undefined') {
  if (!_VideoDirector) _VideoDirector = loadModule('./director', () => require('./director').VideoDirector);
  if (!_THEMES) _THEMES = loadModule('./themes', () => require('./themes').THEMES);
  if (!_drawBackground) _drawBackground = loadModule('./layers/background', () => require('./layers/background').drawBackground);
  if (!_drawHeader) {
    const h = loadModule('./layers/header', () => require('./layers/header'));
    _drawHeader = h.drawHeader;
    _drawScoreCard = h.drawScoreCard;
    _checkRaceLeader = h.checkRaceLeader;
  }
  if (!_drawTracks) _drawTracks = loadModule('./layers/tracks', () => require('./layers/tracks').drawTracks);
  if (!_drawObstaclesAndTiles) _drawObstaclesAndTiles = loadModule('./layers/obstacles', () => require('./layers/obstacles').drawObstaclesAndTiles);
  if (!_drawBalls) _drawBalls = loadModule('./layers/balls', () => require('./layers/balls').drawBalls);
  if (!_drawParticlesAndTexts) _drawParticlesAndTexts = loadModule('./layers/particles', () => require('./layers/particles').drawParticlesAndTexts);
  if (!_drawCelebration) {
    const c = loadModule('./layers/celebration', () => require('./layers/celebration'));
    _drawFinishLineAndProgress = c.drawFinishLineAndProgress;
    _drawArenaCelebrationGlow = c.drawArenaCelebrationGlow;
    _drawCelebration = c.drawCelebration;
    _drawWinnerBanner = c.drawWinnerBanner;
    _drawWatermark = c.drawWatermark;
  }
}

class CanvasRenderer {
  static ensureDependencies() {
    const deps = [
      ['_VideoDirector', _VideoDirector],
      ['_THEMES', _THEMES],
      ['_drawBackground', _drawBackground],
      ['_drawHeader', _drawHeader],
      ['_drawTracks', _drawTracks],
      ['_drawObstaclesAndTiles', _drawObstaclesAndTiles],
      ['_drawBalls', _drawBalls],
      ['_drawParticlesAndTexts', _drawParticlesAndTexts],
      ['_drawCelebration', _drawCelebration]
    ];
    for (const [name, val] of deps) {
      if (!val) {
        throw new Error(`[CanvasRenderer] Missing required rendering dependency "${name}". Ensure the script or module is properly loaded.`);
      }
    }
  }

  constructor(canvas) {
    CanvasRenderer.ensureDependencies();
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = canvas.width || 1080;
    this.height = canvas.height || 1920;
    this.director = new _VideoDirector();
    this.theme = 'dark_arcade';
    this.hasExplicitTheme = false;
  }

  get isDark() {
    return this.theme === 'dark' || this.theme === 'dark_arcade' || !this.theme.includes('light');
  }

  clearCache() {
    this._bgCanvas = null;
    this._bgCacheTheme = null;
    this._bgCacheW = null;
    this._bgCacheH = null;
    if (this._ballSpriteCache) this._ballSpriteCache.clear();
    if (this._pegSpriteCache) this._pegSpriteCache.clear();
  }

  setTheme(themeName) {
    const prev = this.theme;
    if (themeName === 'light' || themeName === 'light_clean') {
      this.theme = 'light_clean';
      this.hasExplicitTheme = true;
    } else if (themeName === 'dark' || themeName === 'dark_arcade') {
      this.theme = 'dark_arcade';
      this.hasExplicitTheme = true;
    }
    if (prev !== this.theme) {
      this.clearCache();
    }
  }

  getThemeTokens() {
    if (!_THEMES) return {};
    return _THEMES[this.theme] || _THEMES[this.isDark ? 'dark_arcade' : 'light_clean'] || _THEMES.dark_arcade || {};
  }

  checkRaceLeader(lane, other) {
    return _checkRaceLeader(lane, other);
  }

  drawBackground(engine) {
    _drawBackground(this, engine);
  }

  drawHeader(engine) {
    _drawHeader(this, engine);
  }

  drawScoreCard(lane, centerX, centerY, isLeader = false, isWinner = false, engine = null) {
    _drawScoreCard(this, lane, centerX, centerY, isLeader, isWinner, engine);
  }

  drawTracks(engine) {
    _drawTracks(this, engine);
  }

  drawObstaclesAndTiles(engine) {
    _drawObstaclesAndTiles(this, engine);
  }

  drawBalls(engine) {
    _drawBalls(this, engine);
  }

  drawParticlesAndTexts(engine) {
    _drawParticlesAndTexts(this, engine);
  }

  drawFinishLineAndProgress(engine) {
    _drawFinishLineAndProgress(this, engine);
  }

  drawArenaCelebrationGlow(engine) {
    _drawArenaCelebrationGlow(this, engine);
  }

  drawCelebration(engine) {
    _drawCelebration(this, engine);
  }

  drawWinnerBanner(engine) {
    _drawWinnerBanner(this, engine);
  }

  drawWatermark() {
    _drawWatermark(this);
  }

  render(engine) {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    // Respect explicitly selected theme across all frames; only adopt engine.config.theme if unset
    if (!this.hasExplicitTheme && engine && engine.config && engine.config.theme) {
      const cfgTheme = engine.config.theme;
      const targetTheme = (cfgTheme === 'light' || cfgTheme === 'light_clean') ? 'light_clean' : 'dark_arcade';
      if (this.theme !== targetTheme) {
        this.theme = targetTheme;
        this.clearCache();
      }
    }

    // Update director logic
    this.director.update(engine);

    ctx.clearRect(0, 0, w, h);

    // 1. Static Screen Background
    this.drawBackground(engine);

    // 2. Camera-Transform World Rendering (Clipped to arena viewport below broadcast header)
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 180, w, h - 180);
    ctx.clip();

    this.director.applyCamera(ctx, w, h);

    // Dynamic Tracks & Tiers
    this.drawTracks(engine);

    // Pegs & Breakable Barrier Tiles
    this.drawObstaclesAndTiles(engine);

    // Balls with Individual Silhouette Delineation
    this.drawBalls(engine);

    // Flying Shards, Sparks & Floating Texts
    this.drawParticlesAndTexts(engine);

    // Bottom Reservoir & Finish Line
    this.drawFinishLineAndProgress(engine);

    // Arena-Integrated Victory Spotlight & Reservoir Glow (World space)
    if (engine.winnerBannerAlpha > 0.01) {
      this.drawArenaCelebrationGlow(engine);
    }

    this.director.restoreCamera(ctx);
    ctx.restore();

    // 3. Screen-Space UI Overlays (Fixed broadcast header, scoreboard)
    this.drawHeader(engine);

    // 4. Winner Celebration Presentation (Broadcast lower-third banner)
    if (engine.winnerBannerAlpha > 0.01) {
      this.drawCelebration(engine);
    }

    // 5. Brand watermark
    this.drawWatermark();

    // 6. Clean deliberate ending transition (keeps victory card readable without black screen)
    const totalDuration = engine.durationSeconds || 12.5;
    const timeRemaining = totalDuration - engine.simTime;
    if (timeRemaining < 0.15 && timeRemaining >= 0) {
      const fadeRatio = 1.0 - Math.max(0, timeRemaining / 0.15);
      ctx.save();
      ctx.fillStyle = this.isDark
        ? `rgba(5, 8, 16, ${fadeRatio * 0.25})`
        : `rgba(226, 232, 240, ${fadeRatio * 0.25})`;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }
}

if (typeof window !== 'undefined') {
  window.CanvasRenderer = CanvasRenderer;
  window.VideoDirector = _VideoDirector;
  window.THEMES = _THEMES;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    CanvasRenderer,
    VideoDirector: _VideoDirector,
    THEMES: _THEMES
  };
}
