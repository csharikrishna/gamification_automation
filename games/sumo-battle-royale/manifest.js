// Game manifest — read by core/engine/registry.js. See docs/architecture/GAME_PLUGINS.md.
(function (root) {
  const manifest = {
    "id": "sumo_arena",
    "displayName": "Sumo Battle Royale",
    "aliases": [
      "sumo-battle-royale",
      "sumo_battle_royale",
      "sumo"
    ],
    "category": "arena",
    "status": "PROTOTYPE",
    "order": 50,
    "adapter": {
      "file": "game-adapter.js",
      "export": "SumoArenaGame"
    },
    "browserScripts": [
      "game-adapter.js"
    ],
    "defaultConfig": "configs/sumo_sample.json",
    "studio": {
      "tabs": [
        {
          "key": "sumo_arena",
          "label": "👑 Sumo Arena",
          "order": 50,
          "preset": {
            "gameType": "sumo_arena",
            "title": "👑 32 MARBLE BATTLE ROYALE · 1 WINNER 👑",
            "subtitle": "Shrinking neon death ring · Last marble standing takes the crown!",
            "durationSeconds": 16,
            "fps": 60,
            "competitorCount": 32,
            "metadata": {
              "youtubeTitle": "32 Marble Battle Royale! 🤯 Who Takes The Crown? #shorts #gaming",
              "description": "32 competitors enter the shrinking arena, only ONE survives! Tell me who you picked before second 3! #battle #marblerace #shorts",
              "tags": [
                "marble race",
                "battle royale",
                "sumo arena",
                "gaming",
                "shorts"
              ]
            }
          }
        }
      ]
    }
  };

  if (typeof module === 'object' && module.exports) module.exports = manifest;
  else if (root.BurstpointRegistry) root.BurstpointRegistry.register(manifest);
})(typeof self !== 'undefined' ? self : this);
