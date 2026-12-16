// Burstpoint Game Registry — plug-in / plug-out game discovery.
//
// Every game lives in games/<folder>/ and ships a manifest.js describing itself.
// Core code (render manager, orchestrator, studio) only ever talks to this registry;
// it never names a specific game. Adding a game = adding a folder with a manifest.
// Removing a game = deleting its folder (then `npm run games:sync` for the studio page).
//
// Node:    manifests are discovered by scanning games/*/manifest.js.
// Browser: each manifest.js script calls BurstpointRegistry.register() when loaded
//          (index.html includes them via the generated GAMES block).

(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.BurstpointRegistry = api.GameRegistry;
  }
})(typeof self !== 'undefined' ? self : this, function (root) {
  const isNode = typeof module === 'object' && !!module.exports && typeof require === 'function';
  const DEFAULT_GAME = 'multi_race';
  const REQUIRED_FIELDS = ['id', 'displayName', 'adapter'];

  const manifests = new Map(); // id -> manifest
  const aliases = new Map();   // normalized alias -> id
  let discovered = false;

  function clean(type) {
    return String(type).trim().toLowerCase().replace(/[-\s]+/g, '_');
  }

  function validate(m) {
    for (const f of REQUIRED_FIELDS) {
      if (!m || m[f] == null) throw new Error(`GameRegistry: manifest is missing required field "${f}" (${m && (m.id || m.dir)})`);
    }
    if (!m.adapter.export) throw new Error(`GameRegistry: manifest "${m.id}" must declare adapter.export`);
  }

  class GameRegistry {
    // Registers a game manifest. Re-registering the same id replaces it (hot reload friendly).
    static register(manifest) {
      validate(manifest);
      const m = Object.assign({ aliases: [], category: 'uncategorized', status: 'EXPERIMENTAL', order: 100, browserScripts: ['game-adapter.js'] }, manifest);
      if (!m.adapter.file) m.adapter = Object.assign({ file: 'game-adapter.js' }, m.adapter);
      // Validate every alias before mutating either registry map. A failed
      // registration must not leave a half-installed game or stale aliases.
      const keys = [...new Set([m.id, m.dir, ...m.aliases].filter(Boolean).map(clean))];
      for (const key of keys) {
        const owner = aliases.get(key);
        if (owner && owner !== m.id) throw new Error(`GameRegistry: alias "${key}" of "${m.id}" already belongs to "${owner}"`);
      }
      for (const [key, owner] of aliases) if (owner === m.id) aliases.delete(key);
      manifests.set(m.id, m);
      for (const key of keys) aliases.set(key, m.id);
      return m;
    }

    static unregister(id) {
      const m = manifests.get(id);
      if (!m) return false;
      manifests.delete(id);
      for (const [k, v] of aliases) if (v === id) aliases.delete(k);
      return true;
    }

    // Node only: scans games/*/manifest.js. Safe to call repeatedly.
    static discover(gamesDir = null, { force = false } = {}) {
      if (!isNode || (discovered && !force)) return GameRegistry.list();
      const fs = require('fs');
      const path = require('path');
      const dir = gamesDir || path.resolve(__dirname, '../../games');
      for (const folder of fs.readdirSync(dir).sort()) {
        const manifestPath = path.join(dir, folder, 'manifest.js');
        if (!fs.existsSync(manifestPath)) continue;
        const manifest = require(manifestPath);
        GameRegistry.register(Object.assign({}, manifest, { dir: folder, absDir: path.join(dir, folder) }));
      }
      discovered = true;
      return GameRegistry.list();
    }

    static _ensure() {
      if (isNode && !discovered) GameRegistry.discover();
    }

    // Ordered manifests (by `order`, then id).
    static list() {
      GameRegistry._ensure();
      return [...manifests.values()].sort((a, b) => (a.order - b.order) || a.id.localeCompare(b.id));
    }

    // Legacy shape used by orchestrator CLI / tests.
    static getSupportedGames() {
      return GameRegistry.list().map(m => ({ id: m.id, name: m.displayName, alias: m.dir || m.aliases[0] || m.id, status: m.status, category: m.category }));
    }

    static has(type) {
      GameRegistry._ensure();
      return aliases.has(clean(type || DEFAULT_GAME));
    }

    static normalizeGameType(type) {
      if (!type) return DEFAULT_GAME;
      GameRegistry._ensure();
      const key = clean(type);
      return aliases.get(key) || key;
    }

    static get(type) {
      return manifests.get(GameRegistry.normalizeGameType(type)) || null;
    }

    static getAdapterClass(type) {
      const m = GameRegistry.get(type);
      if (!m) return null;
      const name = m.adapter.export;
      let mod;
      if (isNode && m.absDir) {
        mod = require(require('path').join(m.absDir, m.adapter.file));
      } else {
        mod = root;
      }
      const found = mod && mod[name];
      if (!found) return null;
      // Some UMD bundles expose a module object ({ X, ... }) under the global name.
      return (typeof found === 'function') ? found : (found[name] || null);
    }

    // Node-only production policy access for existing game-specific callers.
    // The registry, not shared consumers, owns filesystem resolution.
    // This is intentionally limited to a single named module in production/.
    static getProductionModule(type, name) {
      if (!isNode) throw new Error('GameRegistry: production modules require Node.js');
      if (typeof name !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(name))
        throw new Error('GameRegistry: invalid production module name');
      const m = GameRegistry.get(type);
      if (!m?.absDir) throw new Error('GameRegistry: unknown production game '+type);
      const path = require('path'), fs = require('fs');
      const rootDir = fs.realpathSync(m.absDir);
      const file = path.join(rootDir, 'production', name+'.js');
      if (!fs.existsSync(file) || fs.realpathSync(file) !== file || !fs.statSync(file).isFile())
        throw new Error('GameRegistry: missing or invalid production module '+m.id+'/'+name);
      return require(file);
    }

    static createGame(config = {}) {
      const rawType = config.gameType || config.type || DEFAULT_GAME;
      const id = GameRegistry.normalizeGameType(rawType);
      const Adapter = GameRegistry.getAdapterClass(id);
      if (!Adapter) {
        throw new Error(`GameRegistry: Unsupported or unadapted game type "${rawType}". Registered: ${GameRegistry.list().map(m => m.id).join(', ')}`);
      }
      return new Adapter(config, config.seed ?? 1337);
    }

    // Browser script paths (relative to repo root) for every registered game, in load order.
    static browserScripts() {
      const out = [];
      for (const m of GameRegistry.list()) {
        for (const s of m.browserScripts) out.push(`games/${m.dir}/${s}`);
        out.push(`games/${m.dir}/manifest.js`);
      }
      return out;
    }

    // Studio tabs contributed by games: [{ key, label, gameId, preset | presetFactory }]
    static studioTabs() {
      const tabs = [];
      for (const m of GameRegistry.list()) {
        for (const t of (m.studio && m.studio.tabs) || []) tabs.push(Object.assign({ gameId: m.id }, t));
      }
      return tabs;
    }
  }

  return { GameRegistry };
});
