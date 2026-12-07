// Game manifest — read by core/engine/registry.js. See docs/architecture/GAME_PLUGINS.md.
(function (root) {
  const manifest = {
    "id": "marble_run",
    "displayName": "Rube Goldberg Marble Run",
    "aliases": [
      "marble-run",
      "marble",
      "marblerun"
    ],
    "category": "race",
    "status": "PROTOTYPE",
    "order": 70,
    "adapter": {
      "file": "game-adapter.js",
      "export": "MarbleRunGame"
    },
    "browserScripts": [
      "game-adapter.js"
    ],
    "defaultConfig": "configs/marble_run_sample.json",
    "studio": {
      "tabs": [
        {
          "key": "marble_run",
          "label": "🌀 Rube Goldberg Run",
          "order": 70,
          "preset": {
            "gameType": "marble_run",
            "title": "🌀 EPIC RUBE GOLDBERG MARBLE MACHINE 🌀",
            "subtitle": "Can your marble survive the seesaws and rotary wheels?",
            "durationSeconds": 16,
            "fps": 60,
            "marbleCount": 6,
            "metadata": {
              "youtubeTitle": "Rube Goldberg Marble Run Machine! 😱 Who Wins? #shorts #marblerun",
              "description": "6 marbles enter the multi-tier Rube Goldberg track! Watch them navigate the seesaws and paddle wheel! #marblerun #physics #shorts",
              "tags": [
                "marble run",
                "rube goldberg",
                "physics simulation",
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
