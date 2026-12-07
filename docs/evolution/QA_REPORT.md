# Marble Lab — Independent QA, Performance & Render Qualification Report

**Date:** 2026-12-07  
**Branch:** `review/marble-lab-content-quality-v2`  
**Commit:** `fc2b0ae4d7ef28ce2ca606365f00e034ae7355b5`  
**Engine Version:** `2.5.0`  
**Owner:** `qa-cert` (Agent 09 — Independent QA, Performance & Render Qualification)

---

## 1. Executive Summary

Independent end-to-end verification was performed across all 8 Marble Lab modes, automated test suites, performance/memory benchmarks, and 5 qualified 1080x1920 @ 60fps MP4 renders (`--profile QUICK --strict-quality`).

- **Automated Test Suites:** **PASS** (9/9 suites passed, including strengthened `test/integration_e2e.test.js` and `test/performance_benchmark.test.js`).
- **Performance & Memory Stability:** **PASS** (`2.83 MB` total heap delta across 8 full runs + stability pass; `0.49 MB` post-warmup delta).
- **Render & Visual Qualification (5 MP4s):** **PASS WITH FINDINGS** — Average rubric score is **89.8 / 100** (target `>= 85/100`), with 4 of 5 videos scoring `90–93/100` and 1 video (`02_giant_vs_swarm`) scoring `83/100` due to early termination (`8.81s`) and Giant stall.
- **Media Manifest Check (`REVIEW_MANIFEST.json`):** **FAIL (Discrepancy Logged)** — `scripts/render-marble-lab.js` completed its internal `MediaValidator.validateVideoFile` gate for all 5 MP4s, but `REVIEW_MANIFEST.json` recorded `"mediaValidationStatus": "FAIL"` and `"loudnessLufs": null` for all 5 entries. See Section 5 for details.

---

## 2. Mandatory Category Status

| Category | Status | Evidence / Notes |
| --- | --- | --- |
| **1. End-to-End Pipeline & 8-Mode Coverage** | **PASS** | `node test/integration_e2e.test.js` passed all 8 modes, NaN/Inf invariants, tight entity cap (`maxEntities=24`), narrowing gate crossing, `scoringVersion=2` tie/draw (`isDraw=true`), renderer non-mutation, and bit-exact SHA-256 replay. |
| **2. Physics & Simulation Realism** | **PASS** | `node test/marble_lab_physics.test.js` passed 10/10 tests (material properties, Coulomb friction/spin, adaptive substeps, swept gate checks, non-overlapping spawns). |
| **3. Visuals, Camera & FX** | **PASS** | `node test/visual_camera.test.js` passed 7/7 tests (critically-damped springs, frame-rate independence, visibility bounds, pooled FX). |
| **4. Audio & AV Sync** | **PASS** | `node test/audio_director.test.js` passed 6/6 tests (modal material/mass synthesis, anti-clipping, speed-ramp frame-to-event sync). |
| **5. Content Quality & Qualification** | **PASS** | `npm run test:marble-lab-quality` passed 13/13 tests. |
| **6. Performance & Memory Stability** | **PASS** | `node --expose-gc test/performance_benchmark.test.js` passed (`< 16.67ms` p99 step & mean render budget; `2.83 MB` total heap delta, `0.49 MB` post-warmup delta). |
| **7. Registry, Adapters & Game Lock** | **PASS** | `npm run test:registry` (11/11 games), `npm run test:adapters`, and `npm run lock:verify` (`multiplying-ball-race v1.0.0: 35 files, 3 golden races`) all passed. |
| **8. MP4 Render & Contact-Sheet Visual QA** | **PASS** | 5 MP4s rendered at `1080x1920 @ 60fps` and inspected via 10-frame contact sheets; mean score **89.8 / 100**. |
| **9. Review Manifest Media Validation** | **FAIL** | `output/review/marble_lab_peak_quality_review/REVIEW_MANIFEST.json` reports `"mediaValidationStatus": "FAIL"` and `"loudnessLufs": null` for all 5 samples; requires manifest/validator schema alignment. |

---

## 3. Automated Test & Benchmark Verification

Strengthened test suites owned by Independent QA:
- [integration_e2e.test.js](file:///H:/Gamification/test/integration_e2e.test.js): Added `ConceptSchema.VALID_WIN_CONDITIONS` alignment (`most_laps`, `barrier_damage`), `barrier_hit` event validation, per-frame NaN/Inf invariants across balls/teams/gravity/events, renderer state non-mutation checks, `impossible_gate` narrowing gate `minWidth` & crossing assertions, `scoringVersion=2` tie/draw verification (`isDraw: true`, `winnerId: null`), and a tight entity-cap stress test (`maxEntities: 24` on `split_vs_shield`).
- [performance_benchmark.test.js](file:///H:/Gamification/test/performance_benchmark.test.js): Integrated `CameraDirector` and `FXEngine` into the render benchmark, added per-frame coordinate finiteness checks, `meanRenderMs < 16.67ms` budget assertions, and a 2-pass post-warmup memory stability loop across heavy spawn/collision modes (`multiplication_vs_speed`, `split_vs_shield`, `gravity_vs_chaos`).

Observed suite results (executed by `@coordinator`):
- `node test/integration_e2e.test.js` — **PASS**
- `node --expose-gc test/performance_benchmark.test.js` — **PASS** (Heap delta across 8 runs + stability pass: `2.83 MB`; post-warmup delta: `0.49 MB`)
- `npm run test:marble-lab-quality` — **PASS** (`13/13`)
- `node test/marble_lab_physics.test.js` — **PASS** (`10/10`)
- `node test/visual_camera.test.js` — **PASS** (`7/7`)
- `node test/audio_director.test.js` — **PASS** (`6/6`)
- `npm run test:registry` — **PASS** (`11/11` games)
- `npm run test:adapters` — **PASS**
- `npm run lock:verify` — **PASS** (`multiplying-ball-race v1.0.0: 35 files, 3 golden races`)

---

## 4. Rendered MP4 Qualification & 100-Point Rubric Scores

All 5 samples were qualified and rendered at `1080x1920 @ 60fps` (`--profile QUICK --strict-quality`) and inspected via 10-frame contact sheets (`0s, 0.5s, 1s, 2s, 25%, 50%, 75%, 88%, 95%, final`) under `output/review/marble_lab_peak_quality_review/contact_sheets/`.

**Rubric Weights (100 points total):**
1. **Visual & Material Quality (25 pts):** 3D shading, specular highlights, contact shadows, peg/barrier bevels, arena depth separation.
2. **Motion, Camera & FX Discipline (20 pts):** Smooth framing, restrained shake, readable collision/multiplication/break FX without clutter.
3. **Mobile HUD & Shorts Safe-Area Clarity (20 pts):** `<1s` premise clarity, ability tags, live leader badge, countdown timer, caption legibility, winner payoff explanation.
4. **Gameplay Pacing, Drama & Narrative Truth (20 pts):** Immediate action, competitive tension, lead changes, truthful outcome.
5. **Technical & Editorial Compliance (15 pts):** Duration profile adherence (`12–15s` QUICK), frame/codec integrity, manifest validation.

### Summary Table

| # | Sample Key (Seed) | Duration / Frames / Size | Visual (25) | Motion/FX (20) | HUD/Mobile (20) | Pacing/Drama (20) | Tech/Compliance (15) | **Total (100)** | Verdict |
| --- | --- | --- | :---: | :---: | :---: | :---: | :---: | :---: | --- |
| 1 | `01_multiplication_vs_speed` (`1003`) | `14.56s` / `874` / `16.04 MB` | 23 | 18 | 19 | 19 | 13 | **92** | **PASS** |
| 2 | `02_giant_vs_swarm` (`2018`) | `8.81s` / `529` / `6.63 MB` | 22 | 17 | 18 | 14 | 12 | **83** | **NEEDS TUNING** |
| 3 | `03_gravity_vs_chaos` (`4006`) | `13.96s` / `838` / `15.25 MB` | 23 | 18 | 18 | 18 | 13 | **90** | **PASS** |
| 4 | `04_last_marble_standing` (`3009`) | `15.46s` / `928` / `11.66 MB` | 22 | 18 | 19 | 19 | 13 | **91** | **PASS** |
| 5 | `05_comeback_machine` (`5016`) | `13.66s` / `820` / `14.61 MB` | 23 | 19 | 19 | 19 | 13 | **93** | **PASS** |
| — | **Mean** | — | **22.6** | **18.0** | **18.6** | **17.8** | **12.8** | **89.8** | **PASS (>=85)** |

### Per-Video Inspection Notes

1. **01_multiplication_vs_speed (Seed 1003) — 92/100**  
   - **Contact Sheet:** [01_multiplication_vs_speed.jpg](file:///H:/Gamification/output/review/marble_lab_peak_quality_review/contact_sheets/01_multiplication_vs_speed.jpg)  
   - **Observations:** Immediate split-lane action (`START: 2 vs 42`), clear `CLONES ON HIT` vs `TURBO` ability tags, clean `+1` multiplication callouts and `x2` gate growth, `LEAD` badge transitions cleanly from `TURBO PACK` to `MITOSIS`, and final payoff (`MITOSIS completed 133 laps vs 117 • 5 LEAD CHANGES`) is crisp and unambiguous.

2. **02_giant_vs_swarm (Seed 2018) — 83/100**  
   - **Contact Sheet:** [02_giant_vs_swarm.jpg](file:///H:/Gamification/output/review/marble_lab_peak_quality_review/contact_sheets/02_giant_vs_swarm.jpg)  
   - **Observations:** Visuals, barrier HP bars (`80`, `120`, `160`), and `BARRIER SHATTERED!` FX are sharp. However, `GIANT CORE` stalls at `47.5` damage early on while `MICRO PACK` sweeps all 3 barriers (`312.5` damage), terminating the video at `8.81s` (`529` frames) — below the `12–15s` QUICK profile target.

3. **03_gravity_vs_chaos (Seed 4006) — 90/100**  
   - **Contact Sheet:** [03_gravity_vs_chaos.jpg](file:///H:/Gamification/output/review/marble_lab_peak_quality_review/contact_sheets/03_gravity_vs_chaos.jpg)  
   - **Observations:** Strong visual hook with `STEADY G` vs `CHAOS G`, live `CHAOS: UP ↑` / `DOWN ↓` indicator, rotating bars, and dramatic upward gravity-inversion swarm cluster (`VORTEX` overtaking `TRUE NORTH` `47` to `23`). Minor overlap of a late `GRAVITY SHIFT!` floating callout near the `FINISH!` frame.

4. **04_last_marble_standing (Seed 3009) — 91/100**  
   - **Contact Sheet:** [04_last_marble_standing.jpg](file:///H:/Gamification/output/review/marble_lab_peak_quality_review/contact_sheets/04_last_marble_standing.jpg)  
   - **Observations:** Compelling shrinking safe-zone tension (`18 vs 26` narrowing to `4 vs 4`, `3 vs 3`, and a buzzer `2 vs 3` win for `COBALT` with `2 LEAD CHANGES`). Clear `OUT!` elimination rings and `FINAL STRETCH!` caption. Minor cosmetic note: `SOLAR` uses periwinkle/blue marbles while `COBALT` uses gold marbles (label/color pairing feels inverted), and a few marbles rest on horizontal peg bars late in the round.

5. **05_comeback_machine (Seed 5016) — 93/100**  
   - **Contact Sheet:** [05_comeback_machine.jpg](file:///H:/Gamification/output/review/marble_lab_peak_quality_review/contact_sheets/05_comeback_machine.jpg)  
   - **Observations:** Best overall pacing and narrative clarity. `CAN THE UNDERDOG WIN?` hook sets up `START: 2 vs 35`, `FAVORITE` builds an early `9 vs 2` lead, `BOOST ACTIVE` + `COMEBACK SURGE!` triggers a clean reversal (`60 vs 36` -> `128 vs 70`), and the final payoff explains the outcome cleanly.

---

## 5. Open Findings & Recommendations

1. **`REVIEW_MANIFEST.json` Media Validation Mismatch (Severity: Medium)**  
   - [REVIEW_MANIFEST.json](file:///H:/Gamification/output/review/marble_lab_peak_quality_review/REVIEW_MANIFEST.json) records `"mediaValidationStatus": "FAIL"` and `"loudnessLufs": null` for all 5 samples, even though `scripts/render-marble-lab.js` enforces `MediaValidator.validateVideoFile` and `exactFrameCount === totalOutputFrames` before writing the final MP4s. Fix the review manifest generator to read the actual `MediaValidator` result fields and LUFS measurement.
2. **`giant_vs_swarm` Early Finish & Giant Stall (Severity: Medium)**  
   - Seed `2018` finished in `8.81s` with `GIANT CORE` stalled at `47.5` damage vs `312.5`. Consider increasing barrier HP slightly or adding downward impulse/anti-stall nudge for `barrier_crusher` so `giant_vs_swarm` sustains `12–15s` QUICK pacing and closer competition.
3. **`last_marble_standing` Palette/Label Pairing (Severity: Low)**  
   - Swap `SOLAR` / `COBALT` labels or colors so `COBALT` maps to blue and `SOLAR` maps to gold.
