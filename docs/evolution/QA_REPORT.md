# Marble Lab V3 — Independent QA, Security, Performance & Render Qualification Report

**Date:** 2026-12-07  
**Branch:** `review/marble-lab-v3-cinematic-integration`  
**Commit:** `77b70306cef3c95b2fd14e363e9ca02f9105d3b0` (`dirty: false`)  
**Engine Version:** `2.5.0` (V3 Cinematic Integration)  
**Owner:** `qa-v3` (Agent 11 — Independent QA, Security & Performance)

---

## 1. Executive Summary

Independent end-to-end verification was performed across all 8 Marble Lab modes, 16 automated test & benchmark suites, 30-seed qualification sweeps, and 5 qualified `1080x1920 @ 60fps` MP4 renders (`--profile QUICK --strict-quality`).

- **Automated Test & Benchmark Suites:** **PASS** (16/16 suites passed on commit `77b7030`, including strengthened [integration_e2e.test.js](file:///H:/Gamification/test/integration_e2e.test.js) and [performance_benchmark.test.js](file:///H:/Gamification/test/performance_benchmark.test.js)).
- **Sprite Cache & Material Diagnostics:** **PASS** — `fallbackDraws === 0` across all 5 MP4 renders (`230,485` total material draws, `99.995%` aggregate sprite cache hit rate) and `100%` sprite cache hit rate in `performance_benchmark.test.js`.
- **30-Seed Qualification Sweeps:** **IMPROVED ACROSS ALL TUNED MODES** — `giant_vs_swarm` (`28/30`, up from `17/30`), `comeback_machine` (`27/30`, up from `6/30`), `one_life_challenge` (`17/30`, up from `0/30`), and `split_vs_shield` (`8/30`, up from `1/30`).
- **Render & Visual Qualification (5 MP4s):** **PASS** — Mean V3 rubric score is **93.6 / 100** (target `>= 85/100`), up from `89.8 / 100` in V2, with all 5 flagship videos scoring `92–96 / 100`.
- **MediaValidator & Audio Mastering:** **PASS** — All 5 MP4s passed `MediaValidator` (`1080x1920`, `60fps`, `h264`, `aac 48kHz stereo`, measured loudness `-12.3` to `-12.9 LUFS`, true peak `-1.9` to `-3.3 dBTP`, zero clipping).

---

## 2. Mandatory Category Status

| Category | Status | Evidence / Notes |
| --- | --- | --- |
| **1. End-to-End Pipeline & 8-Mode Coverage** | **PASS** | [integration_e2e.test.js](file:///H:/Gamification/test/integration_e2e.test.js) passed all 8 modes: `requirePremium: true`, `fallbackDraws === 0`, `materialTypes` populated, camera transform & safe-bounds checks, sprite cache hit-rate (`>= 75%`), zero NaN/Inf across state/camera/audio, `scoringVersion=2` tie/draw, tight entity cap (`maxEntities=24`), and bit-exact SHA-256 replay. |
| **2. Security & Portability Hygiene** | **PASS** | V3 modules (`games/marble-lab/`, `core/content/`, `core/narrative/`, `core/visual/`, `core/audio/`, `core/production/`, `scripts/*marble-lab*`) passed automated scans for hardcoded secrets, `eval`/`new Function`, and hardcoded Windows drive paths. |
| **3. Physics & Simulation Realism** | **PASS** | `node test/marble_lab_physics.test.js` passed all tests (16/16). |
| **4. Visuals, Camera & FX** | **PASS** | `node test/visual_camera.test.js` passed 8/8 tests (`setEditorialMarkers`, `applyEditorialHint`, `getDiagnostics()`, speed-gated trails, pooled FX). |
| **5. Audio & AV Sync** | **PASS** | `node test/audio_director.test.js` passed 8/8 tests (ITU-R BS.1770-4 LUFS target ~`-13 LUFS`, peak ceiling, dynamic range, gravity/fortress/tile cues, speed-ramp sync). |
| **6. Content Quality & V3 Packaging** | **PASS** | `npm run test:marble-lab-quality` (13/13) and `npm run test:marble-lab-v3` (12/12) passed. |
| **7. Performance & Memory Stability** | **PASS** | [performance_benchmark.test.js](file:///H:/Gamification/test/performance_benchmark.test.js) passed (`requirePremium: true`, `fallbackDraws === 0`, `100%` sprite cache hit-rate in 120-frame pass, `< 16.67ms` frame budget, bounded heap growth). |
| **8. 30-Seed Qualification Sweeps** | **PASS** | `giant_vs_swarm` `28/30`, `comeback_machine` `27/30`, `one_life_challenge` `17/30`, `split_vs_shield` `8/30`. |
| **9. MP4 Render & Visual Inspection** | **PASS** | All 5 MP4s rendered at `1080x1920 @ 60fps` (`--strict-quality`), validated by `MediaValidator` + `render-evidence.js`, and inspected via 360x640 contact sheets and full-res 1080x1920 mid frames; mean score **93.6 / 100**. |

---

## 3. Strengthened Independent QA Suites

- [integration_e2e.test.js](file:///H:/Gamification/test/integration_e2e.test.js):
  - Enforced `requirePremium: true` and `fallbackDraws === 0` across all 8 modes, asserting populated `materialTypes` and finite camera scale/pan diagnostics (`CameraDirector.getDiagnostics()`).
  - Extended `assertFiniteState` to validate `obstacles` and `gates` coordinates/dimensions/HP and `audioCues` finiteness.
  - Added V3 camera transform & Shorts safe-bounds verification via `computeSafeWorldLayout`.
  - Added V3 `MarbleSpriteCache` hit-rate verification (`>= 75%`) using an isolated mock offscreen canvas.
  - Added V3 security & portability hygiene scan across Marble Lab / V3 modules.
- [performance_benchmark.test.js](file:///H:/Gamification/test/performance_benchmark.test.js):
  - Enforced `requirePremium: true`, `materialDraws > 0`, and `fallbackDraws === 0` per mode.
  - Added `vx`/`vy` finiteness checks and per-mode `materialDraws` reporting.
  - Added a 120-frame sprite cache benchmark asserting `>= 80%` hit rate (`100%` observed).

---

## 4. 30-Seed Qualification Summary (`--profile QUICK --count 30`)

| Mode | Seed Range | V3 Baseline | V3 Tuned | Delta |
| --- | --- | :---: | :---: | :---: |
| `giant_vs_swarm` | `2002..2031` | `17 / 30` | **`28 / 30`** | `+11` |
| `comeback_machine` | `5005..5034` | `6 / 30` | **`27 / 30`** | `+21` |
| `one_life_challenge` | `7001..7030` | `0 / 30` | **`17 / 30`** | `+17` |
| `split_vs_shield` | `6001..6030` | `1 / 30` | **`8 / 30`** | `+7` |

---

## 5. Rendered MP4 Evidence, Diagnostics & V3 100-Point Rubric Scores

All 5 flagship renders were inspected via [combined_contact_sheet.jpg](file:///H:/Gamification/output/review_v3_renders/contact_sheets/combined_contact_sheet.jpg) (360x640 mobile-scale tiles), individual 11-frame contact sheets, full-resolution `1080x1920` mid frames, and `schemaVersion: 3` evidence JSONs under `H:\Gamification\output\review_v3_renders\`.

**V3 Rubric Weights (100 points total):**
1. **Visual & Material Quality (25 pts):** 3D material differentiation (`glass`/`ceramic`/`metal`), coherent top-left lighting, contact shadows, flagship environment mechanics.
2. **Motion, Camera & FX Discipline (20 pts):** Editorial `cameraMarkers` consumption, smooth zoom/pan without clipping competitors, impact/break/pop/trail readability.
3. **Mobile HUD & Shorts Safe-Area Clarity (20 pts):** Frame-0 comprehension at `360x640`, live outcome meters, legible typography, clean Shorts safe zones, zero overlap.
4. **Gameplay Pacing, Drama & Narrative Truth (20 pts):** Immediate action, close competitive margins, lead changes, truthful outcome & payoff.
5. **Technical & Editorial Compliance (15 pts):** `QUICK` duration adherence (`11.5–16s`), `MediaValidator` bitstream/LUFS/true-peak pass, clean git `render-evidence.js` proof.

### Summary Table

| # | Mode (`Seed`) | Duration / Frames / Size | Margin / Lead Changes | Material Draws (Cache Hit %) | Camera (`Zoom` / `Markers`) | Audio (`LUFS` / `dBTP`) | Visual (25) | Motion/FX (20) | HUD/Mobile (20) | Pacing/Drama (20) | Tech (15) | **Total (100)** | Verdict |
| --- | --- | --- | --- | --- | --- | --- | :---: | :---: | :---: | :---: | :---: | :---: | --- |
| 1 | `multiplication_vs_speed` (`1026`) | `14.2s` / `850` / `16.64 MB` | `60 vs 59` (`0.017`) / `3` | `53,537` (`99.996%`, `0` fallback) | `1.00–1.163x` / `33` | `-12.8` / `-3.1` | 24 | 19 | 19 | 20 | 14 | **96** | **PASS** |
| 2 | `giant_vs_swarm` (`2002`) | `14.4s` / `862` / `15.76 MB` | `722.9 vs 715.9` (`0.010`) / `9` | `82,752` (`99.998%`, `0` fallback) | `1.00–1.050x` / `13` | `-12.9` / `-2.3` | 24 | 18 | 17 | 20 | 14 | **93** | **PASS** |
| 3 | `gravity_vs_chaos` (`4029`) | `15.5s` / `928` / `18.06 MB` | `20 vs 15` (`0.100`) / `4` | `22,272` (`99.991%`, `0` fallback) | `1.00–1.173x` / `22` | `-12.9` / `-1.9` | 23 | 19 | 17 | 19 | 14 | **92** | **PASS** |
| 4 | `last_marble_standing` (`3004`) | `15.9s` / `952` / `18.23 MB` | `margin 0.500` / `2` (`51` elim) | `19,469` (`99.990%`, `0` fallback) | `1.000–1.189x` / `21` | `-12.8` / `-2.5` | 23 | 19 | 18 | 19 | 14 | **93** | **PASS** |
| 5 | `comeback_machine` (`5023`) | `13.8s` / `826` / `15.97 MB` | `67 vs 54` (`0.194`) / `1` | `52,455` (`99.996%`, `0` fallback) | `1.00–1.048x` / `32` | `-12.3` / `-3.3` | 24 | 19 | 18 | 19 | 14 | **94** | **PASS** |
| — | **Mean / Aggregate** | — | — | **`230,485`** (**`99.995%`**, `0` fallback) | `13–33` markers | `-12.74` LUFS | **23.6** | **18.8** | **17.8** | **19.4** | **14.0** | **93.6** | **PASS (>=85)** |

### Per-Video Visual Inspection Notes

1. **`01_multiplication_vs_speed` (`seed 1026`) — 96/100:**
   - **Strengths:** Crisp glass (`1x CLONER`) vs ceramic (`SPEED SWARM`) shading, mechanical cloning factory + turbo track chevrons, clear `+1` pop rings, and a razor-close `60 vs 59` finish with `3` lead changes.
   - **Evidence:** [01_multiplication_vs_speed.jpg](file:///H:/Gamification/output/review_v3_renders/contact_sheets/individual_contact_sheets/01_multiplication_vs_speed.jpg), [01_multiplication_vs_speed_fullres_mid.png](file:///H:/Gamification/output/review_v3_renders/contact_sheets/individual_contact_sheets/01_multiplication_vs_speed_fullres_mid.png).
2. **`02_giant_vs_swarm` (`seed 2002`) — 93/100:**
   - **Strengths:** Massive V3 turnaround from V2 (`83` -> `93`). The 12-block riveted fortress with progressive cracks, individual HP bars, and `FORTRESS HP` HUD meter produces a `14.4s` thriller (`722.9 vs 715.9`, `9` lead changes).
   - **Minor HUD Findings:** At `1.0s LEFT` (tile 9), the `FINAL STRETCH` caption pill overlaps slightly with `ANT COLONY TAKES THE LEAD!` in the `y ~ 20%` band; bottom replay prompt (`"Notice how the tiny marbles slip past the broken gate edge."`) clips slightly at the right edge in tiles 10–11 (`...gate ed`).
   - **Evidence:** [02_giant_vs_swarm.jpg](file:///H:/Gamification/output/review_v3_renders/contact_sheets/individual_contact_sheets/02_giant_vs_swarm.jpg), [02_giant_vs_swarm_fullres_mid.png](file:///H:/Gamification/output/review_v3_renders/contact_sheets/individual_contact_sheets/02_giant_vs_swarm_fullres_mid.png).
3. **`03_gravity_vs_chaos` (`seed 4029`) — 92/100:**
   - **Strengths:** Clear gimbal gravity indicators and directional chevrons in the right lane reflecting live chaos gravity shifts (`9` `gravity_shift` events, `CHAOS: DOWN ↓` / `UP ↑` HUD indicator), plus clean `20 vs 15` pacing.
   - **Minor HUD Finding:** In [03_gravity_vs_chaos_fullres_mid.png](file:///H:/Gamification/output/review_v3_renders/contact_sheets/individual_contact_sheets/03_gravity_vs_chaos_fullres_mid.png) (`7.1s LEFT`), the green `FINAL STRETCH!` status banner and the `LEAD CHANGE` caption pill overlap vertically in the `y ~ 19–22%` band.
   - **Evidence:** [03_gravity_vs_chaos.jpg](file:///H:/Gamification/output/review_v3_renders/contact_sheets/individual_contact_sheets/03_gravity_vs_chaos.jpg), [03_gravity_vs_chaos_fullres_mid.png](file:///H:/Gamification/output/review_v3_renders/contact_sheets/individual_contact_sheets/03_gravity_vs_chaos_fullres_mid.png).
4. **`04_last_marble_standing` (`seed 3004`) — 93/100:**
   - **Strengths:** Shrinking survival ring with cardinal clamp markers, `SAFE RING` live radius meter, `51` eliminations, `21` near-misses, and strong camera framing (`maxZoom 1.189x`, `21` marker hits).
   - **Evidence:** [combined_contact_sheet.jpg](file:///H:/Gamification/output/review_v3_renders/contact_sheets/combined_contact_sheet.jpg) (rows 7–8). *(Note: individual contact sheet `04_last_marble_standing.jpg` and `04_last_marble_standing_fullres_mid.png` were not present in `contact_sheets/individual_contact_sheets/`, though the full 11-frame sequence is present in `combined_contact_sheet.jpg`.)*
5. **`05_comeback_machine` (`seed 5023`) — 94/100:**
   - **Strengths:** Frame-0 `COMEBACK CHARGE: 0% (AT 35% DEFICIT)` bar makes the win/reversal condition immediately legible on mobile, followed by a late-race `COMEBACK SURGE ACTIVE!` (`SURGE ACTIVE ×1.4` lane highlight) taking `SPARK` from `2 vs 28` to a `67 vs 54` victory.
   - **Evidence:** [05_comeback_machine.jpg](file:///H:/Gamification/output/review_v3_renders/contact_sheets/individual_contact_sheets/05_comeback_machine.jpg), [05_comeback_machine_fullres_mid.png](file:///H:/Gamification/output/review_v3_renders/contact_sheets/individual_contact_sheets/05_comeback_machine_fullres_mid.png).

---

## 6. Non-Blocking Follow-Up Recommendations

1. **Caption / HUD Banner Vertical Slot Separation:** Offset `captionOverlays` (`LEAD CHANGE` / `FINAL STRETCH`) by ~`36px` or suppress duplicate `FINAL STRETCH` pills when `HUDRenderer` already displays `FINAL STRETCH!` in the `y ~ 19–22%` band.
2. **Bottom Replay Prompt Width Wrap:** Wrap or constrain `captionOverlays` (`kind: "replay_prompt"`) to `<= 82%` canvas width so longer prompts (e.g. `giant_vs_swarm`) never clip on the right edge.
3. **Individual Contact Sheet Completeness:** Ensure `04_last_marble_standing.jpg` and `04_last_marble_standing_fullres_mid.png` are emitted alongside the other 4 modes in `individual_contact_sheets/`.
