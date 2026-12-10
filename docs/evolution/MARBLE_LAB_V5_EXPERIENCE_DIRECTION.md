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

Final production comparison policy: both HUD profiles disable the reset crossfade so the ending is held constant during an arena typography comparison. Factory course requires the cinematic HUD with explicit offscreen visibility ledger. The FFmpeg blackdetect threshold was tested on the six supplied V4 MP4s: five black intervals detected across multiplication, gravity and comeback, and no intervals in the three remaining samples. A synthetic 50 ms black interval was also detected. This does not identify the original cause of the V4 corruption.