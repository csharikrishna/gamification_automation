// Game manifest — read by core/engine/registry.js. See docs/architecture/GAME_PLUGINS.md.
(function (root) {
  const manifest = {
    "id": "suika_game",
    "displayName": "Suika Fruit Merge",
    "aliases": [
      "suika-game",
      "suika-fruit-merge",
      "suika",
      "fruits_maker",
      "fruit_merge",
      "watermelon"
    ],
    "category": "puzzle",
    "status": "ADAPTED",
    "order": 90,
    "adapter": {
      "file": "game-adapter.js",
      "export": "SuikaBurstGame"
    },
    "browserScripts": [
      "rendering/game-art.js",
      "game-adapter.js"
    ],
    "defaultConfig": "configs/suika_melon_sprint.json"
  };

  if (typeof module === 'object' && module.exports) module.exports = manifest;
  else if (root.BurstpointRegistry) root.BurstpointRegistry.register(manifest);
})(typeof self !== 'undefined' ? self : this);
