// Marble-race ideas: the schema Gemini fills in, validation/repair, the prompt, and a procedural
// fallback for when no idea source is available.
//
// An idea says WHO races and HOW each team grows. It never decides the winner, the look or the
// pacing — the producer and balancer do that (see producer.js).

const GATES = Math.max(4, Math.min(10, parseInt(process.env.RACE_GATES, 10) || 8));
const MAX_POPULATION = 190;       // engine simulates up to 200 marbles; every number on screen is real
const MIN_START = 1, MAX_START = 100;
const NAME_MAX = 18, TITLE_MAX = 48;

const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{20E3}]/gu;

// On-screen text: Latin + Latin-Extended (what the bundled Inter covers) and a few symbols
function screenText(s, max) {
  return String(s || '').replace(EMOJI, '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
    .replace(/[^\x20-\x7EÀ-ɏ×—–·]/g, '').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, max).trim();
}

function postText(s, max) {
  return String(s || '').replace(/[\u0000-\u0009\u000B-\u001F]/g, '').replace(/[ \t]+/g, ' ').trim().slice(0, max);
}

function teamName(s) {
  let n = screenText(s, 60).replace(/[^A-Z0-9À-ɏ .'&×+\-]/g, '').replace(/\s+/g, ' ').trim();
  if (n.length > NAME_MAX) {
    const cut = n.slice(0, NAME_MAX + 1).lastIndexOf(' ');
    n = (cut >= 6 ? n.slice(0, cut) : n.slice(0, NAME_MAX)).trim();
  }
  return n;
}

function parseGate(g) {
  const m = String(g).trim().replace(/^[xX*]/, '×').match(/^([×+])\s*(\d{1,3})$/);
  if (!m) return null;
  const value = parseInt(m[2], 10);
  if (m[1] === '×' && (value < 2 || value > 4)) return null;
  if (m[1] === '+' && (value < 1 || value > 60)) return null;
  return { type: m[1] === '×' ? 'multiply' : 'add', value, label: `${m[1]}${value}` };
}

function populations(start, gates) {
  const pops = [start];
  let p = start;
  for (const g of gates) { p = g.type === 'multiply' ? p * g.value : p + g.value; pops.push(p); }
  return pops;                       // pops[i] = marbles arriving at gate i; last = final
}

// Keeps the idea's intent but makes the numbers fit: exactly GATES gates, never over the cap.
function repairGates(start, gates, notes) {
  let gs = gates.filter(Boolean);
  if (!gs.length) return null;
  if (gs.length > GATES) { notes.push(`trimmed ${gs.length} gates to ${GATES}`); gs = gs.slice(0, GATES); }
  const given = gs.slice();
  if (gs.length < GATES) notes.push(`padded ${gs.length} gates to ${GATES}`);
  while (gs.length < GATES) gs.push(given[gs.length % given.length]);   // repeat the idea's own pattern
  let softened = false;
  for (let guard = 0; guard < 60; guard++) {
    const pops = populations(start, gs);
    if (Math.max(...pops) <= MAX_POPULATION) {
      if (softened) notes.push('softened gates to stay under the marble cap');
      return gs;
    }
    softened = true;
    // 1) biggest multiplier above ×2 steps down (keeps a multiplying team multiplying)
    let idx = -1;
    gs.forEach((g, i) => { if (g.type === 'multiply' && g.value > 2 && (idx < 0 || g.value >= gs[idx].value)) idx = i; });
    if (idx >= 0) { gs[idx] = parseGate(`×${gs[idx].value - 1}`); continue; }
    // 2) last ×2 becomes a "+" gate worth about half the marbles arriving there
    for (let i = gs.length - 1; i >= 0; i--) if (gs[i].type === 'multiply') { idx = i; break; }
    if (idx >= 0) { gs[idx] = parseGate(`+${Math.max(1, Math.min(60, Math.round(pops[idx] * 0.5)))}`); continue; }
    // 3) biggest adder shrinks
    let big = 0;
    gs.forEach((g, i) => { if (g.value > gs[big].value) big = i; });
    if (gs[big].value <= 1) return null;
    gs[big] = parseGate(`+${Math.max(1, Math.floor(gs[big].value * 0.7))}`);
  }
  return null;
}

// raw: one idea from Gemini / the queue / the fallback. Returns { ok, concept, errors, notes }.
function sanitizeIdea(raw) {
  const errors = [], notes = [];
  if (!raw || typeof raw !== 'object') return { ok: false, errors: ['idea is not an object'], notes };
  const lane = (side) => {
    const r = raw[side] || {};
    const name = teamName(r.name);
    let startBalls = Math.round(Number(r.startBalls));
    if (!(startBalls >= MIN_START)) errors.push(`${side}.startBalls missing`);
    startBalls = Math.max(MIN_START, Math.min(MAX_START, startBalls || 1));
    const parsed = (Array.isArray(r.gates) ? r.gates : []).map(parseGate);
    if (parsed.some(g => !g)) notes.push(`${side}: dropped invalid gates`);
    const gates = repairGates(startBalls, parsed.filter(Boolean), notes);
    if (name.length < 2) errors.push(`${side}.name too short`);
    if (!gates) errors.push(`${side}.gates unusable`);
    return { name, startBalls, gates, colorHint: r.colorHint ? String(r.colorHint).slice(0, 24).toLowerCase() : null };
  };
  const left = lane('left');
  const right = lane('right');
  const title = screenText(raw.title, TITLE_MAX);
  if (title.length < 6) errors.push('title too short');
  if (left.name && left.name === right.name) errors.push('team names must differ');
  if (errors.length) return { ok: false, errors, notes };

  const hashtags = (Array.isArray(raw.hashtags) ? raw.hashtags : []).map(t => '#' + String(t).replace(/^#+/, '').replace(/[^\p{L}\p{N}_]/gu, '').toLowerCase())
    .filter(t => t.length > 2).slice(0, 8);
  if (!hashtags.includes('#shorts')) hashtags.unshift('#shorts');
  let youtubeTitle = postText(raw.youtubeTitle || title, 95).replace(/#shorts/ig, '').trim();
  youtubeTitle = `${youtubeTitle} #shorts`.slice(0, 100);
  return {
    ok: true,
    notes,
    concept: {
      title,
      left,
      right,
      category: postText(raw.category, 40).toLowerCase() || 'other',
      audience: postText(raw.audience, 24).toLowerCase() || 'global',
      realPeople: raw.realPeople === true,
      meta: {
        youtubeTitle,
        description: postText(raw.description, 600),
        hashtags,
        pinnedComment: postText(raw.pinnedComment, 200)
      }
    }
  };
}

function ideaTexts(c) {
  return [c.title, c.left.name, c.right.name, c.category, c.meta.youtubeTitle, c.meta.description, c.meta.pinnedComment, ...(c.meta.hashtags || [])];
}

function conceptSignature(c) {
  const s = (l) => `${l.name}:${l.startBalls}:${l.gates.map(g => g.label).join(',')}`;
  return `${s(c.left)}|${s(c.right)}`;
}

// ---------------------------------------------------------------------------------------------
// Prompt
// ---------------------------------------------------------------------------------------------
const IDEA_SCHEMA = {
  type: 'OBJECT',
  properties: {
    ideas: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          title: { type: 'STRING' },
          category: { type: 'STRING' },
          audience: { type: 'STRING' },
          realPeople: { type: 'BOOLEAN' },
          left: { type: 'OBJECT', properties: { name: { type: 'STRING' }, startBalls: { type: 'INTEGER' }, gates: { type: 'ARRAY', items: { type: 'STRING' } }, colorHint: { type: 'STRING' } }, required: ['name', 'startBalls', 'gates'] },
          right: { type: 'OBJECT', properties: { name: { type: 'STRING' }, startBalls: { type: 'INTEGER' }, gates: { type: 'ARRAY', items: { type: 'STRING' } }, colorHint: { type: 'STRING' } }, required: ['name', 'startBalls', 'gates'] },
          youtubeTitle: { type: 'STRING' },
          description: { type: 'STRING' },
          hashtags: { type: 'ARRAY', items: { type: 'STRING' } },
          pinnedComment: { type: 'STRING' }
        },
        required: ['title', 'category', 'realPeople', 'left', 'right', 'youtubeTitle', 'description', 'hashtags', 'pinnedComment']
      }
    }
  },
  required: ['ideas']
};

function buildPrompt({ instructions, policy, colorNames, recent = [], count = 5 }) {
  const cats = {};
  for (const r of recent.slice(-30)) if (r.category) cats[r.category] = (cats[r.category] || 0) + 1;
  const catLine = Object.keys(cats).length
    ? `Categories used in the last ${Math.min(30, recent.length)} videos: ${Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ×${v}`).join(', ')}. Favour different territory.`
    : '';
  const recentLines = recent.slice(-40).map(r => `- "${r.title}" — ${r.left && r.left.name} vs ${r.right && r.right.name}${r.winner ? ` (won by ${r.winner.name})` : ''}`).join('\n');
  const rules = [
    `Return exactly ${count} different ideas in "ideas". Make them different from each other in topic and title style.`,
    `title: max ${TITLE_MAX - 6} characters, UPPERCASE, Latin letters, no emoji. It is read at a glance on a phone.`,
    `team names: max ${NAME_MAX - 4} characters, UPPERCASE, Latin letters, no emoji. Short nicknames beat full names.`,
    `startBalls: integer ${MIN_START}–${MAX_START} per team.`,
    `gates: exactly ${GATES} strings per team, each "×2", "×3", "×4" or "+N" (N 1–60). Start with startBalls and apply the gates in order: the marble count must never go above ${MAX_POPULATION}.`,
    `colorHint: one of ${colorNames.join(', ')} (the colour fans link to that team, or a contrasting pick).`,
    `category: a 1–3 word topic label you choose. audience: "india" or "global".`,
    `realPeople: true if any team is a real, named person.`,
    `Never decide or hint who wins. The race decides.`
  ];
  const safety = [
    ...(policy.allowRealPeople ? policy.realPeopleRules : ['Do not use real, named people at all.']),
    ...policy.blockedTopics.map(t => `No ${t}.`)
  ];
  return `${instructions.trim()}

## Hard rules (checked by code — ideas that break them are discarded)
${rules.map(r => `- ${r}`).join('\n')}

## Safety rules
${safety.map(r => `- ${r}`).join('\n')}

## Already made (do not repeat these matchups; avoid their title patterns)
${recentLines || '- (nothing yet)'}
${catLine}

Return only JSON.`;
}

// ---------------------------------------------------------------------------------------------
// Procedural fallback: number-driven matchups whose names come from the numbers themselves.
// Used only when Gemini is unavailable and the queue is empty, so the factory never stalls.
// ---------------------------------------------------------------------------------------------
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function proceduralIdea(seed) {
  const rnd = mulberry32(seed >>> 0);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const balls = (n) => `${n} BALL${n === 1 ? '' : 'S'}`;
  const adder = (base, step) => Array.from({ length: GATES }, (_, i) => `+${Math.min(60, base + i * step)}`);
  const fits = (start, gates, min) => {
    const pops = populations(start, gates.map(parseGate));
    return Math.max(...pops) <= MAX_POPULATION && pops[pops.length - 1] >= min;
  };
  for (let attempt = 0; attempt < 500; attempt++) {
    const style = pick(['tiny_vs_crowd', 'tiny_vs_crowd', 'double_vs_triple', 'growing_vs_steady']);
    let L, R;
    if (style === 'tiny_vs_crowd') {
      const lStart = pick([1, 1, 1, 2, 3]);
      const lGates = Array.from({ length: GATES }, () => { const r = rnd(); return r < 0.75 ? '×2' : r < 0.85 ? '×3' : `+${int(2, 10)}`; });
      const rStart = pick([int(10, 40), int(40, 100)]);
      const step = rStart > 60 ? 0 : int(0, 3);
      const rGates = adder(rStart > 60 ? int(1, Math.floor((MAX_POPULATION - rStart) / GATES)) : int(3, 12), step);
      if (!fits(lStart, lGates, 50) || !fits(rStart, rGates, 50)) continue;
      L = { name: balls(lStart), startBalls: lStart, gates: lGates };
      R = { name: balls(rStart), startBalls: rStart, gates: rGates };
    } else if (style === 'double_vs_triple') {
      const lStart = int(2, 4);
      const lGates = Array.from({ length: GATES }, () => (rnd() < 0.7 ? '×2' : `+${int(2, 8)}`));
      const rGates = Array.from({ length: GATES }, () => (rnd() < 0.45 ? '×3' : `+${int(1, 6)}`));
      if (!fits(lStart, lGates, 50) || !fits(1, rGates, 50)) continue;
      L = { name: `×2 FROM ${lStart}`, startBalls: lStart, gates: lGates };
      R = { name: '×3 FROM 1', startBalls: 1, gates: rGates };
    } else {
      const lStart = int(1, 6);
      const lStep = int(3, 6);
      const lGates = adder(int(2, 6), lStep);
      const rStart = int(25, 40);
      const rGates = adder(int(4, 10), 0);
      if (!fits(lStart, lGates, 60) || !fits(rStart, rGates, 50)) continue;
      L = { name: `GROWING +${lStep}`, startBalls: lStart, gates: lGates };
      R = { name: `STEADY ${rGates[0]}`, startBalls: rStart, gates: rGates };
    }
    const title = pick([
      `CAN ${balls(L.startBalls)} BEAT ${R.startBalls}?`,
      `${L.startBalls} VS ${R.startBalls} — WHO WINS?`,
      `${L.gates[0]} OR ${R.gates[0]}?`,
      `PICK A SIDE: ${L.startBalls} OR ${R.startBalls}`,
      `BET YOU PICK WRONG`
    ]);
    const res = sanitizeIdea({
      title, left: L, right: R, category: 'numbers', audience: 'global', realPeople: false,
      youtubeTitle: `${title.replace(/\?$/, '')}?`,
      description: `${L.name} against ${R.name}. Which side did you pick before the end? Tell us below.`,
      hashtags: ['shorts', 'satisfying', 'physics', 'marblerace', 'math'],
      pinnedComment: 'Did you pick the winner before the last gate?'
    });
    if (res.ok) return Object.assign(res.concept, { source: 'procedural' });
  }
  throw new Error('proceduralIdea: could not generate a valid idea');
}

module.exports = {
  GATES, MAX_POPULATION, MIN_START, MAX_START, NAME_MAX, TITLE_MAX, IDEA_SCHEMA,
  sanitizeIdea, buildPrompt, proceduralIdea, parseGate, populations, repairGates, ideaTexts, conceptSignature, teamName, screenText
};
