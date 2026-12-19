'use strict';
// Common facts for speech, post copy, cover and the on-screen score.
const { NAMES } = require('../visual/marble-hud')((x, a, b) => Math.max(a, Math.min(b, x)));
const sentence = (s) => s[0].toUpperCase() + s.slice(1).toLowerCase();
function premise(game, experience, cfg = {}, result = {}, fallback = []) {
  const balls = cfg.ballCount;
  if (game === 'brick_breaker' && result.totalBricks) {
    const n = result.totalBricks;
    return {
      name: 'Brick Breaker',
      title: `${balls} balls`,
      sub: `${n} bricks`,
      rule: 'Break the entire wall',
      hooks: [
        `Can ${balls} balls clear ${n} bricks?`,
        `${n} bricks. Will one survive ${balls} balls?`,
        `${balls} balls against a wall of ${n}.`,
        `How many of the ${n} will survive?`,
      ],
      questions: [
        'Which row do you think will hold out?',
        'How many bricks did you expect to survive?',
        'Where would you aim the first shot?',
      ],
    };
  }
  if (game === 'suika_game' && cfg.targetTier) {
    const fruit = sentence(cfg.targetTier),
      score = cfg.targetScore;
    return {
      name: 'Fruit Merge',
      title: `${score} points`,
      sub: `or ${fruit.toLowerCase()}?`,
      rule: 'Match two of the same fruit',
      hooks: [
        `${score} points or a ${fruit.toLowerCase()}?`,
        `Which comes first, ${fruit.toLowerCase()} or ${score} points?`,
        `Can matching fruit earn ${score} points?`,
        `Can a chain of merges make a ${fruit.toLowerCase()}?`,
      ],
      questions: [
        `Would you chase ${score} points or build a ${fruit.toLowerCase()}?`,
        'Which fruit would you save for the next drop?',
        'Which two would you line up first?',
      ],
    };
  }
  if (game === 'mega_plinko' && balls) {
    return {
      name: 'Plinko',
      title: `${balls} drops`,
      sub: `${balls / 5} gold hits?`,
      rule: 'Gold at both edges pays 1,000×',
      hooks: [
        `Can ${balls} drops hit gold ${balls / 5} times?`,
        `${balls} drops. How many reach 1,000×?`,
        `Will one in five of ${balls} hit gold?`,
        `Can ${balls} drops beat ${balls / 5} gold hits?`,
      ],
      questions: [
        'Which slot would you pick?',
        'How many gold hits did you predict?',
        'Which side of the pyramid would you try?',
      ],
    };
  }
  const mode = experience || game;
  const teams = cfg.competitors || [cfg.lanes?.left, cfg.lanes?.right];
  const [a, b] = teams.map((t) => t?.initialCount ?? t?.startBalls);
  const names = (
    NAMES[mode === 'factory_run' ? 'multiplication_vs_speed' : mode] || teams.map((t) => t?.label || t?.name)
  ).map((v) => v && sentence(v));
  if (a && b && names.every(Boolean)) {
    const [l, r] = names;
    const rule =
      {
        giant_vs_swarm: 'Most damage wins',
        multi_race: 'First through six gates wins',
        gravity_vs_chaos: 'Two gravity rules',
        multiplication_vs_speed: 'Clones against speed',
        comeback_machine: 'Can the underdog catch up?',
      }[mode] || mode.replaceAll('_', ' ');
    const title = `${a} vs ${b}`;
    const hooks =
      mode === 'giant_vs_swarm'
        ? [
            `One giant against ${b} marbles.`,
            `Can one giant beat ${b} marbles?`,
            `${b} against one. Who breaks more?`,
            `Giant or swarm? Pick the harder hitter.`,
          ]
        : [
            `${l} or ${r}?`,
            `${title}. ${fallback[0]}`,
            `${title}. ${fallback[1]}`,
            `${title}. Who wins?`,
            `Can ${a} on the left beat ${b} on the right?`,
            ...fallback.slice(2),
          ];
    return {
      name: mode === 'multi_race' ? 'Ball Race' : 'Marble Lab',
      title,
      sub: `${l} vs ${r}`,
      rule,
      names,
      colors: teams.map(t => /^#[0-9a-f]{6}$/i.test(t?.color || '') ? t.color : null),
      hooks: hooks.filter((x) => x.split(/\s+/).length <= 12),
      questions: [
        `Who had the edge at the start, ${l} or ${r}?`,
        `Would you pick ${l} in a rematch?`,
        `What could change the result for ${r}?`,
      ],
    };
  }
  return {
    name: mode.replaceAll('_', ' '),
    title: mode.replaceAll('_', ' '),
    sub: '',
    rule: fallback[0],
    hooks: fallback,
    questions: fallback,
  };
}
function resultLine(game, r, angle) {
  if (r.isDraw) return 'A draw.';
  if (game === 'brick_breaker' && r.totalBricks) {
    const left = r.totalBricks - r.bricksDemolished;
    return left ? `${r.bricksDemolished} of ${r.totalBricks}. ${left} survived.` : `All ${r.totalBricks} down.`;
  }
  if (game === 'suika_game' && r.highestFruit) {
    const hit = r.finishReason === 'TARGET_OBJECTIVE_ACHIEVED';
    return `${r.score} points. ${hit ? 'Goal met.' : 'Goal missed.'}`;
  }
  if (game === 'mega_plinko' && Number.isSafeInteger(r.jackpotHits))
    return `${r.jackpotHits} gold ${r.jackpotHits === 1 ? 'hit' : 'hits'}.`;
  const side = ['left', 'right'].indexOf(r.winnerSide);
  const name = angle.names?.[side] || r.winner;
  return typeof name === 'string' && /^[A-Za-z0-9 #.-]{1,32}$/.test(name) ? name + ' wins.' : 'Match complete.';
}
module.exports = { premise, resultLine };
