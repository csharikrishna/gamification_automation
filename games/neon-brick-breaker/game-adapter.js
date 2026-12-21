// Neon Brick Breaker Swarm Physics Environment
// Hundreds of glowing physics balls demolishing high-HP neon bricks with ASMR shatter particles.
// Conforms strictly to Universal GameAdapter contract with 100% Deterministic Seeded PRNG.

var _PRNG = typeof PRNG !== 'undefined'
  ? PRNG
  : (typeof require !== 'undefined' ? (function() {
      try { return require('../../core/simulation/prng').PRNG; } catch (e) { return require('../../src/prng').PRNG; }
    })() : null);

var _GameAdapter = typeof GameAdapter !== 'undefined'
  ? GameAdapter
  : (typeof require !== 'undefined' ? (function() {
      try { return require('../../core/contracts/game-adapter').GameAdapter; } catch (e) { return require('../../src/game_adapter').GameAdapter; }
    })() : class {});

// Deterministic launch math: native Math.sin/cos differ by an ulp between
// V8 versions, which can change the contact order of a dense brick swarm.
// Same range-reduced polynomial used by the locked race, without importing it.
function brickLaunchSin(x) {
  const half = Math.PI / 2, tau = Math.PI * 2;
  x -= tau * Math.round(x / tau);
  if (x > half) x = Math.PI - x;
  else if (x < -half) x = -Math.PI - x;
  const x2 = x * x;
  return x * (1 - x2 / 6 * (1 - x2 / 20 * (1 - x2 / 42 * (1 - x2 / 72 * (1 - x2 / 110 * (1 - x2 / 156 * (1 - x2 / 210 * (1 - x2 / 272))))))));
}

class BrickBreakerGame extends _GameAdapter {
  constructor(config = {}, seed = null) {
    super(config, seed);
    this.gameType = 'brick_breaker';
    this.type = 'brick_breaker';
    this.initialize(config, seed);
  }

  initialize(config = {}, seed = null) {
    this.config = config;
    this.seed = seed ?? config.seed ?? 1337;
    this.rng = new (_PRNG || class { random() { return 0.5; } range(a, b) { return (a + b) / 2; } choice(arr) { return arr[0]; } })(this.seed);

    this.title = config.title || 'Brick Breaker';
    this.durationSeconds = config.durationSeconds || 16;
    this.fps = config.fps || 60;
    this.simTime = 0;
    this.frameIndex = 0;
    this.finished = false;

    this.events = [];
    this.particles = [];

    // Bricks grid setup
    this.bricks = [];
    const rows = 6;
    const cols = 7;
    const startY = 360;
    const brickW = 120;
    const brickH = 55;
    const gap = 14;
    const totalW = cols * brickW + (cols - 1) * gap;
    const startX = (1080 - totalW) / 2;

    const COLORS = ['#ff786c','#ff9c65','#ffd571','#bae6a0','#7adacc','#87bdf3'];

    for (let r = 0; r < rows; r++) {
      const rowColor = COLORS[r % COLORS.length];
      const baseHp = (rows - r) * 25;
      for (let c = 0; c < cols; c++) {
        this.bricks.push({
          x: startX + c * (brickW + gap),
          y: startY + r * (brickH + gap),
          w: brickW,
          h: brickH,
          maxHp: baseHp,
          hp: baseHp,
          color: rowColor,
          alive: true,
          hitGlow: 0
        });
      }
    }

    this.initialTotalHp = this.bricks.reduce((sum, b) => sum + b.maxHp, 0);

    // Ball Swarm setup (launches from bottom)
    this.balls = [];
    this.totalBallBudget = config.ballCount || 240;
    this.spawnIndex = 0;

    this.winner = null;
    this.lastBounceTime = 0;
    this.clearedPct = 0;
  }

  step(dt = 1 / 60) {
    this.update(dt);
  }

  update(dt = 1 / 60) {
    if (this.finished) return;
    this.simTime += dt;
    this.frameIndex++;
    if (this.winner) {
      // The result is immutable during the outro, but the banner can animate.
      this._advanceOutroEffects(dt);
      if (this.simTime >= this.durationSeconds - 0.001) this.finished = true;
      return;
    }

    // Launch swarm from bottom cannon with deterministic seeded spread
    if (this.spawnIndex < this.totalBallBudget && this.frameIndex % 2 === 0) {
      const launchAngle = -Math.PI / 2 + this.rng.range(-0.55, 0.55);
      const speed = this.rng.range(850, 1050);
      this.balls.push({
        x: 540 + this.rng.range(-20, 20),
        y: 1720,
        vx: brickLaunchSin(launchAngle + Math.PI / 2) * speed,
        vy: brickLaunchSin(launchAngle) * speed,
        radius: 7.5,
        color: '#00f0ff'
      });
      this.spawnIndex++;
    }

    // Decay brick glows
    for (const b of this.bricks) {
      if (b.hitGlow > 0) b.hitGlow = Math.max(0, b.hitGlow - dt * 4.0);
    }

    // Move Balls and collide
    for (const ball of this.balls) {
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;

      // Outer walls
      if (ball.x - ball.radius < 40) {
        ball.x = 40 + ball.radius;
        ball.vx = Math.abs(ball.vx);
        this.logSound();
      } else if (ball.x + ball.radius > 1040) {
        ball.x = 1040 - ball.radius;
        ball.vx = -Math.abs(ball.vx);
        this.logSound();
      }

      if (ball.y - ball.radius < 300) {
        ball.y = 300 + ball.radius;
        ball.vy = Math.abs(ball.vy);
        this.logSound();
      } else if (ball.y + ball.radius > 1750) {
        ball.y = 1750 - ball.radius;
        ball.vy = -Math.abs(ball.vy);
        this.logSound();
      }

      // Check Brick Collisions (AABB)
      for (const brick of this.bricks) {
        if (!brick.alive) continue;

        if (
          ball.x + ball.radius > brick.x &&
          ball.x - ball.radius < brick.x + brick.w &&
          ball.y + ball.radius > brick.y &&
          ball.y - ball.radius < brick.y + brick.h
        ) {
          // Bounce normal
          const overlapLeft = (ball.x + ball.radius) - brick.x;
          const overlapRight = (brick.x + brick.w) - (ball.x - ball.radius);
          const overlapTop = (ball.y + ball.radius) - brick.y;
          const overlapBottom = (brick.y + brick.h) - (ball.y - ball.radius);

          const minOverlapX = Math.min(overlapLeft, overlapRight);
          const minOverlapY = Math.min(overlapTop, overlapBottom);

          if (minOverlapX < minOverlapY) {
            ball.vx = (overlapLeft < overlapRight ? -1 : 1) * Math.abs(ball.vx);
          } else {
            ball.vy = (overlapTop < overlapBottom ? -1 : 1) * Math.abs(ball.vy);
          }

          brick.hp = Math.max(0, brick.hp - 1);
          brick.hitGlow = 1.0;
          this.logSound(0.06, 680 + (1.0 - brick.hp / brick.maxHp) * 300);

          if (brick.hp <= 0 && brick.alive) {
            brick.alive = false;
            this.triggerBrickShatter(brick);
            this.events.push({
              time: this.simTime,
              type: 'brick_shatter',
              brickColor: brick.color
            });
          }
          break;
        }
      }
    }

    this._advanceOutroEffects(dt);

    // Calculate Board Clearance %
    const remainingHp = this.bricks.filter(b => b.alive).reduce((sum, b) => sum + b.hp, 0);
    this.clearedPct = Math.min(100, Math.round(((this.initialTotalHp - remainingHp) / this.initialTotalHp) * 100));

    // Finish / Victory check
    const allCleared = this.bricks.every(b => !b.alive);
    if ((allCleared || this.simTime >= this.durationSeconds - 2.5) && !this.winner) {
      this.winner = {
        name: allCleared ? '100% BOARD CLEARED!' : `${this.clearedPct}% DAMAGE`,
        color: '#79ef43',
        winningScore: this.clearedPct,
        finishTime: this.simTime
      };
      this.events.push({ time: this.simTime, type: 'finish', data: { ...this.winner } });
    }

    if (this.winner) {
    }

    if (this.simTime >= this.durationSeconds - 0.001) {
      this.finished = true;
    }
  }

  _advanceOutroEffects(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += (p.gravity || 400) * dt;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
  }

  isFinished() {
    return !!this.finished;
  }

  logSound(volume = 0.05, pitch = 640) {
    if (this.simTime - this.lastBounceTime < 0.02) return;
    this.lastBounceTime = this.simTime;
    this.events.push({ time: this.simTime, type: 'bounce', volume, pitch });
  }

  triggerBrickShatter(brick) {
    const cx = brick.x + brick.w / 2;
    const cy = brick.y + brick.h / 2;
    for (let k = 0; k < 22; k++) {
      const angle = (k / 22) * Math.PI * 2;
      const spd = this.rng.range(80, 300);
      this.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        radius: this.rng.range(2, 6),
        color: brick.color,
        life: 0.75,
        maxLife: 0.75,
        gravity: 400
      });
    }
  }

  observe() {
    return {
      simTime: this.simTime,
      frameIndex: this.frameIndex,
      clearedPct: this.clearedPct,
      bricksRemaining: this.bricks.filter(b => b.alive).length,
      totalBricks: this.bricks.length,
      ballsActive: this.balls.length,
      winner: this.winner,
      isFinished: this.isFinished()
    };
  }

  getEvents() {
    return this.events;
  }

  getResult() {
    return {
      gameType: 'brick_breaker',
      title: this.title,
      winner: `${this.clearedPct}% DAMAGE`,
      winnerColor: '#79ef43',
      score: this.clearedPct,
      winningScore: this.clearedPct,
      clearedPct: this.clearedPct,
      totalBricks: this.bricks.length,
      bricksDemolished: this.bricks.filter(b => !b.alive).length,
      finishTime: this.winner?.finishTime ?? this.simTime,
      isFinished: this.isFinished(),
      stats: {
        totalBalls: this.balls.length,
        initialHp: this.initialTotalHp,
        remainingHp: this.bricks.filter(b => b.alive).reduce((s, b) => s + b.hp, 0)
      }
    };
  }

  getReplay() {
    return {
      gameType: 'brick_breaker',
      seed: this.seed,
      config: this.config,
      durationSeconds: this.simTime,
      clearedPct: this.clearedPct,
      result: this.getResult(),
      events: this.events
    };
  }

  render(ctx, options={}) {
    const remaining=this.bricks.filter(b=>b.alive).length;
    const total=this.bricks.length;
    const ink='#101b2c';
    ctx.save();
    ctx.fillStyle=ink;ctx.fillRect(0,0,1080,1920);
    const text=(s,y,sz,color)=>{
      ctx.fillStyle=color;ctx.font='900 '+sz+'px Inter, Arial, sans-serif';
      ctx.textBaseline='middle';ctx.textAlign='center';ctx.fillText(s,520,y,940);
    };
    if(options.episode?.angle?.goal && globalThis.drawSoloEpisodeHUD){
      globalThis.drawSoloEpisodeHUD(ctx,options.episode,{done:!!this.winner,broken:total-remaining,total},options.cue,options.videoTime ?? this.simTime);
    }else if(options.cue?.kind==='event')text(remaining+(remaining===1?' brick':' bricks')+' left',204,42,'#a1f5da');
    if(!options.episode?.angle?.goal && !options.cue){
      text(this.winner?(total-remaining)+' of '+total+' broken':this.simTime<2?'Can all '+total+' fall?':remaining+(remaining===1?' brick':' bricks')+' left',108,83,'#fff7de');
      text(this.winner?this.clearedPct+'% damage':this.totalBallBudget+' balls   /   '+total+' bricks',204,38,'#a1f5da');
    }
    ctx.fillStyle='#30415b';ctx.fillRect(60,261,920,9);
    ctx.fillStyle='#a1f5da';ctx.fillRect(60,261,920*(total-remaining)/total,9);
    const tile=(x,y,w,h,color)=>{
      ctx.beginPath();ctx.roundRect(x,y,w,h,10);ctx.fillStyle=color;ctx.fill();
    };
    // Recessed bed and bevels preserve the silhouette even during dense hits.
    tile(28,295,1024,1465,'#24334a');tile(39,301,1002,1448,'#0c1728');
    ctx.fillStyle='#213149';
    for(let y=337;y<1747;y+=64)for(let x=64;x<1040;x+=64)ctx.fillRect(x,y,3,3);
    for(const b of this.bricks){
      if(!b.alive)continue;
      const {x,y,w,h}=b;
      tile(x,y,w,h,'#060d1b');
      tile(x,y-3,w,h-4,b.color);
      ctx.fillStyle='#ffffff66';ctx.fillRect(x+9,y,w-18,3);
      ctx.fillStyle='#12142d40';ctx.fillRect(x+6,y+h-14,w-12,6);
      if(b.hitGlow>0){
        ctx.globalAlpha=b.hitGlow*.45;tile(x,y-3,w,h-4,'#fff');ctx.globalAlpha=1;
      }
      ctx.fillStyle='#141f30';ctx.font='900 29px Inter, Arial, sans-serif';
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(String(b.hp),x+w/2,y+h/2-5);
    }
    ctx.lineCap='round';
    for(const ball of this.balls){
      const {x,y,radius:r}=ball;
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-ball.vx*.025,y-ball.vy*.025);
      ctx.lineWidth=r*1.3;ctx.strokeStyle='#78ecdc59';ctx.stroke();
      ctx.fillStyle='#e4fff6';ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fill();
    }
    for(const p of this.particles){
      ctx.fillStyle=p.color;ctx.globalAlpha=p.life/p.maxLife;
      ctx.fillRect(p.x-p.radius,p.y-p.radius,p.radius*2,p.radius*2);
    }
    ctx.restore();
  }
}

if (typeof window !== 'undefined') {
  window.BrickBreakerGame = BrickBreakerGame;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { BrickBreakerGame };
}
