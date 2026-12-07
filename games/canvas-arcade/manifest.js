// Game manifest — read by core/engine/registry.js. See docs/architecture/GAME_PLUGINS.md.
(function (root) {
  const manifest = {
    "id": "canvas_tetris",
    "displayName": "Canvas Arcade Tetris",
    "aliases": [
      "canvas-arcade",
      "canvas-arcade-tetris",
      "tetris",
      "tetris_burst",
      "tetris_arcade"
    ],
    "category": "puzzle",
    "status": "SHELVED",
    "order": 80,
    "adapter": {
      "file": "game-adapter.js",
      "export": "TetrisBurstGame"
    },
    "browserScripts": [
      "upstream/rng.js",
      "upstream/input.js",
      "upstream/draw.js",
      "upstream/pilot.js",
      "upstream/tetris/logic.js",
      "upstream/tetris/autopilot.js",
      "upstream/tetris/render.js",
      "game-adapter.js"
    ],
    "defaultConfig": "configs/tetris_sprint_10lines.json"
  };

  if (typeof module === 'object' && module.exports) module.exports = manifest;
  else if (root.BurstpointRegistry) root.BurstpointRegistry.register(manifest);
})(typeof self !== 'undefined' ? self : this);
