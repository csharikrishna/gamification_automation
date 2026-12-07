// PREMIUM EDITION: copy of games/multiplying-ball-race/production/producer.js (v1.0.0, locked), changed only to
// drive the premium physics. Keep the logic in step with v1; the differences are marked "premium".

// Marble-race producer: plans one complete video.
//
//   idea     queue → Gemini (batch; spares go to the queue) → procedural fallback
//            every idea is cleaned/repaired, screened by the content policy and checked for novelty
//   decide   winner (rivalries swing both ways across videos), race shape, theme, colours, opening card
//   balance  simulate until the requested winner and shape happen naturally, at the target length
//
// The worker calls plan() and verify(); everything game-specific lives here, so another game can
// ship its own producer with the same two methods.

const fs = require('fs');
const path = require('path');
const { GeminiClient } = require('../../../core/ai-director/gemini-client');
const { pairKey, normName } = require('../../../core/ai-director/idea-history');
const policyMod = require('../../../core/ai-director/content-policy');
const variation = require('../../../core/ai-director/variation');
const { THEME_NAMES } = require('../../multiplying-ball-race/rendering/themes');
const concept = require('../../multiplying-ball-race/production/concept');
const balancer = require('./balancer');

const INSTRUCTIONS_FILE = process.env.IDEA_INSTRUCTIONS_FILE || path.resolve(__dirname, '../../../config/idea-instructions.md');
const REMATCH_GAP = Math.max(0, parseInt(process.env.REMATCH_GAP, 10) || 25);   // videos before a pair can race again
const IDEAS_PER_CALL = 5;
const BRANDING_FILE = process.env.BRANDING_FILE || path.resolve(__dirname, '../../../config/branding.json');

// End card from config/branding.json (re-read per video; a missing or broken file just means no card)
function loadEndCard() {
  try {
    const b = JSON.parse(fs.readFileSync(BRANDING_FILE, 'utf8'));
    const e = b.endCard || {};
    if (e.enabled === false) return null;
    const clean = (s, n) => concept.screenText(s, n);
    return { question: clean(e.question, 40), callToAction: clean(e.callToAction, 44), handle: String(b.channelHandle || '').replace(/[^@A-Za-z0-9._-]/g, '').slice(0, 30) };
  } catch (e) { return null; }
}

class PremiumRaceProducer {
  constructor({ history, gemini = new GeminiClient(), log = () => {}, themes = THEME_NAMES } = {}) {
    this.gameId = 'multi_race_premium';   // premium
    this.history = history;
    this.gemini = gemini;
    this.log = log;
    this.themes = themes;
  }

  // Cleans + screens one raw idea; returns { ok, concept, why }
  vet(raw, policy) {
    const res = concept.sanitizeIdea(raw);
    if (!res.ok) return { ok: false, why: res.errors.join('; ') };
    const c = res.concept;
    const screen = policyMod.screen(concept.ideaTexts(c), { realPeople: c.realPeople }, policy);
    if (!screen.ok) return { ok: false, why: screen.reasons.join('; ') };
    const key = pairKey(c.left.name, c.right.name);
    const gap = this.history.gapSincePair(key);
    if (gap < REMATCH_GAP) return { ok: false, why: `pair raced ${gap + 1} videos ago` };
    if (this.history.titleUsed(c.title)) return { ok: false, why: 'title already used' };
    if (res.notes.length) c.repairNotes = res.notes;
    return { ok: true, concept: c };
  }

  async nextIdea(seed) {
    const policy = policyMod.loadPolicy();
    const notes = [];

    // 1. Queue (spare Gemini ideas, or ideas you added by hand)
    let picked = null;
    this.history.takeFromQueue((raw) => {
      const v = this.vet(raw, policy);
      if (!v.ok) { notes.push(`queue: ${v.why}`); return false; }
      picked = Object.assign(v.concept, { source: raw.source || 'queue' });
      return true;
    });
    if (picked) return { concept: picked, notes };

    // 2. Gemini
    if (this.gemini.available) {
      try {
        const palettes = variation.loadPalettes();
        const prompt = concept.buildPrompt({
          instructions: fs.readFileSync(INSTRUCTIONS_FILE, 'utf8'),
          policy, colorNames: Object.keys(palettes.colors), recent: this.history.recent(40), count: IDEAS_PER_CALL
        });
        const out = await this.gemini.generateJsonWithRetry(prompt, { schema: concept.IDEA_SCHEMA, temperature: 1.1 });
        const raws = (out && Array.isArray(out.ideas) ? out.ideas : []).map(x => Object.assign({ source: 'gemini' }, x));
        const spare = [];
        for (const raw of raws) {
          const v = this.vet(raw, policy);
          if (!v.ok) { notes.push(`gemini: ${v.why}`); continue; }
          if (!picked) picked = Object.assign(v.concept, { source: 'gemini' });
          else spare.push(raw);
        }
        if (spare.length) this.history.enqueue(spare);
        if (picked) return { concept: picked, notes };
      } catch (err) {
        notes.push(`gemini: ${err.message}`);
        if (err.fatal) this.log(`Gemini disabled for this run: ${err.message}`);
        if (err.fatal) this.gemini.apiKey = '';
      }
    }

    // 3. Procedural fallback (never stalls)
    const recentSigs = new Set(this.history.recent(200).map(r => r.signature));
    for (let i = 0; i < 60; i++) {
      const c = concept.proceduralIdea((seed + i * 7919) >>> 0);
      if (recentSigs.has(concept.conceptSignature(c))) continue;
      if (this.history.titleUsed(c.title, 30)) continue;
      return { concept: c, notes };
    }
    return { concept: concept.proceduralIdea(seed >>> 0), notes };
  }

  async plan({ seed }) {
    const rng = variation.mulberry32(seed);
    const { concept: c, notes } = await this.nextIdea(seed);
    const recent = this.history.recent(30);
    const key = pairKey(c.left.name, c.right.name);

    const pairWins = this.history.pairRecord(key);
    const winner = variation.pickWinner({ left: c.left, right: c.right, pairWins, recent, rng });
    const shape = variation.pickShape({ recent, rng });
    const look = variation.pickLook({ themes: this.themes, leftHint: c.left.colorHint, rightHint: c.right.colorHint, recent, rng });
    // Rematch: the opening card and the post text carry the series record so far
    const sl = pairWins[normName(c.left.name)] || 0, sr = pairWins[normName(c.right.name)] || 0;
    const series = sl + sr > 0 ? { left: sl, right: sr, meeting: sl + sr + 1 } : null;

    const b = balancer.balance(c, { seed: seed % 100000, targetSide: winner.side, shape, look, presentation: Object.assign({ endCard: loadEndCard() }, series ? { series } : {}), log: this.log });
    if (!b.ok) throw new Error('balancer found no decided race for this idea');
    const result = b.best.result;
    const winLane = result.winner === 'left' ? c.left : c.right;
    const underdogSide = c.left.startBalls === c.right.startBalls ? null : (c.left.startBalls < c.right.startBalls ? 'left' : 'right');
    // Watch score (0–100): a guide for posting automations choosing which videos to post first.
    // How close the loser got, how many lead swings, whether the planned drama landed, and an upset bonus.
    const closeness = ((result.loserTier || 0) + (result.loserGateDamage || 0)) / (result.gates || 8);
    const upset = underdogSide && result.winner === underdogSide ? 1 : 0;
    const watchScore = Math.round(40 * Math.min(1, closeness) + 25 * Math.min(result.leadChanges, 3) / 3 + 25 * b.shapeFit + 10 * upset);

    const policy = policyMod.loadPolicy();
    const disclaimer = [c.realPeople ? policy.disclaimerRealPeople : '', policy.disclaimerAlways].filter(Boolean).join(' ');
    const seriesLine = series ? `Rematch #${series.meeting}. Series so far: ${c.left.name} ${series.left}–${series.right} ${c.right.name}.` : '';
    const description = [seriesLine, c.meta.description, disclaimer].filter(Boolean).join('\n\n');
    const meta = {
      title: c.title,
      youtubeTitle: c.meta.youtubeTitle,
      description,
      hashtags: c.meta.hashtags,
      pinnedComment: c.meta.pinnedComment,
      caption: `${c.meta.description}\n\n${c.meta.hashtags.join(' ')}`.trim(),
      tags: c.meta.hashtags.map(h => h.replace(/^#/, '')),
      category: c.category,
      audience: c.audience,
      realPeople: c.realPeople,
      watchScore
    };

    return {
      concept: c,
      config: b.config,
      meta,
      notes,
      record: {
        game: this.gameId,
        title: c.title,
        category: c.category,
        audience: c.audience,
        realPeople: c.realPeople,
        source: c.source,
        left: { name: c.left.name, start: c.left.startBalls, gates: c.left.gates.map(g => g.label), color: look.palette[0] },
        right: { name: c.right.name, start: c.right.startBalls, gates: c.right.gates.map(g => g.label), color: look.palette[1] },
        signature: concept.conceptSignature(c),
        winner: { side: result.winner, name: winLane.name },
        plannedWinner: winner.side,
        winnerReason: winner.reason,
        underdogWon: underdogSide ? result.winner === underdogSide : null,
        shape: b.shape,
        requestedShape: shape,
        shapeFit: +b.shapeFit.toFixed(2),
        theme: look.theme,
        palette: look.palette,
        intro: look.intro,
        series,
        finishTime: +result.finishTime.toFixed(2),
        leadChanges: result.leadChanges,
        closeness: +closeness.toFixed(2),
        watchScore,
        durationSeconds: b.config.durationSeconds,
        seed: b.config.seed
      },
      expected: { winner: result.winner, finishTime: result.finishTime }
    };
  }

  // The exact config must replay to the balanced result before rendering
  verify(plan) {
    const r = balancer.simulate(plan.config);
    if (r.winner !== plan.expected.winner || r.finishTime !== plan.expected.finishTime) {
      throw new Error(`config did not reproduce the balanced race (${r.winner} @${r.finishTime})`);
    }
    return r;
  }
}

module.exports = { PremiumRaceProducer, REMATCH_GAP };
