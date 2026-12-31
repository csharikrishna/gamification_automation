# `test/` — Automated Regression, Physics, Audio, & Qualification Suites

## Marble Lab V3 & V4 Suites
- `game_logic_native.test.js` — native Chrome production-shell parity (9 workloads at 30/60 FPS), actual Canvas frame smoke and adverse gate/shield fixtures (included in `npm run qualify`).
- `game_logic_audit.test.js` — adversarial logic regressions for shared gate arbitration, shield contacts, spawn bounds, finish evidence, cross-game results and protected editorial windows (included in `npm run test:marble-lab`).
- `marble_lab_v4_physics.test.js` — V4 reactive machines (springs, motors, clone presses, brittle tiles), momentum/energy conservation, narrowing jaws, comeback unlocking, trace auditing, and all 8 modes (`npm run test:marble-lab-v4`)
- `marble_lab_v4_presentation.test.js` — V4 module load order, mechanical art, sensors, fragments, gears/jaws, mobile `360x640` layout, HUD outcome truth, and victory cue timing (`npm run test:marble-lab-v4`)
- `marble_lab_v3.test.js` — V3 integration across physics, materials, camera, fortress/survival arenas, and strict render evidence (`npm run test:marble-lab-v3`)
- `marble_lab_v5.test.js` — V5 `factory_run` experience, course camera, frame transport, kinetic typography, and V6 review/audit gates (`npm run test:marble-lab-v5`)
- `marble_lab_release.test.js` — release verification gate tests
- `motion_performance.test.js` — motion typography & pacing regressions
- `render_efficiency.test.js` — Marble Lab render efficiency & caching checks
- `story_first.test.js` — PR #11 story-first creative direction & cover timing checks
- `target_finish.test.js` — target-finish rule & lap/damage finish-line invariants
- `v6_deterministic_equivalence.test.js` — deterministic replay equivalence across V6 runs
- `marble_lab_content_quality.test.js` — Concept variants, HUD overlays, editorial timeline, and quality preflight (`npm run test:marble-lab-quality`)
- `marble_lab_physics.test.js` — Core Marble Lab solver invariants, spatial grid, and determinism

## Core Subsystem Suites
- `simulation.test.js`, `scenario_service.test.js` (`npm test` / `test:scenarios`)
- `game_registry.test.js`, `four_games_adapter.test.js` (`npm run test:registry`, `test:adapters`)
- `audio_director.test.js`, `visual_camera.test.js`, `narrative_director.test.js`, `editorial_engine.test.js`, `concept_intelligence.test.js`, `analytics_engine.test.js`
- `production_automation.test.js`, `production_closure.test.js`, `creative_memory.test.js`, `publishing_audio.test.js`, `batch_publishing.test.js`, `publishing_scheduler.test.js`, `youtube_publisher.test.js`, `video_vault.test.js`, `approval_security.test.js`, `studio_http.test.js`
- `video_identity.test.js`, `omnipost_handoff.test.js`, `genre_analytics.test.js`, `continuous_production.test.js`, `immersive_master.test.js`
- `integration_e2e.test.js`, `polish_verification.test.js`, `performance_benchmark.test.js`
- `repository_structure.test.js` — Git links, module boundaries, compatibility and qualification-report checks (`npm run check:repo`)
- `qualification_harness.js` — 12-gate locked-game engineering harness (`npm run qualify`); unique `output/qualification/run-*` evidence, atomic latest summary, shared browser discovery. A passing report is not a subjective creative or process-failure-injection certification.

## Per-Game Suites & Fixtures
- `mob_rush_vs.test.js`, `mob_multiplier_rush.test.js`, `suika_game.test.js` (`npm run test:games`)
- `mixed_batch.test.js`, `mixed_media.test.js` and `shorts_script_audio.test.js` cover selection, recovery, rematch scores, script grounding, cover times, audio and encoded assembly. The scheduler creates a temporary catalog with retained games.

Legacy analytics, vault, scheduler, publisher and approval tests use shared generated fixtures in OS temporary directories (`test/helpers/isolated-fixtures.js`). They do not consume developer history, output media, real queues or credentials. The vault re-encoding and distinct-frame checks execute unconditionally, including on a fresh checkout. Generated gradients exercise actual FFmpeg dHash decoding, not subjective visual quality.
