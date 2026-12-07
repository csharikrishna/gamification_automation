# Marble Lab V3 — PR #2 Validation Report

**Branch:** `review/marble-lab-v3-cinematic-integration` (PR #2, baseline `main` at `727dc7e`)  
**Validator:** Agent 01 (`@pr-validator`)  
**Scope:** Independent review of PR #2 integration state, `index.html` studio/registry sync, contract alignment across simulation/rendering/editorial/evidence/packaging, and merge-gate readiness.

---

## 1. Executive Summary

PR #2 introduces significant architectural upgrades over V2 (material system `MarbleLabMaterials`, `computeSafeWorldLayout` camera framing, 12-block fortress in `giant_vs_swarm`, matched `gravity_vs_chaos` launch conditions, low-gravity paddle `last_marble_standing`, `render-evidence.js` SHA-256 replay proof, and `package-marble-lab-review.js` fail-closed validation).

However, independent validation identified **1 immediate blocker (resolved)** and **4 active integration gaps** that must be closed by the V3 specialist team before merging to `main`:

1. **Resolved — `index.html` Registry Desync:** `games/marble-lab/manifest.js` added `rendering/materials.js` before `rendering/renderer.js`, leaving `index.html` out of sync and failing `npm run test:registry` Test 5 (`scripts/sync-studio-games.js --check`). `@coordinator` ran `npm run games:sync`, updating `index.html`, and `npm run test:registry` now passes 100% (all 6 tests, 11 games).
2. **Gap — Editorial Directives Not Consumed in Render/Camera:** `EditorialEngine.buildTimeline()` emits `cameraMarkers`, `captionOverlays`, `coverFrameSeconds`, and `loopTransition`, but `MarbleLabRenderer.render()` / `CameraDirector` do not yet consume `cameraMarkers`, and `scripts/render-marble-lab.js` does not yet apply `captionOverlays` or `loopTransition` to exported frames.
3. **Gap — Review Packaging Directory Completeness:** `scripts/package-marble-lab-review.js` validates and packages `videos/`, `evidence/`, `configs/`, `timelines/`, `quality_reports/`, `media_validation/`, and `simulation_results/`, but does not yet emit the full V3 review archive folders (`individual_contact_sheets/`, `before_after/`, `event_logs/`, `seed_qualification/`, `material_diagnostics/`, `camera_diagnostics/`, `benchmarks/`, `test_results/`, `code_review/`).
4. **Gap — Mode Pacing & Seed Consistency:** As documented in `docs/evolution/MARBLE_LAB_V3_INTEGRATION_REVIEW.md`, isolated V8 checks show `split_vs_shield` (`seed 6006`: 9.53s `TOO_SHORT`), `one_life_challenge` (`seed 8008`: 4.08s `TOO_SHORT`), `giant_vs_swarm` (`seed 2019`: `ONE_SIDED`, `seed 2021`: 10.93s `TOO_SHORT`), and `last_marble_standing` (`seeds 3011, 3012`: `DRAW`).
5. **Pending — Full Local Execution & Visual/Audio Certification:** All Node test suites, 30-seed qualifications, 5 × `1080x1920@60fps` `--strict-quality` MP4 renders, contact sheet inspections, and audio LUFS/true-peak verification must run after V3 specialist fixes land.

---

## 2. Registry & Studio Sync Verification

- **Checked File:** `index.html` (lines 761–766) vs `games/marble-lab/manifest.js` (`browserScripts`).
- **Expected Order:**
  1. `games/marble-lab/engine/mechanics.js`
  2. `games/marble-lab/engine/simulation.js`
  3. `games/marble-lab/rendering/materials.js`
  4. `games/marble-lab/rendering/renderer.js`
  5. `games/marble-lab/game-adapter.js`
  6. `games/marble-lab/manifest.js`
- **Command Results (executed by `@coordinator`):**
  - `npm run games:sync` — updated `index.html` `GAMES:BEGIN ... GAMES:END` block.
  - `npm run test:registry` — **PASS (100%)**: all 6 registry tests passed across 11 discovered games.
- **Note on Git Hygiene:** `index.html` must be committed on `review/marble-lab-v3-cinematic-integration` before running `scripts/render-marble-lab.js` and `scripts/package-marble-lab-review.js`, because `render-evidence.js` (`sourceIdentity`) and `package-marble-lab-review.js` (`validateEvidence`) reject `dirty: true` working trees.

---

## 3. Contract & Architecture Review Findings

### 3.1 Rendering & Materials (`games/marble-lab/rendering/renderer.js`, `materials.js`)
- `MarbleLabRenderer` enforces `requirePremium` in production (`scripts/render-marble-lab.js` line 412) and throws if `MarbleLabMaterials.drawMarble` is missing.
- `MarbleLabRenderer.getStats().production` tracks `frames`, `materialDraws`, `fallbackDraws`, `cameraFrames`, `minScale`, `maxScale`, `maxPan`, and `materialTypes`.
- `scripts/render-marble-lab.js` (lines 441–445) asserts `renderStats.frames === totalOutputFrames`, `materialDraws > 0`, `fallbackDraws === 0`, and `cachedSprites > 0`.
- **Gap:** `materials.js` should expose its own `getDiagnostics()` (material/fallback draw counts and cache hit/miss counters) so cache efficiency is directly auditable alongside `renderer.js`.

### 3.2 Camera & Editorial Timeline (`core/visual/camera-director.js`, `core/production/editorial-engine.js`, `scripts/render-marble-lab.js`)
- `computeSafeWorldLayout()` in `games/marble-lab/rendering/renderer.js` projects world-space camera directives (`zoom` clamped `[0.96, 1.22]`, `panX`, `panY`) into the reserved gameplay viewport (`vx = 0.045w`, `vy = 0.23h`, `vw = 0.81w`, `vh = 0.59h`) without overlapping HUD or platform controls.
- **Gap:** `MarbleLabRenderer.render()` passes `opts.timeline` to `this.hudRenderer.render(...)`, but `this.cameraDirector.update(simState, dt)` does not receive `timeline.cameraMarkers`. `CameraDirector` needs `setEditorialMarkers` / `applyEditorialHint` + diagnostics (`getDiagnostics()`), and `render-marble-lab.js` needs to wire `cameraMarkers`, `captionOverlays`, and `loopTransition` so editorial directives affect rendered pixels.

### 3.3 Evidence & Review Packaging (`games/marble-lab/production/render-evidence.js`, `scripts/package-marble-lab-review.js`)
- `buildRenderEvidence()` enforces `result.isFinished`, `validation.valid`, `eventHash === browserProof.eventHash`, `hashJSON(result) === hashJSON(browserProof.result)`, and `frameCount === validation.exactFrameCount`.
- `validateEvidence()` enforces `schemaVersion === 3`, clean git `source` (`dirty === false`, 40-hex `commit` and `tree`), non-null `result.winnerId`, `finish` event agreement, `qualityReport.passed` with zero issues, full `MediaValidator` checks (`1080x1920`, `60fps`, `hasAudio`, finite `loudnessLufs`, `truePeakDbtp <= -1`, `sha256`), and `renderer.production` proof (`cameraFrames > 0`, `materialDraws > 0`, `fallbackDraws === 0`).
- **Gap:** `packageReview()` currently creates 7 subdirectories (`videos`, `evidence`, `configs`, `timelines`, `quality_reports`, `media_validation`, `simulation_results`). Extend it to include the full V3 review structure (`individual_contact_sheets/`, `before_after/`, `event_logs/`, `seed_qualification/`, `material_diagnostics/`, `camera_diagnostics/`, `benchmarks/`, `test_results/`, `code_review/`) while preserving fail-closed validation.

### 3.4 Mode Balance & Qualification (`docs/evolution/MARBLE_LAB_V3_INTEGRATION_REVIEW.md`)
- Isolated V8 checks in PR #2 already pass for `multiplication_vs_speed` (`1003`), `giant_vs_swarm` (`2018`, `2020`, `2022`), `gravity_vs_chaos` (`4006`), `last_marble_standing` (`3009`, `3010`, `3013`), `comeback_machine` (`5016`), and `impossible_gate` (`7007`).
- Remaining balance targets for `@balance-v3`: `split_vs_shield` duration floor, `one_life_challenge` duration floor, `comeback_machine` reversal timing, `giant_vs_swarm` multi-seed consistency, and `last_marble_standing` draw reduction.

---

## 4. Integration & Merge-Gate Checklist

Before merging PR #2 into `main`:

- [x] `npm run games:sync` executed; `index.html` `GAMES` block matches `games/*/manifest.js`
- [x] `npm run test:registry` passes (6/6 tests, 11 games)
- [ ] All V3 specialist implementations complete (`@phys-v3`, `@mat-v3`, `@cam-anim-v3`, `@balance-v3`, `@hooks-hud-v3`, `@audio-v3`, `@arch-docs-v3`, `@evidence-v3`)
- [ ] All local test suites pass on clean working tree:
  - `npm run test:marble-lab-v3`
  - `npm run test:marble-lab-quality`
  - `npm run test:all`
  - `node test/marble_lab_physics.test.js`
  - `node test/visual_camera.test.js`
  - `node test/audio_director.test.js`
  - `node test/integration_e2e.test.js`
  - `node --expose-gc test/performance_benchmark.test.js`
- [ ] 30-seed `qualify:marble-lab` sweeps pass for target modes
- [ ] 5 × `1080x1920@60fps` MP4 renders pass `--strict-quality` and `MediaValidator`
- [ ] `npm run package:marble-lab-review` assembles verified V3 review directory from clean commit
- [ ] `@qa-v3` inspects full-res & 360×640 frames/contact sheets and signs off `docs/evolution/QA_REPORT.md` (target >= 85/100)
