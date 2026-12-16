# `core/` — Shared Engine & Production Infrastructure

Shared subsystems used across games, the CLI worker (`scripts/production-worker.js`), the orchestrator (`orchestrator/`), and the browser studio (`index.html`). Modules shared between Node.js and the browser use the repository UMD pattern (`window.<Symbol>` + `module.exports`).

## Subfolders

| Folder | Key Files | Responsibility |
|---|---|---|
| `ai-director/` | `ai-director.js`, `gemini-client.js`, `content-policy.js`, `idea-history.js`, `variation.js` | Gemini creative idea generation, content-policy filtering, rematch/novelty memory, deterministic winner & palette variation |
| `analytics/` | `analytics-engine.js`, `experiment-tracker.js`, `youtube-csv-importer.js` | Performance telemetry, A/B experiment tracking, YouTube Studio CSV import |
| `audio/` | `audio-director.js`, `audio-mixer.js`, `premium-mixer.js`, `sound-profiles.js`, `web-audio-synthesizer.js` | Mass/material-responsive WAV synthesis, speed-ramp time mapping (`EditorialTimeline`), EBU R128 mastering prep, density limiting |
| `content/` | `concept-generator.js`, `concept-schema.js`, `series-catalog.js` | Parametric `ConceptSpec` generation, A/B hook variants, series metadata for The Marble Lab |
| `contracts/` | `game-adapter.js`, `scenario-schema.js`, `candidate-schema.js`, `lifecycle-schema.js` | Canonical `GameAdapter` interface, `AUDIO_EVENT_TYPES`, `DURATION_PROFILES`, config & lifecycle validation |
| `engine/` | `registry.js` | Central plugin registry (`GameRegistry`) discovering `games/*/manifest.js` |
| `narrative/` | `narrative-director.js`, `beat-detector.js` | Derives 6-beat Short arcs, dead-zone detection, and verified-truth story plans strictly from `SimulationEvent[]` |
| `production/` | `render-manager.js`, `editorial-engine.js`, `timeline-exporter.js`, `media-validator.js`, `video-vault.js` | Headless Chrome + FFmpeg MP4 encoding, speed-ramped `EditorialTimeline`, EBU R128 + bitstream decoding verification, perceptual-hash vault |
| `publishing/` | `scheduler.js`, `queue-repository.js`, `post-kit.js`, `google-drive.js`, `batch-index.js`, `publisher-interface.js`, `youtube/youtube-publisher.js` | File-locked queue, Drive upload, post-kit generation, monthly batch indexing, dry-run/live YouTube publishing |
| `simulation/` | `prng.js`, `deterministic-runtime.js`, `replay.js` | Seeded `PRNG` (Mulberry32), cross-runtime math helpers, bit-exact replay verification |
| `utilities/` | `env.js`, `math-evaluator.js` | `.env` loader (zero external deps) and safe AST math expression evaluator |
| `visual/` | `camera-director.js`, `fx-engine.js`, `hud-renderer.js` | Critically-damped camera pan/zoom/shake (`fxRng`), frame-rate-independent particle FX, screen-space HUD renderer |

## Design Rules
- **Core has no direct game, CLI or compatibility-layer imports.** Registry-mediated production policy access preserves the legacy game-specific behaviors.
- **Simulation determinism:** Never use `Math.random()` or wall-clock time inside simulation paths; use `core/simulation/prng.js`.
