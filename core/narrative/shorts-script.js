'use strict';
// A constrained script writer. Only verified mechanics, observed event types
// and authoritative results may form statements. AI can direct phrasing, never
// invent events, times, scores, winners, or change the simulation.
const HOOKS = {
  multi_race: ['Can one lane outgrow the other?', 'Pick a lane. Which rule wins?', 'Which lane grows faster?'],
  mob_multiplier_rush: [
    'Which crowd wins the multiplier race?',
    'Pick your side before the rush.',
    'Which lane builds the stronger crowd?',
  ],
  mega_plinko: ['Which slots will the balls hit?', 'Can a ball hit the jackpot?', 'Watch where the balls land.'],
  brick_breaker: [
    'Can the swarm clear the board?',
    'How much of the board will break?',
    'Watch the brick wall crumble.',
  ],
  suika_game: ['How big can the fruit get?', 'Can the fruit reach the target?', 'Watch for matching fruit.'],
  multiplication_vs_speed: [
    'Can copying balls beat faster balls?',
    'More balls or faster balls?',
    'Pick your side before the race.',
  ],
  factory_run: [
    'Which side reaches the factory finish?',
    'Watch the machines on each lane.',
    'Which factory route wins?',
  ],
  last_marble_standing: [
    'Which marble stays in play?',
    'Who is the last marble standing?',
    'Pick a survivor now.',
  ],
  comeback_machine: [
    'Can the smaller team catch up?',
    'Can the leader hold on?',
    'Watch for a change in the lead.',
  ],
  giant_vs_swarm: ['Can the giant beat the swarm?', 'One giant or a swarm?', 'Which size has the advantage?'],
  gravity_vs_chaos: [
    'Can balls race when gravity keeps changing?',
    'Normal gravity or changing gravity?',
    'Which marble team wins?',
  ],
  impossible_gate: [
    'Can the marbles pass the gate?',
    'Which side gets through?',
    'Watch the gate as the marbles approach.',
  ],
  split_vs_shield: [
    'Will splitting beat the shield?',
    'Split or shield? Pick a side.',
    'Which ability wins the challenge?',
  ],
  one_life_challenge: [
    'Who survives the one life challenge?',
    'Can either side stay alive?',
    'Pick your side before the danger.',
  ],
};
const EVENTS = {
  multiplication: ['More balls! The team is growing.', 'More marbles join the action.', 'The numbers are changing.'],
  lead: ['The other side takes the lead.', 'The lead has switched.', 'A different side takes the lead.'],
  near_miss: ['That was close.', 'A narrow escape.', 'Watch that near miss.'],
  shield_block: ['The shield blocks a hit.', 'The shield takes the impact.', 'A hit is stopped by the shield.'],
  barrier_break: ['The barrier breaks.', 'A barrier gives way.', 'There goes the barrier.'],
  tile_break: ['A tile breaks.', 'The tile gives way.', 'One tile is down.'],
  brick_shatter: ['A brick breaks.', 'The wall loses another brick.', 'There goes a brick.'],
  elimination: ['A competitor is out.', 'One less competitor.', 'Another marble is eliminated.'],
  comeback_trigger: ['The trailing team gets extra balls.', 'Here comes the boost.', 'A chance to catch up.'],
  gate: ['A gate activates.', 'Watch that gate.', 'The gate is in play.'],
};
const select = (arr, n) => arr[(n >>> 0) % arr.length];
function eventOptions(game, e) {
  if (game === 'mega_plinko' && e.type === 'gate')
    return e.tier === 5
      ? ['A jackpot slot hit.', 'A ball lands in the jackpot.', 'There is a jackpot hit.']
      : ['A ball reaches a slot.', 'Another slot hit.', 'Points are coming in.'];
  if (game === 'multi_race' && ['left', 'right'].includes(e.lane)) {
    const lane = e.lane === 'left' ? 'Left' : 'Right';
    if (e.type === 'multiplication' && Number.isInteger(e.count))
      return [lane + ' adds ' + e.count + ' balls.', e.count + ' more balls on the ' + e.lane + '.'];
    if (e.type === 'gate' && Number.isInteger(e.tier)) return [lane + ' breaks wall ' + (e.tier + 1) + '.'];
  }
  if (game === 'marble_lab' && e.type === 'gate') {
    if (Number.isFinite(e.data?.newWidth))
      return [
        'A marble clears the narrow gate.',
        'Can the next marble squeeze through?',
        'Watch the narrow opening.',
      ];
    if (Number.isFinite(e.data?.speedBoost))
      return ['A marble gets a speed boost.', 'The ball speeds up.', 'Can that boost change the race?'];
    if (Number.isSafeInteger(e.data?.added) && e.data.added > 0)
      return ['The gate adds ' + e.data.added + ' marbles.', 'That side gains ' + e.data.added + ' balls.'];
    if (Number.isSafeInteger(e.data?.finishedCount) && e.data.finishedCount > 0)
      return ['A marble reaches the finish.', 'Another run complete.', 'Across the line.'];
  }
  if (game === 'suika_game') {
    if (!e.fruit || !Number.isFinite(e.score)) return null;
    return [e.fruit + '! ' + e.score + ' points.', 'Matching fruits made a ' + e.fruit.toLowerCase() + '.'];
  }
  if (e.type === 'lead' && !(e.data?.leadChanges > 0)) return null;
  return EVENTS[e.type] || null;
}
const { premise, resultLine } = require('./episode-premise');
const ms = (t) => Math.round(t * 1000);
const words = (s) => s.trim().split(/\s+/).length;
function storyOptions({ game, experience, events, result, duration, finishTime, seed, config, trace = [] }) {
  if (
    !Number.isFinite(duration) ||
    !Number.isFinite(finishTime) ||
    finishTime <= 0 ||
    finishTime > duration + 0.02 ||
    !result?.isFinished ||
    !Array.isArray(events)
  )
    throw Error('Invalid script evidence');
  const end = ms(duration),
    finish = Math.min(end, Math.ceil(finishTime * 1000));
  const fallback = HOOKS[experience || game] || [
    'Which challenge will succeed?',
    'Watch the opening move.',
    'What happens next?',
  ];
  const angle = premise(game, experience, config, result, fallback);
  const slots = [{ kind: 'hook', startMs: 0, endMs: Math.min(3800, finish - 250), options: angle.hooks }];
  // Head-to-head rounds: say how to win right after the opening question, so
  // a first-time viewer knows what to watch before the first reaction.
  const ruleText = angle.counts && typeof angle.rule === 'string' ? angle.rule.replace(/\.?$/, '.') : null;
  const ruleStart = slots[0].endMs + 500;
  if (ruleText && !angle.ruleInHook && words(ruleText) <= 12 && ruleStart + 2200 + 1200 <= finish)
    slots.push({ kind: 'rule', startMs: ruleStart, endMs: ruleStart + 2200, options: [ruleText] });
  // Events are on the output/video clock; only use events after their visible
  // timestamp and leave at least 800 ms of silence between commentary windows.
  // Count every real event first, then choose high-information moments in
  // separate windows. The nearest late gap gets priority over routine collisions.
  let bricks = result.totalBricks,
    hits = 0,
    landed = 0;
  const eligible = [];
  for (const [index, e] of events.entries()) {
    if (!Number.isFinite(e.time) || e.time < 0 || e.time >= finishTime) continue;
    let options = eventOptions(game, e),
      rank = 1;
    if (e.type === 'brick_shatter' && Number.isInteger(bricks)) {
      bricks--;
      if (bricks <= 0) continue;
      const broken = result.totalBricks - bricks;
      // Mark one completed event. The separate live counter keeps advancing.
      options = ['That makes ' + broken + ' broken bricks.', 'Another brick breaks!'];
      rank = bricks <= 3 ? 6 : bricks % 7 === 0 ? 4 : 1;
    } else if (game === 'mega_plinko' && e.type === 'gate') {
      landed++;
      if (e.tier === 5) hits++;
      options =
        e.tier === 5
          ? ['Gold pocket! That makes ' + hits + '.', 'Another ball lands in gold!']
          : [landed + ' balls have landed.', landed + ' balls landed. ' + hits + ' in gold.'];
      rank = e.tier === 5 ? 6 : 1;
    } else if (game === 'suika_game' && e.fruit) rank = e.tier;
    else if (e.type === 'lead' || e.type === 'comeback_trigger') rank = 5;
    if (options) eligible.push({ time: e.time, index, type: e.type, options, rank });
  }
  if (experience === 'giant_vs_swarm') {
    for (const [index, t] of trace.entries()) {
      if (t.finished || t.time < finishTime * 0.5 || t.time >= finishTime) continue;
      const diff = t.teams[0].score - t.teams[1].score;
      const gap = +Math.abs(diff).toFixed(1);
      if (gap > 0 && gap <= 25) {
        // Name the side that is ahead; a viewer should not have to work out
        // who "the contest" favours. Trace order matches the premise names.
        const [lead, trail] = diff > 0 ? [0, 1] : [1, 0];
        const leader = angle.names?.[lead], trailer = angle.names?.[trail];
        const n = Math.max(1, Math.round(gap));
        const many = (s) => /s$/i.test(s) && !/(ss|chaos)$/i.test(s);
        const options = leader && trailer
          ? [
              leader + (many(leader) ? ' lead' : ' leads') + ' by only ' + n + '.',
              'So close! ' + leader + (many(leader) ? ' are' : ' is') + ' just ahead.',
              trailer + (many(trailer) ? ' are' : ' is') + ' right behind.',
            ]
          : ['Only ' + n + ' damage apart.', 'It is very close now.'];
        eligible.push({ time: t.time, index, type: 'damage_gap', rank: 10 - gap / 10, options });
      }
    }
  }
  const spacing = duration >= 40 ? 6500 : duration >= 22 ? 4800 : 3700;
  let after = slots.at(-1).endMs + 700;
  const used = new Set();
  while (after < finish) {
    const candidates = eligible.filter(
      (x) =>
        Math.ceil(x.time * 1000) >= after &&
        Math.ceil(x.time * 1000) + 1700 <= finish &&
        !used.has(x.options.join('|'))
    );
    if (!candidates.length) break;
    const first = Math.min(...candidates.map((x) => x.time));
    const chosen = candidates
      .filter((x) => x.time <= first + spacing / 1000 - 0.4)
      .sort((a, b) => b.rank - a.rank || a.time - b.time)[0];
    const start = Math.ceil(chosen.time * 1000);
    slots.push({
      kind: 'event',
      eventIndex: chosen.index,
      eventType: chosen.type,
      startMs: start,
      endMs: Math.min(start + 2150, finish - 250),
      options: chosen.options,
    });
    used.add(chosen.options.join('|'));
    after = start + spacing;
  }
  if (end - finish >= 650)
    slots.push({ kind: 'result', startMs: finish, endMs: end, options: [resultLine(game, result, angle)] });
  if (slots[0].endMs <= 0) throw Error('No hook window');
  return { version: 1, seed, slots, angle };
}
function compileStory(rounds, choiceLists = null, source = 'procedural', history = []) {
  let offset = 0,
    seconds = 0;
  const cues = [];
  const openings = [];
  const used = new Set();
  rounds.forEach((r, i) => {
    const s = r.story;
    if (!s || s.version !== 1 || s.seed !== r.seed || !Array.isArray(s.slots) || !s.slots.length)
      throw Error('Missing story evidence');
    const selected = choiceLists?.[i];
    if (selected && (!Array.isArray(selected) || selected.length !== s.slots.length))
      throw Error('Invalid script choices');
    let previous = 0;
    s.slots.forEach((slot, k) => {
      const { startMs, endMs, options } = slot;
      if (
        !Number.isInteger(startMs) ||
        !Number.isInteger(endMs) ||
        startMs < previous ||
        endMs <= startMs ||
        endMs > ms(r.duration) ||
        !Array.isArray(options) ||
        !options.length ||
        options.some((t) => typeof t !== 'string' || t.length > 100 || /[\r\n<>]/.test(t) || words(t) > 12) ||
        !['hook', 'rule', 'event', 'result'].includes(slot.kind)
      )
        throw Error('Invalid story slot');
      if (slot.kind === 'result' && startMs < Math.ceil(r.finishTime * 1000))
        throw Error('Premature result script');
      let choice = selected ? selected[k] : ((r.seed ^ (r.seed >>> 8) ^ (r.seed >>> 16)) >>> 0) % options.length;
      if (k && !selected) choice = (choice + k) % options.length;
      if (!i && !k && !selected) {
        const pool = options.map((_, n) => (choice + n) % options.length);
        choice = pool.sort((a, b) => history.lastIndexOf(options[a]) - history.lastIndexOf(options[b]))[0];
      }
      if (slot.kind !== 'result' && Number.isInteger(choice) && choice >= 0 && choice < options.length)
        for (let n = 0; n < options.length && used.has(options[choice]); n++)
          choice = (choice + 1) % options.length;
      if (!Number.isInteger(choice) || choice < 0 || choice >= options.length)
        throw Error('Invalid script choice');
      const phrase = options[choice];
      // Do not repeat a stock reaction if every approved wording has been spent.
      // A later round with the same rule does not hear it again.
      if ((slot.kind === 'event' || slot.kind === 'rule') && used.has(phrase)) return;
      used.add(phrase);
      let text = phrase;
      if (slot.kind === 'hook' && i > 0) {
        const prior = rounds[i - 1].fullResult;
        if (r.config?.gameType === 'brick_breaker' && prior?.totalBricks) {
          const n = r.config.ballCount;
          text =
            'Round ' +
            (i + 1) +
            '. Can ' +
            n +
            ' balls ' +
            (prior.bricksDemolished === prior.totalBricks
              ? 'match a full clear?'
              : 'break more than ' + prior.bricksDemolished + ' bricks?');
        } else text = 'Round ' + (i + 1) + '. ' + phrase;
      }
      previous = endMs;
      const cue = {
        round: i + 1,
        kind: slot.kind,
        startMs: offset + startMs,
        endMs: Math.min(ms(seconds + r.duration), offset + endMs),
        text,
        choice,
      };
      if (slot.kind === 'event') Object.assign(cue, { eventIndex: slot.eventIndex, eventType: slot.eventType });
      if (slot.kind === 'hook') openings.push(text);
      cues.push(cue);
    });
    seconds += r.duration;
    offset = ms(seconds);
  });
  return { version: 1, source, hook: openings[0], cues };
}
function validateScript(rounds, script) {
  if (!script || !['procedural', 'gemini'].includes(script.source) || !Array.isArray(script.cues))
    throw Error('Invalid script');
  let offset = 0;
  const choices = rounds.map((r, i) => {
    const out = r.story.slots.map(
      (s) => script.cues.find((c) => c.round === i + 1 && c.startMs === ms(offset) + s.startMs)?.choice ?? 0
    );
    offset += r.duration;
    return out;
  });
  if (JSON.stringify(compileStory(rounds, choices, script.source)) !== JSON.stringify(script))
    throw Error('Script evidence mismatch');
}
const stamp = (n) =>
  String(Math.floor(n / 3600000)).padStart(2, '0') +
  ':' +
  String(Math.floor(n / 60000) % 60).padStart(2, '0') +
  ':' +
  String(Math.floor(n / 1000) % 60).padStart(2, '0') +
  ',' +
  String(n % 1000).padStart(3, '0');
function toSrt(script) {
  return (
    script.cues
      .map((c, i) => [i + 1, stamp(c.startMs) + ' --> ' + stamp(c.endMs), c.text, ''].join('\n'))
      .join('\n') + '\n'
  );
}
module.exports = { HOOKS, storyOptions, compileStory, validateScript, toSrt, select };
