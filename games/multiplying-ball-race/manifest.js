// Game manifest — read by core/engine/registry.js. See docs/architecture/GAME_PLUGINS.md.
(function (root) {
  const manifest = {
    id: 'multi_race',
    displayName: 'Multiplying Ball Race',
    aliases: ['multiplying-ball-race', 'multiplying_ball_race'],
    category: 'race',
    status: 'FLAGSHIP_CERTIFIED',
    // Locked release: every file in this folder is fingerprinted in LOCK.json (npm run lock:verify).
    // Changing the game means bumping this version and re-locking (see README.md → Lock).
    version: '1.0.0',
    locked: true,
    order: 10,
    adapter: { file: 'game-adapter.js', export: 'MultiRaceAdapter' },
    // Unattended video production (scripts/production-worker.js): plan() + verify()
    production: { file: 'production/producer.js', export: 'MarbleRaceProducer' },
    browserScripts: [
      'engine/simulation.js',
      'rendering/themes.js',
      'rendering/director.js',
      'rendering/layers/background.js',
      'rendering/layers/header.js',
      'rendering/layers/tracks.js',
      'rendering/layers/obstacles.js',
      'rendering/layers/balls.js',
      'rendering/layers/particles.js',
      'rendering/layers/celebration.js',
      'rendering/layers/story.js',
      'rendering/renderer.js',
      'game-adapter.js'
    ],
    defaultConfig: 'configs/underdog_slow_composed.json',
    studio: {
      tabs: [
        {
          key: 'multi_race',
          label: '⚡ Multiplier Race',
          preset: {
            gameType: 'multi_race',
            title: '⚡ UNDERDOG: 1 BALL VS 12 BALLS ⚡',
            subtitle: 'Can exponential growth beat a starting headstart?',
            durationSeconds: 15,
            fps: 60,
            lanes: {
              left: {
                name: 'MULTIPLY',
                ruleLabel: '×3 BALLS',
                subtitle: 'starts with 1 ball',
                color: '#cb72ff',
                glowColor: 'rgba(203,114,255,0.45)',
                accentColor: '#f094ff',
                startBalls: 1,
                stages: Array(6).fill(0).map(() => ({ type: 'multiply', value: 3, label: '×3', pegRows: 2, pegsPerRow: 5 }))
              },
              right: {
                name: 'ADD',
                ruleLabel: '+2 BALLS',
                subtitle: 'starts with 12 balls',
                color: '#79ef43',
                glowColor: 'rgba(121,239,67,0.45)',
                accentColor: '#b2ff8a',
                startBalls: 12,
                stages: Array(6).fill(0).map(() => ({ type: 'add', value: 2, label: '+2', pegRows: 2, pegsPerRow: 5 }))
              }
            },
            metadata: {
              youtubeTitle: 'Can 1 Ball Beat 12 Balls?! 😱 Multiplying Physics Simulation #shorts',
              description: 'Watch what happens when 1 ball multiplying by ×3 races against 12 balls adding +2! Who crosses first? #physics #satisfying #shorts',
              tags: ['physics simulation', 'marble run', 'oddly satisfying', 'youtube shorts', 'ball race']
            }
          }
        },
        {
          key: 'math_showdown',
          label: '📐 Math Showdown (n! vs nⁿ)',
          order: 30,
          // Built lazily: MathEvaluator is a core utility loaded by the studio page.
          presetFactory: () => root.MathEvaluator.generateEquationConfig('n!_vs_n^n')
        }
      ]
    }
  };

  if (typeof module === 'object' && module.exports) module.exports = manifest;
  else if (root.BurstpointRegistry) root.BurstpointRegistry.register(manifest);
})(typeof self !== 'undefined' ? self : this);
