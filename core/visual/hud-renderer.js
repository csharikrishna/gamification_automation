// Core Visual - HUD Renderer
// 1080x1920 mobile-readable dynamic scoreboard (animated population/HP counters),
// 6-beat opening hook banner (t=0..2.5s), curiosity question badge,
// and clean winner/loop card supporting dark_arcade and light_clean themes.

(function (root) {
  'use strict';

  function clamp(val, min, max) {
    return val < min ? min : (val > max ? max : val);
  }

  function hexToRgba(hex, alpha) {
    if (!hex || typeof hex !== 'string') return `rgba(255, 255, 255, ${alpha})`;
    if (hex.startsWith('rgba') || hex.startsWith('rgb')) return hex;
    const clean = hex.replace('#', '').trim();
    if (clean.length === 3) {
      const r = parseInt(clean[0] + clean[0], 16) || 0;
      const g = parseInt(clean[1] + clean[1], 16) || 0;
      const b = parseInt(clean[2] + clean[2], 16) || 0;
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
    const r = parseInt(clean.slice(0, 2), 16) || 0;
    const g = parseInt(clean.slice(2, 4), 16) || 0;
    const b = parseInt(clean.slice(4, 6), 16) || 0;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r || 0, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  const HUD_THEMES = {
    dark_arcade: {
      name: 'dark_arcade',
      isDark: true,
      headerBg: 'rgba(8, 12, 24, 0.92)',
      headerBorder: 'rgba(255, 255, 255, 0.14)',
      cardBg: 'rgba(15, 22, 38, 0.92)',
      cardBorder: 'rgba(255, 255, 255, 0.16)',
      badgeBg: 'rgba(20, 29, 50, 0.94)',
      badgeBorder: 'rgba(250, 204, 21, 0.45)',
      textPrimary: '#f8fafc',
      textSecondary: '#cbd5e1',
      textMuted: '#94a3b8',
      accentGold: '#facc15',
      hpTrack: 'rgba(255, 255, 255, 0.14)',
      bannerBg: 'rgba(7, 10, 20, 0.90)',
      bannerBorder: 'rgba(255, 255, 255, 0.20)',
      overlayScrim: 'rgba(4, 6, 14, 0.62)'
    },
    light_clean: {
      name: 'light_clean',
      isDark: false,
      headerBg: 'rgba(248, 250, 252, 0.94)',
      headerBorder: 'rgba(15, 23, 42, 0.12)',
      cardBg: 'rgba(255, 255, 255, 0.95)',
      cardBorder: 'rgba(15, 23, 42, 0.14)',
      badgeBg: 'rgba(241, 245, 249, 0.96)',
      badgeBorder: 'rgba(217, 119, 6, 0.45)',
      textPrimary: '#0f172a',
      textSecondary: '#334155',
      textMuted: '#64748b',
      accentGold: '#d97706',
      hpTrack: 'rgba(15, 23, 42, 0.10)',
      bannerBg: 'rgba(255, 255, 255, 0.95)',
      bannerBorder: 'rgba(15, 23, 42, 0.18)',
      overlayScrim: 'rgba(241, 245, 249, 0.58)'
    }
  };

  class HUDRenderer {
    constructor(options = {}) {
      this.width = options.width || 1080;
      this.height = options.height || 1920;
      this.theme = this._resolveThemeName(options.theme);
      this._animatedCounts = new Map();
      this._animatedHps = new Map();
    }

    _resolveThemeName(theme) {
      if (theme === 'light' || theme === 'light_clean') return 'light_clean';
      return 'dark_arcade';
    }

    setTheme(theme) {
      this.theme = this._resolveThemeName(theme);
    }

    getThemeTokens(themeOverride) {
      const name = themeOverride ? this._resolveThemeName(themeOverride) : this.theme;
      return HUD_THEMES[name] || HUD_THEMES.dark_arcade;
    }

    reset() {
      this._animatedCounts.clear();
      this._animatedHps.clear();
    }

    _getSmoothValue(map, key, target, dt) {
      const prev = map.has(key) ? map.get(key) : target;
      const step = clamp((dt || 1 / 60) * 10, 0.08, 1.0);
      const next = prev + (target - prev) * step;
      const snapped = Math.abs(target - next) < 0.15 ? target : next;
      map.set(key, snapped);
      return snapped;
    }

    _extractCompetitors(simState) {
      const concept = simState.concept || {};
      const specList = Array.isArray(concept.competitors) ? concept.competitors : [];
      const specMap = {};
      for (let i = 0; i < specList.length; i++) {
        specMap[specList[i].id] = specList[i];
      }

      if (Array.isArray(simState.competitors) && simState.competitors.length > 0) {
        return simState.competitors.map((c, idx) => {
          const spec = specMap[c.id] || {};
          return {
            id: c.id || `team_${idx}`,
            label: c.label || spec.label || (c.id || `TEAM ${idx + 1}`).toUpperCase(),
            color: c.color || spec.color || (idx === 0 ? '#c084fc' : '#4ade80'),
            count: typeof c.count === 'number' ? c.count : (typeof c.score === 'number' ? c.score : (Array.isArray(c.balls) ? c.balls.length : 0)),
            hp: typeof c.hp === 'number' ? c.hp : null,
            maxHp: typeof c.maxHp === 'number' ? c.maxHp : 100,
            eliminated: !!c.eliminated,
            abilities: c.abilities || spec.abilities || []
          };
        });
      }

      if (simState.lanes && typeof simState.lanes === 'object') {
        return Object.keys(simState.lanes).map((id, idx) => {
          const lane = simState.lanes[id] || {};
          const spec = specMap[id] || {};
          return {
            id,
            label: lane.label || spec.label || id.toUpperCase(),
            color: lane.color || spec.color || (idx === 0 ? '#c084fc' : '#4ade80'),
            count: typeof lane.exactScore === 'number' ? lane.exactScore : (Array.isArray(lane.balls) ? lane.balls.length : 0),
            hp: typeof lane.hp === 'number' ? lane.hp : null,
            maxHp: typeof lane.maxHp === 'number' ? lane.maxHp : 100,
            eliminated: !!lane.eliminated,
            abilities: lane.abilities || spec.abilities || []
          };
        });
      }

      return specList.map((spec, idx) => ({
        id: spec.id || `team_${idx}`,
        label: spec.label || `TEAM ${idx + 1}`,
        color: spec.color || (idx === 0 ? '#c084fc' : '#4ade80'),
        count: spec.initialCount || 1,
        hp: null,
        maxHp: 100,
        eliminated: false,
        abilities: spec.abilities || []
      }));
    }

    render(ctx, simState = {}, opts = {}) {
      if (!ctx) return;
      const w = opts.width || simState.width || this.width;
      const h = opts.height || simState.height || this.height;
      const dt = opts.dt || 1 / 60;
      const tok = this.getThemeTokens(opts.theme);
      const t = typeof simState.simTime === 'number' ? simState.simTime : (simState.time || 0);
      const concept = simState.concept || {};
      const competitors = this._extractCompetitors(simState);

      if (Array.isArray(simState.teams) && simState.winCondition) {
        this._drawMarbleLabHUD(ctx, w, h, tok, simState, concept, opts);
        return;
      }

      this._drawScoreboard(ctx, w, tok, competitors, concept, simState, dt);
      this._drawCuriosityBadge(ctx, w, tok, concept, simState);

      if (t >= 0 && t <= 2.5 && !simState.winner && !simState.finished) {
        this._drawOpeningHookBanner(ctx, w, h, tok, t, concept, competitors, simState);
      }

      if (simState.winner || simState.finished) {
        this._drawWinnerLoopCard(ctx, w, h, tok, competitors, concept, simState);
      }
    }

    _fitText(ctx, text, x, y, maxWidth, size, minSize, color, align = 'center') {
      const value = String(text ?? '');
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      ctx.fillStyle = color;
      let fontSize = size;
      do {
        ctx.font = '800 ' + fontSize + 'px "Inter", "Segoe UI", Arial, sans-serif';
        if (ctx.measureText(value).width <= maxWidth || fontSize <= minSize) break;
        fontSize -= 2;
      } while (fontSize >= minSize);
      ctx.fillText(value, x, y, maxWidth);
    }

    _formatTeamAbilityTag(team) {
      const abilities = Array.isArray(team.abilities) ? team.abilities : [];
      if (abilities.includes('multiply_on_hit')) return 'CLONES ON HIT';
      if (abilities.includes('split_on_hit') || abilities.includes('split_on_collision')) return 'SPLITS ON HIT';
      if (abilities.includes('shield')) return 'SHIELDED';
      if (abilities.includes('one_life')) {
        return abilities.includes('agile_bounce') ? '1 LIFE · AGILE' : '1 LIFE ONLY';
      }
      if (abilities.includes('comeback_boost')) return '35% SURGE';
      if (abilities.includes('giant') || abilities.includes('heavy_momentum') || abilities.includes('barrier_crusher') || abilities.includes('barrier_crush')) {
        return team.mass >= 2 ? `${Math.round(team.mass)}x MASS` : 'HEAVY TITAN';
      }
      if (abilities.includes('swarm_chip') || abilities.includes('swarm_agility') || abilities.includes('gap_slip')) {
        return `${team.initialCount || ''} TINY`.trim();
      }
      if (abilities.includes('chaos_gravity')) return 'CHAOS G';
      if (abilities.includes('gravity_anchor') || abilities.includes('steady_gravity')) return 'STEADY G';
      if (abilities.includes('speed_boost') || abilities.includes('speed_surge')) {
        return team.speedMultiplier ? `${Number(team.speedMultiplier).toFixed(1)}x SPEED` : 'TURBO';
      }
      if (abilities.includes('precision') || abilities.includes('precision_fit')) return 'PRECISION';
      if (abilities.includes('force') || abilities.includes('gate_pressure')) return 'HEAVY RAM';
      if (abilities.includes('early_surge') || abilities.includes('frontrunner')) return 'EARLY LEAD';
      if (abilities.includes('survival_dodge') || abilities.includes('survivor')) return 'SURVIVOR';
      return '';
    }

    _getEscalationCaption(state, teams) {
      if (state.isFinished || !Array.isArray(state.events) || state.events.length === 0) return null;
      const now = Number.isFinite(state.simTime) ? state.simTime : 0;
      const windowSec = 1.5;
      for (let i = state.events.length - 1; i >= 0; i--) {
        const ev = state.events[i];
        if (!ev || !Number.isFinite(ev.time)) continue;
        const age = now - ev.time;
        if (age < 0) continue;
        if (age > windowSec) break;
        const team = ev.teamId ? teams.find(t => t.id === ev.teamId) : null;
        const color = team ? team.color : null;
        let text = null;
        if (ev.type === 'comeback_trigger') text = 'COMEBACK SURGE!';
        else if (ev.type === 'barrier_break') text = 'BARRIER SHATTERED!';
        else if (ev.type === 'gravity_shift') text = (state.gravity && state.gravity.y < 0) ? 'GRAVITY INVERTED!' : 'GRAVITY SHIFT!';
        else if (ev.type === 'lead' && ev.data && ev.data.leadChanges > 0) text = (team ? team.label + ' ' : '') + 'TAKES THE LEAD!';
        else if (ev.type === 'tension') text = 'FINAL STRETCH!';
        if (text) {
          const alpha = age > (windowSec - 0.4) ? clamp((windowSec - age) / 0.4, 0, 1) : 1;
          return { text, color, alpha };
        }
      }
      return null;
    }

    _buildWinnerPayoff(state, teams, winner, result) {
      if (result.isDraw || !winner) {
        const score = teams.length ? teams[0].metric : 0;
        return `TIED AT ${score} — DRAW`;
      }
      const winScore = result.winningScore != null ? result.winningScore : winner.metric;
      const loseScore = result.losingScore != null ? result.losingScore : 0;
      let reason;
      if (state.winCondition === 'most_laps') {
        reason = `${winner.label} completed ${winScore} laps vs ${loseScore}`;
      } else if (state.winCondition === 'barrier_damage') {
        reason = `${winner.label} dealt ${winScore} dmg vs ${loseScore}`;
      } else if (state.winCondition === 'first_to_finish') {
        reason = `${winner.label} reached ${winScore} finishers first`;
      } else if (state.winCondition === 'last_standing') {
        reason = `${winner.label} survived with ${winScore} left`;
      } else {
        reason = `${winner.label} led ${winScore} to ${loseScore}`;
      }
      if (winner.comebackTriggered) reason += ' • COMEBACK SURGE';
      else if (result.leadChanges > 0) reason += ` • ${result.leadChanges} LEAD CHANGE${result.leadChanges > 1 ? 'S' : ''}`;
      return reason;
    }

    _drawMarbleLabHUD(ctx, w, h, tok, state, concept, opts) {
      const teams = state.teams;
      if (!teams.length) return;
      // Keep right margin clear of Shorts Like/Comment/Share rail (~15% right, ~5% top)
      const left = w * 0.045;
      const width = w * 0.81;
      const center = left + width / 2;
      const y = h * 0.05;
      const done = !!state.isFinished;
      const isSurvival = state.winCondition === 'last_standing';
      const isFinish = state.winCondition === 'first_to_finish';
      const laps = state.winCondition === 'most_laps';
      const damage = state.winCondition === 'barrier_damage';
      const scoreLabel = isSurvival ? 'ALIVE' : laps ? 'LAPS' : damage ? 'DAMAGE' : isFinish ? 'FINISHED' : 'POINTS';
      const value = team => isSurvival ? team.activeCount : isFinish ? team.finishedCount : team.metric;
      const formatValue = v => damage && !Number.isInteger(v) ? Number(v).toFixed(1) : String(v);
      const modeTitles = {
        multiplication_vs_speed: 'MULTIPLY vs SPEED',
        giant_vs_swarm: 'GIANT vs SWARM',
        split_vs_shield: 'SPLIT vs SHIELD',
        gravity_vs_chaos: 'GRAVITY vs CHAOS',
        last_marble_standing: 'SURVIVAL ARENA',
        comeback_machine: 'CAN THE UNDERDOG WIN?',
        impossible_gate: 'THE SHRINKING GATE',
        one_life_challenge: 'ONE LIFE ONLY'
      };
      const result = state.result || {};
      const winner = teams.find(team => team.id === result.winnerId);
      const videoTime = Number.isFinite(opts.videoTime) ? opts.videoTime : state.simTime;
      const opening = !done && videoTime < 2.2;
      const headline = done ? (winner ? winner.label + ' WINS' : 'DRAW')
        : (opening && concept.openingHook?.headline ? concept.openingHook.headline
          : modeTitles[state.mode] || 'WHO WINS?');
      ctx.save();
      this._fitText(ctx, headline, center, y + 6, width, 60, 34,
        done && winner ? winner.color : tok.textPrimary);
      const gap = 14;
      const cardWidth = (width - gap * (teams.length - 1)) / teams.length;
      const cardY = y + 50;
      const cardH = 142;
      const maxValue = Math.max(1, ...teams.map(value));
      const tied = teams.length > 1 && teams.every(team => value(team) === value(teams[0]));
      teams.forEach((team, index) => {
        const x = left + index * (cardWidth + gap);
        const leading = !tied && value(team) === maxValue;
        drawRoundedRect(ctx, x, cardY, cardWidth, cardH, 18);
        ctx.fillStyle = tok.cardBg;
        ctx.fill();
        ctx.lineWidth = leading || (done && winner?.id === team.id) ? 5 : 2;
        ctx.strokeStyle = team.color;
        ctx.stroke();

        // Live leader badge (top-right inside card)
        if (leading && !done) {
          const badgeW = 82;
          const badgeH = 28;
          drawRoundedRect(ctx, x + cardWidth - badgeW - 10, cardY + 10, badgeW, badgeH, 8);
          ctx.fillStyle = tok.accentGold;
          ctx.fill();
          this._fitText(ctx, 'LEAD', x + cardWidth - badgeW / 2 - 10, cardY + 24, badgeW - 8, 22, 20, '#0f172a');
        }

        const labelMaxW = leading && !done ? cardWidth - 104 : cardWidth - 24;
        const labelX = leading && !done ? x + 16 : x + cardWidth / 2;
        const labelAlign = leading && !done ? 'left' : 'center';
        this._fitText(ctx, team.label, labelX, cardY + 24,
          labelMaxW, 30, 24, tok.textPrimary, labelAlign);

        // Ability / difference tag for <1s premise clarity
        const abilityTag = this._formatTeamAbilityTag(team);
        const showPopulation = laps && (state.mode === 'multiplication_vs_speed' || state.mode === 'comeback_machine');
        const ballUnit = team.activeCount === 1 ? 'BALL' : 'BALLS';
        const secondary = showPopulation ? (abilityTag ? abilityTag + ' · ' : '') + team.activeCount + ' ' + ballUnit : abilityTag;
        if (secondary) {
          this._fitText(ctx, secondary, x + 16, cardY + 52,
            cardWidth - 32, 24, 22, team.color, 'left');
        }

        this._fitText(ctx, formatValue(value(team)), x + 16, cardY + 94,
          cardWidth * 0.54, 64, 38, tok.textPrimary, 'left');
        this._fitText(ctx, scoreLabel, x + cardWidth - 16, cardY + 96,
          cardWidth * 0.42, 24, 22, tok.textSecondary, 'right');

        ctx.fillStyle = tok.hpTrack;
        ctx.fillRect(x + 14, cardY + cardH - 14, cardWidth - 28, 6);
        ctx.fillStyle = team.color;
        ctx.fillRect(x + 14, cardY + cardH - 14,
          (cardWidth - 28) * clamp(value(team) / maxValue, 0, 1), 6);
      });
      // State the actual rule rather than displaying a vague slogan or a
      // misleading count. The HUD does not cover the starting position.
      const remaining = Math.max(0, state.durationSeconds - state.simTime);
      let rule = isSurvival ? (state.scoringVersion === 2 ? 'MOST SURVIVORS WIN' : 'LAST TEAM ALIVE')
        : laps ? 'MOST COMPLETED LAPS WINS'
        : damage ? 'MOST BARRIER DAMAGE WINS'
        : isFinish ? 'FIRST TO ' + state.finishTarget + ' FINISHERS'
        : state.winCondition === 'score_threshold' ? '1 / BALL  •  15 / BARRIER'
        : '1 / BALL  •  10 / FINISH';
      if (state.mode === 'impossible_gate' && isFinish) rule = 'FIRST TO ' + state.finishTarget + ' FINISHERS';
      const counts = teams.map(team => team.initialCount).join(' vs ');
      const clock = remaining.toFixed(1) + 's LEFT';
      const status = done ? 'FINAL RESULT' : videoTime < 2.2 ? 'START: ' + counts + '  •  ' + clock :
        state.scoringVersion === 2 && state.mode === 'comeback_machine' ? (teams[0].comebackTriggered ? 'BOOST ACTIVE • ' : '35% DEFICIT = BOOST • ') + clock :
        state.scoringVersion === 2 && state.mode === 'gravity_vs_chaos' && state.gravity ? (state.gravity.y < 0 ? 'CHAOS: UP ↑ • ' : 'CHAOS: DOWN ↓ • ') + clock : clock;
      this._fitText(ctx, rule, center, cardY + cardH + 26, width, 32, 24, tok.textSecondary);
      this._fitText(ctx, status, center, cardY + cardH + 60, width, 28, 23, tok.accentGold);

      // Winner payoff ("why did the winner win?") or transient escalation caption
      if (done) {
        const payoffText = this._buildWinnerPayoff(state, teams, winner, result);
        const pillY = cardY + cardH + 92;
        drawRoundedRect(ctx, left + 20, pillY - 22, width - 40, 44, 14);
        ctx.fillStyle = tok.bannerBg;
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = winner ? winner.color : tok.accentGold;
        ctx.stroke();
        this._fitText(ctx, payoffText, center, pillY, width - 64, 26, 22, tok.textPrimary);
      } else {
        const caption = this._getEscalationCaption(state, teams);
        if (caption && caption.alpha > 0.05) {
          ctx.globalAlpha = caption.alpha;
          const pillY = cardY + cardH + 92;
          drawRoundedRect(ctx, center - 240, pillY - 20, 480, 40, 12);
          ctx.fillStyle = tok.bannerBg;
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = caption.color || tok.accentGold;
          ctx.stroke();
          this._fitText(ctx, caption.text, center, pillY, 448, 26, 22, caption.color || tok.accentGold);
          ctx.globalAlpha = 1;
        } else {
          const meter = this._getModeOutcomeMeter(state, teams, concept, tok);
          if (meter) {
            this._drawModeOutcomeMeter(ctx, left, width, center, cardY + cardH + 92, tok, meter);
          }
        }
      }
      ctx.restore();
    }

    _getModeOutcomeMeter(state, teams, concept, tok) {
      const mode = state.mode;
      if (mode === 'comeback_machine' && teams.length >= 2) {
        const underdog = teams[0];
        const favorite = teams[1];
        const threshold = (concept && concept.rules && concept.rules.comebackThreshold) || state.comebackThreshold || 0.35;
        if (underdog.comebackTriggered) {
          return {
            label: 'COMEBACK SURGE ACTIVE!',
            ratio: 1,
            color: tok.accentGold
          };
        }
        const lead = favorite.metric || 0;
        const diff = Math.max(0, lead - (underdog.metric || 0));
        const deficit = lead > 0 ? diff / lead : 0;
        const ratio = clamp(deficit / Math.max(0.01, threshold), 0, 1);
        return {
          label: `COMEBACK CHARGE: ${Math.round(ratio * 100)}% (AT 35% DEFICIT)`,
          ratio,
          color: underdog.color || tok.accentGold
        };
      }

      if (mode === 'split_vs_shield' && Array.isArray(state.balls)) {
        const shieldedTeam = teams.find(t => Array.isArray(t.abilities) && t.abilities.includes('shield')) || teams[1];
        if (!shieldedTeam) return null;
        const shieldBalls = state.balls.filter(b => b.teamId === shieldedTeam.id);
        const totalPips = shieldBalls.reduce((s, b) => s + Math.max(0, b.shield || 0), 0);
        const maxPips = Math.max(1, shieldBalls.length * 2);
        const intactCount = shieldBalls.filter(b => (b.shield || 0) > 0).length;
        const pipSlots = clamp(shieldBalls.length, 2, 12);
        return {
          label: `SHIELDS: ${intactCount}/${shieldBalls.length} INTACT`,
          ratio: clamp(totalPips / maxPips, 0, 1),
          color: shieldedTeam.color || '#22d3ee',
          pips: intactCount,
          maxPips: pipSlots
        };
      }

      if (mode === 'giant_vs_swarm' && Array.isArray(state.obstacles)) {
        const barriers = state.obstacles.filter(o => o.kind === 'barrier');
        if (barriers.length === 0) return null;
        const totalMax = barriers.reduce((s, o) => s + (o.maxHp || 0), 0);
        const totalHp = barriers.reduce((s, o) => s + Math.max(0, o.hp || 0), 0);
        const intact = barriers.filter(o => !o.broken && o.hp > 0).length;
        const pct = totalMax > 0 ? Math.round((totalHp / totalMax) * 100) : 0;
        return {
          label: `FORTRESS HP: ${pct}% (${intact}/${barriers.length} BLOCKS)`,
          ratio: totalMax > 0 ? clamp(totalHp / totalMax, 0, 1) : 0,
          color: '#f97316'
        };
      }

      if (mode === 'impossible_gate' && Array.isArray(state.gates)) {
        const narrow = state.gates.filter(g => g.kind === 'narrowing');
        if (narrow.length === 0) return null;
        const minW = Math.min(...narrow.map(g => g.width || 0));
        const pct = clamp(Math.round((minW / 240) * 100), 0, 100);
        return {
          label: `NARROWEST GATE: ${Math.round(minW)}px (${pct}%)`,
          ratio: clamp(minW / 240, 0, 1),
          color: tok.accentGold
        };
      }

      if (mode === 'last_marble_standing' && state.arena && state.arena.safeZone && state.arena.safeZone.active) {
        const sz = state.arena.safeZone;
        const ratio = clamp((sz.radius - sz.minRadius) / Math.max(1, 620 - sz.minRadius), 0, 1);
        return {
          label: `SAFE RING: ${Math.round(sz.radius)}px`,
          ratio,
          color: '#fb7185'
        };
      }

      return null;
    }

    _drawModeOutcomeMeter(ctx, left, width, center, pillY, tok, meter) {
      const boxW = width - 40;
      const boxX = left + 20;
      const boxH = 38;
      drawRoundedRect(ctx, boxX, pillY - boxH * 0.5, boxW, boxH, 12);
      ctx.fillStyle = tok.bannerBg;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = hexToRgba(meter.color, 0.55);
      ctx.stroke();

      if (typeof meter.pips === 'number' && typeof meter.maxPips === 'number' && meter.maxPips > 0) {
        const pipAreaW = Math.min(260, boxW * 0.34);
        const pipGap = 5;
        const pipW = Math.max(8, (pipAreaW - pipGap * (meter.maxPips - 1)) / meter.maxPips);
        const pipH = 14;
        const pipStartX = boxX + boxW - pipAreaW - 14;
        const pipY = pillY - pipH * 0.5;
        const filledPips = Math.round(meter.ratio * meter.maxPips);
        for (let i = 0; i < meter.maxPips; i++) {
          drawRoundedRect(ctx, pipStartX + i * (pipW + pipGap), pipY, pipW, pipH, 4);
          ctx.fillStyle = i < filledPips ? meter.color : tok.hpTrack;
          ctx.fill();
        }
        this._fitText(ctx, meter.label, boxX + 16, pillY, boxW - pipAreaW - 44, 24, 22, tok.textPrimary, 'left');
      } else {
        const barW = Math.min(260, boxW * 0.34);
        const barX = boxX + boxW - barW - 14;
        const barH = 12;
        const barY = pillY - barH * 0.5;
        drawRoundedRect(ctx, barX, barY, barW, barH, 6);
        ctx.fillStyle = tok.hpTrack;
        ctx.fill();
        if (meter.ratio > 0) {
          drawRoundedRect(ctx, barX, barY, Math.max(8, barW * meter.ratio), barH, 6);
          ctx.fillStyle = meter.color;
          ctx.fill();
        }
        this._fitText(ctx, meter.label, boxX + 16, pillY, boxW - barW - 44, 24, 22, tok.textPrimary, 'left');
      }
    }

    _drawScoreboard(ctx, w, tok, competitors, concept, simState, dt) {
      const headerH = 236;
      ctx.save();

      // Top header bar
      ctx.fillStyle = tok.headerBg;
      ctx.fillRect(0, 0, w, headerH);
      ctx.strokeStyle = tok.headerBorder;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, headerH);
      ctx.lineTo(w, headerH);
      ctx.stroke();

      // Channel identity + mode label
      const channel = concept.channelIdentity || 'THE MARBLE LAB';
      ctx.fillStyle = tok.textMuted;
      ctx.font = '700 20px "Inter", "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(channel.toUpperCase(), 42, 34);

      const t = typeof simState.simTime === 'number' ? simState.simTime : (simState.time || 0);
      const dur = simState.durationSeconds || (concept.rules && concept.rules.targetDurationSeconds) || 24;
      ctx.textAlign = 'right';
      ctx.fillStyle = tok.textMuted;
      ctx.fillText(`${t.toFixed(1)}s / ${dur}s`, w - 42, 34);

      // Competitor cards (2..4 competitors cleanly laid out)
      const count = Math.max(1, competitors.length);
      const padX = 36;
      const gap = 18;
      const cardW = (w - padX * 2 - gap * (count - 1)) / count;
      const cardY = 58;
      const cardH = 112;

      // Determine leader by highest count/hp
      let leaderId = simState.leader || null;
      if (!leaderId && competitors.length >= 2) {
        const sorted = competitors.slice().sort((a, b) => b.count - a.count);
        if (sorted[0].count > sorted[1].count) leaderId = sorted[0].id;
      }

      for (let i = 0; i < competitors.length; i++) {
        const c = competitors[i];
        const x = padX + i * (cardW + gap);
        const isLeader = leaderId && leaderId === c.id;

        drawRoundedRect(ctx, x, cardY, cardW, cardH, 16);
        ctx.fillStyle = tok.cardBg;
        ctx.fill();
        ctx.lineWidth = isLeader ? 3 : 1.5;
        ctx.strokeStyle = isLeader ? c.color : tok.cardBorder;
        ctx.stroke();

        // Color dot + label
        ctx.fillStyle = c.color;
        ctx.beginPath();
        ctx.arc(x + 24, cardY + 28, 8, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = tok.textSecondary;
        ctx.font = '700 22px "Inter", "Segoe UI", Arial, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(c.label.slice(0, 14), x + 42, cardY + 29);

        if (isLeader) {
          ctx.fillStyle = tok.accentGold;
          ctx.font = '800 18px "Inter", "Segoe UI", Arial, sans-serif';
          ctx.textAlign = 'right';
          ctx.fillText('LEAD', x + cardW - 18, cardY + 29);
        }

        // Animated population / score counter
        const animCount = Math.round(this._getSmoothValue(this._animatedCounts, c.id, c.count, dt));
        ctx.fillStyle = c.eliminated ? tok.textMuted : tok.textPrimary;
        ctx.font = '800 44px "Inter", "Segoe UI", Arial, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(c.eliminated ? 'OUT' : String(animCount), x + 20, cardY + 76);

        // Optional animated HP bar if competitor has HP
        if (typeof c.hp === 'number') {
          const animHp = this._getSmoothValue(this._animatedHps, c.id, c.hp, dt);
          const ratio = clamp(animHp / Math.max(1, c.maxHp), 0, 1);
          const barW = Math.min(160, cardW * 0.42);
          const barX = x + cardW - barW - 18;
          const barY = cardY + 70;
          drawRoundedRect(ctx, barX, barY, barW, 14, 7);
          ctx.fillStyle = tok.hpTrack;
          ctx.fill();

          if (ratio > 0) {
            drawRoundedRect(ctx, barX, barY, Math.max(8, barW * ratio), 14, 7);
            ctx.fillStyle = c.color;
            ctx.fill();
          }
        }
      }

      ctx.restore();
    }

    _drawCuriosityBadge(ctx, w, tok, concept, simState) {
      const question = concept.curiosityQuestion || simState.curiosityQuestion || concept.premise;
      if (!question) return;

      ctx.save();
      const badgeW = w - 72;
      const badgeH = 44;
      const bx = 36;
      const by = 182;

      drawRoundedRect(ctx, bx, by, badgeW, badgeH, 12);
      ctx.fillStyle = tok.badgeBg;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = tok.badgeBorder;
      ctx.stroke();

      ctx.fillStyle = tok.accentGold;
      ctx.font = '800 22px "Inter", "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(question).slice(0, 62), w * 0.5, by + badgeH * 0.5);
      ctx.restore();
    }

    _getModeOutcomeMeter(state, teams, concept, tok) {
      const mode = state.mode;
      if (mode === 'comeback_machine' && teams.length >= 2) {
        const underdog = teams[0];
        const favorite = teams[1];
        const threshold = (concept && concept.rules && concept.rules.comebackThreshold) || state.comebackThreshold || 0.35;
        if (underdog.comebackTriggered) {
          return {
            label: 'COMEBACK SURGE ACTIVE!',
            ratio: 1,
            color: tok.accentGold
          };
        }
        const lead = favorite.metric || 0;
        const diff = Math.max(0, lead - (underdog.metric || 0));
        const deficit = lead > 0 ? diff / lead : 0;
        const ratio = clamp(deficit / Math.max(0.01, threshold), 0, 1);
        return {
          label: `COMEBACK CHARGE: ${Math.round(ratio * 100)}% (AT 35% DEFICIT)`,
          ratio,
          color: underdog.color || tok.accentGold
        };
      }

      if (mode === 'split_vs_shield' && Array.isArray(state.balls)) {
        const shieldedTeam = teams.find(t => Array.isArray(t.abilities) && t.abilities.includes('shield')) || teams[1];
        if (!shieldedTeam) return null;
        const shieldBalls = state.balls.filter(b => b.teamId === shieldedTeam.id);
        const totalPips = shieldBalls.reduce((s, b) => s + Math.max(0, b.shield || 0), 0);
        const maxPips = Math.max(1, shieldBalls.length * 2);
        const intactCount = shieldBalls.filter(b => (b.shield || 0) > 0).length;
        const pipSlots = clamp(shieldBalls.length, 2, 12);
        return {
          label: `SHIELDS: ${intactCount}/${shieldBalls.length} INTACT`,
          ratio: clamp(totalPips / maxPips, 0, 1),
          color: shieldedTeam.color || '#22d3ee',
          pips: intactCount,
          maxPips: pipSlots
        };
      }

      if (mode === 'giant_vs_swarm' && Array.isArray(state.obstacles)) {
        const barriers = state.obstacles.filter(o => o.kind === 'barrier');
        if (barriers.length === 0) return null;
        const totalMax = barriers.reduce((s, o) => s + (o.maxHp || 0), 0);
        const totalHp = barriers.reduce((s, o) => s + Math.max(0, o.hp || 0), 0);
        const intact = barriers.filter(o => !o.broken && o.hp > 0).length;
        const pct = totalMax > 0 ? Math.round((totalHp / totalMax) * 100) : 0;
        return {
          label: `FORTRESS HP: ${pct}% (${intact}/${barriers.length} BLOCKS)`,
          ratio: totalMax > 0 ? clamp(totalHp / totalMax, 0, 1) : 0,
          color: '#f97316'
        };
      }

      if (mode === 'impossible_gate' && Array.isArray(state.gates)) {
        const narrow = state.gates.filter(g => g.kind === 'narrowing');
        if (narrow.length === 0) return null;
        const minW = Math.min(...narrow.map(g => g.width || 0));
        const pct = clamp(Math.round((minW / 240) * 100), 0, 100);
        return {
          label: `NARROWEST GATE: ${Math.round(minW)}px (${pct}%)`,
          ratio: clamp(minW / 240, 0, 1),
          color: tok.accentGold
        };
      }

      if (mode === 'last_marble_standing' && state.arena && state.arena.safeZone && state.arena.safeZone.active) {
        const sz = state.arena.safeZone;
        const ratio = clamp((sz.radius - sz.minRadius) / Math.max(1, 620 - sz.minRadius), 0, 1);
        return {
          label: `SAFE RING: ${Math.round(sz.radius)}px`,
          ratio,
          color: '#fb7185'
        };
      }

      return null;
    }

    _drawModeOutcomeMeter(ctx, left, width, center, pillY, tok, meter) {
      const boxW = width - 40;
      const boxX = left + 20;
      const boxH = 38;
      drawRoundedRect(ctx, boxX, pillY - boxH * 0.5, boxW, boxH, 12);
      ctx.fillStyle = tok.bannerBg;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = hexToRgba(meter.color, 0.55);
      ctx.stroke();

      if (typeof meter.pips === 'number' && typeof meter.maxPips === 'number' && meter.maxPips > 0) {
        const pipAreaW = Math.min(260, boxW * 0.34);
        const pipGap = 5;
        const pipW = Math.max(8, (pipAreaW - pipGap * (meter.maxPips - 1)) / meter.maxPips);
        const pipH = 14;
        const pipStartX = boxX + boxW - pipAreaW - 14;
        const pipY = pillY - pipH * 0.5;
        const filledPips = Math.round(meter.ratio * meter.maxPips);
        for (let i = 0; i < meter.maxPips; i++) {
          drawRoundedRect(ctx, pipStartX + i * (pipW + pipGap), pipY, pipW, pipH, 4);
          ctx.fillStyle = i < filledPips ? meter.color : tok.hpTrack;
          ctx.fill();
        }
        this._fitText(ctx, meter.label, boxX + 16, pillY, boxW - pipAreaW - 44, 24, 22, tok.textPrimary, 'left');
      } else {
        const barW = Math.min(260, boxW * 0.34);
        const barX = boxX + boxW - barW - 14;
        const barH = 12;
        const barY = pillY - barH * 0.5;
        drawRoundedRect(ctx, barX, barY, barW, barH, 6);
        ctx.fillStyle = tok.hpTrack;
        ctx.fill();
        if (meter.ratio > 0) {
          drawRoundedRect(ctx, barX, barY, Math.max(8, barW * meter.ratio), barH, 6);
          ctx.fillStyle = meter.color;
          ctx.fill();
        }
        this._fitText(ctx, meter.label, boxX + 16, pillY, boxW - barW - 44, 24, 22, tok.textPrimary, 'left');
      }
    }

    _drawOpeningHookBanner(ctx, w, h, tok, t, concept, competitors, simState) {
      // Fade in quickly (0..0.15s), hold cleanly, fade out over 2.0..2.5s
      const fadeOut = t > 2.0 ? clamp(1 - (t - 2.0) / 0.5, 0, 1) : 1.0;
      const alpha = fadeOut;
      if (alpha <= 0.01) return;

      const hook = concept.openingHook || {};
      const headline = hook.headline
        || (competitors.length >= 2 ? `${competitors[0].label} vs ${competitors[1].label}` : 'THE MARBLE LAB');
      const subline = hook.subline || concept.premise || 'Unusual physics rules decide the winner.';
      const actionCue = hook.firstFrameAction || (simState.activeBeat ? simState.activeBeat.summary : '');

      ctx.save();
      ctx.globalAlpha = alpha;

      const boxW = w - 120;
      const boxH = actionCue ? 188 : 148;
      const bx = 60;
      const by = 276;

      drawRoundedRect(ctx, bx, by, boxW, boxH, 22);
      ctx.fillStyle = tok.bannerBg;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = tok.bannerBorder;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.fillStyle = tok.accentGold;
      ctx.font = '900 46px "Inter", "Segoe UI", Arial, sans-serif';
      ctx.fillText(String(headline).slice(0, 34), w * 0.5, by + 54);

      ctx.fillStyle = tok.textPrimary;
      ctx.font = '600 26px "Inter", "Segoe UI", Arial, sans-serif';
      ctx.fillText(String(subline).slice(0, 56), w * 0.5, by + 106);

      if (actionCue) {
        ctx.fillStyle = tok.textMuted;
        ctx.font = '700 20px "Inter", "Segoe UI", Arial, sans-serif';
        ctx.fillText(String(actionCue).slice(0, 64), w * 0.5, by + 150);
      }

      ctx.restore();
    }

    _getModeOutcomeMeter(state, teams, concept, tok) {
      const mode = state.mode;
      if (mode === 'comeback_machine' && teams.length >= 2) {
        const underdog = teams[0];
        const favorite = teams[1];
        const threshold = (concept && concept.rules && concept.rules.comebackThreshold) || state.comebackThreshold || 0.35;
        if (underdog.comebackTriggered) {
          return {
            label: 'COMEBACK SURGE ACTIVE!',
            ratio: 1,
            color: tok.accentGold
          };
        }
        const lead = favorite.metric || 0;
        const diff = Math.max(0, lead - (underdog.metric || 0));
        const deficit = lead > 0 ? diff / lead : 0;
        const ratio = clamp(deficit / Math.max(0.01, threshold), 0, 1);
        return {
          label: `COMEBACK CHARGE: ${Math.round(ratio * 100)}% (AT 35% DEFICIT)`,
          ratio,
          color: underdog.color || tok.accentGold
        };
      }

      if (mode === 'split_vs_shield' && Array.isArray(state.balls)) {
        const shieldedTeam = teams.find(t => Array.isArray(t.abilities) && t.abilities.includes('shield')) || teams[1];
        if (!shieldedTeam) return null;
        const shieldBalls = state.balls.filter(b => b.teamId === shieldedTeam.id);
        const totalPips = shieldBalls.reduce((s, b) => s + Math.max(0, b.shield || 0), 0);
        const maxPips = Math.max(1, shieldBalls.length * 2);
        const intactCount = shieldBalls.filter(b => (b.shield || 0) > 0).length;
        const pipSlots = clamp(shieldBalls.length, 2, 12);
        return {
          label: `SHIELDS: ${intactCount}/${shieldBalls.length} INTACT`,
          ratio: clamp(totalPips / maxPips, 0, 1),
          color: shieldedTeam.color || '#22d3ee',
          pips: intactCount,
          maxPips: pipSlots
        };
      }

      if (mode === 'giant_vs_swarm' && Array.isArray(state.obstacles)) {
        const barriers = state.obstacles.filter(o => o.kind === 'barrier');
        if (barriers.length === 0) return null;
        const totalMax = barriers.reduce((s, o) => s + (o.maxHp || 0), 0);
        const totalHp = barriers.reduce((s, o) => s + Math.max(0, o.hp || 0), 0);
        const intact = barriers.filter(o => !o.broken && o.hp > 0).length;
        const pct = totalMax > 0 ? Math.round((totalHp / totalMax) * 100) : 0;
        return {
          label: `FORTRESS HP: ${pct}% (${intact}/${barriers.length} BLOCKS)`,
          ratio: totalMax > 0 ? clamp(totalHp / totalMax, 0, 1) : 0,
          color: '#f97316'
        };
      }

      if (mode === 'impossible_gate' && Array.isArray(state.gates)) {
        const narrow = state.gates.filter(g => g.kind === 'narrowing');
        if (narrow.length === 0) return null;
        const minW = Math.min(...narrow.map(g => g.width || 0));
        const pct = clamp(Math.round((minW / 240) * 100), 0, 100);
        return {
          label: `NARROWEST GATE: ${Math.round(minW)}px (${pct}%)`,
          ratio: clamp(minW / 240, 0, 1),
          color: tok.accentGold
        };
      }

      if (mode === 'last_marble_standing' && state.arena && state.arena.safeZone && state.arena.safeZone.active) {
        const sz = state.arena.safeZone;
        const ratio = clamp((sz.radius - sz.minRadius) / Math.max(1, 620 - sz.minRadius), 0, 1);
        return {
          label: `SAFE RING: ${Math.round(sz.radius)}px`,
          ratio,
          color: '#fb7185'
        };
      }

      return null;
    }

    _drawModeOutcomeMeter(ctx, left, width, center, pillY, tok, meter) {
      const boxW = width - 40;
      const boxX = left + 20;
      const boxH = 38;
      drawRoundedRect(ctx, boxX, pillY - boxH * 0.5, boxW, boxH, 12);
      ctx.fillStyle = tok.bannerBg;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = hexToRgba(meter.color, 0.55);
      ctx.stroke();

      if (typeof meter.pips === 'number' && typeof meter.maxPips === 'number' && meter.maxPips > 0) {
        const pipAreaW = Math.min(260, boxW * 0.34);
        const pipGap = 5;
        const pipW = Math.max(8, (pipAreaW - pipGap * (meter.maxPips - 1)) / meter.maxPips);
        const pipH = 14;
        const pipStartX = boxX + boxW - pipAreaW - 14;
        const pipY = pillY - pipH * 0.5;
        const filledPips = Math.round(meter.ratio * meter.maxPips);
        for (let i = 0; i < meter.maxPips; i++) {
          drawRoundedRect(ctx, pipStartX + i * (pipW + pipGap), pipY, pipW, pipH, 4);
          ctx.fillStyle = i < filledPips ? meter.color : tok.hpTrack;
          ctx.fill();
        }
        this._fitText(ctx, meter.label, boxX + 16, pillY, boxW - pipAreaW - 44, 24, 22, tok.textPrimary, 'left');
      } else {
        const barW = Math.min(260, boxW * 0.34);
        const barX = boxX + boxW - barW - 14;
        const barH = 12;
        const barY = pillY - barH * 0.5;
        drawRoundedRect(ctx, barX, barY, barW, barH, 6);
        ctx.fillStyle = tok.hpTrack;
        ctx.fill();
        if (meter.ratio > 0) {
          drawRoundedRect(ctx, barX, barY, Math.max(8, barW * meter.ratio), barH, 6);
          ctx.fillStyle = meter.color;
          ctx.fill();
        }
        this._fitText(ctx, meter.label, boxX + 16, pillY, boxW - barW - 44, 24, 22, tok.textPrimary, 'left');
      }
    }

    _drawWinnerLoopCard(ctx, w, h, tok, competitors, concept, simState) {
      const winnerId = simState.winner;
      const winnerComp = competitors.find((c) => c.id === winnerId) || competitors[0];
      const winnerColor = winnerComp ? winnerComp.color : tok.accentGold;
      const winnerLabel = winnerComp ? winnerComp.label : (winnerId ? String(winnerId).toUpperCase() : 'FINISH');
      const payoff = concept.payoff || {};
      const replayPrompt = payoff.replayPrompt || 'Watch again to catch the turning point!';

      ctx.save();
      ctx.fillStyle = tok.overlayScrim;
      ctx.fillRect(0, 0, w, h);

      const cardW = w - 140;
      const cardH = 340;
      const cx = 70;
      const cy = Math.round(h * 0.42 - cardH * 0.5);

      drawRoundedRect(ctx, cx, cy, cardW, cardH, 28);
      ctx.fillStyle = tok.cardBg;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = winnerColor;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.fillStyle = tok.accentGold;
      ctx.font = '800 26px "Inter", "Segoe UI", Arial, sans-serif';
      ctx.fillText('FINAL RESULT', w * 0.5, cy + 56);

      ctx.fillStyle = winnerColor;
      ctx.font = '900 64px "Inter", "Segoe UI", Arial, sans-serif';
      ctx.fillText(`${winnerLabel} WINS!`, w * 0.5, cy + 132);

      if (competitors.length >= 2) {
        const summary = competitors.map((c) => `${c.label}: ${c.count}`).join('   |   ');
        ctx.fillStyle = tok.textPrimary;
        ctx.font = '700 28px "Inter", "Segoe UI", Arial, sans-serif';
        ctx.fillText(summary.slice(0, 48), w * 0.5, cy + 206);
      }

      ctx.fillStyle = tok.textSecondary;
      ctx.font = '600 23px "Inter", "Segoe UI", Arial, sans-serif';
      ctx.fillText(String(replayPrompt).slice(0, 58), w * 0.5, cy + 278);

      ctx.restore();
    }

    _getModeOutcomeMeter(state, teams, concept, tok) {
      const mode = state.mode;
      if (mode === 'comeback_machine' && teams.length >= 2) {
        const underdog = teams[0];
        const favorite = teams[1];
        const threshold = (concept && concept.rules && concept.rules.comebackThreshold) || state.comebackThreshold || 0.35;
        if (underdog.comebackTriggered) {
          return {
            label: 'COMEBACK SURGE ACTIVE!',
            ratio: 1,
            color: tok.accentGold
          };
        }
        const lead = favorite.metric || 0;
        const diff = Math.max(0, lead - (underdog.metric || 0));
        const deficit = lead > 0 ? diff / lead : 0;
        const ratio = clamp(deficit / Math.max(0.01, threshold), 0, 1);
        return {
          label: `COMEBACK CHARGE: ${Math.round(ratio * 100)}% (AT 35% DEFICIT)`,
          ratio,
          color: underdog.color || tok.accentGold
        };
      }

      if (mode === 'split_vs_shield' && Array.isArray(state.balls)) {
        const shieldedTeam = teams.find(t => Array.isArray(t.abilities) && t.abilities.includes('shield')) || teams[1];
        if (!shieldedTeam) return null;
        const shieldBalls = state.balls.filter(b => b.teamId === shieldedTeam.id);
        const totalPips = shieldBalls.reduce((s, b) => s + Math.max(0, b.shield || 0), 0);
        const maxPips = Math.max(1, shieldBalls.length * 2);
        const intactCount = shieldBalls.filter(b => (b.shield || 0) > 0).length;
        const pipSlots = clamp(shieldBalls.length, 2, 12);
        return {
          label: `SHIELDS: ${intactCount}/${shieldBalls.length} INTACT`,
          ratio: clamp(totalPips / maxPips, 0, 1),
          color: shieldedTeam.color || '#22d3ee',
          pips: intactCount,
          maxPips: pipSlots
        };
      }

      if (mode === 'giant_vs_swarm' && Array.isArray(state.obstacles)) {
        const barriers = state.obstacles.filter(o => o.kind === 'barrier');
        if (barriers.length === 0) return null;
        const totalMax = barriers.reduce((s, o) => s + (o.maxHp || 0), 0);
        const totalHp = barriers.reduce((s, o) => s + Math.max(0, o.hp || 0), 0);
        const intact = barriers.filter(o => !o.broken && o.hp > 0).length;
        const pct = totalMax > 0 ? Math.round((totalHp / totalMax) * 100) : 0;
        return {
          label: `FORTRESS HP: ${pct}% (${intact}/${barriers.length} BLOCKS)`,
          ratio: totalMax > 0 ? clamp(totalHp / totalMax, 0, 1) : 0,
          color: '#f97316'
        };
      }

      if (mode === 'impossible_gate' && Array.isArray(state.gates)) {
        const narrow = state.gates.filter(g => g.kind === 'narrowing');
        if (narrow.length === 0) return null;
        const minW = Math.min(...narrow.map(g => g.width || 0));
        const pct = clamp(Math.round((minW / 240) * 100), 0, 100);
        return {
          label: `NARROWEST GATE: ${Math.round(minW)}px (${pct}%)`,
          ratio: clamp(minW / 240, 0, 1),
          color: tok.accentGold
        };
      }

      if (mode === 'last_marble_standing' && state.arena && state.arena.safeZone && state.arena.safeZone.active) {
        const sz = state.arena.safeZone;
        const ratio = clamp((sz.radius - sz.minRadius) / Math.max(1, 620 - sz.minRadius), 0, 1);
        return {
          label: `SAFE RING: ${Math.round(sz.radius)}px`,
          ratio,
          color: '#fb7185'
        };
      }

      return null;
    }

    _drawModeOutcomeMeter(ctx, left, width, center, pillY, tok, meter) {
      const boxW = width - 40;
      const boxX = left + 20;
      const boxH = 38;
      drawRoundedRect(ctx, boxX, pillY - boxH * 0.5, boxW, boxH, 12);
      ctx.fillStyle = tok.bannerBg;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = hexToRgba(meter.color, 0.55);
      ctx.stroke();

      if (typeof meter.pips === 'number' && typeof meter.maxPips === 'number' && meter.maxPips > 0) {
        const pipAreaW = Math.min(260, boxW * 0.34);
        const pipGap = 5;
        const pipW = Math.max(8, (pipAreaW - pipGap * (meter.maxPips - 1)) / meter.maxPips);
        const pipH = 14;
        const pipStartX = boxX + boxW - pipAreaW - 14;
        const pipY = pillY - pipH * 0.5;
        const filledPips = Math.round(meter.ratio * meter.maxPips);
        for (let i = 0; i < meter.maxPips; i++) {
          drawRoundedRect(ctx, pipStartX + i * (pipW + pipGap), pipY, pipW, pipH, 4);
          ctx.fillStyle = i < filledPips ? meter.color : tok.hpTrack;
          ctx.fill();
        }
        this._fitText(ctx, meter.label, boxX + 16, pillY, boxW - pipAreaW - 44, 24, 22, tok.textPrimary, 'left');
      } else {
        const barW = Math.min(260, boxW * 0.34);
        const barX = boxX + boxW - barW - 14;
        const barH = 12;
        const barY = pillY - barH * 0.5;
        drawRoundedRect(ctx, barX, barY, barW, barH, 6);
        ctx.fillStyle = tok.hpTrack;
        ctx.fill();
        if (meter.ratio > 0) {
          drawRoundedRect(ctx, barX, barY, Math.max(8, barW * meter.ratio), barH, 6);
          ctx.fillStyle = meter.color;
          ctx.fill();
        }
        this._fitText(ctx, meter.label, boxX + 16, pillY, boxW - barW - 44, 24, 22, tok.textPrimary, 'left');
      }
    }
  }

  if (typeof window !== 'undefined') {
    window.HUDRenderer = HUDRenderer;
    window.HUD_THEMES = HUD_THEMES;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { HUDRenderer, HUD_THEMES };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
