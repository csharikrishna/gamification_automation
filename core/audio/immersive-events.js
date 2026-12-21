'use strict';
// Adapt real game events for the richer mixer only. Never mutate gameplay
// evidence or manufacture a winner. Solo games may emit a result but no finish
// event; the authoritative result timestamp supplies the audio-only resolution.
const map = {
  bounce: 'impact',
  impact: 'impact',
  brick_shatter: 'gate',
  elimination: 'gate',
  gate_chime: 'gate',
  gate_fanfare: 'gate',
  multiplication_major: 'multiplication',
  tally: 'impact',
  celebration: 'multiplication',
  timeout_draw: 'tension',
};
function immersiveEvents(events, result, duration, clipStart = 0, game = null) {
  const selected = [];
  for (const e of events) {
    const time = e.time;
    if (!Number.isFinite(time) || time < 0 || time > duration) continue;
    const type = map[e.type] || e.type,
      out = { ...e, type, time };
    if (game === 'suika_game' && e.type === 'gate_chime') out.type = 'fruit_drop';
    if (game === 'suika_game' && e.fruit) out.type = 'fruit_merge';
    if (game === 'brick_breaker' && e.type === 'brick_shatter') out.type = 'brick';
    if (game === 'mega_plinko' && type === 'gate') {
      if (e.tier === 5) out.gold = true;
      else out.type = 'pocket';
    }
    if (type === 'impact') {
      out.mat =
        e.mat || e.material || (game === 'mega_plinko' ? 'pin' : game === 'brick_breaker' ? 'tile' : 'ball');
      out.force = Math.max(
        0.1,
        Math.min(3, Number(e.force ?? e.impactForce ?? (e.volume != null ? e.volume * 5 : 1)) || 1)
      );
      out.speed = Number.isFinite(e.speed)
        ? Math.max(10, Math.min(1400, e.speed))
        : Math.min(1000, 150 + 400 * out.force);
    }
    selected.push(out);
  }
  const finishAt = result?.finishTime - clipStart;
  if (
    Number.isFinite(finishAt) &&
    finishAt >= 0 &&
    finishAt <= duration &&
    !selected.some((e) => e.type === 'finish')
  ) {
    // A neutral resolution cue is intentionally separate from the event trace.
    selected.push({ type: 'finish', time: finishAt, derivedFromResult: true });
  }
  // Dense identical reward chimes otherwise stack long tails into noise.
  // Select strongest real event in each per-material interval; retain exact source
  // timestamps, terminal cues, and a bounded number of material impacts.
  const buckets = new Map(),
    other = [];
  const spans = {
    brick: 0.16, pocket: 0.14, fruit_merge: 0.09, multiplication: 0.1,
    gate: game === 'mega_plinko' ? 0.32 : 0.1,
    impact: game === 'brick_breaker' ? 0.095 : game === 'mega_plinko' ? 0.075 : 0.035
  };
  for (const e of selected) {
    const span = spans[e.type];
    if (!Number.isFinite(span)) {
      other.push(e);
      continue;
    }
    const key = e.type + ':' + Math.floor(e.time / span);
    const rank = Number(e.final ? 10 : (e.tier ?? e.force ?? e.count ?? 1)) || 1;
    const group = buckets.get(key) || [];
    group.push({ event: e, rank });
    group.sort((a, b) => b.rank - a.rank || a.event.time - b.event.time);
    group.length = Math.min(group.length, e.type === 'impact' && !['brick_breaker', 'mega_plinko'].includes(game) ? 4 : 1);
    buckets.set(key, group);
  }
  return [...other, ...[...buckets.values()].flatMap((g) => g.map((x) => x.event))].sort(
    (a, b) => a.time - b.time
  );
}
module.exports = { immersiveEvents };
