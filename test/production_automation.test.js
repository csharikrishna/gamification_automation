// Production automation: idea cleaning/repair, content policy, history + queue, variation (winner
// rotation, looks), Gemini client + producer (mocked), balancer (requested winner, reproducible), engine
// story beats + slow motion, Google Drive uploader (mocked transport) and .env parsing. No network access.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const concept = require('../games/multiplying-ball-race/production/concept');
const { balance, simulate } = require('../games/multiplying-ball-race/production/balancer');
const { MarbleRaceProducer } = require('../games/multiplying-ball-race/production/producer');
const { MultiRaceAdapter } = require('../games/multiplying-ball-race/game-adapter');
const { THEME_NAMES } = require('../games/multiplying-ball-race/rendering/themes');
const { IdeaHistory, pairKey } = require('../core/ai-director/idea-history');
const { GeminiClient } = require('../core/ai-director/gemini-client');
const policyMod = require('../core/ai-director/content-policy');
const variation = require('../core/ai-director/variation');
const { GoogleDriveUploader } = require('../core/publishing/google-drive');
const { parse } = require('../core/utilities/env');

const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const tmpDir = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `bp_${name}_`));
const origTimeout = global.setTimeout;
const fastTimers = () => { global.setTimeout = (fn) => origTimeout(fn, 0); };
const realTimers = () => { global.setTimeout = origTimeout; };

console.log('='.repeat(70));
console.log('PRODUCTION AUTOMATION VERIFICATION');
console.log('='.repeat(70));

const idea = (o = {}) => Object.assign({
  title: '🔥 kohli or dhoni? 🔥', category: 'Cricket', audience: 'india', realPeople: true,
  left: { name: 'virat kohli😀', startBalls: 1, gates: ['×2', 'x2', '*2', '+18', '×2', '×2', '+18', '×2'], colorHint: 'Maroon' },
  right: { name: 'MS Dhoni', startBalls: 1, gates: ['+7', '×3', '+7', '×2', '+7', '×2', '+7', '+7'], colorHint: 'gold' },
  youtubeTitle: 'Kohli or Dhoni? 🏏', description: 'Who are you backing? 👇', hashtags: ['Cricket', '#IPL', 'virat kohli'], pinnedComment: 'Team 18 or Team 7?'
}, o);

(async () => {
  // 1. Idea cleaning and repair
  console.log('\n▶ Test 1: ideas are cleaned for the screen and repaired, not discarded');
  const ok = concept.sanitizeIdea(idea());
  assert.ok(ok.ok, JSON.stringify(ok.errors));
  const c = ok.concept;
  assert.strictEqual(c.title, 'KOHLI OR DHONI?');
  assert.strictEqual(c.left.name, 'VIRAT KOHLI');
  assert.ok(!EMOJI.test(c.title + c.left.name + c.right.name), 'no emoji on screen');
  assert.ok(EMOJI.test(c.meta.pinnedComment) || EMOJI.test(c.meta.description), 'emoji allowed in post text');
  assert.ok(c.meta.youtubeTitle.endsWith('#shorts') && c.meta.hashtags[0] === '#shorts' && c.meta.hashtags.includes('#viratkohli'));
  assert.ok(c.realPeople && c.category === 'cricket' && c.left.colorHint === 'maroon');
  // wrong gate counts and over-cap populations are repaired, keeping a multiplying team multiplying
  const big = concept.sanitizeIdea(idea({ left: { name: 'TINY', startBalls: 1, gates: ['×4', '×4', '×4', '×4'] } }));
  assert.ok(big.ok && big.concept.left.gates.length === concept.GATES);
  assert.ok(Math.max(...concept.populations(1, big.concept.left.gates)) <= concept.MAX_POPULATION);
  assert.ok(big.concept.left.gates.filter(g => g.type === 'multiply').length >= 4, 'repair keeps multipliers');
  const hundred = concept.sanitizeIdea(idea({ right: { name: '100 BALLS', startBalls: 100, gates: Array(8).fill('+30') } }));
  assert.ok(hundred.ok && hundred.concept.right.startBalls === 100 && Math.max(...concept.populations(100, hundred.concept.right.gates)) <= 190, '1 vs 100 supported, honestly');
  assert.ok(!concept.sanitizeIdea(idea({ left: { name: 'A', startBalls: 1, gates: ['×2'] } })).ok, 'name too short');
  assert.ok(!concept.sanitizeIdea(idea({ right: Object.assign({}, idea().left) })).ok, 'names must differ');
  assert.ok(!concept.sanitizeIdea(idea({ title: '?' })).ok, 'title too short');
  assert.strictEqual(concept.teamName('Shah Rukh Khan the Badshah of Bollywood'), 'SHAH RUKH KHAN THE', 'long names cut at a word');
  console.log('  ✔ emoji off screen · names/titles normalised · gates padded/trimmed/softened · 1 vs 100 within the real-marble cap');

  // 2. Content policy
  console.log('\n▶ Test 2: content policy blocks sensitive topics by whole word');
  const pol = policyMod.loadPolicy();
  assert.ok(!policyMod.screen(['MODI VS RAHUL'], {}, pol).ok, 'politicians blocked');
  assert.ok(!policyMod.screen(['HINDU OR MUSLIM'], {}, pol).ok, 'religion blocked');
  assert.ok(policyMod.screen(['COUGHING BABY VS HYDROGEN BOMB'], {}, pol).ok, 'playful memes allowed');
  assert.ok(policyMod.screen(['KILLER SMILE'], {}, pol).ok, 'whole words only ("kill" ≠ "killer")');
  assert.ok(!policyMod.screen(['ANY'], { realPeople: true }, Object.assign({}, pol, { allowRealPeople: false })).ok, 'real people switch');
  console.log('  ✔ politics/religion blocked · memes allowed · whole-word matching · real-people switch');

  // 3. History + queue
  console.log('\n▶ Test 3: permanent history and idea queue (JSON lines)');
  const hdir = tmpDir('hist');
  const h = new IdeaHistory(hdir);
  assert.strictEqual(pairKey('Dhoni', 'Kohli'), pairKey('KOHLI', 'dhoni'), 'pair key ignores side and case');
  h.append({ title: 'A?', left: { name: 'KOHLI' }, right: { name: 'DHONI' }, winner: { name: 'KOHLI' } });
  h.append({ title: 'B?', left: { name: 'DHONI' }, right: { name: 'KOHLI' }, winner: { name: 'KOHLI' } });
  fs.appendFileSync(h.historyFile, '{"torn line');           // crash mid-write
  const h2 = new IdeaHistory(hdir);
  assert.strictEqual(h2.count(), 2, 'torn line skipped');
  assert.deepStrictEqual(h2.pairRecord(pairKey('KOHLI', 'DHONI')), { KOHLI: 2 });
  assert.strictEqual(h2.gapSincePair(pairKey('KOHLI', 'DHONI')), 0);
  assert.ok(h2.titleUsed('b?') && !h2.titleUsed('C?'));
  h2.enqueue([{ n: 1 }, { n: 2 }, { n: 3 }]);
  assert.deepStrictEqual(h2.takeFromQueue(x => x.n === 2), { n: 2 });
  assert.deepStrictEqual(h2.queue(), [{ n: 3 }], 'rejected ideas before the pick are dropped, later ones kept');
  console.log('  ✔ append/reload · torn lines ignored · pair records side-independent · queue take/keep');

  // 4. Variation
  console.log('\n▶ Test 4: variation — rivalries swing both ways, looks never repeat back to back');
  const rng = variation.mulberry32(99);
  const L = { name: 'KOHLI', startBalls: 1 }, R = { name: 'DHONI', startBalls: 1 };
  const w = variation.pickWinner({ left: L, right: R, pairWins: { KOHLI: 3 }, rng });
  assert.ok(w.pLeft < 0.25, `after 3 Kohli wins Dhoni is favoured (pLeft ${w.pLeft})`);
  let leftWins = 0;
  for (let i = 0; i < 400; i++) if (variation.pickWinner({ left: L, right: R, rng }).side === 'left') leftWins++;
  assert.ok(leftWins > 160 && leftWins < 240, `even rivalry ~50/50 (${leftWins}/400)`);
  const recent = [];
  for (let i = 0; i < 60; i++) {
    const look = variation.pickLook({ themes: THEME_NAMES, recent, rng });
    if (recent.length) assert.notStrictEqual(look.theme, recent[recent.length - 1].theme, 'theme changes every video');
    assert.notStrictEqual(look.palette[0], look.palette[1]);
    const shade = look.theme.startsWith('dark') ? 'dark' : 'light';
    assert.strictEqual(look.left.color, variation.loadPalettes().colors[look.palette[0]][shade].color, 'shade matches theme');
    recent.push({ theme: look.theme, palette: look.palette, intro: look.intro, shape: variation.pickShape({ recent, rng }) });
  }
  const themesSeen = new Set(recent.map(r => r.theme));
  const pairsSeen = new Set(recent.map(r => r.palette.slice().sort().join('+')));
  assert.ok(themesSeen.size >= 35 && [...themesSeen].some(t => /_h\d+$/.test(t)), `many colour schemes (${themesSeen.size}/60), generated tints included`);
  assert.ok(pairsSeen.size >= 35, `many team-colour pairs (${pairsSeen.size}/60)`);
  for (let i = 2; i < recent.length; i++) assert.ok(!(recent.slice(i - 2, i + 1).every(r => r.theme.startsWith('dark')) || recent.slice(i - 2, i + 1).every(r => r.theme.startsWith('light'))), 'never three dark or three light in a row');
  for (const r of recent) {
    const m = /_h(\d+)$/.exec(r.theme);
    if (!m) continue;
    for (const c of r.palette) { const hc = variation.colorHue(c, variation.loadPalettes()); if (hc !== null) assert.ok(Math.min(Math.abs(hc - m[1]) % 360, 360 - Math.abs(hc - m[1]) % 360) >= 35, `${c} stands out from a ${r.theme} background`); }
  }
  const { ensureTheme } = require('../games/multiplying-ball-race/rendering/themes');
  const tinted = ensureTheme('light_h140');
  assert.ok(tinted && !tinted.isDark && tinted.bg.gradStops.every(h => /^#[0-9a-f]{6}$/.test(h)) && tinted.tiles.active, 'generated theme is a complete token set');
  const hinted = variation.pickLook({ themes: THEME_NAMES, leftHint: 'maroon', rightHint: 'saffron yellow', recent: [], rng });
  assert.deepStrictEqual(hinted.palette, ['red', 'yellow'], 'fans’ colours (via aliases) honoured even when close');
  const clash = variation.pickLook({ themes: THEME_NAMES, leftHint: 'red', rightHint: 'green', recent: [], rng });
  assert.ok(clash.palette[0] === 'red' && clash.palette[1] !== 'green', 'red/green clash avoided, valid hint kept');
  for (let i = 1; i < recent.length; i++) assert.ok(!(recent[i].shape === recent[i - 1].shape && recent[i - 1].shape === (recent[i - 2] || {}).shape), 'no shape three times running');
  console.log(`  ✔ rematch favours the side with fewer wins · even pairs ${leftWins}/400 · ${themesSeen.size} colour schemes and ${pairsSeen.size} team pairs in 60 videos · hints honoured · clashes avoided`);

  // 5. Procedural fallback
  console.log('\n▶ Test 5: procedural fallback — always valid, varied, honest');
  const sigs = new Set();
  for (let s = 1; s <= 300; s++) {
    const p = concept.proceduralIdea(s);
    for (const l of [p.left, p.right]) assert.ok(Math.max(...concept.populations(l.startBalls, l.gates)) <= concept.MAX_POPULATION);
    assert.ok(policyMod.screen(concept.ideaTexts(p), {}, pol).ok);
    sigs.add(concept.conceptSignature(p));
  }
  assert.ok(sigs.size > 250, `variety ${sigs.size}/300`);
  console.log(`  ✔ 300 seeds valid · ${sigs.size} unique matchups`);

  // 6. Gemini client + producer idea flow (mocked)
  console.log('\n▶ Test 6: Gemini client and producer — batch ideas, spares queued, policy + novelty, fallbacks');
  const calls = [];
  const batch = { ideas: [
    idea(),
    idea({ title: 'MODI VS RAHUL', left: { name: 'MODI', startBalls: 1, gates: ['×2'] }, right: { name: 'RAHUL', startBalls: 1, gates: ['+5'] } }),
    idea({ title: 'CATS OR DOGS?', realPeople: false, left: { name: 'CATS', startBalls: 3, gates: ['×2'] }, right: { name: 'DOGS', startBalls: 20, gates: ['+10'] } })
  ] };
  const mock = async (opts, body) => {
    calls.push({ path: opts.path, headers: opts.headers, body: body && JSON.parse(body) });
    if (opts.method === 'GET') return { status: 200, json: { models: [{ name: 'models/gemini-9-flash', supportedGenerationMethods: ['generateContent'] }] } };
    return { status: 200, json: { candidates: [{ content: { parts: [{ text: JSON.stringify(batch) }] } }] } };
  };
  const gem = new GeminiClient({ apiKey: 'test-key', model: 'gemini-retired', request: mock });
  const pdir = tmpDir('prod');
  const ph = new IdeaHistory(pdir);
  const producer = new MarbleRaceProducer({ history: ph, gemini: gem });
  const got = await producer.nextIdea(1);
  assert.strictEqual(got.concept.source, 'gemini');
  assert.strictEqual(got.concept.left.name, 'VIRAT KOHLI');
  assert.strictEqual(gem.model, 'gemini-9-flash', 'retired model → available flash model');
  const gen = calls.find(x => x.path.includes(':generateContent'));
  assert.ok(gen.headers['x-goog-api-key'] === 'test-key' && !gen.path.includes('key='), 'key in header, not URL');
  const prompt = gen.body.contents[0].parts[0].text;
  assert.ok(prompt.includes('Creative brief') && prompt.includes('Hard rules') && prompt.includes(`exactly ${concept.GATES} strings`), 'prompt = editable brief + enforced rules');
  assert.ok(got.notes.some(n => /blocked term "modi"/.test(n)), 'policy rejected the political idea');
  assert.deepStrictEqual(ph.queue().map(q => q.title), ['CATS OR DOGS?'], 'valid spare idea queued for later');
  // queue is used before Gemini; a pair that just raced is skipped
  ph.append({ title: 'X?', left: { name: 'CATS' }, right: { name: 'DOGS' }, winner: { name: 'CATS' } });
  const before = calls.length;
  const fromQueue = await producer.nextIdea(2);
  assert.notStrictEqual(fromQueue.concept.left.name, 'CATS', 'rematch too soon → skipped');
  assert.ok(fromQueue.notes.some(n => /raced 1 videos ago/.test(n)));
  assert.ok(calls.length > before, 'empty queue → Gemini again');
  // Model failover, as seen live: older models listed but closed to new keys (404), the newest
  // overloaded (503) or too slow (timeout) → move on and keep whichever model answers.
  fastTimers();
  const models = ['gemini-2.5-flash', 'gemini-3.5-flash', 'gemini-3.6-flash', 'gemini-3.8-flash', 'gemini-3.1-pro-preview', 'gemini-flash-latest'];
  assert.deepStrictEqual(GeminiClient.rankFlash(models), ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-2.5-flash']);
  const tried = [];
  const live = async (o, body) => {
    if (o.method === 'GET') return { status: 200, json: { models: models.map(n => ({ name: `models/${n}`, supportedGenerationMethods: ['generateContent'] })) } };
    const m = o.path.match(/models\/([^:]+):/)[1];
    const b = JSON.parse(body);
    tried.push(`${m}${b.generationConfig.thinkingConfig ? ':' + b.generationConfig.thinkingConfig.thinkingLevel : ''}`);
    if (m === 'gemini-3.8-flash') return { status: 503, json: { error: { message: 'This model is currently experiencing high demand.' } } };
    if (m === 'gemini-3.6-flash') throw new Error('timeout after 90000ms');
    if (m === 'gemini-2.5-flash') return { status: 404, json: { error: { message: 'no longer available to new users' } } };
    return { status: 200, json: { candidates: [{ content: { parts: [{ text: JSON.stringify(batch) }] } }] } };
  };
  const gLive = new GeminiClient({ apiKey: 'k', request: live });
  const outLive = await gLive.generateJsonWithRetry('p', { schema: concept.IDEA_SCHEMA });
  assert.strictEqual(outLive.ideas.length, 3);
  assert.deepStrictEqual(tried, ['gemini-3.8-flash:low', 'gemini-3.6-flash:low', 'gemini-3.5-flash:low'], 'newest first, overloaded/slow skipped, low thinking on Gemini 3');
  assert.strictEqual(gLive.model, 'gemini-3.5-flash', 'working model kept');
  await gLive.generateJsonWithRetry('p', {});
  assert.strictEqual(tried[tried.length - 1], 'gemini-3.5-flash:low', 'next call goes straight to the working model');
  const g404 = new GeminiClient({ apiKey: 'k', model: 'gemini-2.5-flash', request: live });
  await g404.generateJsonWithRetry('p', {});
  assert.ok(g404._rejected.has('gemini-2.5-flash') && g404.model !== 'gemini-2.5-flash', 'retired pinned model replaced');
  // auth failure / bad JSON / no key → procedural, never stalls
  const p403 = new MarbleRaceProducer({ history: new IdeaHistory(tmpDir('p403')), gemini: new GeminiClient({ apiKey: 'k', request: async () => ({ status: 403, json: {} }) }) });
  assert.strictEqual((await p403.nextIdea(3)).concept.source, 'procedural');
  assert.ok(!p403.gemini.available, 'rejected key is not retried every video');
  const pBad = new MarbleRaceProducer({ history: new IdeaHistory(tmpDir('pbad')), gemini: new GeminiClient({ apiKey: 'k', model: 'm', request: async (o) => o.method === 'GET' ? { status: 200, json: { models: [] } } : { status: 200, json: { candidates: [{ content: { parts: [{ text: 'not json' }] } }] } } }) });
  assert.strictEqual((await pBad.nextIdea(4)).concept.source, 'procedural');
  const pNone = new MarbleRaceProducer({ history: new IdeaHistory(tmpDir('pnone')), gemini: new GeminiClient({ apiKey: '' }) });
  assert.strictEqual((await pNone.nextIdea(5)).concept.source, 'procedural');
  realTimers();
  console.log('  ✔ model discovery · key in header · brief+rules prompt · policy + rematch filters · spares queued · 403/bad JSON/no key → procedural');

  // 6b. A full plan for a rematch: series record on the card and in the post, winner leaning to the trailing side
  console.log('\n▶ Test 6b: rematch plan — series record, post text, disclaimer, complete record');
  const rdir = tmpDir('rematch');
  const rh = new IdeaHistory(rdir);
  rh.append({ title: 'OLD 1?', left: { name: 'VIRAT KOHLI' }, right: { name: 'MS DHONI' }, winner: { name: 'VIRAT KOHLI' } });
  rh.append({ title: 'OLD 2?', left: { name: 'MS DHONI' }, right: { name: 'VIRAT KOHLI' }, winner: { name: 'VIRAT KOHLI' } });
  for (let i = 0; i < 30; i++) rh.append({ title: `FILLER ${i}?`, left: { name: `A${i}` }, right: { name: `B${i}` }, winner: { name: `A${i}` } });
  rh.enqueue([Object.assign({ source: 'manual' }, idea())]);
  const rp = new MarbleRaceProducer({ history: rh, gemini: new GeminiClient({ apiKey: '' }) });
  const plan = await rp.plan({ seed: 4242 });
  assert.strictEqual(plan.concept.source, 'manual', 'hand-queued idea used first');
  assert.deepStrictEqual(plan.record.series, { left: 2, right: 0, meeting: 3 });
  assert.deepStrictEqual(plan.config.presentation.series, { left: 2, right: 0, meeting: 3 }, 'series reaches the opening card');
  const brand = JSON.parse(fs.readFileSync(path.join(__dirname, '../config/branding.json'), 'utf8'));
  assert.deepStrictEqual(plan.config.presentation.endCard, { question: brand.endCard.question, callToAction: brand.endCard.callToAction, handle: brand.channelHandle }, 'end card from config/branding.json');
  assert.ok(plan.meta.description.startsWith('Rematch #3. Series so far: VIRAT KOHLI 2–0 MS DHONI.'));
  assert.ok(plan.meta.description.includes('affiliated'), 'real-people disclaimer added');
  assert.ok(plan.record.winnerReason.includes('rematch (record 2-0)'));
  for (const k of ['winner', 'theme', 'palette', 'intro', 'shape', 'finishTime', 'durationSeconds', 'seed', 'signature', 'watchScore', 'closeness']) assert.ok(plan.record[k] !== undefined, `record.${k}`);
  rp.verify(plan);
  console.log(`  ✔ series 2–0 on card + post · disclaimer · ${plan.record.winner.name} wins (planned ${plan.record.plannedWinner}, ${plan.record.winnerReason}) · verified replay`);

  // 7. Balancer: the requested winner, through real physics, reproducibly
  console.log('\n▶ Test 7: balancer delivers the requested winner and shape, reproducibly');
  const race = concept.sanitizeIdea(idea({ realPeople: false, left: { name: 'TINY', startBalls: 1, gates: ['×2', '×2', '×2', '×2', '×2', '×2', '×2', '+20'] }, right: { name: 'CROWD', startBalls: 40, gates: Array(8).fill('+12') } })).concept;
  const outcomes = {};
  for (const side of ['left', 'right']) {
    const b = balance(race, { seed: 77, targetSide: side, shape: 'photo_finish', look: { theme: 'light_warm', intro: 'question' } });
    assert.ok(b.ok && b.hitTarget, `requested ${side} winner`);
    const v = simulate(b.config);
    assert.ok(v.decided && v.winner === side);
    assert.strictEqual(v.finishTime, b.best.result.finishTime, 'final config reproduces the chosen race');
    assert.ok(v.finishTime >= 18 && b.config.durationSeconds >= v.finishTime + 2.9 && b.config.durationSeconds <= 48, `length ${v.finishTime}/${b.config.durationSeconds}`);
    assert.strictEqual(b.config.lanes.left.stages.length, concept.GATES);
    assert.ok(b.config.drama.slowMotion && b.config.presentation.intro === 'question' && b.config.theme === 'light_warm');
    outcomes[side] = `${v.finishTime.toFixed(1)}s/${b.trials} sims`;
  }
  console.log(`  ✔ same idea, left wins (${outcomes.left}) or right wins (${outcomes.right}) on request; replays exactly`);

  // 8. Engine: slow motion, story beats, 1 vs 100 rack
  console.log('\n▶ Test 8: engine — slow motion on the video clock, story beats, tidy 100-marble start');
  const b8 = balance(race, { seed: 5, targetSide: 'left', shape: 'comeback' });
  const runTo = (cfg) => {
    const g = new MultiRaceAdapter(JSON.parse(JSON.stringify(cfg)), cfg.seed);
    const frames = Math.ceil(cfg.durationSeconds * 60);
    let minScale = 1, sawClimax = false;
    for (let f = 0; f < frames && !g.isFinished(); f++) { g.step(1 / 60); minScale = Math.min(minScale, g.engine.timeScale); sawClimax = sawClimax || g.engine.climax; }
    return { e: g.engine, minScale, sawClimax };
  };
  const slow = runTo(b8.config);
  assert.ok(slow.minScale < 0.6 && slow.sawClimax, 'slow motion + LAST GATE');
  assert.ok(slow.e.simTime < slow.e.videoTime - 0.5);
  assert.ok(slow.e.slowMotionUsed <= slow.e.slowMotionBudget + 1 / 60);
  assert.strictEqual(slow.e.events.filter(ev => ev.type === 'tension').length, 1);
  assert.strictEqual(slow.e.events.filter(ev => ev.type === 'intro').length, 1, 'opening cue');
  assert.strictEqual(slow.e.events.filter(ev => ev.type === 'lead').length, slow.e.leadChanges, 'one cue per lead change');
  assert.ok(slow.e.events.every(ev => ev.time <= slow.e.videoTime + 1e-9), 'event timestamps on the video clock');
  assert.ok(Math.abs(slow.e.videoTime - b8.config.durationSeconds) < 0.02);
  const plain = runTo(Object.assign({}, b8.config, { drama: undefined }));
  assert.strictEqual(plain.e.simTime, plain.e.videoTime, 'no drama config → identical clocks (legacy replays unchanged)');
  assert.ok(!plain.e.events.some(ev => ev.type === 'intro' || ev.type === 'lead'));
  const rack = new MultiRaceAdapter({ seed: 3, durationSeconds: 2, lanes: { left: { name: 'A', startBalls: 100, stages: Array(6).fill({ type: 'add', value: 1, label: '+1' }) }, right: { name: 'B', startBalls: 1, stages: Array(6).fill({ type: 'add', value: 1, label: '+1' }) } } }, 3);
  rack.step(1 / 60);
  const bs = rack.engine.lanes.left.balls;
  let worst = 0;
  for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
    const d = Math.hypot(bs[i].x - bs[j].x, bs[i].y - bs[j].y);
    worst = Math.max(worst, bs[i].radius + bs[j].radius - d);
  }
  assert.strictEqual(bs.length, 100);
  assert.ok(worst < 2, `100 starting marbles barely touch (max overlap ${worst.toFixed(2)}px)`);
  console.log(`  ✔ slowest ${slow.minScale.toFixed(2)}× · intro + ${slow.e.leadChanges} lead cues · clocks honest · 100-marble rack overlap ${worst.toFixed(1)}px`);

  // Physics must use only IEEE-exact operations: Node (balancer) and Chrome (renderer) differ by 1 ulp on
  // Math.sin/cos/pow/exp, and a chaotic race turns that into a different winner.
  const simSrc = fs.readFileSync(path.join(__dirname, '../games/multiplying-ball-race/engine/simulation.js'), 'utf8').replace(/\/\/.*$/gm, '');
  const banned = simSrc.match(/(?<![A-Za-z])Math\.(sin|cos|tan|pow|exp|expm1|log\w*|atan2?|asin|acos|hypot|cbrt|sinh|cosh|tanh)\(/g);
  assert.ok(!banned, `non-deterministic Math in physics: ${banned}`);
  const DetMath = new Function(simSrc.match(/var DetMath = [\s\S]*?\}\)\(\);/)[0] + '\nreturn DetMath;')();
  for (const x of [-7.1, -2, -0.4, 0, 0.65, 1.234, 3.9, 12.5]) {
    assert.ok(Math.abs(DetMath.sin(x) - Math.sin(x)) < 1e-12 && Math.abs(DetMath.cos(x) - Math.cos(x)) < 1e-12, `DetMath accurate at ${x}`);
  }
  console.log('  ✔ physics uses only cross-runtime-exact math (no Math.sin/cos/pow/exp…)');

  // 9. Drive uploader (mocked transport)
  console.log('\n▶ Test 9: Google Drive uploader — token cache, folder, resumable upload, retries');
  const tmp = path.join(os.tmpdir(), `bp_drive_${Date.now()}.mp4`);
  fs.writeFileSync(tmp, Buffer.alloc(2048, 1));
  const log = [];
  let putFailures = 1;
  const transport = async (req) => {
    log.push(`${req.method} ${req.url.split('?')[0]}`);
    if (req.url.startsWith('https://oauth2.googleapis.com/token')) return { status: 200, json: { access_token: 'AT', expires_in: 3600 } };
    if (req.method === 'GET' && req.url.includes('/drive/v3/files?q=')) return { status: 200, json: { files: [] } };
    if (req.method === 'POST' && req.url.startsWith('https://www.googleapis.com/drive/v3/files')) return { status: 200, json: { id: 'FOLDER1' } };
    if (req.method === 'POST' && req.url.includes('uploadType=resumable')) {
      const meta = JSON.parse(req.body);
      assert.deepStrictEqual(meta.parents, ['FOLDER1']);
      assert.strictEqual(req.headers['X-Upload-Content-Length'], '2048');
      assert.strictEqual(req.headers.Authorization, 'Bearer AT');
      return { status: 200, headers: { location: 'https://upload.example/session1' } };
    }
    if (req.method === 'PUT') {
      assert.strictEqual(req.bodyFile, tmp);
      if (putFailures-- > 0) return { status: 503, text: 'backend error' };
      return { status: 200, json: { id: 'VIDEO1', name: 'x.mp4' } };
    }
    return { status: 404, text: 'unexpected ' + req.url };
  };
  const drive = new GoogleDriveUploader({ clientId: 'c', clientSecret: 's', refreshToken: 'r', transport, backoffMs: 0 });
  const up = await drive.uploadFile(tmp, { name: 'x.mp4', mimeType: 'video/mp4' });
  assert.strictEqual(up.id, 'VIDEO1');
  assert.strictEqual(log.filter(l => l.includes('oauth2')).length, 1, 'access token cached across calls');
  assert.strictEqual(log.filter(l => l.startsWith('PUT')).length, 2, 'transient 503 retried');
  const drive400 = new GoogleDriveUploader({ clientId: 'c', clientSecret: 's', refreshToken: 'r', folderId: 'F', backoffMs: 0,
    transport: async (req) => req.url.includes('oauth2') ? { status: 200, json: { access_token: 'AT' } } : { status: 403, text: 'storage quota exceeded' } });
  await assert.rejects(() => drive400.uploadFile(tmp, {}), /403/, '4xx is not retried forever');
  const revoked = new GoogleDriveUploader({ clientId: 'c', clientSecret: 's', refreshToken: 'r', folderId: 'F', backoffMs: 0,
    transport: async () => ({ status: 400, json: { error: 'invalid_grant' } }) });
  await assert.rejects(() => revoked.uploadFile(tmp, {}), (e) => e.fatal === true);
  assert.deepStrictEqual(GoogleDriveUploader.missingConfig({ GOOGLE_CLIENT_ID: 'x' }), ['GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN']);
  fs.unlinkSync(tmp);
  console.log('  ✔ one token refresh · folder auto-created · resumable PUT retried on 503 · 4xx and revoked token surface correctly');

  // 10. .env parsing
  console.log('\n▶ Test 10: .env parsing tolerates "KEY = value" and quotes');
  const env = parse('GEMINI_API = abc\r\n# comment\nNVIDIA_API_KEY ="x y"\nEMPTY=\n bad line\n');
  assert.deepStrictEqual(env, { GEMINI_API: 'abc', NVIDIA_API_KEY: 'x y', EMPTY: '' });
  console.log('  ✔ spaces, CRLF, quotes, comments handled');

  console.log('\n' + '='.repeat(70));
  console.log('ALL PRODUCTION AUTOMATION TESTS PASSED');
  console.log('='.repeat(70));
})().catch((e) => { console.error(e); process.exit(1); });
