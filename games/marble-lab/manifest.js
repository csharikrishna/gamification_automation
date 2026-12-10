// Game manifest for The Marble Lab — read by core/engine/registry.js
(function (root) {
  const manifest = {
    id: 'marble_lab',
    displayName: 'The Marble Lab',
    aliases: ['marble-lab', 'marble_lab', 'marblelab'],
    category: 'physics_experiment',
    status: 'BETA',
    version: '1.0.0',
    order: 20,
    adapter: { file: 'game-adapter.js', export: 'MarbleLabAdapter' },
    browserScripts: [
      'engine/reactive-tiles.js',
      'engine/mechanics.js',
      'engine/collision-solver.js',
      'engine/simulation.js',
      'rendering/materials.js',
      'rendering/machine-renderer.js',
      'rendering/arena-art.js',
      'rendering/obstacle-art.js',
      'rendering/renderer.js',
      'game-adapter.js'
    ],
    defaultConfig: 'configs/marble_lab_mult_vs_speed.json',
    modes: [
      'multiplication_vs_speed',
      'giant_vs_swarm',
      'split_vs_shield',
      'gravity_vs_chaos',
      'last_marble_standing',
      'comeback_machine',
      'impossible_gate',
      'one_life_challenge'
    ]
  };

  if (typeof module === 'object' && module.exports) module.exports = manifest;
  else if (root.BurstpointRegistry) root.BurstpointRegistry.register(manifest);
})(typeof self !== 'undefined' ? self : this);
