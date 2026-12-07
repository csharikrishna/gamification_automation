// Multiplying Ball Race PREMIUM — game adapter.
// v1's adapter (race rules, result, replay) with the physical simulation and the 3D renderer.

(function (root) {
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  const Base = isNode ? require('../multiplying-ball-race/game-adapter').MultiRaceAdapter : root.MultiRaceAdapter;
  const Sim = isNode ? require('./engine/premium-physics').PremiumSimulation : root.PremiumSimulation;
  if (!Base || !Sim) throw new Error('PremiumRaceAdapter needs the v1 adapter and PremiumSimulation');

  class PremiumRaceAdapter extends Base {
    constructor(config = {}, seed = null) {
      super(config, seed);
      this.gameType = this.type = 'multi_race_premium';
    }

    initialize(config, seed) {
      super.initialize(config, seed);              // builds a v1 engine; replace it with the physical one
      this.engine = new Sim({ ...config, seed: this.seed });
      this.events = this.engine.events;
      this.renderer = null;
    }

    getResult() {
      const r = super.getResult();
      return r ? Object.assign(r, { gameType: 'multi_race_premium' }) : r;
    }

    render(ctx, options = {}) {
      if (!this.renderer || this.renderer.canvas !== ctx.canvas) {
        if (typeof root.PremiumRenderer !== 'function') throw new Error('PremiumRenderer not loaded (three.js missing?)');
        const r = (this.config && this.config.render) || {};
        this.renderer = new root.PremiumRenderer(ctx.canvas, { motionBlurSamples: r.motionBlurSamples, shutter: r.shutter });
      }
      this.renderer.setTheme(options.theme || this.theme || (this.config && this.config.theme) || 'dark_arcade');
      this.renderer.render(this.engine);
    }
  }

  root.PremiumRaceAdapter = PremiumRaceAdapter;
  if (isNode) module.exports = { PremiumRaceAdapter };
})(typeof self !== 'undefined' ? self : this);
