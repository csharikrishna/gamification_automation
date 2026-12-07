# Documentation Audit — The Marble Lab (V3)

**Branch:** `review/marble-lab-v3-cinematic-integration`  
**Owner:** Agent 09 (`arch-docs-v3`)

---

## 1. Scope & Verification Summary

Every CLI flag, npm script, module path, mode ID, win condition, and test command documented in [MARBLE_LAB_GUIDE.md](MARBLE_LAB_GUIDE.md) and [README.md](../../README.md) was verified directly against the repository files (`package.json`, `scripts/`, `games/marble-lab/`, `core/`, `test/`). All paths are repo-relative and portable (no machine-local drive letters or user paths).

---

## 2. Script & Command Verification Matrix

| Documented Command / Script | Backing File / Definition | Status | Notes |
|---|---|---|---|
| `npm run test:marble-lab-v3` | `package.json` → `node --test test/marble_lab_v3.test.js` | Verified | V3 integration, materials, camera bounds, fortress, survival & evidence gates |
| `npm run test:marble-lab-quality` | `package.json` → `node --test test/marble_lab_content_quality.test.js` | Verified | Concept nesting, pool reuse, safe zone, HUD, editorial remapping, quality preflight |
| `npm run qualify:marble-lab` | `package.json` → `node scripts/qualify-marble-lab.js` | Verified | Accepts `--mode`, `--seed`, `--count`, `--profile`, `--out`, `--fps` |
| `npm run package:marble-lab-review` | `package.json` → `node scripts/package-marble-lab-review.js` | Verified | Packages verified V3 evidence + MP4s into a portable review directory |
| `node scripts/render-marble-lab.js` | `scripts/render-marble-lab.js` (`parseArgs`) | Verified | Accepts `--mode`, `--seed`, `--out`, `--profile`, `--theme`, `--fps`, `--quality`, `--no-audio`, `--dry-run`, `--strict-quality` |
| `node test/marble_lab_physics.test.js` | `test/marble_lab_physics.test.js` | Verified | Physics & numerical invariants (standalone, not in `npm run test:all`) |
| `node test/visual_camera.test.js` | `test/visual_camera.test.js` | Verified | `CameraDirector`, `FXEngine`, `HUDRenderer`, `MarbleLabRenderer` (standalone) |
| `node test/audio_director.test.js` | `test/audio_director.test.js` | Verified | `SoundProfiles`, `AudioDirector` sync & WAV mastering (standalone) |
| `node test/integration_e2e.test.js` | `test/integration_e2e.test.js` | Verified | Standalone 8-mode E2E test (not in `npm run test:all`) |
| `node --expose-gc test/performance_benchmark.test.js` | `test/performance_benchmark.test.js` | Verified | Standalone throughput & heap stability benchmark |
| `npm run games:sync` / `games:list` | `package.json` → `scripts/sync-studio-games.js` / `orchestrator/index.js` | Verified | Syncs `games/*/manifest.js` into `index.html` |
| `npm run test:registry` / `test:adapters` | `package.json` | Verified | Registry (`index.html` sync) and adapter contract suites |
| `npm run lock:verify` | `package.json` → `node scripts/game-lock.js verify` | Verified | Verifies locked flagship game (`multiplying-ball-race`) |
| `npm run test:all` | `package.json` | Verified | Runs lock check, core/legacy/game suites, qualification harness, and `npm run test:marble-lab-v3` |

---

## 3. V3 Updates & Discrepancies Resolved

1. **Added V3 commands to `MARBLE_LAB_GUIDE.md` & `README.md`**: Documented `npm run test:marble-lab-v3`, `npm run package:marble-lab-review`, `node test/marble_lab_physics.test.js`, `games/marble-lab/rendering/materials.js`, and `games/marble-lab/production/render-evidence.js`.
2. **Updated `test:all` documentation**: `package.json` now includes `&& npm run test:marble-lab-v3` at the end of `test:all`; updated `MARBLE_LAB_GUIDE.md` so it accurately lists which Marble Lab suites are included in `test:all` (`test:marble-lab-v3`) versus standalone (`test:marble-lab-quality`, `marble_lab_physics.test.js`, `visual_camera.test.js`, `audio_director.test.js`, `integration_e2e.test.js`, `performance_benchmark.test.js`).
3. **Documented `EditorialEngine` & `TimelineExporter` V3 directives**: Added `coverFrameVideoSeconds`, `cameraMarkers` (`simTime`, `duration`, `x`, `y`), `captionOverlays` (`kind`), `loopTransition` (`type`, `startVideoTime`, `endVideoTime`), and `TimelineExporter` query helpers (`getCameraMarkerAtVideoTime`, `getCaptionOverlaysAtVideoTime`, `getLoopTransitionState`).
4. **Retained known divergences**:
   - `npm run render:marble` targets legacy `configs/marble_run_sample.json` via `render.js`, not `scripts/render-marble-lab.js`.
   - `series-catalog.js` specifies `most_laps` / `barrier_damage` for `multiplication_vs_speed` / `giant_vs_swarm` while `mechanics.js` `MODE_DEFINITIONS` defaults use `highest_count` / `score_threshold` (`simulation.js` supports both).

---

## 4. Files Owned & Modified

- Updated [docs/evolution/ARCHITECTURE_AUDIT.md](ARCHITECTURE_AUDIT.md)
- Updated [docs/evolution/DOCUMENTATION_AUDIT.md](DOCUMENTATION_AUDIT.md)
- Updated [docs/evolution/MARBLE_LAB_GUIDE.md](MARBLE_LAB_GUIDE.md)
- Updated [README.md](../../README.md)
