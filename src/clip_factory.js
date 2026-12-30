// Automated Clip Production Factory (Milestone M3)
// Generates 100 candidate scenarios across 4 games (25 each), executes autonomous simulations,
// analyzes events and pacing, scores visual interest and technical invariants,
// rejects near-duplicates, and compiles a validated candidate clip catalog.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { GameManager } = require('./game_manager.js');
const { PRNG } = require('../core/simulation/prng.js');

class ClipFactory {
  constructor(options = {}) {
    this.targetPerGame = options.targetPerGame || 25;
    this.outputDir = options.outputDir || path.resolve('output');
    this.qualityThreshold = options.qualityThreshold || 70;
    this.rng = new PRNG(options.seed || 5555);

    if (!fs.existsSync(this.outputDir)) {
      fs.mkdirSync(this.outputDir, { recursive: true });
    }
  }

  // 1. Generate 25 candidate configurations for a specific gameType
  generateScenariosForGame(gameType, count = 25) {
    const scenarios = [];

    for (let i = 1; i <= count; i++) {
      const seed = 10000 + (this.rng.int(1000, 99999));
      let cfg;

      if (gameType === 'multi_race') {
        const archetypes = [
          { leftStart: 1, rightStart: 100, lType: 'multiply', lVal: 3, rType: 'add', rVal: 8 },
          { leftStart: 4, rightStart: 30, lType: 'multiply', lVal: 2, rType: 'add', rVal: 25 },
          { leftStart: 2, rightStart: 12, lType: 'multiply', lVal: 4, rType: 'multiply', lVal: 3 },
          { leftStart: 5, rightStart: 20, lType: 'multiply', lVal: 5, rType: 'add', rVal: 15 },
          { leftStart: 1, rightStart: 2, lType: 'multiply', lVal: 2, rType: 'multiply', rVal: 2 }
        ];
        const arch = archetypes[(i - 1) % archetypes.length];

        cfg = {
          id: `clip_race_${String(i).padStart(2, '0')}`,
          gameType: 'multi_race',
          seed,
          title: `${arch.leftStart} vs ${arch.rightStart} · First through six gates`,
          subtitle: `Candidate #${i} · Seed ${seed}`,
          durationSeconds: 15,
          fps: 60,
          lanes: {
            left: {
              startBalls: arch.leftStart,
              stages: Array(6).fill(0).map((_, s) => ({
                type: arch.lType,
                value: arch.lVal,
                label: arch.lType === 'multiply' ? `×${arch.lVal}` : `+${arch.lVal}`,
                maxHP: Math.round(4 * Math.pow(2.5, s))
              }))
            },
            right: {
              startBalls: arch.rightStart,
              stages: Array(6).fill(0).map((_, s) => ({
                type: arch.rType,
                value: arch.rVal,
                label: arch.rType === 'multiply' ? `×${arch.rVal}` : `+${arch.rVal}`,
                maxHP: Math.round(4 * Math.pow(2.5, s))
              }))
            }
          },
          hookText: `Can ×${arch.lVal} catch ${arch.rType === 'multiply' ? '×' : '+'}${arch.rVal}?`,
          tags: ['#shorts', '#physics', '#gaming', '#marblerun', '#satisfying']
        };

      } else if (gameType === 'mega_plinko') {
        const ballCounts = [120, 160, 200, 250, 300];
        const count = ballCounts[(i - 1) % ballCounts.length];

        cfg = {
          id: `clip_plinko_${String(i).padStart(2, '0')}`,
          gameType: 'mega_plinko',
          seed,
          title: `Plinko · ${count} balls`,
          subtitle: `Dropping ${count} balls · 1,000× jackpot hunt!`,
          durationSeconds: 15,
          fps: 60,
          ballCount: count,
          hookText: `How many drops will reach the gold edges?`,
          tags: ['#plinko', '#jackpot', '#satisfying', '#shorts', '#physics']
        };

      } else if (gameType === 'suika_game') {
        const targetScore = 200 + 25 * (i % 8);
        cfg = {
          id: `clip_fruit_${String(i).padStart(2, '0')}`, gameType, seed,
          title: `Can the fruit reach ${targetScore} points?`, durationSeconds: 18, fps: 60,
          targetScore, targetTier: 'pineapple', handicapFruits: 5 + i % 4, pace: 3,
          hookText: `${targetScore} points or a pineapple?`, tags: ['#fruitmerge', '#shorts']
        };
      } else if (gameType === 'brick_breaker') {
        const ballBudgets = [180, 240, 300, 360];
        const count = ballBudgets[(i - 1) % ballBudgets.length];

        cfg = {
          id: `clip_breaker_${String(i).padStart(2, '0')}`,
          gameType: 'brick_breaker',
          seed,
          title: `${count} balls against the brick wall`,
          subtitle: `${count} balls · How many bricks will survive?`,
          durationSeconds: 15,
          fps: 60,
          ballCount: count,
          hookText: `Can ${count} balls clear the wall?`,
          tags: ['#brickbreaker', '#asmr', '#satisfying', '#shorts', '#physics']
        };
      }

      scenarios.push(cfg);
    }

    return scenarios;
  }

  // 2. Evaluate a simulation run, measure pacing, drama, and invariants
  evaluateCandidate(config) {
    const game = GameManager.createGame(config);
    const dt = 1 / (config.fps || 60);
    const totalFrames = Math.ceil((config.durationSeconds || 15) * (config.fps || 60));

    let openingEvents = 0;
    let midEvents = 0;
    let lateEvents = 0;

    for (let f = 0; f < totalFrames; f++) {
      game.step(dt);
      const t = f * dt;

      const events = game.getEvents();
      if (events.length > 0) {
        const recent = events[events.length - 1];
        if (recent.time <= 2.0) openingEvents++;
        else if (recent.time <= 10.0) midEvents++;
        else lateEvents++;
      }
    }

    const result = game.getResult();
    const replay = game.getReplay();

    // Scoring Breakdown (0 - 100)
    // A. Hook & Opening (25 pts): activity in first 2 seconds
    const hookScore = Math.min(25, 10 + openingEvents * 1.5);

    // B. Pacing & Flow (25 pts): events distributed well over time
    const pacingScore = (midEvents > 5 && lateEvents > 2) ? 25 : 15;

    // C. Climax & Drama (25 pts): winner declared or dramatic finish
    let dramaScore = 20;
    if (config.gameType === 'multi_race' && result.winner) dramaScore = 25;
    if (config.gameType === 'mega_plinko' && result.score > 500) dramaScore = 25;
    if (config.gameType === 'suika_game' && result.mergesCount >= 6) dramaScore = 25;
    if (config.gameType === 'brick_breaker' && result.score >= 50) dramaScore = 25;

    // D. Technical Integrity (25 pts): 0 crashes, proper termination
    const technicalScore = result.isFinished ? 25 : 20;

    const totalScore = Math.round(hookScore + pacingScore + dramaScore + technicalScore);

    // Deduplication Fingerprint (hash of core outcome + rules)
    const outcomeSig = `${config.gameType}_${result.winner}_${result.winningScore || result.score}_${Math.round(result.finishTime || 15)}`;
    const fingerprint = crypto.createHash('md5').update(outcomeSig).digest('hex').substring(0, 10);

    return {
      id: config.id,
      gameType: config.gameType,
      seed: config.seed,
      title: config.title,
      hookText: config.hookText,
      tags: config.tags,
      qualityScore: totalScore,
      breakdown: {
        hook: Math.round(hookScore),
        pacing: pacingScore,
        drama: dramaScore,
        technical: technicalScore
      },
      resultSummary: {
        winner: result.winner,
        score: result.winningScore || result.score,
        finishTime: Number((result.finishTime || 15).toFixed(2))
      },
      fingerprint,
      isQualified: totalScore >= this.qualityThreshold,
      config
    };
  }

  // 3. Generate and evaluate the full 100-candidate batch
  generateBatch100() {
    console.log('='.repeat(70));
    console.log('🏭 BURSTPOINT CLIP PRODUCTION FACTORY — CANDIDATE BATCH PIPELINE');
    console.log('='.repeat(70));

    const games = ['multi_race', 'mega_plinko', 'suika_game', 'brick_breaker'];
    const catalog = {
      generatedAt: new Date().toISOString(),
      totalTarget: games.length * this.targetPerGame,
      totalGenerated: 0,
      totalQualified: 0,
      games: {},
      candidates: []
    };

    const seenFingerprints = new Set();
    let duplicatesFiltered = 0;

    for (const g of games) {
      console.log(`\n📦 Generating & Simulating ${this.targetPerGame} Candidates for [${g}]...`);
      const scenarios = this.generateScenariosForGame(g, this.targetPerGame);
      catalog.games[g] = { target: scenarios.length, qualified: 0, list: [] };

      for (let idx = 0; idx < scenarios.length; idx++) {
        const sc = scenarios[idx];
        const evalResult = this.evaluateCandidate(sc);

        // Near-duplicate check
        if (seenFingerprints.has(evalResult.fingerprint)) {
          duplicatesFiltered++;
          evalResult.isDuplicate = true;
          evalResult.qualityScore -= 10;
        } else {
          seenFingerprints.add(evalResult.fingerprint);
          evalResult.isDuplicate = false;
        }

        if (evalResult.isQualified && !evalResult.isDuplicate) {
          catalog.games[g].qualified++;
          catalog.totalQualified++;
        }

        catalog.totalGenerated++;
        catalog.candidates.push(evalResult);
        catalog.games[g].list.push(evalResult.id);

        process.stdout.write(`  [${idx + 1}/${scenarios.length}] ${evalResult.id} (Score: ${evalResult.qualityScore}/100) — ${evalResult.isQualified ? '✅ QUALIFIED' : '⚠️ REJECTED'}\n`);
      }

      console.log(`  ✓ [${g}] Complete: ${catalog.games[g].qualified}/${scenarios.length} passed quality gate.`);
    }

    const catalogPath = path.join(this.outputDir, 'candidate_catalog_100.json');
    fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 2));

    console.log('\n' + '='.repeat(70));
    console.log('🎉 CANDIDATE BATCH PRODUCTION COMPLETE!');
    console.log(`Total Candidates Evaluated: ${catalog.totalGenerated}/${catalog.totalTarget}`);
    console.log(`Total Qualified for Release: ${catalog.totalQualified}`);
    console.log(`Near-Duplicates Filtered:    ${duplicatesFiltered}`);
    console.log(`Catalog saved to:            ${catalogPath}`);
    console.log('='.repeat(70));

    return catalog;
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { ClipFactory };
}
