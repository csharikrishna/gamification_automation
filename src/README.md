# `src/`: studio facade and legacy clip factory

Two files remain here:

- `game_manager.js` is the `GameManager` facade over the plug-in registry (`core/engine/registry.js`). It is UMD: the studio page and headless renderer load it in the browser (it is on the studio server's allowlist), and tests use it in Node.
- `clip_factory.js` is the legacy `ClipFactory` behind `npm run batch:100`.

The re-export shims that used to live here (`engine.js`, `renderer.js`, `prng.js`, `game_adapter.js` and the rest) had no remaining callers and were removed. Import the canonical modules directly:

| Old path | Canonical module |
|---|---|
| `src/prng.js` | `core/simulation/prng.js` |
| `src/game_adapter.js` | `core/contracts/game-adapter.js` |
| `src/config_validator.js` | `core/contracts/scenario-schema.js` |
| `src/math_evaluator.js` | `core/utilities/math-evaluator.js` |
| `src/engine.js` | `games/multiplying-ball-race/engine/simulation.js` |
| `src/renderer.js` | `games/multiplying-ball-race/rendering/renderer.js` |
| `src/sound.js` | `core/audio/web-audio-synthesizer.js` |
| `src/audio_generator.js` | `core/audio/audio-mixer.js` |
| `src/ai_director.js` | `core/ai-director/ai-director.js` |
| `src/publishing_scheduler.js` | `core/publishing/scheduler.js` |
| `src/publishers/*` | `core/publishing/publisher-interface.js`, `core/publishing/youtube/youtube-publisher.js` |
| `src/production_orchestrator.js`, `src/production_proof_pipeline.js` | `orchestrator/pipeline.js` |
| `src/games/*` | `games/<game>/game-adapter.js` |

Their old bodies are in Git history.

**Do not add new business logic here.** Add new shared systems to [core/](../core/README.md) and new games to [games/](../games/README.md).
