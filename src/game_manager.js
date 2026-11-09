// Unified Game Environment Manager
// Supports both Node.js (via GameRegistry) and Browser/Studio (via global constructors)

(function() {
  let _GameRegistry = null;
  if (typeof require !== 'undefined') {
    try {
      _GameRegistry = require('../orchestrator/registry').GameRegistry;
    } catch (e) {}
  }

  let _MultiRaceAdapter = typeof MultiRaceAdapter !== 'undefined' ? MultiRaceAdapter : null;
  let _SimulationEngine = typeof SimulationEngine !== 'undefined' ? SimulationEngine : null;
  let _CanvasRenderer = typeof CanvasRenderer !== 'undefined' ? CanvasRenderer : null;
  let _MegaPlinkoGame = typeof MegaPlinkoGame !== 'undefined' ? MegaPlinkoGame : null;
  let _SumoArenaGame = typeof SumoArenaGame !== 'undefined' ? SumoArenaGame : null;
  let _BrickBreakerGame = typeof BrickBreakerGame !== 'undefined' ? BrickBreakerGame : null;
  let _MarbleRunGame = typeof MarbleRunGame !== 'undefined' ? MarbleRunGame : null;
  let _TetrisGame = typeof TetrisBurstGame !== 'undefined' ? (TetrisBurstGame.TetrisBurstGame || TetrisBurstGame) : null;
  let _SuikaGame = typeof SuikaBurstGame !== 'undefined' ? (SuikaBurstGame.SuikaBurstGame || SuikaBurstGame) : null;
  let _KnifeHitGame = typeof KnifeHitBurstGame !== 'undefined' ? (KnifeHitBurstGame.KnifeHitBurstGame || KnifeHitBurstGame) : null;
  let _MobRushGame = typeof MobMultiplierRushGame !== 'undefined' ? (MobMultiplierRushGame.MobMultiplierRushGame || MobMultiplierRushGame) : null;

  if (typeof require !== 'undefined') {
    try {
      if (!_MultiRaceAdapter) _MultiRaceAdapter = require('../games/multiplying-ball-race/game-adapter').MultiRaceAdapter;
      if (!_SimulationEngine) _SimulationEngine = require('./engine').SimulationEngine;
      if (!_CanvasRenderer) _CanvasRenderer = require('./renderer').CanvasRenderer;
      if (!_MegaPlinkoGame) _MegaPlinkoGame = require('./games/mega_plinko').MegaPlinkoGame;
      if (!_SumoArenaGame) _SumoArenaGame = require('./games/sumo_arena').SumoArenaGame;
      if (!_BrickBreakerGame) _BrickBreakerGame = require('./games/brick_breaker').BrickBreakerGame;
      if (!_MarbleRunGame) _MarbleRunGame = require('./games/marble_run').MarbleRunGame;
      if (!_TetrisGame) _TetrisGame = require('../games/canvas-arcade/game-adapter').TetrisBurstGame;
      if (!_SuikaGame) _SuikaGame = require('../games/suika-game/game-adapter').SuikaBurstGame;
      if (!_KnifeHitGame) _KnifeHitGame = require('../games/knife-hit/game-adapter').KnifeHitBurstGame;
      if (!_MobRushGame) _MobRushGame = require('../games/mob-control/game-adapter').MobMultiplierRushGame;
    } catch (e) {}
  }

  class GameManager {
    static getSupportedGames() {
      return ['multi_race', 'mega_plinko', 'sumo_arena', 'brick_breaker', 'marble_run', 'canvas_tetris', 'suika_game', 'knife_hit', 'mob_multiplier_rush'];
    }

    static createGame(config) {
      if (_GameRegistry) {
        return _GameRegistry.createGame(config);
      }

      const rawType = config.gameType || config.type || 'multi_race';
      let gameType = rawType;
      if (rawType === 'tetris' || rawType === 'tetris_burst' || rawType === 'canvas_tetris') gameType = 'canvas_tetris';
      if (rawType === 'suika' || rawType === 'suika_game' || rawType === 'fruits_maker' || rawType === 'fruit_merge') gameType = 'suika_game';
      if (rawType === 'knife' || rawType === 'knife_hit' || rawType === 'knifehit') gameType = 'knife_hit';
      const seed = config.seed ?? 1337;

      if (gameType === 'mega_plinko' && _MegaPlinkoGame) {
        return new _MegaPlinkoGame(config, seed);
      } else if (gameType === 'sumo_arena' && _SumoArenaGame) {
        return new _SumoArenaGame(config, seed);
      } else if (gameType === 'brick_breaker' && _BrickBreakerGame) {
        return new _BrickBreakerGame(config, seed);
      } else if (gameType === 'marble_run' && _MarbleRunGame) {
        return new _MarbleRunGame(config, seed);
      } else if (gameType === 'canvas_tetris' && _TetrisGame) {
        return new _TetrisGame(config, seed);
      } else if (gameType === 'suika_game' && _SuikaGame) {
        return new _SuikaGame(config, seed);
      } else if (gameType === 'knife_hit' && _KnifeHitGame) {
        return new _KnifeHitGame(config, seed);
      } else if (gameType === 'mob_multiplier_rush' && _MobRushGame) {
        return new _MobRushGame(config, seed);
      } else if (gameType === 'multi_race') {
        if (_MultiRaceAdapter) return new _MultiRaceAdapter(config, seed);
        if (_SimulationEngine) {
          const engine = new _SimulationEngine(config);
          return {
            gameType: 'multi_race',
            type: 'multi_race',
            engine,
            config,
            seed,
            events: engine.events,
            get simTime() { return engine.simTime; },
            get frameIndex() { return engine.frameIndex; },
            get isFinished() { return engine.isFinished; },
            get winner() { return engine.winner; },
            step(dt) { engine.update(dt); },
            update(dt) { engine.update(dt); },
            observe() {
              return {
                simTime: engine.simTime,
                frameIndex: engine.frameIndex,
                leftScore: engine.lanes.left.exactScore,
                rightScore: engine.lanes.right.exactScore,
                leftTier: engine.lanes.left.currentTier,
                rightTier: engine.lanes.right.currentTier,
                isFinished: engine.isFinished,
                winner: engine.winner
              };
            },
            getEvents() { return engine.events; },
            getResult() {
              return {
                gameType: 'multi_race',
                winner: engine.winner?.name || (engine.winner?.side === 'left' ? 'LEFT' : 'RIGHT'),
                winnerSide: engine.winner?.side,
                winnerColor: engine.winner?.color,
                isDraw: !!engine.winner?.isDraw,
                winningScore: engine.winner?.winningScore,
                losingScore: engine.winner?.losingScore,
                finishTime: engine.winner?.finishTime,
                isFinished: engine.isFinished
              };
            },
            getReplay() {
              return {
                gameType: 'multi_race',
                seed: engine.seed,
                config,
                events: engine.events,
                result: this.getResult()
              };
            },
            render(ctx, options = {}) {
              if (!this.renderer || this.renderer.ctx !== ctx) {
                this.renderer = new _CanvasRenderer(ctx.canvas);
              }
              const theme = options.theme || this.theme || config.theme;
              if (theme && typeof this.renderer.setTheme === 'function') {
                this.renderer.setTheme(theme);
              }
              this.renderer.render(engine);
            },
            setTheme(theme) {
              this.theme = theme;
              if (config) config.theme = theme;
              if (engine && engine.config) engine.config.theme = theme;
              if (this.renderer && typeof this.renderer.setTheme === 'function') {
                this.renderer.setTheme(theme);
              }
            }
          };
        }
      }

      throw new Error(`Game engine for gameType "${gameType}" not found or unsupported.`);
    }
  }

  if (typeof window !== 'undefined') {
    window.GameManager = GameManager;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { GameManager };
  }
})();
