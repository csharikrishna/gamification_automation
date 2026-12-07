// Game manifest — read by core/engine/registry.js. See docs/architecture/GAME_PLUGINS.md.
(function (root) {
  const manifest = {
    id: 'mob_multiplier_rush',
    displayName: 'Mob Multiplier Rush',
    aliases: ['mob-multiplier-rush', 'mob_rush', 'mob-control', 'mob_control', 'mob'],
    category: 'crowd-multiplier',
    status: 'ACTIVE',
    order: 20,
    adapter: { file: 'game-adapter.js', export: 'MobMultiplierRushGame' },
    // Load order matters: core class first, then the prototype mix-ins it is assembled from.
    // (In Node, game-adapter.js requires and applies the mix-ins itself.)
    browserScripts: [
      'game-adapter.js',
      'effects.js',
      'audio-profile.js',
      'vs-mode.js',
      'classic-mode.js',
      'renderers/shared-renderer.js',
      'renderers/vs-renderer.js',
      'renderers/classic-renderer.js'
    ],
    defaultConfig: 'configs/mob_rush_vs_showdown.json',
    studio: {
      tabs: [
        {
          key: 'mob_multiplier_rush',
          label: 'Mob Multiplier Rush',
          order: 20,
          // Same scenario as configs/mob_rush_vs_showdown.json (kept inline so the studio loads synchronously)
          preset: {
            "scenarioVersion": "2.0.0",
            "id": "mob_rush_vs_showdown",
            "gameType": "mob_multiplier_rush",
            "mode": "vs_race",
            "theme": "dark_arcade",
            "durationSeconds": 13,
            "fps": 60,
            "seed": 11,
            "title": "Can 1 ball beat 400?",
            "gameSpecific": {
              "mode": "vs_race",
              "leftStart": 1,
              "rightStart": 400,
              "dropTime": 1,
              "gates": {
                "left": [
                  {
                    "op": "×",
                    "val": 3,
                    "width": 0.6
                  },
                  {
                    "op": "×",
                    "val": 3,
                    "width": 0.55
                  },
                  {
                    "op": "×",
                    "val": 4,
                    "width": 0.55
                  },
                  {
                    "op": "×",
                    "val": 4,
                    "width": 0.6
                  },
                  {
                    "op": "×",
                    "val": 5,
                    "width": 0.6
                  },
                  {
                    "op": "×",
                    "val": 5,
                    "width": 0.65
                  }
                ],
                "right": [
                  {
                    "op": "+",
                    "val": 200,
                    "width": 0.7
                  },
                  {
                    "op": "+",
                    "val": 200,
                    "width": 0.7
                  },
                  {
                    "op": "+",
                    "val": 200,
                    "width": 0.7
                  },
                  {
                    "op": "+",
                    "val": 200,
                    "width": 0.7
                  },
                  {
                    "op": "+",
                    "val": 200,
                    "width": 0.7
                  },
                  {
                    "op": "+",
                    "val": 200,
                    "width": 0.7
                  }
                ]
              }
            },
            "metadata": {
              "youtubeTitle": "Can 1 ball beat 400? #shorts",
              "description": "One ball against four hundred. Every ball is simulated: gates multiply only the balls that pass through them. #physics #satisfying #shorts",
              "tags": [
                "physics simulation",
                "satisfying",
                "marble race",
                "exponential",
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
