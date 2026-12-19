// Plug-in / plug-out registry verification:
// discovery, manifest validity, contract conformance, alias resolution, studio sync, and hot plug of a new game.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { GameRegistry } = require('../core/engine/registry');
const { GameAdapter } = require('../core/contracts/game-adapter');
const { GameManager } = require('../src/game_manager');

const ROOT = path.resolve(__dirname, '..');
console.log('='.repeat(70));
console.log('🧩 GAME REGISTRY · PLUG-IN / PLUG-OUT VERIFICATION');
console.log('='.repeat(70));

// 1. Discovery
console.log('\n▶ Test 1: Every games/<folder>/manifest.js is discovered');
const folders = fs.readdirSync(path.join(ROOT, 'games')).filter(d => fs.existsSync(path.join(ROOT, 'games', d, 'manifest.js')));
const games = GameRegistry.list();
assert.strictEqual(games.length, folders.length, 'every manifest folder registers exactly one game');
for(const id of ['marble_lab','multi_race','mega_plinko','brick_breaker','suika_game','mob_multiplier_rush']) assert.ok(GameRegistry.has(id),id);
for(const retired of ['canvas_tetris','sumo_arena','knife_hit','marble_run','multi_race_premium']) {
  assert.equal(GameRegistry.has(retired),false);
  assert.throws(()=>GameRegistry.createGame({gameType:retired}),/Unsupported/);
}
console.log(`  ✔ ${games.length} games: ${games.map(g => g.id).join(', ')}`);

// 2. Manifests reference real files
console.log('\n▶ Test 2: Manifests point at files that exist');
for (const m of games) {
  assert.ok(fs.existsSync(path.join(m.absDir, m.adapter.file)), `${m.id}: adapter file missing`);
  for (const s of m.browserScripts) assert.ok(fs.existsSync(path.join(m.absDir, s)), `${m.id}: browser script missing: ${s}`);
  if (m.defaultConfig) assert.ok(fs.existsSync(path.join(ROOT, m.defaultConfig)), `${m.id}: default config missing`);
}
console.log('  ✔ adapter, browser scripts and default configs all exist');

// 3. Contract conformance — every game creatable and exposes the full lifecycle
console.log('\n▶ Test 3: Every adapter implements the universal GameAdapter contract');
for (const m of games) {
  const cfg = m.defaultConfig ? JSON.parse(fs.readFileSync(path.join(ROOT, m.defaultConfig), 'utf8')) : { gameType: m.id };
  const game = GameRegistry.createGame(Object.assign({}, cfg, { gameType: m.id }));
  assert.ok(game instanceof GameAdapter, `${m.id} must extend GameAdapter`);
  for (const method of GameAdapter.CONTRACT_METHODS) {
    assert.strictEqual(typeof game[method], 'function', `${m.id} missing contract method ${method}()`);
  }
  for (let i = 0; i < 30; i++) game.step(1 / 60);
  assert.ok(game.observe() && typeof game.observe() === 'object', `${m.id}.observe() must return a snapshot`);
  assert.ok(Array.isArray(game.getEvents()), `${m.id}.getEvents() must return an array`);
  assert.ok(Array.isArray(game.getAudioEvents()), `${m.id}.getAudioEvents() must return an array`);
  assert.strictEqual(typeof game.isFinished(), 'boolean', `${m.id}.isFinished() must return a boolean`);
  game.destroy();
  console.log(`  ✔ ${m.id.padEnd(22)} ${m.status}`);
}

// 4. Aliases (including legacy folder names) and the GameManager facade
console.log('\n▶ Test 4: Aliases and legacy names resolve to canonical ids');
const aliasCases = { 'mob-control': 'mob_multiplier_rush', 'mob-multiplier-rush': 'mob_multiplier_rush', plinko: 'mega_plinko', 'multiplying-ball-race': 'multi_race', suika: 'suika_game', '': 'multi_race' };
for (const [alias, id] of Object.entries(aliasCases)) {
  assert.strictEqual(GameRegistry.normalizeGameType(alias), id, `alias "${alias}"`);
}
assert.deepStrictEqual(GameManager.getSupportedGames(), games.map(g => g.id));
assert.throws(() => GameRegistry.createGame({ gameType: 'does_not_exist' }), /Unsupported/);
console.log('  ✔ aliases resolve; unknown games are rejected');

// Production policy access preserves module identity and refuses traversal.
assert.strictEqual(GameRegistry.getProductionModule('multi_race','concept'),
  require('../games/multiplying-ball-race/production/concept'));
assert.strictEqual(GameRegistry.getProductionModule('marble_lab','candidate-selector'),
  require('../games/marble-lab/production/candidate-selector'));
assert.throws(()=>GameRegistry.getProductionModule('multi_race','../manifest'),/invalid production module name/);
assert.throws(()=>GameRegistry.getProductionModule('unknown','concept'),/unknown production game/);
assert.throws(()=>GameRegistry.getProductionModule('multi_race','missing'),/missing or invalid/);
const before=GameRegistry.list().map(m=>m.id);
assert.throws(()=>GameRegistry.register({id:'collision_test',displayName:'Collision',adapter:{export:'X'},aliases:['multi_race']}),/already belongs/);
assert.deepStrictEqual(GameRegistry.list().map(m=>m.id),before);
assert.strictEqual(GameRegistry.has('collision_test'),false);
const fixture={id:'alias_test',displayName:'Alias',adapter:{export:'X'}};
GameRegistry.register({...fixture,aliases:['old_alias']});
GameRegistry.register({...fixture,aliases:['new_alias']});
assert.strictEqual(GameRegistry.has('old_alias'),false);
assert.strictEqual(GameRegistry.normalizeGameType('new_alias'),'alias_test');
GameRegistry.unregister('alias_test');
console.log('  ✔ registry updates are atomic; production policies resolve through the registry');

// 5. Studio page is in sync with the manifests on disk
console.log('\n▶ Test 5: index.html GAMES block matches the registry');
execFileSync(process.execPath, [path.join(ROOT, 'scripts/sync-studio-games.js'), '--check'], { stdio: 'pipe' });
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
for (const s of GameRegistry.browserScripts()) assert.ok(html.includes(`src="${s}"`), `index.html missing ${s}`);
console.log('  ✔ index.html loads every registered game script');

// 6. Plug-in / plug-out: a brand-new game folder works with zero core edits
console.log('\n▶ Test 6: Hot plug-in and plug-out of a new game folder');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'burstpoint-games-'));
const gameDir = path.join(tmp, 'toy-game');
fs.mkdirSync(gameDir);
const contractPath = JSON.stringify(path.join(ROOT, 'core/contracts/game-adapter.js'));
fs.writeFileSync(path.join(gameDir, 'game-adapter.js'), `
const { GameAdapter } = require(${contractPath});
class ToyGame extends GameAdapter {
  step(dt) { super.step(dt); if (this.simTime >= 0.5) this.finished = true; }
  render(ctx) { ctx.fillRect(0, 0, 1, 1); }
}
module.exports = { ToyGame };`);
fs.writeFileSync(path.join(gameDir, 'manifest.js'), `module.exports = { id: 'toy_game', displayName: 'Toy', aliases: ['toy'], adapter: { export: 'ToyGame' } };`);
GameRegistry.discover(tmp, { force: true });
const toy = GameRegistry.createGame({ gameType: 'toy' });
for (let i = 0; i < 40; i++) toy.step(1 / 60);
assert.strictEqual(toy.isFinished(), true);
assert.ok(GameRegistry.has('toy_game'));
GameRegistry.unregister('toy_game');
assert.ok(!GameRegistry.has('toy'), 'plug-out removes the game and its aliases');
assert.strictEqual(GameRegistry.list().length, games.length, 'original games untouched');
fs.rmSync(tmp, { recursive: true, force: true });
console.log('  ✔ new game registered, simulated and removed without touching core files');

console.log('\n' + '='.repeat(70));
console.log('🎉 ALL GAME REGISTRY TESTS PASSED (100%)');
console.log('='.repeat(70));
