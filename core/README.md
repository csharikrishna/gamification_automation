# `core/` — Shared Engine & Production Infrastructure

Shared subsystems used across games, the CLI worker (`scripts/production-worker.js`), the orchestrator (`orchestrator/`), and the browser studio (`index.html`). Modules shared between Node.js and the browser use the repository UMD pattern (`window.<Symbol>` + `module.exports`).

## Subfolders

| Folder | Key Files | Responsibility |
|---|---|---|
| `ai-director/` | `ai-director.js`, `creative-director.js`, `creative-memory.js`, `gemini-client.js`, `content-policy.js`, `idea-history.js`, `shorts-script-writer.js`, `variation.js` | Gemini creative idea generation, persistent SQLite creative memory, script phrasing direction, content-policy filtering, rematch/novelty memory, deterministic winner & palette variation |
| `analytics/` | `analytics-engine.js`, `experiment-tracker.js`, `genre-report.js`, `genre-weights.js`, `youtube-csv-importer.js` | Performance telemetry, A/B experiment tracking, genre reporting & weighted rotation, YouTube Studio CSV import |
| `audio/` | `audio-director.js`, `audio-mastering.js`, `audio-mixer.js`, `immersive-events.js`, `immersive-master.js`, `immersive-score.js`, `music-direction.js`, `premium-mixer.js`, `shorts-voice.js`, `sound-profiles.js`, `web-audio-synthesizer.js` | Mass/material-responsive WAV synthesis, immersive procedural scoring, speed-ramp time mapping (`EditorialTimeline`), EBU R128 mastering & true-peak guard, local TTS voice mixing, density limiting |
| `content/` | `concept-generator.js`, `concept-schema.js`, `series-catalog.js` | Parametric `ConceptSpec` generation, A/B hook variants, series metadata for The Marble Lab |
| `contracts/` | `game-adapter.js`, `scenario-schema.js`, `lifecycle-schema.js` | Canonical `GameAdapter` interface, `AUDIO_EVENT_TYPES`, `DURATION_PROFILES`, config validation and lifecycle state names |
| `engine/` | `registry.js` | Central plugin registry (`GameRegistry`) discovering `games/*/manifest.js` |
| `narrative/` | `beat-detector.js`, `episode-premise.js`, `narrative-director.js`, `shorts-script.js` | Derives 6-beat Short arcs, dead-zone detection, shared episode premise facts, and replay-grounded Shorts scripts strictly from `SimulationEvent[]` |
| `production/` | `render-manager.js`, `editorial-engine.js`, `timeline-exporter.js`, `media-validator.js`, `video-vault.js`, `creative-motion-review.js`, `frame-transport.js`, `genre-taxonomy.js`, `process-lock.js`, `qualification-report.js`, `resource-profiler.js`, `source-identity.js`, `studio-http.js`, `video-identity.js`, `video-register.js`, `video-stamp.js` | Headless Chrome + FFmpeg MP4 encoding, speed-ramped `EditorialTimeline`, EBU R128 + bitstream decoding verification, motion screening, permanent video IDs/register/stamping, local studio HTTP server, perceptual-hash vault |
| `publishing/` | `scheduler.js`, `queue-repository.js`, `post-kit.js`, `google-drive.js`, `batch-index.js`, `omnipost.js`, `publisher-interface.js`, `publishing-direction.js`, `release-checks.js`, `trend-evidence.js`, `youtube/youtube-publisher.js` | File-locked queue, Drive upload, Omnipost handoff, release checks & trend evidence, post-kit generation, monthly batch indexing, dry-run/live YouTube publishing |
| `simulation/` | `prng.js` | Seeded `PRNG` (Mulberry32) and cross-runtime math helpers |
| `utilities/` | `env.js`, `math-evaluator.js` | `.env` loader (zero external deps) and safe AST math expression evaluator |
| `visual/` | `camera-director.js`, `episode-direction.js`, `episode-typography.js`, `fx-engine.js`, `hud-renderer.js`, `marble-hud.js` | Critically-damped camera pan/zoom/shake (`fxRng`), episode typography & direction, frame-rate-independent particle FX, screen-space HUD & Marble Lab HUD renderers |

## Design Rules
- **Core has no direct game, CLI or compatibility-layer imports.** Registry-mediated production policy access preserves the legacy game-specific behaviors.
- **Simulation determinism:** Never use `Math.random()` or wall-clock time inside simulation paths; use `core/simulation/prng.js`.
