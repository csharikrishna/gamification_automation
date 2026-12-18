// Suika Fruit Merge Physics Game Adapter for Burstpoint Universal Engine
// Features circular rigid-body physics, fruit evolution merges, chain-reaction pops,
// danger-line overflow detection, autonomous drop AI, and 1080x1920 60 FPS portrait rendering.
// Conforms strictly to Universal GameAdapter contract with 100% Deterministic Seeded PRNG.

(function(root, factory) {
  if (typeof module === 'object' && module.exports) {
    const prngModule = (function() {
      try { return require('../../core/simulation/prng'); } catch (e) { return require('../../src/prng'); }
    })();
    const adapterModule = (function() {
      try { return require('../../core/contracts/game-adapter'); } catch (e) { return require('../../src/game_adapter'); }
    })();
    module.exports = factory(prngModule.PRNG, adapterModule.GameAdapter, require('./rendering/game-art'));
  } else {
    const PRNG = root.PRNG;
    const GameAdapter = root.GameAdapter || class {};
    root.SuikaBurstGame = factory(PRNG, GameAdapter, root.createSuikaArt);
    if (!root.GameRegistry) root.GameRegistry = {};
  }
})(typeof self !== 'undefined' ? self : this, function(PRNG, GameAdapter, createArt) {

  // Fruit Tier Configurations (11 evolutionary stages from Cherry to Watermelon)
  const FRUIT_TIERS = [
    { tier: 0, name: 'Cherry', emoji: '🍒', radius: 28, score: 2, color: '#ff1744', glow: '#ff5252' },
    { tier: 1, name: 'Strawberry', emoji: '🍓', radius: 38, score: 4, color: '#ff3d00', glow: '#ff6e40' },
    { tier: 2, name: 'Grape', emoji: '🍇', radius: 48, score: 8, color: '#9c27b0', glow: '#ba68c8' },
    { tier: 3, name: 'Orange', emoji: '🍊', radius: 60, score: 16, color: '#ff9800', glow: '#ffb74d' },
    { tier: 4, name: 'Lemon', emoji: '🍋', radius: 72, score: 32, color: '#ffd600', glow: '#ffff00' },
    { tier: 5, name: 'Apple', emoji: '🍎', radius: 86, score: 64, color: '#d50000', glow: '#ff1744' },
    { tier: 6, name: 'Pear', emoji: '🍐', radius: 102, score: 128, color: '#00e676', glow: '#69f0ae' },
    { tier: 7, name: 'Peach', emoji: '🍑', radius: 120, score: 256, color: '#ff8a80', glow: '#ffab91' },
    { tier: 8, name: 'Pineapple', emoji: '🍍', radius: 142, score: 512, color: '#ffab00', glow: '#ffd54f' },
    { tier: 9, name: 'Melon', emoji: '🍈', radius: 170, score: 1024, color: '#1de9b6', glow: '#64ffda' },
    { tier: 10, name: 'Watermelon', emoji: '🍉', radius: 210, score: 2048, color: '#ff5252', glow: '#ff1744' }
  ];

  const THEMES = {
    dark_arcade: {
      dark: true,
      bg: '#080c18',
      gridDot: 'rgba(255, 255, 255, 0.04)',
      jarBg: 'rgba(12, 18, 36, 0.88)',
      jarBorder: '#2979ff',
      jarGlow: 'rgba(41, 121, 255, 0.35)',
      dangerLine: '#ff1744',
      cardBg: 'rgba(18, 24, 46, 0.94)',
      cardBorder: 'rgba(255, 255, 255, 0.12)',
      textMain: '#f0f4ff',
      textMuted: '#8c9bb5',
      accentCyan: '#00f0ff',
      accentGold: '#ffd700',
      accentGreen: '#00e676'
    },
    light_clean: {
      dark: false,
      bg: '#f4f7fc',
      gridDot: 'rgba(0, 0, 0, 0.04)',
      jarBg: 'rgba(255, 255, 255, 0.94)',
      jarBorder: '#0284c7',
      jarGlow: 'rgba(2, 132, 199, 0.25)',
      dangerLine: '#dc2626',
      cardBg: '#ffffff',
      cardBorder: 'rgba(0, 0, 0, 0.08)',
      textMain: '#0f172a',
      textMuted: '#64748b',
      accentCyan: '#0284c7',
      accentGold: '#d97706',
      accentGreen: '#16a34a'
    }
  };

  if (typeof createArt !== 'function') throw new Error('createSuikaArt missing');
  const art = createArt({ THEMES, FRUIT_TIERS });

  class SuikaBurstGame extends (GameAdapter || class {}) {
    constructor(config = {}, seed = null) {
      super(config, seed);
      this.gameType = 'suika_game';
      this.type = 'suika_game';
      this.initialize(config, seed);
    }

    initialize(config = {}, seed = null) {
      this.config = config;
      this.seed = seed ?? config.seed ?? 777;
      this.rng = new PRNG(this.seed);

      this.title = config.title || '🍉 SUIKA MERGE · CAN AI CREATE WATERMELON? 🍉';
      this.subtitle = config.subtitle || 'Drop and merge identical fruits · Avoid the danger line!';
      this.durationSeconds = config.durationSeconds || 16;
      this.fps = config.fps || 60;
      this.simTime = 0;
      this.frameIndex = 0;
      this.finished = false;

      // Container Dimensions (1080x1920 central glass container)
      this.jarWidth = config.containerWidth || 720;
      this.jarHeight = 1200;
      this.jarX = (1080 - this.jarWidth) / 2;
      this.jarY = 380;
      this.dangerLineY = this.jarY + 110;
      this.spawnY = this.jarY - 40;

      // Theme
      const reqTheme = config.theme === 'light' || config.theme === 'light_clean' ? 'light_clean' : 'dark_arcade';
      this.theme = reqTheme;

      // Target Objective
      this.targetScore = config.targetScore || 500;
      if (typeof config.targetTier === 'number') {
        this.targetTier = Math.max(0, Math.min(10, config.targetTier));
      } else if (typeof config.targetTier === 'string') {
        const found = FRUIT_TIERS.find(f => f.name.toLowerCase() === config.targetTier.toLowerCase());
        this.targetTier = found ? found.tier : 8; // Default to Pineapple / Melon
      } else {
        this.targetTier = 8; // Default Pineapple (tier 8)
      }

      // Physics State
      this.fruits = [];
      this.particles = [];
      this.floatingScores = [];
      this.events = [];
      this.audioEvents = [];
      this.score = 0;
      this.mergesCount = 0;
      this.highestTier = 0;
      this.targetAchieved = false;
      this.targetAchievedTime = null;
      this.finishReason = null;
      this.finishTime = null;

      // Dropper & Autonomous Autopilot State
      this.nextFruitTier = this._rollNextFruit();
      this.dropperX = this.jarX + this.jarWidth / 2;
      this.targetDropperX = this.dropperX;
      this.currentDropperFruit = null;
      this.dropperState = 'spawning'; // 'spawning' -> 'sliding' -> 'aiming' -> 'dropping' -> 'cooldown'
      this.dropperTimer = 0;
      this.dropCadenceFrames = config.pace === 1 ? 130 : (config.pace === 2 ? 100 : 70); // ~1.5s - 2.0s per drop

      // Pre-seed bottom fruits if handicap configured
      if (config.handicapFruits && config.handicapFruits > 0) {
        this._initHandicap(config.handicapFruits);
      }

      this._loadNextDropperFruit();
    }

    _rollNextFruit() {
      // Spawn smaller starter fruits (tiers 0 to 4: Cherry to Lemon)
      return this.rng.rangeInt(0, 4);
    }

    _loadNextDropperFruit() {
      this.currentDropperFruit = {
        id: 'fruit_' + this.rng.rangeInt(1000, 999999),
        tier: this.nextFruitTier,
        x: this.dropperX,
        y: this.spawnY,
        vx: 0,
        vy: 0,
        isSettled: false,
        isDropping: false
      };
      this.nextFruitTier = this._rollNextFruit();
      this.dropperState = 'aiming';
      this.dropperTimer = 0;
      this._decideNextDropColumn();
    }

    _decideNextDropColumn() {
      if (!this.currentDropperFruit) return;
      const fruitTier = this.currentDropperFruit.tier;
      const fConfig = FRUIT_TIERS[fruitTier];
      const minX = this.jarX + fConfig.radius + 15;
      const maxX = this.jarX + this.jarWidth - fConfig.radius - 15;

      // Intelligent Heuristic: Search settled fruits for matching tier
      const matches = this.fruits.filter(f => f.tier === fruitTier && f.y > this.dangerLineY);
      if (matches.length > 0) {
        // Find highest matching fruit to drop directly above
        matches.sort((a, b) => a.y - b.y);
        const best = matches[0];
        // Add tiny seeded jitter to avoid deadlocks
        const jitter = (this.rng.random() - 0.5) * 12;
        this.targetDropperX = Math.max(minX, Math.min(maxX, best.x + jitter));
      } else {
        // If no match, search for a fruit one tier lower to build stack
        const lowerMatches = this.fruits.filter(f => f.tier === fruitTier - 1 && f.y > this.dangerLineY);
        if (lowerMatches.length > 0) {
          lowerMatches.sort((a, b) => b.y - a.y);
          this.targetDropperX = Math.max(minX, Math.min(maxX, lowerMatches[0].x));
        } else {
          // Drop into lowest surface valley
          const bins = 7;
          const binWidth = (maxX - minX) / bins;
          const binTops = Array(bins).fill(this.jarY + this.jarHeight);
          for (const f of this.fruits) {
            const bIdx = Math.floor((f.x - minX) / binWidth);
            if (bIdx >= 0 && bIdx < bins) {
              binTops[bIdx] = Math.min(binTops[bIdx], f.y - f.radius);
            }
          }
          // Pick deepest valley
          let deepestIdx = 0;
          let deepestY = -1;
          for (let b = 0; b < bins; b++) {
            if (binTops[b] > deepestY) {
              deepestY = binTops[b];
              deepestIdx = b;
            }
          }
          this.targetDropperX = minX + (deepestIdx + 0.5) * binWidth;
        }
      }
    }

    _initHandicap(count) {
      const num = Math.min(count, 12);
      for (let i = 0; i < num; i++) {
        const tier = this.rng.rangeInt(0, 3); // Tiers 0-3
        const fConfig = FRUIT_TIERS[tier];
        const x = this.jarX + fConfig.radius + 20 + this.rng.random() * (this.jarWidth - fConfig.radius * 2 - 40);
        const y = this.jarY + this.jarHeight - fConfig.radius - (i * 45);
        this.fruits.push({
          id: 'handicap_' + i,
          tier,
          x,
          y,
          vx: (this.rng.random() - 0.5) * 20,
          vy: 0,
          radius: fConfig.radius,
          dangerTimer: 0
        });
      }
    }

    step(dt = 1 / 60) {
      const victoryHoldDuration = 2.8;
      const matchClimaxTime = Math.max(3.0, this.durationSeconds - victoryHoldDuration);

      if (this.finished) {
        this.simTime += dt;
        this.frameIndex++;
        this._updateParticles(dt);
        return;
      }

      this.simTime += dt;
      this.frameIndex++;

      // 1. Autonomous Dropper AI Update
      this._updateDropper(dt);

      // 2. Physics & Collision Step
      this._updatePhysics(dt);

      // 3. Merging & Chain Reactions
      this._processMerges();

      // 4. Update Particle Effects
      this._updateParticles(dt);

      // 5. Danger Line Overflow & Milestone Victory Checks
      this._checkMilestones(matchClimaxTime, dt);
    }

    _updateDropper(dt) {
      // The current fruit is deliberately null during cooldown. Advance that
      // state before the fruit guard, otherwise the match drops exactly once.
      if (this.dropperState === 'cooldown') {
        this.dropperTimer += dt;
        if (this.dropperTimer >= 0.75) this._loadNextDropperFruit();
        return;
      }
      if (!this.currentDropperFruit) return;

      if (this.dropperState === 'aiming') {
        // Smoothly interpolate dropper toward target column
        const dx = this.targetDropperX - this.dropperX;
        const moveSpeed = 480; // px/sec
        if (Math.abs(dx) > 4) {
          this.dropperX += Math.sign(dx) * Math.min(Math.abs(dx), moveSpeed * dt);
        } else {
          this.dropperX = this.targetDropperX;
          this.dropperState = 'poised';
          this.dropperTimer = 0;
        }
        this.currentDropperFruit.x = this.dropperX;
      } else if (this.dropperState === 'poised') {
        // Brief pause at target column for spectator anticipation
        this.dropperTimer += dt;
        if (this.dropperTimer >= 0.25) {
          // Release fruit into container
          const fConfig = FRUIT_TIERS[this.currentDropperFruit.tier];
          this.fruits.push({
            id: this.currentDropperFruit.id,
            tier: this.currentDropperFruit.tier,
            x: this.dropperX,
            y: this.spawnY + fConfig.radius,
            vx: 0,
            vy: 80,
            radius: fConfig.radius,
            dangerTimer: 0
          });
          this._logAudioEvent('gate_chime', 440, 0.05, 0.35);
          this.currentDropperFruit = null;
          this.dropperState = 'cooldown';
          this.dropperTimer = 0;
        }
      }
    }

    _updatePhysics(dt) {
      const gravity = 1400; // px/s^2
      const restitution = 0.28;
      const friction = 0.985;
      const floorY = this.jarY + this.jarHeight;
      const leftX = this.jarX;
      const rightX = this.jarX + this.jarWidth;

      // Integrate velocities & positions
      for (const f of this.fruits) {
        f.vy += gravity * dt;
        f.vx *= Math.pow(friction, dt * 60);
        f.vy *= Math.pow(friction, dt * 60);
        f.x += f.vx * dt;
        f.y += f.vy * dt;

        // Container boundary collisions
        if (f.x - f.radius < leftX) {
          f.x = leftX + f.radius;
          f.vx = -f.vx * restitution;
        } else if (f.x + f.radius > rightX) {
          f.x = rightX - f.radius;
          f.vx = -f.vx * restitution;
        }

        if (f.y + f.radius > floorY) {
          f.y = floorY - f.radius;
          f.vy = -f.vy * restitution;
          // Apply floor friction
          f.vx *= 0.88;
        }

        // Clamp top ceiling so fruits never escape upwards
        if (f.y - f.radius < this.jarY - 80) {
          f.y = this.jarY - 80 + f.radius;
          if (f.vy < 0) f.vy = 0;
        }
      }

      // Circle-to-Circle Elastic Collisions (Sub-stepped for stability)
      const subSteps = 4;
      for (let s = 0; s < subSteps; s++) {
        const len = this.fruits.length;
        for (let i = 0; i < len; i++) {
          const f1 = this.fruits[i];
          for (let j = i + 1; j < len; j++) {
            const f2 = this.fruits[j];
            const dx = f2.x - f1.x;
            const dy = f2.y - f1.y;
            const distSq = dx * dx + dy * dy;
            const minDist = f1.radius + f2.radius;

            if (distSq < minDist * minDist && distSq > 0.0001) {
              const dist = Math.sqrt(distSq);
              const nx = dx / dist;
              const ny = dy / dist;

              // Positional push apart based on mass (radius squared)
              const overlap = minDist - dist;
              const m1 = f1.radius * f1.radius;
              const m2 = f2.radius * f2.radius;
              const totalM = m1 + m2;
              const r1 = m2 / totalM;
              const r2 = m1 / totalM;

              f1.x -= nx * overlap * r1;
              f1.y -= ny * overlap * r1;
              f2.x += nx * overlap * r2;
              f2.y += ny * overlap * r2;

              // Relative velocity exchange (only when moving toward each other)
              const vrel = (f1.vx - f2.vx) * nx + (f1.vy - f2.vy) * ny;
              if (vrel > 0) {
                const impulse = (1 + restitution) * vrel / totalM;
                f1.vx -= impulse * m2 * nx;
                f1.vy -= impulse * m2 * ny;
                f2.vx += impulse * m1 * nx;
                f2.vy += impulse * m1 * ny;
              }
            }
          }
        }
      }
    }

    _processMerges() {
      const toRemove = new Set();
      const newFruits = [];

      for (let i = 0; i < this.fruits.length; i++) {
        if (toRemove.has(i)) continue;
        const f1 = this.fruits[i];

        for (let j = i + 1; j < this.fruits.length; j++) {
          if (toRemove.has(j)) continue;
          const f2 = this.fruits[j];

          // Check if identical fruit tiers collide
          if (f1.tier === f2.tier && f1.tier < FRUIT_TIERS.length - 1) {
            const dx = f2.x - f1.x;
            const dy = f2.y - f1.y;
            const distSq = dx * dx + dy * dy;
            const minDist = f1.radius + f2.radius;

            if (distSq <= minDist * minDist * 1.05) {
              toRemove.add(i);
              toRemove.add(j);

              const nextTier = f1.tier + 1;
              const nextConfig = FRUIT_TIERS[nextTier];
              const midX = (f1.x + f2.x) / 2;
              const midY = (f1.y + f2.y) / 2;

              newFruits.push({
                id: 'merge_' + this.rng.rangeInt(1000, 999999),
                tier: nextTier,
                x: midX,
                y: midY,
                vx: (f1.vx + f2.vx) * 0.4,
                vy: -120, // Upward pop impulse
                radius: nextConfig.radius,
                dangerTimer: 0
              });

              // Update Score & Milestones
              this.score += nextConfig.score;
              this.mergesCount++;
              if (nextTier > this.highestTier) {
                this.highestTier = nextTier;
              }

              // Audio & Particle Events
              this._spawnMergeParticles(midX, midY, nextConfig);
              this.floatingScores.push({
                x: midX,
                y: midY - 20,
                text: `+${nextConfig.score}`,
                color: nextConfig.glow,
                alpha: 1.0,
                vy: -60
              });

              // Progressive Audio Synth
              const baseFreq = 261.63; // Middle C
              const noteFreq = baseFreq * Math.pow(1.122, nextTier * 1.5);
              if (nextTier >= 9) {
                // Massive celebration fanfare for Melon / Watermelon
                this._logAudioEvent('celebration', noteFreq, 0.6, 1.0);
              } else {
                this._logAudioEvent('multiplication_major', noteFreq, 0.2, 0.7);
              }

              break;
            }
          }
        }
      }

      if (toRemove.size > 0) {
        this.fruits = this.fruits.filter((_, idx) => !toRemove.has(idx)).concat(newFruits);
      }
    }

    _spawnMergeParticles(x, y, config) {
      const pCount = 18 + config.tier * 2;
      for (let i = 0; i < pCount; i++) {
        const angle = this.rng.random() * Math.PI * 2;
        const speed = 80 + this.rng.random() * 260;
        this.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: 3 + this.rng.random() * 5,
          color: config.glow,
          alpha: 1.0,
          decay: 1.6 + this.rng.random() * 1.2
        });
      }
    }

    _updateParticles(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.alpha -= p.decay * dt;
        if (p.alpha <= 0) {
          this.particles.splice(i, 1);
        }
      }

      for (let i = this.floatingScores.length - 1; i >= 0; i--) {
        const f = this.floatingScores[i];
        f.y += f.vy * dt;
        f.alpha -= 0.9 * dt;
        if (f.alpha <= 0) {
          this.floatingScores.splice(i, 1);
        }
      }
    }

    _checkMilestones(matchClimaxTime, dt = 1/60) {
      // Check Target Achievement
      const targetMet = this.highestTier >= this.targetTier || this.score >= this.targetScore;
      if (!this.targetAchieved && targetMet) {
        this.targetAchieved = true;
        this.targetAchievedTime = this.simTime;
        this._logAudioEvent('celebration', 880, 0.8, 1.0);
      }

      // Check Danger Line Overflow
      for (const f of this.fruits) {
        if (f.y - f.radius < this.dangerLineY && Math.abs(f.vy) < 25) {
          f.dangerTimer += dt;
          if (f.dangerTimer > 2.8) {
            this.finished = true;
            this.finishTime = this.simTime;
            this.finishReason = this.targetAchieved ? 'TARGET_OBJECTIVE_ACHIEVED' : 'CONTAINER_OVERFLOW';
            if (this.finishReason === 'CONTAINER_OVERFLOW') this._logAudioEvent('timeout_draw', 140, 0.5, 0.9);
            return;
          }
        } else {
          f.dangerTimer = 0;
        }
      }

      // Match Climax Timeout
      if (!this.finished && this.simTime >= matchClimaxTime) {
        this.finished = true;
        this.finishTime = this.simTime;
        this.finishReason = this.targetAchieved ? 'TARGET_OBJECTIVE_ACHIEVED' : 'TIME_LIMIT_REACHED';
      }
    }

    _logAudioEvent(type, freq, duration, gain) {
      const evt = {
        type,
        time: this.simTime,
        frequency: freq,
        duration,
        gain
      };
      this.events.push(evt);
      this.audioEvents.push(evt);
    }

    getAudioEvents() {
      return this.audioEvents;
    }

    observe() {
      return {
        simTime: this.simTime,
        frameIndex: this.frameIndex,
        score: this.score,
        highestTier: this.highestTier,
        highestTierName: FRUIT_TIERS[this.highestTier].name,
        fruitCount: this.fruits.length,
        mergesCount: this.mergesCount,
        isFinished: this.finished,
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
      const topFruit = FRUIT_TIERS[this.highestTier];
      let winner = 'AI SUIKA MASTER';
      let outcome = `ACHIEVED ${topFruit.name.toUpperCase()} (${this.score} PTS)`;

      if (this.finishReason === 'TARGET_OBJECTIVE_ACHIEVED') {
        winner = `${topFruit.name.toUpperCase()} MERGED!`;
        outcome = `CLEARED TARGET · ${this.score} POINTS · ${this.mergesCount} MERGES`;
      } else if (this.finishReason === 'CONTAINER_OVERFLOW') {
        winner = 'CONTAINER OVERFLOW';
        outcome = `OVERFLOW AT ${topFruit.name.toUpperCase()} · ${this.score} PTS`;
      }

      return {
        gameType: 'suika_game',
        winner,
        outcome,
        score: this.score,
        winningScore: this.score,
        highestTier: this.highestTier,
        highestFruit: topFruit.name,
        mergesCount: this.mergesCount,
        fruitCount: this.fruits.length,
        finishTime: this.finishTime || this.simTime,
        finishReason: this.finishReason,
        isFinished: this.finished
      };
    }

    getReplay() {
      return {
        gameType: 'suika_game',
        seed: this.seed,
        config: this.config,
        totalFrames: this.frameIndex,
        durationSeconds: this.simTime,
        result: this.getResult(),
        events: this.events
      };
    }

    // 1080x1920 High-Definition Vertical Canvas 2D Renderer
    render(ctx, options = {}) { return art.render(this, ctx, options); }
    _renderStateA_MatchIntro(ctx, pal) { return art._renderStateA_MatchIntro(this, ctx, pal); }
    _renderStateB_LiveHeader(ctx, pal) { return art._renderStateB_LiveHeader(this, ctx, pal); }
    _renderGlassJar(ctx, pal) { return art._renderGlassJar(this, ctx, pal); }
    _drawFruit(ctx, x, y, radius, tier, pal) { return art._drawFruit(this, ctx, x, y, radius, tier, pal); }
    _renderDropper(ctx, pal) { return art._renderDropper(this, ctx, pal); }
    _renderEvolutionLadder(ctx, pal) { return art._renderEvolutionLadder(this, ctx, pal); }
    _renderStateC_VictoryCard(ctx, pal) { return art._renderStateC_VictoryCard(this, ctx, pal); }

  }

  return { SuikaBurstGame, FRUIT_TIERS };
});
