// Core Game Adapter Contract
// Every game in games/<folder>/ extends this class and is registered through its manifest.js
// (see core/engine/registry.js). Core code only calls the methods below:
//
//   init(config, seed) · reset() · step(dt) · observe() · getState() · getEvents() · getAudioEvents()
//   getResult() · getReplay() · isFinished() · render(ctx, { theme }) · destroy()
//
// Subclasses must implement step() and render(); every other method has a working default.

class GameAdapter {
  constructor(config = {}, seed = null) {
    this.config = config || {};
    this.seed = seed ?? config.seed ?? 1337;
    this.simTime = 0;
    this.frameIndex = 0;
    this.events = [];
    this.replayLog = [];
    this.finished = false;
    this.result = null;

    if (config && Object.keys(config).length > 0) {
      this.initialize(config, this.seed);
    }
  }

  // Initializes the simulation scenario and deterministic seed
  initialize(config, seed) {
    this.config = config;
    this.seed = seed ?? config.seed ?? 1337;
    this.simTime = 0;
    this.frameIndex = 0;
    this.events = [];
    this.replayLog = [];
    this.finished = false;
    this.result = null;
  }

  // Contract alias for initialize(); re-seeds when a seed is given.
  init(config = this.config, seed = this.seed) {
    return this.initialize(config, seed);
  }

  // Restarts the same scenario with the same seed (bit-exact replay of the match).
  reset() {
    return this.initialize(this.config, this.seed);
  }

  // Advances physical simulation by deltaTime (in seconds)
  step(deltaTime = 1 / 60) {
    this.simTime += deltaTime;
    this.frameIndex++;
  }

  // Alias for step(deltaTime) for backwards compatibility
  update(deltaTime = 1 / 60) {
    return this.step(deltaTime);
  }

  // Returns current observable snapshot state of the simulation
  observe() {
    return {
      simTime: this.simTime,
      frameIndex: this.frameIndex,
      isFinished: this.isFinished(),
      result: this.getResult()
    };
  }

  // Contract alias for observe()
  getState() {
    return this.observe();
  }

  // Returns array of events logged during the simulation
  getEvents() {
    return this.events;
  }

  // Audio-relevant subset of events (consumed by core/audio for live + offline mixing)
  getAudioEvents() {
    const AUDIO_TYPES = GameAdapter.AUDIO_EVENT_TYPES;
    return (this.getEvents() || []).filter(e => e && AUDIO_TYPES.has(e.type));
  }

  // Releases per-match buffers. Safe to call more than once.
  destroy() {
    this.events = [];
    this.replayLog = [];
  }

  // Returns boolean indicating whether the simulation has concluded
  isFinished() {
    return this.finished;
  }

  // Returns structured match result (winner, score, highlights, stats)
  getResult() {
    return this.result;
  }

  // Returns replay data sufficient to reproduce the exact match deterministically
  getReplay() {
    return {
      gameType: this.gameType,
      seed: this.seed,
      config: this.config,
      totalFrames: this.frameIndex,
      durationSeconds: this.simTime,
      result: this.getResult(),
      events: this.events
    };
  }

  // Draws the current simulation frame to an HTML5 Canvas 2D context (1080x1920)
  render(ctx) {
    throw new Error(`Method "render(ctx)" must be implemented by GameAdapter subclass "${this.constructor.name}".`);
  }
}

// Event types core/audio/audio-mixer.js knows how to synthesize.
GameAdapter.AUDIO_EVENT_TYPES = new Set(['bounce', 'gate', 'multiplication', 'tally', 'finish', 'tension', 'intro', 'lead']);

// Methods core code relies on; used by the registry contract test.
GameAdapter.CONTRACT_METHODS = ['init', 'reset', 'step', 'observe', 'getState', 'getEvents', 'getAudioEvents', 'getResult', 'getReplay', 'isFinished', 'render', 'destroy'];

if (typeof window !== 'undefined') {
  window.GameAdapter = GameAdapter;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { GameAdapter };
}
