# Marble Lab V5 — experience direction

Stacked on PR #3 at ceb6457. Main is untouched. This is an opt-in level experiment and a production/presentation upgrade, not a new physics revision.

## Reuse and composition

- Existing V4 reactive tile factory, ball pool, collision response, materials, FXEngine, NarrativeDirector, EditorialEngine and AudioDirector remain authoritative.
- CameraDirector owns mobile projection, survival focus and course projection. HUDRenderer owns the classic V4 profile and new cinematic typography. mobile-experience.js is a compatibility delegate. Legacy pre-V4 paths remain for regression safety.
- The 4,200-unit factory course reuses press, motor, spring and brittle primitives. Three spatial chambers have distinct compositions and stage boundaries. Both lanes retain their existing competition rules (most completed runs in the time limit). Balls recycle after completing a lap, so this is not a single-pass race. Stage milestone events mark actual progress, not scripted advancement. The grid covers the entire course.
- Course framing tracks the advancing pack at full lane width, smooths scroll movement and displays offscreen population counts. It can crop distant participants; the scoreboard is authoritative.
- The cinematic HUD uses the bundled Inter font, flat score strips, readable kinetic opening/result/event typography, real values, and no duplicate overlay. Motion changes scale, offset and opacity, not scores. Classic presentation is still selectable.
- The existing original procedural score supports off/subtle/full. Subtle uses 0.28 gain for both dry and reverb music buses. SFX and finish cues remain event-driven. Encoded mastering still uses existing limiter and loudness verification. No copyrighted tracks are bundled.

## Production guardrails

Frame transport validates JPEG boundaries, bounded request size and sequential frame index before writing to encoder. It waits for a complete stream write; rejects missing, duplicate or concurrent frames. The browser checks for a nearly blank canvas and resets context where available. FFmpeg scans the final bitstream for black intervals, including single-frame events. No specific root cause for V4 black frames has been established; these measures prevent accepting such outputs. Cinematic mode disables the opening-frame crossfade so the winner stays visible.

Evidence records presentation, music policy, frame sequence proof, black-frame scan and course camera diagnostics. The six-sample packager rejects mixed source revisions and expects five classic arena modes plus one factory course, all cinematic, with supplemental artifacts. Human playback/listening review remains required.

## Executed isolated simulation experiment

10 seeds 1026–1035, using actual fetched JS modules with a CommonJS V8 loader. 10/10 event histories and competition traces reproduced; 10/10 cameras visited all three chambers and traversed approximately 2850 world units with exact visible/offscreen population accounting. Four passed heuristic qualification:

| Seed | Planned duration | Final score |
| --- | ---: | --- |
| 1026 | 14.16s | 44–39 |
| 1029 | 13.96s | 55–50 |
| 1031 | 16.36s | 57–55 |
| 1032 | 15.86s | 64–59 |

Remaining six failed due to one-sided races, late contest or draw. These are not audience metrics. Use actual rendered samples to judge whether scrolling is more engaging.

## Reproduce

```sh
npm ci
npm run games:sync -- --check
npm run test:marble-lab-v5
npm run test:marble-lab-v4
npm run test:marble-lab-v3
npm run test:marble-lab-quality
node test/audio_director.test.js
node test/editorial_engine.test.js
node test/visual_camera.test.js
node test/analytics_engine.test.js
npm run qualify:marble-lab -- --mode multiplication_vs_speed --seed 1026 --count 30 --profile QUICK --experience factory_run
node scripts/render-marble-lab.js --mode multiplication_vs_speed --seed 1031 --profile QUICK --experience factory_run --presentation cinematic --music subtle --strict-quality
```

For controlled comparison render the same seed in arena mode and compare separately qualified candidates. Change only one presentation factor at a time: --presentation classic/cinematic, --music off/subtle/full, --experience arena/factory_run. Do not interpret different outcomes across physical layouts as a typography A/B test. Use existing YouTubeCSVImporter, AnalyticsEngine and ExperimentTracker with actual Studio metrics and consistent observation windows; no synthetic retention forecasts. Upload only manually after review.

For the six-sample review, pass five arena evidence paths and one factory_run evidence path to the existing packaging script with --experience-review --artifacts-dir DIR. Use the same clean git source revision for every render. Include raw tests, benchmarks, six contact sheets, audio audit, comparison sheets and source diff. Create a portable ZIP using forward-slash entries. Inspect actual full-motion and mobile playback. Do not merge on simulated evidence alone.

## Limitations

No new Chromium MP4 or audio listening review was performed here. Local GitHub checkout is blocked by DNS. The native Node test suite needs execution in the IDE. This prototype uses continuous lap recycling, not a single-pass final race; other modes retain static geometry. No claim of photorealism, measured retention improvement, or complete removal of historical compatibility branches. Further art direction should be based on actual exported samples and viewer data, not more speculative frameworks.

## Kinetic typography and analytics identity

Word-level motion uses staggered, immediately legible words. The HUD holds one meaningful event caption instead of resetting on every collision and animates score emphasis without changing numbers. Population counts remain distinct from lap counts. `--hook-style simple_competition|unexpected_mechanics|direct_prediction` selects a truthful hook; filenames identify the variant. The manual analytics bridge uses existing YouTubeCSVImporter and AnalyticsEngine rather than a new measurement framework. Run `node scripts/analyze-marble-lab-experiment.js studio.csv publications.json report.json`. Map each real YouTube video ID to its exact evidence JSON using `[{"videoId":"ACTUAL_ID","evidence":"relative/path.json"}]`; do not invent IDs. Same-seed ambiguous history is no longer joined by seed. All comparisons are observational.

Final production comparison policy: both HUD profiles disable the reset crossfade so the ending is held constant during an arena typography comparison. Factory course requires the cinematic HUD with explicit offscreen visibility ledger. The FFmpeg blackdetect threshold was tested on the six supplied V4 MP4s: five black intervals detected across multiplication, gravity and comeback, and no intervals in the three remaining samples. A synthetic 50 ms black interval was also detected.

## V5 Swarm Verification & Black-Frame Root Cause (Resolved)

- **Root Cause of Chrome `Blank canvas frame` / Black Intervals:** Isolated in Chrome `page.evaluate` on `multiplication_vs_speed` seed `1027` (`frame 786`) and `split_vs_shield` seed `6002` (`frame 777`). `MarbleLabMachineRenderer.mount()` drew a 5-turn zig-zag coiled spring with default `ctx.lineJoin = 'miter'` over small (`1–1.6px`) displacements, generating ultra-acute ~175° hairpins that caused Chrome's Skia GPU path tessellator to drop the frame buffer (`lit=0`) for the remainder of the frame sequence. Fixed in `games/marble-lab/rendering/machine-renderer.js` by setting `ctx.lineJoin = 'round'`, requiring `dist >= 4.0`, and bounding `amp = Math.min(r * 0.30, dist * 0.40)`.
- **AAC True-Peak Ceiling:** Tightened post-resample `alimiter` in `scripts/render-marble-lab.js` (`limit=0.65`) so heavy `giant_vs_swarm` impacts + `subtle` music stay safely below `-1.0 dBTP`.
- **Verified Test Suites:** `games:sync -- --check`, `lock:verify`, `test:marble-lab-v5` (`19/19`), `test:marble-lab-v4` (`34/34`), `test:marble-lab-v3` (`12/12`), `test:marble-lab-quality` (`13/13`), `test:registry`, `test:adapters`, `test:scenarios`, `audio_director`, `editorial_engine`, `visual_camera`, `analytics_engine`, `narrative_director`, `concept_intelligence`, `marble_lab_physics`, `integration_e2e`, and `performance_benchmark` all PASS.
- **8 Strict-Quality V5 MP4s (`1080x1920 @ 60fps`, `cinematic`, `music: subtle`, `0` black intervals):**
  - `multiplication_vs_speed` (`1027`, `arena`): `14.80s`, `197–139`, `-12.9 LUFS`, `-6.6 dBTP`
  - `multiplication_vs_speed` (`1031`, `factory_run`): `16.40s`, `57–55`, `-12.8 LUFS`, `-3.8 dBTP`
  - `giant_vs_swarm` (`2003`, `arena`): `14.80s`, `623.8–605.7`, `-13.7 LUFS`, `-2.8 dBTP`
  - `gravity_vs_chaos` (`4021`, `arena`): `13.90s`, `37–33`, `-13.4 LUFS`, `-3.3 dBTP`
  - `last_marble_standing` (`3006`, `arena`): `12.20s`, `1–0`, `-14.0 LUFS`, `-3.3 dBTP`
  - `comeback_machine` (`5024`, `arena`): `13.80s`, `98–97`, `-12.7 LUFS`, `-4.1 dBTP`
  - `impossible_gate` (`7011`, `arena`): `16.30s`, `7–3`, `-14.1 LUFS`, `-4.2 dBTP`
  - `split_vs_shield` (`6002`, `arena`): `14.50s`, `4–2`, `-13.9 LUFS`, `-3.5 dBTP`