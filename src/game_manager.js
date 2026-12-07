// Unified Game Environment Manager
// Thin facade over the plug-in GameRegistry (core/engine/registry.js), shared by
// Node.js (orchestrator, tests) and the browser (studio page, headless renderer).
// It contains no per-game knowledge: games describe themselves in games/<id>/manifest.js.

(function () {
  const Registry = (typeof require !== 'undefined' && typeof module !== 'undefined' && module.exports)
    ? require('../core/engine/registry').GameRegistry
    : (typeof window !== 'undefined' ? window.BurstpointRegistry : null);

  class GameManager {
    static getSupportedGames() {
      return Registry.list().map(m => m.id);
    }

    static createGame(config = {}) {
      if (!Registry) throw new Error('GameManager: BurstpointRegistry is not loaded (include core/engine/registry.js first).');
      return Registry.createGame(config);
    }
  }

  if (typeof window !== 'undefined') {
    window.GameManager = GameManager;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { GameManager };
  }
})();
