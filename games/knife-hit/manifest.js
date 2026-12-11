// Game manifest — read by core/engine/registry.js. See docs/architecture/GAME_PLUGINS.md.
(function (root) {
  const manifest = {
    "id": "knife_hit",
    "displayName": "Knife Hit Trick Shot",
    "aliases": [
      "knife-hit",
      "knife",
      "knifehit",
      "knife_hit_replica"
    ],
    "category": "precision",
    "status": "ADAPTED",
    "order": 100,
    "adapter": {
      "file": "game-adapter.js",
      "export": "KnifeHitBurstGame"
    },
    "browserScripts": [
      "rendering/game-art.js",
      "game-adapter.js"
    ],
    "defaultConfig": "configs/knife_target_sprint.json"
  };

  if (typeof module === 'object' && module.exports) module.exports = manifest;
  else if (root.BurstpointRegistry) root.BurstpointRegistry.register(manifest);
})(typeof self !== 'undefined' ? self : this);
