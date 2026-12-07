// Game manifest — read by core/engine/registry.js. See docs/architecture/GAME_PLUGINS.md.
(function (root) {
  const manifest = {
    "id": "brick_breaker",
    "displayName": "Neon Brick Breaker",
    "aliases": [
      "neon-brick-breaker",
      "neon_brick_breaker",
      "bricks"
    ],
    "category": "demolition",
    "status": "PROTOTYPE",
    "order": 60,
    "adapter": {
      "file": "game-adapter.js",
      "export": "BrickBreakerGame"
    },
    "browserScripts": [
      "game-adapter.js"
    ],
    "defaultConfig": "configs/brick_sample.json",
    "studio": {
      "tabs": [
        {
          "key": "brick_breaker",
          "label": "💥 Brick Demolition",
          "order": 60,
          "preset": {
            "gameType": "brick_breaker",
            "title": "💥 300 BALLS VS 1,200 HP NEON BRICKS 💥",
            "subtitle": "High-speed demolition swarm · Can they clear 100% of the board?",
            "durationSeconds": 16,
            "fps": 60,
            "ballCount": 260,
            "metadata": {
              "youtubeTitle": "300 Physics Balls vs 1,200 HP Bricks! 🤯 #shorts #satisfying #asmr",
              "description": "Hundreds of glowing physics balls vs tough neon bricks! Will the board reach 100% clearance? #asmr #satisfying #shorts",
              "tags": [
                "brick breaker",
                "oddly satisfying",
                "physics swarm",
                "asmr",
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
