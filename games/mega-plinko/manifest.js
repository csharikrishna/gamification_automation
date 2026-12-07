// Game manifest — read by core/engine/registry.js. See docs/architecture/GAME_PLUGINS.md.
(function (root) {
  const manifest = {
    "id": "mega_plinko",
    "displayName": "Mega Plinko",
    "aliases": [
      "mega-plinko",
      "plinko"
    ],
    "category": "drop",
    "status": "PROTOTYPE",
    "order": 40,
    "adapter": {
      "file": "game-adapter.js",
      "export": "MegaPlinkoGame"
    },
    "browserScripts": [
      "game-adapter.js"
    ],
    "defaultConfig": "configs/plinko_sample.json",
    "studio": {
      "tabs": [
        {
          "key": "mega_plinko",
          "label": "🎰 1,000× Plinko",
          "order": 40,
          "preset": {
            "gameType": "mega_plinko",
            "title": "🎰 1,000× IMPOSSIBLE PLINKO JACKPOT 🎰",
            "subtitle": "Dropping 220 balls · Can anyone hit the golden 1,000× slot?",
            "durationSeconds": 16,
            "fps": 60,
            "ballCount": 220,
            "rows": 14,
            "metadata": {
              "youtubeTitle": "1,000× Plinko Jackpot Drop! 😱 Can Anyone Hit It? #shorts #plinko",
              "description": "Dropping 220 balls down the mega peg pyramid! Will we hit the 1,000× jackpot? #physics #satisfying #oddlysatisfying #shorts",
              "tags": [
                "plinko",
                "physics simulation",
                "marble run",
                "jackpot",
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
