# Documentation Audit — The Marble Lab

**Branch:** `review/marble-lab-content-quality-v2`  
**Owner:** Agent 08 (`docs-dx`)

---

## 1. Scope & Verification Summary

Every CLI flag, npm script, module path, mode ID, win condition, and test command documented in [MARBLE_LAB_GUIDE.md](MARBLE_LAB_GUIDE.md) and [README.md](../../README.md) was verified directly against the repository source files (`package.json`, `scripts/`, `games/marble-lab/`, `core/`, `test/`).

---

## 2. Script & Command Verification Matrix

| Documented Command / Script | Backing File / Definition | Status | Notes |
|---|---|---|---|
| `npm run test:marble-lab-quality` | `package.json` → `node --test test/marble_lab_content_quality.test.js` | Verified | Runs `node:test` suite for Marble Lab quality & contracts |
| `npm run qualify:marble-lab` | `package.json` → `node scripts/qualify-marble-lab.js` | Verified | Accepts `--mode`, `--seed`, `--count`, `--profile`, `--out`, `--fps` |
| `node scripts/render-marble-lab.js` | `scripts/render-marble-lab.js` (`parseArgs`) | Verified | Accepts `--mode`, `--seed`, `--out`, `--profile`, `--theme`, `--fps`, `--quality`, `--no-audio`, `--dry-run`, `--strict-quality` |
| `node test/visual_camera.test.js` | `test/visual_camera.test.js` | Verified | Standalone test (not in `npm run test:all`) |
| `node test/audio_director.test.js` | `test/audio_director.test.js` | Verified | Standalone test (not in `npm run test:all`) |
| `node test/integration_e2e.test.js` | `test/integration_e2e.test.js` | Verified | Standalone 8-mode E2E test (not in `npm run test:all`) |
| `node test/performance_benchmark.test.js` | `test/performance_benchmark.test.js` | Verified | Standalone benchmark (not in `npm run test:all`) |
| `npm run games:sync` / `games:list` | `package.json` → `scripts/sync-studio-games.js` / `orchestrator/index.js` | Verified | Syncs `games/*/manifest.js` into `index.html` |
| `npm test` / `npm run test:all` | `package.json` | Verified | Core & legacy game suites |

---

## 3. Gaps & Discrepancies Found

1. **Missing Marble Lab documentation in `README.md`**: `README.md` previously omitted `games/marble-lab/`, `npm run qualify:marble-lab`, `npm run test:marble-lab-quality`, and `scripts/render-marble-lab.js`. Added a `The Marble Lab` section, updated the `Games` table, and added the Marble Lab scripts to the `Commands` table.
2. **Legacy `render:marble` vs Marble Lab**: `package.json` defines `"render:marble": "node render.js --config configs/marble_run_sample.json"`, which runs the older `Marble Run` prototype rather than `The Marble Lab`. Documented this explicitly in `MARBLE_LAB_GUIDE.md` so operators do not invoke `npm run render:marble` expecting Marble Lab output.
3. **Marble Lab test coverage gap in `test:all`**: `npm run test:all` in `package.json` does not include `test/marble_lab_content_quality.test.js`, `test/visual_camera.test.js`, `test/audio_director.test.js`, `test/integration_e2e.test.js`, or `test/performance_benchmark.test.js`. Documented exact standalone commands in `MARBLE_LAB_GUIDE.md`.
4. **`winCondition` divergence between `series-catalog.js` and `mechanics.js`**: Observed that `core/content/series-catalog.js` specifies `winCondition: 'most_laps'` for `multiplication_vs_speed` and `'barrier_damage'` for `giant_vs_swarm`, whereas `games/marble-lab/engine/mechanics.js` `MODE_DEFINITIONS` specifies `'highest_count'` and `'score_threshold'` respectively (and `simulation.js` supports all of them). Documented the `MODE_DEFINITIONS` defaults and all `_getTeamMetric` formulas accurately.

---

## 4. Files Owned & Modified

- Created [docs/evolution/MARBLE_LAB_GUIDE.md](MARBLE_LAB_GUIDE.md)
- Created [docs/evolution/DOCUMENTATION_AUDIT.md](DOCUMENTATION_AUDIT.md)
- Updated [README.md](../../README.md)
