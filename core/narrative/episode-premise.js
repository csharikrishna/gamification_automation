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
      rule: 'Brick numbers = hits left',
      goal: `Break all ${n} bricks`,
      hooks: [
        `Can ${balls} balls break all ${n} bricks?`,
        `${n} bricks. Will any survive ${balls} balls?`,
        `${balls} balls against ${n} bricks.`,
        `How many of the ${n} bricks will survive?`,
      ],
      questions: [
        'Which row do you think will hold out?',
        'How many bricks did you expect to survive?',
        'Where would you aim the first shot?',
      ],
    };
  }
  if (game === 'suika_game' && cfg.targetTier) {
    const fruit = sentence(String(cfg.targetTier)),
      score = cfg.targetScore;
    return {
      name: 'Fruit Merge',
      title: `${score} points`,
      sub: `or ${fruit.toLowerCase()}?`,
      rule: 'Two matching fruits make a bigger one',
      goal: `${score} points or a ${fruit.toLowerCase()}`,
      hooks: [
        `${score} points or a ${fruit.toLowerCase()}?`,
        `Which comes first, ${fruit.toLowerCase()} or ${score} points?`,
        `Can matching fruit earn ${score} points?`,
        `Can matching fruit make a ${fruit.toLowerCase()}?`,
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
      title: `${balls} balls`,
      sub: `${Math.ceil(balls / 5)} into gold?`,
      rule: 'Aim for the gold pockets at both edges',
      goal: `${Math.ceil(balls / 5)} balls into gold`,
      target: Math.ceil(balls / 5),
      hooks: [
        `Can ${Math.ceil(balls / 5)} balls land in gold?`,
        `Up to ${balls} balls. How many land in gold?`,
        `Can ${Math.ceil(balls / 5)} balls find the gold pockets?`,
        `Can these balls reach the gold pockets?`,
      ],
      questions: [
        'Which slot would you pick?',
        'How many balls did you think would reach gold?',
        'Which side of the pyramid would you try?',
      ],
    };
  }
  const mode = experience || game;
  const teams = cfg.competitors || [cfg.lanes?.left, cfg.lanes?.right];
  const [a, b] = teams.map((t) => t?.initialCount ?? t?.startBalls);
  const names = (
    ({giant_vs_swarm:['Big ball','Small balls'], gravity_vs_chaos:['Normal gravity','Changing gravity'], multiplication_vs_speed:['Copying balls','Fast balls'], comeback_machine:['Small team','Big team'], multi_race:['Multiply','Add']})[mode] || NAMES[mode === 'factory_run' ? 'multiplication_vs_speed' : mode] || teams.map((t) => t?.label || t?.name)
  ).map((v) => v && sentence(v));
  if (a && b && names.every(Boolean)) {
    const [l, r] = names;
    let rule =
      {
        giant_vs_swarm: 'Most block damage wins',
        multi_race: `First to the bottom wins`,
        gravity_vs_chaos: 'Most trips to the finish wins',
        multiplication_vs_speed: 'Most trips to the finish wins',
        comeback_machine: 'Most trips to the finish wins',
      }[mode] || ({most_laps:'Most trips to the finish wins',last_standing:'Most surviving balls wins',first_to_finish:'First to '+cfg.rules?.finishTarget+' finishes wins',barrier_damage:'Most block damage wins'})[cfg.rules?.winCondition] || mode.replaceAll('_', ' ');
    // Target races (rules.targetScore) state the finish line, not a hidden clock.
    const goal = cfg.rules?.targetScore;
    let race = null;
    if (Number.isFinite(goal) && goal > 0 && ['barrier_damage', 'most_laps'].includes(cfg.rules?.winCondition)) {
      const course = cfg.rules?.courseLayout === 'factory_run' || experience === 'factory_run';
      race = `First to ${goal} ${cfg.rules.winCondition === 'barrier_damage' ? 'damage' : course ? 'runs' : 'laps'}`;
      rule = race + ' wins';
    }
    const title = `${a} vs ${b}`;
    // A target race names the finish line in its very first line, so the
    // viewer knows what the counters are racing toward from second zero.
    const hooks = race
      ? [
          `${race}. ${l} or ${r}?`,
          `${l} or ${r}? ${rule}.`,
          `${title}. ${rule}.`,
          ...(mode === 'giant_vs_swarm' ? [`One big ball against ${b} small balls. ${race}!`] : []),
        ]
      : mode === 'giant_vs_swarm'
        ? [
            `One big ball against ${b} small balls.`,
            `Can one big ball beat ${b} small balls?`,
            `${b} small balls against one big ball.`,
            `Which side can damage more blocks?`,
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
      counts: [a,b],
      title,
      sub: `${l} vs ${r}`,
      rule,
      ...(race ? { ruleInHook: true } : {}),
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
    return left ? `${r.bricksDemolished} of ${r.totalBricks} bricks broken.` : `All ${r.totalBricks} bricks broken.`;
  }
  if (game === 'suika_game' && r.highestFruit) {
    const hit = r.finishReason === 'TARGET_OBJECTIVE_ACHIEVED';
    return `${r.score} points. ${hit ? 'Goal reached.' : 'Goal missed.'}`;
  }
  if (game === 'mega_plinko' && Number.isSafeInteger(r.jackpotHits))
    return `${r.jackpotHits} ${r.jackpotHits === 1 ? 'ball' : 'balls'} landed in gold.`;
  const side = ['left', 'right'].indexOf(r.winnerSide);
  const name = angle.names?.[side] || r.winner;
  if (typeof name !== 'string' || !/^[A-Za-z0-9 #.-]{1,32}$/.test(name)) return 'Match complete.';
  // Match the verb to the side's name: "Small balls win", "Clones win", "Chaos wins".
  // A target race that ran out of time says so instead of implying a finish.
  const prefix = r.finishReason === 'time_limit' && Number.isFinite(r.targetScore) ? 'Time up! ' : '';
  return prefix + name + (/s$/i.test(name) && !/(ss|chaos)$/i.test(name) ? ' win!' : ' wins!');
}
module.exports = { premise, resultLine };
