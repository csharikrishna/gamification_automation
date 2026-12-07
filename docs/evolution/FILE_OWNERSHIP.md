# STRICT FILE OWNERSHIP MATRIX

No agent may modify files outside its assigned ownership without explicit coordinator approval.
`games/multiplying-ball-race/` is **LOCKED (v1.0.0)** and must NOT be modified by any agent.

| Worker | Exclusive Ownership | Must NOT Touch |
|---|---|---|
| `concept-intel` | `core/content/concept-schema.js`, `core/content/concept-generator.js`, `core/content/series-catalog.js`, `test/concept_intelligence.test.js` | `games/`, `core/audio/`, `index.html` |
| `marble-lab-phys` | `games/marble-lab/engine/simulation.js`, `games/marble-lab/engine/mechanics.js`, `games/marble-lab/manifest.js`, `games/marble-lab/game-adapter.js`, `configs/marble_lab_*.json`, `test/marble_lab_physics.test.js` | `games/multiplying-ball-race/`, `core/visual/`, `index.html` |
| `narrative-dir` | `core/narrative/narrative-director.js`, `core/narrative/beat-detector.js`, `test/narrative_director.test.js` | `games/`, `core/production/`, `index.html` |
| `visual-cam` | `core/visual/fx-engine.js`, `core/visual/camera-director.js`, `core/visual/hud-renderer.js`, `games/marble-lab/rendering/renderer.js`, `test/visual_camera.test.js` | `games/marble-lab/engine/`, `games/multiplying-ball-race/` |
| `audio-dir` | `core/audio/audio-director.js`, `core/audio/sound-profiles.js`, `test/audio_director.test.js` | `core/audio/audio-mixer.js`, `core/audio/premium-mixer.js` (wrap only!) |
| `editorial-prod` | `core/production/editorial-engine.js`, `core/production/timeline-exporter.js`, `scripts/render-marble-lab.js`, `test/editorial_engine.test.js` | `core/production/render-manager.js` (reuse via API) |
| `analytics-eng` | `core/analytics/analytics-engine.js`, `core/analytics/youtube-csv-importer.js`, `core/analytics/experiment-tracker.js`, `test/analytics_engine.test.js` | `core/publishing/` (read-only integration) |
| `ui-eng` | `index.html` (additive Marble Lab / Narrative / Editorial / Analytics panels) | `games/`, `core/` |
| `qa-perf` | `test/integration_e2e.test.js`, `test/performance_benchmark.test.js`, `docs/evolution/QA_REPORT.md` | All implementation files (independent QA only!) |
