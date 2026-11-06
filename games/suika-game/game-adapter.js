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
    module.exports = factory(prngModule.PRNG, adapterModule.GameAdapter);
  } else {
    const PRNG = root.PRNG;
    const GameAdapter = root.GameAdapter || class {};
    root.SuikaBurstGame = factory(PRNG, GameAdapter);
    if (!root.GameRegistry) root.GameRegistry = {};
  }
})(typeof self !== 'undefined' ? self : this, function(PRNG, GameAdapter) {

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
      this._checkMilestones(matchClimaxTime);
    }

    _updateDropper(dt) {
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
      } else if (this.dropperState === 'cooldown') {
        this.dropperTimer += dt;
        if (this.dropperTimer >= 0.75) {
          this._loadNextDropperFruit();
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

    _checkMilestones(matchClimaxTime) {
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
          f.dangerTimer += 1 / 60;
          if (f.dangerTimer > 2.8) {
            this.finished = true;
            this.finishTime = this.simTime;
            this.finishReason = 'CONTAINER_OVERFLOW';
            this._logAudioEvent('timeout_draw', 140, 0.5, 0.9);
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
    render(ctx, options = {}) {
      const pal = THEMES[this.theme] || THEMES.dark_arcade;
      const { dark } = pal;

      // 1. Fullscreen Background
      ctx.fillStyle = pal.bg;
      ctx.fillRect(0, 0, 1080, 1920);

      // Subtle Background Grid Dots
      ctx.fillStyle = pal.gridDot;
      for (let y = 30; y < 1920; y += 48) {
        for (let x = 30; x < 1080; x += 48) {
          ctx.beginPath();
          ctx.arc(x, y, 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 2. State A (Opening Hook: 0s to 1.8s) or State B (Live Broadcast Header)
      if (this.simTime < 1.8) {
        this._renderStateA_MatchIntro(ctx, pal);
      } else {
        this._renderStateB_LiveHeader(ctx, pal);
      }

      // 3. Central Glass Jar Container
      this._renderGlassJar(ctx, pal);

      // 4. Settled Fruit Spheres
      for (const f of this.fruits) {
        this._drawFruit(ctx, f.x, f.y, f.radius, f.tier, pal);
      }

      // 5. Dropper Mechanism & Active Fruit
      this._renderDropper(ctx, pal);

      // 6. Burst Particles & Floating Score Text
      for (const p of this.particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (const s of this.floatingScores) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, s.alpha);
        ctx.fillStyle = s.color;
        ctx.font = '900 32px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(s.text, s.x, s.y);
        ctx.restore();
      }

      // 7. Right-Side Fruit Evolution Ladder (Visual Guide)
      this._renderEvolutionLadder(ctx, pal);

      // 8. State C: Decisive Victory Climax Card
      if (this.finished) {
        this._renderStateC_VictoryCard(ctx, pal);
      }
    }

    _renderStateA_MatchIntro(ctx, pal) {
      const top = 60;
      const cardW = 960;
      const cardH = 260;
      const cardX = (1080 - cardW) / 2;

      ctx.save();
      ctx.fillStyle = pal.cardBg;
      ctx.shadowColor = pal.jarGlow;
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

      // Title
      ctx.fillStyle = pal.accentCyan;
      ctx.font = '950 32px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(this.title.toUpperCase(), 540, top + 52);

      // Hook Question
      ctx.fillStyle = pal.accentGold;
      ctx.font = '800 22px Inter, system-ui, sans-serif';
      ctx.fillText('⚡ CAN SLOW & STEADY MERGE THE WATERMELON? ⚡', 540, top + 94);

      // Target Badge
      const targetConfig = FRUIT_TIERS[this.targetTier];
      ctx.fillStyle = pal.dark ? '#1a2238' : '#f1f5f9';
      ctx.beginPath();
      ctx.roundRect(540 - 240, top + 120, 480, 56, 12);
      ctx.fill();

      ctx.fillStyle = pal.textMain;
      ctx.font = '700 22px Inter, system-ui, sans-serif';
      ctx.fillText(`TARGET: ${targetConfig.emoji} ${targetConfig.name.toUpperCase()} · ${this.targetScore} PTS`, 540, top + 156);

      // Action Transition
      ctx.fillStyle = pal.accentGreen;
      ctx.font = '900 24px Inter, system-ui, sans-serif';
      ctx.fillText('MAKE YOUR PREDICTION · MATCH STARTS NOW', 540, top + 224);
    }

    _renderStateB_LiveHeader(ctx, pal) {
      const top = 50;
      const cardW = 960;
      const cardH = 170;
      const cardX = (1080 - cardW) / 2;

      ctx.save();
      ctx.fillStyle = pal.cardBg;
      ctx.shadowColor = pal.jarGlow;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.roundRect(cardX, top, cardW, cardH, 16);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = pal.cardBorder;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(cardX, top, cardW, cardH, 16);
      ctx.stroke();

      // 4 Scoreboard Stats
      const colW = cardW / 4;
      const stats = [
        { label: 'SCORE', val: this.score.toString(), color: pal.accentCyan },
        { label: 'HIGHEST', val: `${FRUIT_TIERS[this.highestTier].emoji} ${FRUIT_TIERS[this.highestTier].name}`, color: pal.accentGold },
        { label: 'NEXT FRUIT', val: `${FRUIT_TIERS[this.nextFruitTier].emoji} ${FRUIT_TIERS[this.nextFruitTier].name}`, color: pal.accentGreen },
        { label: 'MERGES', val: this.mergesCount.toString(), color: pal.textMain }
      ];

      stats.forEach((s, i) => {
        const cx = cardX + (i + 0.5) * colW;
        ctx.fillStyle = pal.textMuted;
        ctx.font = '800 16px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(s.label, cx, top + 42);

        ctx.fillStyle = s.color;
        ctx.font = '900 28px Inter, system-ui, sans-serif';
        ctx.fillText(s.val, cx, top + 86);
      });

      // Target Progress Bar
      const targetConfig = FRUIT_TIERS[this.targetTier];
      const progRatio = Math.min(1.0, Math.max(this.highestTier / this.targetTier, this.score / this.targetScore));
      const barW = cardW - 60;
      const barH = 14;
      const barX = cardX + 30;
      const barY = top + 130;

      ctx.fillStyle = pal.dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW, barH, 7);
      ctx.fill();

      ctx.fillStyle = pal.accentCyan;
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW * progRatio, barH, 7);
      ctx.fill();
    }

    _renderGlassJar(ctx, pal) {
      // Container Glass Body
      ctx.save();
      ctx.fillStyle = pal.jarBg;
      ctx.shadowColor = pal.jarGlow;
      ctx.shadowBlur = pal.dark ? 28 : 14;
      ctx.beginPath();
      ctx.roundRect(this.jarX, this.jarY, this.jarWidth, this.jarHeight, 20);
      ctx.fill();
      ctx.restore();

      // Glass Border Walls
      ctx.strokeStyle = pal.jarBorder;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(this.jarX, this.jarY, this.jarWidth, this.jarHeight, 20);
      ctx.stroke();

      // Pulsing Danger Line
      const pulseAlpha = 0.4 + 0.3 * Math.sin(this.simTime * 6);
      ctx.save();
      ctx.strokeStyle = pal.dangerLine;
      ctx.globalAlpha = pulseAlpha;
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.moveTo(this.jarX + 10, this.dangerLineY);
      ctx.lineTo(this.jarX + this.jarWidth - 10, this.dangerLineY);
      ctx.stroke();

      ctx.fillStyle = pal.dangerLine;
      ctx.font = '800 16px Inter, system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('⚠️ DANGER LINE', this.jarX + this.jarWidth - 20, this.dangerLineY - 10);
      ctx.restore();
    }

    _drawFruit(ctx, x, y, radius, tier, pal) {
      const fConfig = FRUIT_TIERS[tier];

      ctx.save();
      // Outer 3D radial gradient
      const grad = ctx.createRadialGradient(
        x - radius * 0.35, y - radius * 0.35, radius * 0.1,
        x, y, radius
      );
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.3, fConfig.color);
      grad.addColorStop(1.0, fConfig.glow);

      ctx.fillStyle = grad;
      ctx.shadowColor = pal.dark ? fConfig.glow : 'rgba(0,0,0,0.18)';
      ctx.shadowBlur = pal.dark ? 16 : 8;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Fruit Specular Highlight
      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.beginPath();
      ctx.ellipse(x - radius * 0.3, y - radius * 0.35, radius * 0.28, radius * 0.16, -Math.PI / 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Centered Emoji Icon
      ctx.font = `${Math.round(radius * 0.95)}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(fConfig.emoji, x, y + 2);
    }

    _renderDropper(ctx, pal) {
      // Guide Line from Dropper down to Container
      ctx.save();
      ctx.strokeStyle = pal.dark ? 'rgba(0, 240, 255, 0.3)' : 'rgba(2, 132, 199, 0.3)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(this.dropperX, this.spawnY + 30);
      ctx.lineTo(this.dropperX, this.jarY + this.jarHeight);
      ctx.stroke();
      ctx.restore();

      // Dropper Rail / Arrow Indicator
      ctx.fillStyle = pal.accentCyan;
      ctx.beginPath();
      ctx.moveTo(this.dropperX - 14, this.spawnY - 35);
      ctx.lineTo(this.dropperX + 14, this.spawnY - 35);
      ctx.lineTo(this.dropperX, this.spawnY - 15);
      ctx.closePath();
      ctx.fill();

      // Ready Fruit in Dropper Slot
      if (this.currentDropperFruit) {
        const fConfig = FRUIT_TIERS[this.currentDropperFruit.tier];
        this._drawFruit(ctx, this.dropperX, this.spawnY, fConfig.radius, this.currentDropperFruit.tier, pal);
      }
    }

    _renderEvolutionLadder(ctx, pal) {
      const startX = this.jarX + this.jarWidth + 20;
      const startY = this.jarY + 60;
      const stepY = 100;

      ctx.fillStyle = pal.textMuted;
      ctx.font = '800 16px Inter, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('EVOLUTION', startX, startY - 20);

      // Draw ladder items from current tier upward
      const maxDisplay = Math.min(FRUIT_TIERS.length, 11);
      for (let i = 0; i < maxDisplay; i++) {
        const f = FRUIT_TIERS[i];
        const y = startY + i * stepY;
        const isCurrent = i === this.highestTier;

        ctx.save();
        if (isCurrent) {
          ctx.fillStyle = pal.dark ? 'rgba(0, 240, 255, 0.18)' : 'rgba(2, 132, 199, 0.14)';
          ctx.beginPath();
          ctx.roundRect(startX - 6, y - 22, 130, 44, 8);
          ctx.fill();
        }

        ctx.font = '28px "Segoe UI Emoji", sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(f.emoji, startX, y);

        ctx.fillStyle = isCurrent ? pal.accentCyan : (i < this.highestTier ? pal.textMain : pal.textMuted);
        ctx.font = isCurrent ? '900 16px Inter, sans-serif' : '700 14px Inter, sans-serif';
        ctx.fillText(f.name, startX + 38, y);
        ctx.restore();
      }
    }

    _renderStateC_VictoryCard(ctx, pal) {
      ctx.save();
      // Backdrop Dimmer
      ctx.fillStyle = pal.dark ? 'rgba(5, 8, 18, 0.88)' : 'rgba(240, 244, 255, 0.88)';
      ctx.fillRect(0, 0, 1080, 1920);

      const topFruit = FRUIT_TIERS[this.highestTier];
      const cardW = 900;
      const cardH = 580;
      const cardX = (1080 - cardW) / 2;
      const cardY = (1920 - cardH) / 2;

      // Glowing Victory Box
      ctx.fillStyle = pal.cardBg;
      ctx.shadowColor = topFruit.glow;
      ctx.shadowBlur = 40;
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 24);
      ctx.fill();

      ctx.strokeStyle = topFruit.glow;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 24);
      ctx.stroke();

      // Huge Fruit Emoji
      ctx.font = '100px "Segoe UI Emoji", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(topFruit.emoji, 540, cardY + 130);

      // Winner Announcement
      ctx.fillStyle = topFruit.glow;
      ctx.font = '950 48px Inter, system-ui, sans-serif';
      ctx.fillText(this.targetAchieved ? '🍉 TARGET ACHIEVED! 🍉' : '🏆 MATCH COMPLETE 🏆', 540, cardY + 210);

      ctx.fillStyle = pal.textMain;
      ctx.font = '800 32px Inter, system-ui, sans-serif';
      ctx.fillText(`HIGHEST FRUIT: ${topFruit.name.toUpperCase()}`, 540, cardY + 265);

      // Score and Merges Badges
      const stats = [
        { label: 'FINAL SCORE', val: this.score.toString() },
        { label: 'TOTAL MERGES', val: this.mergesCount.toString() },
        { label: 'SURVIVAL TIME', val: `${(this.finishTime || this.simTime).toFixed(1)}s` }
      ];

      stats.forEach((s, idx) => {
        const bx = cardX + 80 + idx * 260;
        const by = cardY + 320;
        ctx.fillStyle = pal.dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)';
        ctx.beginPath();
        ctx.roundRect(bx, by, 220, 90, 14);
        ctx.fill();

        ctx.fillStyle = pal.textMuted;
        ctx.font = '800 16px Inter, sans-serif';
        ctx.fillText(s.label, bx + 110, by + 34);

        ctx.fillStyle = pal.accentCyan;
        ctx.font = '950 32px Inter, sans-serif';
        ctx.fillText(s.val, bx + 110, by + 72);
      });

      // Decisive Status Message
      ctx.fillStyle = pal.accentGold;
      ctx.font = '900 24px Inter, system-ui, sans-serif';
      ctx.fillText(this.finishReason === 'CONTAINER_OVERFLOW'
        ? 'CONTAINER DANGER LINE EXCEEDED · AMAZING RUN!'
        : 'SLOW & STEADY PRECISION CREATED THE MASTERPIECE!',
        540, cardY + 470
      );

      ctx.restore();
    }
  }

  return { SuikaBurstGame, FRUIT_TIERS };
});
