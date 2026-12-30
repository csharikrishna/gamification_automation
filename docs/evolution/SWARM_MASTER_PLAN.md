# OPERATION: CONTENT ENGINE EVOLUTION — SWARM MASTER PLAN

## Mission
Transform the `the repository checkout` physics simulation engine into a unified, retention-oriented short-form content production platform ("The Marble Lab") while preserving all existing locked games (`games/multiplying-ball-race` v1.0.0) and uncommitted work.

## Execution Waves
- **Wave 0 (Complete)**: Read-only reconnaissance across architecture, games, media/audio/publishing, and UI/configs/data.
- **Wave 1 (Foundation)**: Freeze shared contracts (`docs/evolution/INTERFACE_CONTRACTS.md`) and build independent core modules in parallel:
  - `concept-intel`: `core/content/*`
  - `marble-lab-phys`: `games/marble-lab/engine/*`, `manifest.js`, `game-adapter.js`
  - `narrative-dir`: `core/narrative/*`
  - `visual-cam`: `core/visual/*`, `games/marble-lab/rendering/*`
  - `audio-dir`: `core/audio/audio-director.js`, `sound-profiles.js`
  - `editorial-prod`: `core/production/editorial-engine.js`, `timeline-exporter.js`
  - `analytics-eng`: `core/analytics/*`
- **Wave 2 (Feature & UI Integration)**:
  - `ui-eng`: Enhance `index.html` Studio UI with Concept, Narrative/Editorial timeline, and Analytics panels.
  - `editorial-prod`: Wire `scripts/render-marble-lab.js` into `render-manager.js` + `media-validator.js`.
  - Wire `GameRegistry` (`core/engine/registry.js`) & `ConfigValidator` (`core/contracts/scenario-schema.js`) if needed via coordinator-approved additive edits.
- **Wave 3 (End-to-End Integration)**:
  - Full flow: `ConceptSpec` -> `marble_lab` Simulation -> `SimulationEvent[]` -> `NarrativePlan` -> `Camera/Visual/Audio` -> `EditorialTimeline` -> `render-manager.js` MP4 -> `AnalyticsEngine`.
- **Wave 4 & 5 (Independent QA, Performance & Production Certification)**:
  - `qa-perf`: Regression suite (`lock:verify`, existing tests, new unit/integration tests), performance benchmarks, and real MP4 renders of 5+ signature concepts (`multiplication_vs_speed`, `giant_vs_swarm`, `last_marble_standing`, `gravity_vs_chaos`, `comeback_machine`).

## Non-Negotiable Constraints
1. **Do NOT modify `games/multiplying-ball-race/`** (locked v1.0.0, verified by `npm run lock:verify`).
2. **Preserve all existing uncommitted WIP** in `git status`.
3. **Dual-runtime compatibility**: Modules used in `index.html` browser preview AND Node.js (`core/content/`, `core/narrative/`, `core/visual/`, `games/marble-lab/`) must use the repo's UMD pattern (`if (typeof window !== 'undefined') ...` + `if (typeof module !== 'undefined' && module.exports) ...`).
4. **Deterministic reproducibility**: All simulation physics must use `PRNG` (`core/simulation/prng.js`) and `DetMath`; visual-only effects must use separate `fxRng` or deterministic time math.
