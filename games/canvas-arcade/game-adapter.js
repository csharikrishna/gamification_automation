// Canvas Arcade — Tetris Game Adapter for Burstpoint
// Adapted from FabianoArthur/canvas-arcade (MIT License, Copyright (c) 2026 Fabiano Arthur)
// Integrates modern guideline Tetris with Pierre Dellacherie Heuristic Autopilot
// Conforms strictly to Universal GameAdapter contract with 100% Deterministic Seeded PRNG.

(function(root, factory) {
  if (typeof module === 'object' && module.exports) {
    const { GameAdapter } = require('../../core/contracts/game-adapter');
    const { createRng } = require('./upstream/rng');
    const {
      COLS,
      HIDDEN_ROWS,
      ROWS,
      cellsOf,
      dropDistance,
      createTetris,
      updateTetris
    } = require('./upstream/tetris/logic');
    const { tetrisPilot } = require('./upstream/tetris/autopilot');
    const { pilotFrame } = require('./upstream/pilot');
    module.exports = factory(GameAdapter, createRng, COLS, HIDDEN_ROWS, ROWS, cellsOf, dropDistance, createTetris, updateTetris, tetrisPilot, pilotFrame);
  } else {
    const GA = root.GameAdapter || class {};
    const RngMod = root.CanvasArcadeRng || {};
    const LogicMod = root.CanvasArcadeTetrisLogic || {};
    const PilotMod = root.CanvasArcadeTetrisAutopilot || {};
    const BasePilot = root.CanvasArcadePilot || {};
    const exports = factory(
      GA,
      RngMod.createRng || function(s) { return { next: () => 0.5, int: (n) => 0, shuffle: (a) => a.slice() }; },
      LogicMod.COLS || 10,
      LogicMod.HIDDEN_ROWS || 2,
      LogicMod.ROWS || 22,
      LogicMod.cellsOf || function() { return []; },
      LogicMod.dropDistance || function() { return 0; },
      LogicMod.createTetris || function() { return {}; },
      LogicMod.updateTetris || function() {},
      PilotMod.tetrisPilot || function() { return function() { return { pressed: new Set(), held: new Set() }; }; },
      BasePilot.pilotFrame || function() { return { pressed: new Set(), held: new Set() }; }
    );
    root.TetrisBurstGame = exports.TetrisBurstGame || exports;
  }
})(typeof self !== 'undefined' ? self : this, function(
  GameAdapter,
  createRng,
  COLS,
  HIDDEN_ROWS,
  ROWS,
  cellsOf,
  dropDistance,
  createTetris,
  updateTetris,
  tetrisPilot,
  pilotFrame
) {

  // Tetromino color definitions across themes
  const THEME_PALETTES = {
    dark_arcade: {
      bg: '#090c15',
      cardBg: '#111625',
      cardBorder: 'rgba(255, 255, 255, 0.12)',
      gridDot: 'rgba(255, 255, 255, 0.08)',
      boardBg: 'rgba(11, 16, 28, 0.95)',
      boardBorder: '#2a3650',
      boardGlow: 'rgba(0, 240, 255, 0.25)',
      textPrimary: '#ffffff',
      textSecondary: '#8c93a8',
      accentCyan: '#00f0ff',
      accentGold: '#ffd700',
      accentMagenta: '#ff007f',
      accentGreen: '#79ef43',
      hues: { I: 188, J: 222, L: 30, O: 50, S: 130, T: 285, Z: 2 },
      dark: true
    },
    light_clean: {
      bg: '#f4f6fb',
      cardBg: '#ffffff',
      cardBorder: 'rgba(15, 23, 42, 0.12)',
      gridDot: 'rgba(15, 23, 42, 0.06)',
      boardBg: '#ffffff',
      boardBorder: '#cbd5e1',
      boardGlow: 'rgba(147, 51, 234, 0.18)',
      textPrimary: '#0f172a',
      textSecondary: '#64748b',
      accentCyan: '#0284c7',
      accentGold: '#d97706',
      accentMagenta: '#9333ea',
      accentGreen: '#16a34a',
      hues: { I: 188, J: 222, L: 30, O: 50, S: 130, T: 285, Z: 2 },
      dark: false
    }
  };

  class TetrisBurstGame extends GameAdapter {
    constructor(config = {}, seed = null) {
      super(config, seed);
      this.gameType = 'canvas_tetris';
      this.type = 'canvas_tetris';
      this.initialize(config, seed);
    }

    initialize(config = {}, seed = null) {
      super.initialize(config, seed);
      this.seed = seed ?? config.seed ?? 42;
      this.rng = createRng(this.seed);
      this.fxRng = createRng((this.seed ^ 0x9e3779b9) >>> 0);

      this.title = config.title || '⚡ TETRIS SPEED SPRINT · AUTONOMOUS CHALLENGE ⚡';
      this.subtitle = config.subtitle || 'Can the Pierre Dellacherie autopilot clear target lines before time runs out?';
      this.durationSeconds = config.durationSeconds || 16;
      this.fps = config.fps || 60;
      this.simTime = 0;
      this.frameIndex = 0;
      this.finished = false;

      // Gameplay parameters
      this.startingLevel = Math.max(1, Math.min(15, config.startingLevel || 1));
      this.targetLines = Math.max(1, Math.min(100, config.targetLines || 10));
      this.garbageRows = Math.max(0, Math.min(12, config.garbageRows || 0));
      this.pace = Math.max(1, Math.min(10, config.pace || 2));

      // Theme
      const reqTheme = config.theme === 'light' || config.theme === 'light_clean' ? 'light_clean' : 'dark_arcade';
      this.theme = reqTheme;

      // Pacing configuration based on pace setting (1: Hypnotic/Relaxing, 2: Standard Slow & Steady, 3+: Brisk)
      const softDropInterval = this.pace === 1 ? 8 : (this.pace === 2 ? 6 : 4);
      const thinkDelay = this.pace === 1 ? 18 : (this.pace === 2 ? 14 : 8);
      const moveDelay = this.pace === 1 ? 10 : (this.pace === 2 ? 8 : 4);
      const groundDelay = this.pace === 1 ? 16 : (this.pace === 2 ? 12 : 6);

      // Instantiate upstream Tetris state & autopilot
      this.state = createTetris(this.rng, {
        startingLevel: this.startingLevel,
        garbageRows: this.garbageRows,
        softDropInterval
      });
      this.pilot = tetrisPilot({
        pace: this.pace,
        mode: 'steady',
        thinkDelay,
        moveDelay,
        groundDelay
      });
      this.targetAchieved = false;
      this.targetClearedTime = null;

      // Tracking metrics
      this.tetrisCount = 0;
      this.doubleCount = 0;
      this.tripleCount = 0;
      this.singleCount = 0;
      this.piecesPlaced = 0;
      this.actionFeed = [];
      this.particles = [];
      this.events = [];
      this.audioEvents = [];
      this.finishReason = null;
      this.finishTime = null;
    }

    step(deltaTime = 1 / 60) {
      const victoryHoldDuration = 2.8;
      const matchClimaxTime = Math.max(3.0, this.durationSeconds - victoryHoldDuration);

      if (this.finished) {
        this.simTime += deltaTime;
        this.frameIndex++;
        this._updateParticles(deltaTime);
        return;
      }

      this.simTime += deltaTime;
      this.frameIndex++;

      // Autopilot decision frame
      const input = this.pilot(this.state);

      const prevLines = this.state.lines;
      const prevScore = this.state.score;

      // Fixed step simulation update
      updateTetris(this.state, input, this.rng);

      // Process simulation events and map to audio synthesis
      if (this.state.events && this.state.events.length > 0) {
        for (const evt of this.state.events) {
          if (evt === 'lock') {
            this.piecesPlaced++;
            this._logAudioEvent('impact', 220, 0.08, 0.45);
          } else if (evt === 'rotate') {
            this._logAudioEvent('bounce', 440, 0.04, 0.25);
          } else if (evt === 'clear') {
            const clearedCount = this.state.lines - prevLines;
            if (clearedCount === 1) {
              this.singleCount++;
              this.actionFeed.unshift({ text: 'SINGLE CLEAR +100', color: '#00f0ff', time: this.simTime });
              this._logAudioEvent('gate_chime', 523.25, 0.15, 0.6);
            } else if (clearedCount === 2) {
              this.doubleCount++;
              this.actionFeed.unshift({ text: '⚡ DOUBLE CLEAR! +300', color: '#79ef43', time: this.simTime });
              this._logAudioEvent('gate_chime', 659.25, 0.2, 0.7);
            } else if (clearedCount === 3) {
              this.tripleCount++;
              this.actionFeed.unshift({ text: '🔥 TRIPLE CLEAR!! +500', color: '#ff5500', time: this.simTime });
              this._logAudioEvent('gate_chime', 783.99, 0.25, 0.8);
            }
            this._spawnClearParticles(this.state.cleared);
          } else if (evt === 'tetris') {
            this.tetrisCount++;
            this.actionFeed.unshift({ text: '💥 TETRIS 4-LINE CLEAR! +800', color: '#ffd700', time: this.simTime });
            this._logAudioEvent('multiplication_major', 880, 0.35, 1.0);
            this._spawnClearParticles(this.state.cleared, true);
          } else if (evt === 'level') {
            this.actionFeed.unshift({ text: `🚀 LEVEL UP! LEVEL ${this.state.level}`, color: '#bb44ff', time: this.simTime });
            this._logAudioEvent('gate_fanfare', 740, 0.3, 0.8);
          } else if (evt === 'over') {
            this.finished = true;
            this.finishReason = this.state.lines >= this.targetLines || this.targetAchieved
              ? 'TARGET_LINES_REACHED' : 'TOPPED_OUT';
            this.finishTime = this.simTime;
            if (this.finishReason === 'TOPPED_OUT') this._logAudioEvent('timeout_draw', 130, 0.5, 0.9);
          }
        }
      }

      // Check Target Lines Milestone during active match
      if (!this.targetAchieved && this.state.lines >= this.targetLines) {
        this.targetAchieved = true;
        this.targetClearedTime = this.simTime;
        this.actionFeed.unshift({ text: '🏆 TARGET CLEARED! VICTORY!', color: '#ffd700', time: this.simTime });
        this._logAudioEvent('celebration', 987.77, 0.6, 1.0);
      }

      // Match Climax: continuous active gameplay until final 2.8s
      if (!this.finished && this.simTime >= matchClimaxTime) {
        this.finished = true;
        this.finishTime = this.simTime;
        this.finishReason = (this.targetAchieved || this.state.lines >= this.targetLines)
          ? 'TARGET_LINES_REACHED'
          : 'TIME_LIMIT_REACHED';
      }

      // Trim action feed
      if (this.actionFeed.length > 5) this.actionFeed.pop();

      this._updateParticles(deltaTime);
    }

    _logAudioEvent(type, freq, duration, volume = 0.5) {
      const evt = {
        type,
        time: this.simTime,
        frequency: freq,
        duration: duration,
        volume: volume
      };
      this.events.push(evt);
      this.audioEvents.push(evt);
    }

    _spawnClearParticles(rows, isTetris = false) {
      if (!rows || rows.length === 0) return;
      const count = isTetris ? 45 : 20;
      const colors = isTetris ? ['#ffd700', '#ff007f', '#00f0ff', '#ffffff'] : ['#00f0ff', '#79ef43', '#ffffff'];
      for (const r of rows) {
        const py = 380 + (r - HIDDEN_ROWS) * 54 + 27;
        for (let i = 0; i < count; i++) {
          const px = 150 + this.fxRng.next() * 540;
          const angle = this.fxRng.next() * Math.PI * 2;
          const speed = (isTetris ? 220 : 140) * (0.4 + this.fxRng.next() * 0.8);
          this.particles.push({
            x: px,
            y: py,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 40,
            color: colors[Math.floor(this.fxRng.next() * colors.length)],
            radius: 2 + this.fxRng.next() * 4,
            alpha: 1.0,
            life: 0.6 + this.fxRng.next() * 0.5
          });
        }
      }
    }

    _updateParticles(dt = 1 / 60) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 320 * dt; // gravity
        p.alpha -= dt / p.life;
        if (p.alpha <= 0) {
          this.particles.splice(i, 1);
        }
      }
    }

    observe() {
      return {
        gameType: 'canvas_tetris',
        simTime: this.simTime,
        frameIndex: this.frameIndex,
        isFinished: this.isFinished(),
        score: this.state.score,
        lines: this.state.lines,
        level: this.state.level,
        targetLines: this.targetLines,
        startingLevel: this.startingLevel,
        piecesPlaced: this.piecesPlaced,
        tetrisCount: this.tetrisCount,
        finishReason: this.finishReason,
        result: this.getResult()
      };
    }

    getEvents() {
      return this.events;
    }

    isFinished() {
      return this.finished;
    }

    getResult() {
      let winnerName = 'AUTONOMOUS AI';
      let outcomeLabel = 'COMPLETED';

      if (this.finishReason === 'TARGET_LINES_REACHED') {
        winnerName = 'AI AUTOPILOT';
        outcomeLabel = `TARGET CLEARED (${this.state.lines}/${this.targetLines} LINES)`;
      } else if (this.finishReason === 'TOPPED_OUT') {
        winnerName = 'MATRIX LOCKOUT';
        outcomeLabel = `TOPPED OUT AT ${this.state.lines} LINES`;
      } else {
        winnerName = 'TIME LIMIT';
        outcomeLabel = `TIMEOUT · ${this.state.lines}/${this.targetLines} LINES`;
      }

      return {
        gameType: 'canvas_tetris',
        winner: winnerName,
        outcome: outcomeLabel,
        score: this.state.score,
        winningScore: this.state.score,
        lines: this.state.lines,
        targetLines: this.targetLines,
        level: this.state.level,
        tetrisCount: this.tetrisCount,
        doubleCount: this.doubleCount,
        tripleCount: this.tripleCount,
        piecesPlaced: this.piecesPlaced,
        finishTime: this.finishTime || this.simTime,
        finishReason: this.finishReason,
        isFinished: this.finished
      };
    }

    getReplay() {
      return {
        gameType: 'canvas_tetris',
        seed: this.seed,
        config: this.config,
        totalFrames: this.frameIndex,
        durationSeconds: this.simTime,
        result: this.getResult(),
        events: this.events
      };
    }

    setTheme(theme) {
      if (theme === 'light' || theme === 'light_clean') {
        this.theme = 'light_clean';
      } else {
        this.theme = 'dark_arcade';
      }
    }

    // 1080x1920 High-Definition Vertical Canvas Renderer
    render(ctx, options = {}) {
      const activeThemeName = options.theme || this.theme || 'dark_arcade';
      const pal = THEME_PALETTES[activeThemeName] || THEME_PALETTES.dark_arcade;
      const { dark } = pal;

      // 1. Background
      ctx.fillStyle = pal.bg;
      ctx.fillRect(0, 0, 1080, 1920);

      // Subtle background grid
      ctx.strokeStyle = pal.gridDot;
      ctx.lineWidth = 1;
      const gridStep = 60;
      for (let x = 0; x < 1080; x += gridStep) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 1920);
        ctx.stroke();
      }
      for (let y = 0; y < 1920; y += gridStep) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(1080, y);
        ctx.stroke();
      }

      // 2. Top Header State Machine
      if (this.simTime < 2.0 && !this.finished) {
        this._renderStateA_MatchIntro(ctx, pal);
      } else {
        this._renderStateB_LiveHeader(ctx, pal);
      }

      // 3. Main Playing Matrix (10 cols x 20 rows, 54px per cell = 540 x 1080)
      const matrixX = 150;
      const matrixY = 380;
      const cellW = 54;
      const cellH = 54;
      const boardW = COLS * cellW; // 540
      const boardH = (ROWS - HIDDEN_ROWS) * cellH; // 1080

      // Matrix Background and Outline
      ctx.save();
      ctx.shadowColor = pal.boardGlow;
      ctx.shadowBlur = dark ? 24 : 12;
      ctx.fillStyle = pal.boardBg;
      ctx.beginPath();
      ctx.roundRect(matrixX, matrixY, boardW, boardH, 16);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = pal.boardBorder;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(matrixX, matrixY, boardW, boardH, 16);
      ctx.stroke();

      // Matrix Grid Dots
      ctx.fillStyle = pal.gridDot;
      for (let y = 0; y < ROWS - HIDDEN_ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          ctx.beginPath();
          ctx.arc(matrixX + x * cellW + cellW / 2, matrixY + y * cellH + cellH / 2, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Settled Matrix Blocks
      for (let y = HIDDEN_ROWS; y < ROWS; y++) {
        const row = this.state.board[y];
        if (!row) continue;
        for (let x = 0; x < COLS; x++) {
          const type = row[x];
          if (!type) continue;
          this._drawBlock(ctx, matrixX + x * cellW, matrixY + (y - HIDDEN_ROWS) * cellH, cellW, type, pal);
        }
      }

      // Ghost Piece
      if (this.state.status === 'playing') {
        const d = dropDistance(this.state);
        const hue = pal.hues[this.state.piece.type] || 188;
        ctx.save();
        ctx.strokeStyle = dark ? `hsl(${hue} 85% 65%)` : `hsl(${hue} 70% 45%)`;
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 4]);

        for (const c of cellsOf({ ...this.state.piece, y: this.state.piece.y + d })) {
          if (c.y < HIDDEN_ROWS) continue;
          const bx = matrixX + c.x * cellW + 3;
          const by = matrixY + (c.y - HIDDEN_ROWS) * cellH + 3;
          ctx.beginPath();
          ctx.roundRect(bx, by, cellW - 6, cellH - 6, 8);
          ctx.stroke();
        }
        ctx.restore();

        // Active Falling Piece
        for (const c of cellsOf(this.state.piece)) {
          if (c.y < HIDDEN_ROWS) continue;
          this._drawBlock(ctx, matrixX + c.x * cellW, matrixY + (c.y - HIDDEN_ROWS) * cellH, cellW, this.state.piece.type, pal, true);
        }
      }

      // 4. Side HUD Cards (X: 730 to 1020)
      this._renderSidePanel(ctx, pal, matrixX + boardW + 28, matrixY);

      // 5. Bottom Action Feed & Metrics (Y: 1510 to 1860)
      this._renderBottomFeed(ctx, pal, matrixX, matrixY + boardH + 24, boardW + 320);

      // 6. Particles
      for (const p of this.particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 7. State C: Decisive Victory / Terminal Presentation
      if (this.finished) {
        this._renderStateC_VictoryCard(ctx, pal);
      }
    }

    _drawBlock(ctx, x, y, size, type, pal, isActive = false) {
      const hue = pal.hues[type] || 188;
      const pad = 3;
      const bw = size - pad * 2;
      const bh = size - pad * 2;
      const bx = x + pad;
      const by = y + pad;
      const rad = 8;

      ctx.save();
      // Block body gradient
      const grad = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
      if (pal.dark) {
        grad.addColorStop(0, `hsl(${hue} 85% 68%)`);
        grad.addColorStop(1, `hsl(${hue} 75% 48%)`);
      } else {
        grad.addColorStop(0, `hsl(${hue} 75% 58%)`);
        grad.addColorStop(1, `hsl(${hue} 65% 42%)`);
      }

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, rad);
      ctx.fill();

      // Inner bevel highlight
      ctx.strokeStyle = pal.dark ? 'rgba(255, 255, 255, 0.45)' : 'rgba(255, 255, 255, 0.6)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(bx + 1.5, by + 1.5, bw - 3, bh - 3, rad - 1);
      ctx.stroke();

      // Outer glow if active falling piece
      if (isActive && pal.dark) {
        ctx.shadowColor = `hsl(${hue} 90% 60%)`;
        ctx.shadowBlur = 14;
        ctx.strokeStyle = `hsl(${hue} 90% 75%)`;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      ctx.restore();
    }

    _renderStateA_MatchIntro(ctx, pal) {
      const top = 60;
      const cardW = 960;
      const cardH = 260;
      const cardX = (1080 - cardW) / 2;

      ctx.save();
      ctx.fillStyle = pal.cardBg;
      ctx.shadowColor = pal.boardGlow;
      ctx.shadowBlur = 24;
      ctx.beginPath();
      ctx.roundRect(cardX, top, cardW, cardH, 20);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = pal.cardBorder;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(cardX, top, cardW, cardH, 20);
      ctx.stroke();

      // Matchup Title
      ctx.fillStyle = pal.accentCyan;
      ctx.font = '950 32px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(this.title.toUpperCase(), 540, top + 52);

      // Question Hook
      ctx.fillStyle = pal.accentGold;
      ctx.font = '800 22px Inter, system-ui, sans-serif';
      ctx.fillText('⚡ WHO WINS THIS SPRINT? · MAKE YOUR PREDICTION ⚡', 540, top + 92);

      // Two Info Badges
      const bW = 430;
      const bH = 110;
      const bY = top + 120;

      // Left Badge: Rules
      ctx.fillStyle = pal.dark ? '#171d2d' : '#f1f5f9';
      ctx.beginPath();
      ctx.roundRect(cardX + 30, bY, bW, bH, 12);
      ctx.fill();
      ctx.fillStyle = pal.textSecondary;
      ctx.font = '700 14px Inter, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('RACE OBJECTIVE', cardX + 50, bY + 34);
      ctx.fillStyle = pal.textPrimary;
      ctx.font = '900 24px Inter, system-ui, sans-serif';
      ctx.fillText(`CLEAR ${this.targetLines} LINES TO WIN`, cardX + 50, bY + 70);

      // Right Badge: Starting Handicap
      ctx.fillStyle = pal.dark ? '#171d2d' : '#f1f5f9';
      ctx.beginPath();
      ctx.roundRect(cardX + 500, bY, bW, bH, 12);
      ctx.fill();
      ctx.fillStyle = pal.textSecondary;
      ctx.font = '700 14px Inter, system-ui, sans-serif';
      ctx.fillText('STARTING DIFFICULTY', cardX + 520, bY + 34);
      ctx.fillStyle = pal.accentMagenta;
      ctx.font = '900 24px Inter, system-ui, sans-serif';
      const handicapText = this.garbageRows > 0 ? `LVL ${this.startingLevel} · ${this.garbageRows} GARBAGE ROWS` : `LEVEL ${this.startingLevel} GRAVITY`;
      ctx.fillText(handicapText, cardX + 520, bY + 70);
    }

    _renderStateB_LiveHeader(ctx, pal) {
      const top = 60;
      const cardW = 960;
      const cardH = 260;
      const cardX = (1080 - cardW) / 2;

      ctx.save();
      ctx.fillStyle = pal.cardBg;
      ctx.beginPath();
      ctx.roundRect(cardX, top, cardW, cardH, 20);
      ctx.fill();
      ctx.strokeStyle = pal.cardBorder;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();

      // Title & Objective
      ctx.fillStyle = pal.textPrimary;
      ctx.font = '900 26px Inter, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('SLOW & STEADY TETRIS SPRINT', cardX + 34, top + 46);

      ctx.fillStyle = this.targetAchieved ? pal.accentGold : pal.accentCyan;
      ctx.font = '800 18px Inter, system-ui, sans-serif';
      ctx.textAlign = 'right';
      const rightText = this.targetAchieved ? '🏆 TARGET REACHED! BONUS RUN 🏆' : `TARGET: CLEAR ${this.targetLines} LINES`;
      ctx.fillText(rightText, cardX + cardW - 34, top + 46);

      // Progress Bar towards target lines
      const pbX = cardX + 34;
      const pbY = top + 74;
      const pbW = cardW - 68;
      const pbH = 24;
      const ratio = Math.min(1.0, this.state.lines / this.targetLines);

      ctx.fillStyle = pal.dark ? '#1b2234' : '#e2e8f0';
      ctx.beginPath();
      ctx.roundRect(pbX, pbY, pbW, pbH, 12);
      ctx.fill();

      if (ratio > 0) {
        const fillW = Math.max(pbH, pbW * ratio);
        const pGrad = ctx.createLinearGradient(pbX, pbY, pbX + fillW, pbY);
        pGrad.addColorStop(0, pal.accentCyan);
        pGrad.addColorStop(1, pal.accentGold);
        ctx.fillStyle = pGrad;
        ctx.beginPath();
        ctx.roundRect(pbX, pbY, fillW, pbH, 12);
        ctx.fill();
      }

      // Three Scorecard Columns
      const colW = (cardW - 68 - 32) / 3;
      const colY = top + 120;
      const colH = 110;

      // Col 1: Lines Cleared
      this._renderMetricBox(ctx, pal, pbX, colY, colW, colH, 'LINES CLEARED', `${this.state.lines} / ${this.targetLines}`, pal.accentGreen);

      // Col 2: Score
      this._renderMetricBox(ctx, pal, pbX + colW + 16, colY, colW, colH, 'CURRENT SCORE', this.state.score.toLocaleString(), pal.accentGold);

      // Col 3: Level & Pace
      this._renderMetricBox(ctx, pal, pbX + (colW + 16) * 2, colY, colW, colH, 'LEVEL · DROPS', `LVL ${this.state.level} · ${this.piecesPlaced}`, pal.accentCyan);
    }

    _renderMetricBox(ctx, pal, x, y, w, h, label, value, valColor) {
      ctx.fillStyle = pal.dark ? '#161c2d' : '#f8fafc';
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 14);
      ctx.fill();
      ctx.strokeStyle = pal.cardBorder;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = pal.textSecondary;
      ctx.font = '800 13px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, x + w / 2, y + 36);

      ctx.fillStyle = valColor || pal.textPrimary;
      ctx.font = '950 28px Inter, system-ui, sans-serif';
      ctx.fillText(value, x + w / 2, y + 78);
    }

    _renderSidePanel(ctx, pal, x, y) {
      const panelW = 220;
      const panelH = 1080;

      // Side Container
      ctx.fillStyle = pal.cardBg;
      ctx.beginPath();
      ctx.roundRect(x, y, panelW, panelH, 16);
      ctx.fill();
      ctx.strokeStyle = pal.cardBorder;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // NEXT Piece Label
      ctx.fillStyle = pal.textSecondary;
      ctx.font = '900 18px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('NEXT PIECES', x + panelW / 2, y + 44);

      // Next 3 Piece Miniatures
      const miniCell = 22;
      const queueList = this.state.queue.slice(0, 3);
      queueList.forEach((type, idx) => {
        const qBoxY = y + 72 + idx * 110;
        ctx.fillStyle = pal.dark ? '#171d2d' : '#f1f5f9';
        ctx.beginPath();
        ctx.roundRect(x + 16, qBoxY, panelW - 32, 94, 12);
        ctx.fill();

        const cells = cellsOf({ type, rot: 0, x: 0, y: 0 });
        const minX = Math.min(...cells.map((c) => c.x));
        const maxX = Math.max(...cells.map((c) => c.x));
        const minY = Math.min(...cells.map((c) => c.y));
        const maxY = Math.max(...cells.map((c) => c.y));
        const ox = x + panelW / 2 - ((maxX - minX + 1) * miniCell) / 2;
        const oy = qBoxY + 47 - ((maxY - minY + 1) * miniCell) / 2;

        for (const c of cells) {
          this._drawBlock(ctx, ox + (c.x - minX) * miniCell, oy + (c.y - minY) * miniCell, miniCell, type, pal);
        }
      });

      // Side Stats Dividers
      const statsY = y + 430;
      ctx.fillStyle = pal.textSecondary;
      ctx.font = '900 16px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('BREAKDOWN', x + panelW / 2, statsY);

      // Stat cards: Tetris, Triples, Doubles, Singles
      const statsList = [
        { label: 'TETRIS (4-LINE)', val: this.tetrisCount, color: pal.accentGold },
        { label: 'TRIPLES (3-LINE)', val: this.tripleCount, color: pal.accentMagenta },
        { label: 'DOUBLES (2-LINE)', val: this.doubleCount, color: pal.accentGreen },
        { label: 'SINGLES (1-LINE)', val: this.singleCount, color: pal.accentCyan }
      ];

      statsList.forEach((st, i) => {
        const sy = statsY + 24 + i * 86;
        ctx.fillStyle = pal.dark ? '#161c2d' : '#f8fafc';
        ctx.beginPath();
        ctx.roundRect(x + 16, sy, panelW - 32, 72, 10);
        ctx.fill();

        ctx.fillStyle = pal.textSecondary;
        ctx.font = '800 12px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(st.label, x + panelW / 2, sy + 28);

        ctx.fillStyle = st.color;
        ctx.font = '950 24px Inter, system-ui, sans-serif';
        ctx.fillText(String(st.val), x + panelW / 2, sy + 58);
      });

      // Autopilot Badge at Bottom of Side Panel
      const botY = statsY + 390;
      ctx.fillStyle = pal.dark ? 'rgba(0, 240, 255, 0.12)' : 'rgba(2, 132, 199, 0.12)';
      ctx.beginPath();
      ctx.roundRect(x + 16, botY, panelW - 32, 160, 14);
      ctx.fill();
      ctx.strokeStyle = pal.accentCyan;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = pal.accentCyan;
      ctx.font = '950 16px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🤖 AI AUTOPILOT', x + panelW / 2, botY + 36);

      ctx.fillStyle = pal.textSecondary;
      ctx.font = '700 12px Inter, system-ui, sans-serif';
      ctx.fillText('HEURISTIC ENGINE', x + panelW / 2, botY + 62);
      ctx.fillText('PIERRE DELLACHERIE', x + panelW / 2, botY + 84);

      ctx.fillStyle = pal.accentGold;
      ctx.font = '800 14px Inter, system-ui, sans-serif';
      ctx.fillText(`INPUT PACE: ${this.pace} STEPS`, x + panelW / 2, botY + 124);
    }

    _renderBottomFeed(ctx, pal, x, y, w) {
      ctx.save();
      ctx.fillStyle = pal.cardBg;
      ctx.beginPath();
      ctx.roundRect(x, y, w, 220, 16);
      ctx.fill();
      ctx.strokeStyle = pal.cardBorder;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = pal.textSecondary;
      ctx.font = '900 16px Inter, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('LIVE ACTION STREAM', x + 28, y + 36);

      // Display up to 3 recent actions
      const recent = this.actionFeed.slice(0, 3);
      if (recent.length === 0) {
        ctx.fillStyle = pal.textSecondary;
        ctx.font = '700 16px Inter, system-ui, sans-serif';
        ctx.fillText('Engaging autopilot... Placements running at 60 FPS', x + 28, y + 80);
      } else {
        recent.forEach((act, idx) => {
          const ay = y + 74 + idx * 46;
          ctx.fillStyle = act.color || pal.textPrimary;
          ctx.font = '900 20px Inter, system-ui, sans-serif';
          ctx.fillText(`▶  ${act.text}`, x + 28, ay);
        });
      }
      ctx.restore();
    }

    _renderStateC_VictoryCard(ctx, pal) {
      const modalW = 860;
      const modalH = 480;
      const mx = (1080 - modalW) / 2;
      const my = (1920 - modalH) / 2;

      ctx.save();
      // Backdrop dim
      ctx.fillStyle = pal.dark ? 'rgba(5, 7, 14, 0.85)' : 'rgba(15, 23, 42, 0.75)';
      ctx.fillRect(0, 0, 1080, 1920);

      // Card
      ctx.fillStyle = pal.cardBg;
      ctx.shadowColor = pal.accentGold;
      ctx.shadowBlur = 32;
      ctx.beginPath();
      ctx.roundRect(mx, my, modalW, modalH, 24);
      ctx.fill();
      ctx.strokeStyle = pal.accentGold;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();

      // Card Header
      const isVictory = this.finishReason === 'TARGET_LINES_REACHED';
      ctx.fillStyle = isVictory ? pal.accentGold : pal.accentMagenta;
      ctx.font = '950 42px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      const mainTitle = isVictory ? '🏆 SLOW & STEADY WINS! 🏆' : (this.finishReason === 'TOPPED_OUT' ? '⚠️ MATRIX LOCKOUT' : '⏱️ TIME LIMIT REACHED');
      ctx.fillText(mainTitle, 540, my + 80);

      // Deciding Reason
      ctx.fillStyle = pal.textPrimary;
      ctx.font = '900 24px Inter, system-ui, sans-serif';
      const reasonText = isVictory
        ? `METHODICAL AI CLEARED TARGET WITH ${this.state.lines} LINES!`
        : `CLEARED ${this.state.lines} / ${this.targetLines} LINES BEFORE ${this.finishReason === 'TOPPED_OUT' ? 'LOCKOUT' : 'TIMEOUT'}`;
      ctx.fillText(reasonText, 540, my + 130);

      // Comparable Final Stats Grid
      const statW = 360;
      const statH = 100;
      const sY = my + 180;

      // Box 1: Final Score
      this._renderMetricBox(ctx, pal, mx + 50, sY, statW, statH, 'FINAL SCORE', this.state.score.toLocaleString(), pal.accentGold);

      // Box 2: Total Lines Cleared
      this._renderMetricBox(ctx, pal, mx + 450, sY, statW, statH, 'LINES CLEARED', `${this.state.lines} LINES`, pal.accentGreen);

      // Box 3: Tetris Clears
      this._renderMetricBox(ctx, pal, mx + 50, sY + 120, statW, statH, 'TETRIS (4-LINE) CLEARS', `${this.tetrisCount} CLEARS`, pal.accentCyan);

      // Box 4: Total Pieces Placed
      this._renderMetricBox(ctx, pal, mx + 450, sY + 120, statW, statH, 'PIECES PLACED', `${this.piecesPlaced} TETROMINOES`, pal.accentMagenta);

      // Footer
      ctx.fillStyle = pal.textSecondary;
      ctx.font = '800 16px Inter, system-ui, sans-serif';
      ctx.fillText('BURSTPOINT AUTONOMOUS BROADCAST · DETERMINISTIC SEED VERIFIED', 540, my + 440);
    }
  }

  return { TetrisBurstGame };
});
