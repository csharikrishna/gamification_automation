// Game manifest — read by core/engine/registry.js. See docs/architecture/GAME_PLUGINS.md.
//
// Premium edition of the Multiplying Ball Race. It builds on the locked v1 game
// (games/multiplying-ball-race, v1.0.0): race rules, HUD and planning are v1's; physics, 3D rendering
// and audio are new. v1 is locked, so this edition can rely on it without it changing underneath.
(function (root) {
  const manifest = {
    id: 'multi_race_premium',
    displayName: 'Multiplying Ball Race Premium',
    aliases: ['multiplying-ball-race-premium', 'premium_race', 'premium'],
    category: 'race',
    status: 'IN_DEVELOPMENT',
    version: '0.1.0',
    order: 11,                       // after v1, whose browser scripts it extends
    requires: ['multi_race'],
    adapter: { file: 'game-adapter.js', export: 'PremiumRaceAdapter' },
    production: { file: 'production/producer.js', export: 'PremiumRaceProducer' },
    audio: 'premium',                // core/production/render-manager.js: premium impact/music mix
    // Quality over speed: near-lossless frames from Chrome, finer x264 (worker reads this)
    render: { jpegQuality: 0.96, crf: 18, preset: 'slow' },
    browserScripts: [
      'vendor/three/three.min.js',
      'vendor/three/RoomEnvironment.js',
      'vendor/three/RoundedBoxGeometry.js',
      'engine/premium-physics.js',
      'rendering/premium-renderer.js',
      'game-adapter.js'
    ],
    defaultConfig: 'configs/underdog_slow_composed.json'
  };

  if (typeof module === 'object' && module.exports) module.exports = manifest;
  else if (root.BurstpointRegistry) root.BurstpointRegistry.register(manifest);
})(typeof self !== 'undefined' ? self : this);
