# Marble Lab V6 — feature-freeze refinement

Base PR #4 at 90af6b3. No new physics, game modes, materials framework or publishing system. Main unchanged.

## Component ownership and evidence of reuse

| Component | Observed consumer | Decision |
| --- | --- | --- |
| ConceptGenerator, ConceptSchema | studio, render CLI, qualification | Keep; studio explicitly selects revision 4 and no longer invents fallback concepts |
| MarbleLabAdapter, mechanics, simulation, reactive-tiles | manifest/registry, render CLI | Keep all authoritative rules |
| CameraDirector | renderer, shared visual API | One owner of markers and camera hints, correct video time forwarding |
| HUDRenderer | renderer, studio | Single production caption owner, neutral winner wording, honest target fallback, restrained score pop |
| FXEngine | renderer and existing tests | Keep; suppress duplicate callouts only in V4 presentation, reuse adaptive trail stride |
| MarbleLabMaterials, MachineRenderer | browser manifest, premium renderer | Keep; cull out-of-view ball artwork only; no physics culling |
| mobile-experience.js | V4/V5 compatibility tests/imports | Removed in the repo-hygiene cleanup: only tests imported it, and they now call `CameraDirector`/`HUDRenderer` directly |
| NarrativeDirector, EditorialEngine, TimelineExporter | render CLI and studio | Keep generic APIs; remove unreachable CLI crossfade and bottom-caption painter, since the CLI disables crossfade and the shared HUD owns text |
| AudioDirector | canonical Marble Lab export | Keep; forward explicit music policy |
| audio-mixer, premium-mixer | AudioDirector and generic render-manager | Keep: these are not dead merely because the Marble Lab CLI takes another path |
| src/audio_generator.js | default-branch code search found history document only; old public import contract | Removed in the repo-hygiene cleanup (no callers); use `core/audio/audio-mixer.js` |
| WebAudioSynthesizer | studio | Keep; correct comeback preview cue (not victory) |
| render-manager | render.js, worker, orchestrator, shared browser/server helpers | Keep; generic duration-based clips have a different contract from canonical editorial output |
| MediaValidator, frame-transport | render CLI | Keep all validation safeguards |
| AnalyticsEngine, YouTubeCSVImporter, ExperimentTracker | analytics scripts/studio | Keep; no invented audience data |
| src/engine.js, renderer.js, game_adapter.js, ai_director.js, production_orchestrator.js, production_proof_pipeline.js, sound.js | historical import facades | Kept here at V6. Removed later in the repo-hygiene cleanup once no repo code, npm script, workflow or browser page used them; see `src/README.md` for canonical paths |
| qualification and review scripts | package scripts | Keep; complete eight-slot manifest, per-sample evidence, named contact sheets and measured timings |

This is a targeted source audit, not proof that every statement in the repository is reached at runtime. A literal reference can be dead, and a dynamic reference can be missed. The new read-only audit inventories tracked modules with inbound reference evidence; do not automatically remove flagged candidates. Archive only after inspecting dynamic registration, browser globals, external entry points, tests and locked games. Git preserves removed code without adding duplicate executable archive files.

## Refinement

- The studio now generates V4 concepts and uses the same default cinematic renderer as export. Concept generation failures are shown instead of fabricated previews. The studio still previews simulation, not the final editorial timeline or encoded audio.
- No more plural WINS errors in Marble Lab result headlines; target modes explicitly describe the time-limit fallback.
- Opening population appears in the headline once; scores/competitor names use the existing strip. Ordinary score movement is smaller. World effects no longer repeat editorial text. Static recessed floor shading improves physical depth. Actual quality still requires pixel/playback inspection.
- Camera preserves both lanes horizontally and clamps scroll to world bounds. The main-pack percentile moves from 18% to 36% from the front. This is a presentation-only change, not artificial physical delay. Factory Run retains lap recycling.
- Removed the export's unreachable crossfade and overlay implementation, while generic editorial APIs remain supported elsewhere.
- Export records actual Node elapsed/render time, throughput, end-of-render RSS and heap, and encoder. These are not browser peak-memory benchmarks. CLI rejects unknown flags, invalid numeric suffixes and missing values.
- Review packager now expects eight samples under --experience-review; historical five-slot mode retained. It includes competition traces, actual loudness/peak, measured render performance, all artifact hashes and named contact sheets. It rejects duplicate or unsafe supplemental names. Raw test logs and listening review are still supplied by local execution.

## Isolated simulation evidence

Executed current V5/V6 fetched JS modules in an isolated V8 loader. Six runs: Factory Run 1031 (57–55) and 1026 (44–39), Multiplication 1027 (197–139), Comeback 5024 (98–97), Survival 3006 (1–0), Giant 2003 (623.8–605.7). All passed current preflight and reproduced identical event and competition traces. Sim-time camera trial (not encoded video):
- 1031: previous final 732/888 ticks, proposed 406/888; visible population average 39%→42%; full 2849-unit travel.
- 1026: previous final 588/756 ticks, proposed 383/756; visible population average 44%→47%; 2846-unit travel.
These are simulation-time samples, not output-frame counts. No change to physical results. Need actual full-motion review for camera oscillation and shot coherence.

## Local release gates

```sh
npm ci
npm run games:sync -- --check
npm run lock:verify
npm run audit:components -- output/component-audit.json
npm run test:marble-lab-v5
npm run test:marble-lab-v4
npm run test:marble-lab-v3
npm run test:marble-lab-quality
npm run test:all
node test/audio_director.test.js
node test/visual_camera.test.js
node test/editorial_engine.test.js
node test/analytics_engine.test.js
node test/marble_lab_physics.test.js
node --expose-gc test/performance_benchmark.test.js
```

Capture raw logs; run individual suites if aggregate timeouts. Inspect the static audit report manually, particularly generic workers and runtime browser registration. Compare same seeds 1027, 5024, 3006 first. Then render the remaining five slots for the complete review with --strict-quality from the same clean commit. Name each contact sheet after its package video stem (01_multiplication_vs_speed, 02_giant_vs_swarm, 03_gravity_vs_chaos, 04_last_marble_standing, 05_comeback_machine, 06_multiplication_vs_speed_factory_run, 07_impossible_gate, 08_split_vs_shield). Use existing package:marble-lab-review with eight evidence paths and --experience-review --artifacts-dir DIR. Include actual raw test logs, seed reports, audio audit and comparison sheets.

Local GitHub clone is blocked by DNS in the review environment. Native Node tests, browser pixel inspection, real encoding, performance before/after and complete review ZIP have not been certified here. No actual audience metrics. PR remains draft and stacked; do not merge until dependencies and release gates pass. Generic render-manager remains a separate legacy duration contract; no silent routing of existing worker jobs through a different duration or outcome policy.

## Second V6 pass: modularization and dead-code cleanup

All sizes below count source lines including comments/blank lines and the terminal newline, for reproducibility with the remote inspection. No arbitrary LOC inflation or splitting by line number; boundaries follow responsibilities. The seven affected oversized files:

| Original module | Before | After | Extracted ownership |
| --- | ---: | ---: | --- |
| core/visual/hud-renderer.js | 1433 | 837 (approximately) | marble-hud.js (248), one retained legacy outcome-meter pair |
| core/audio/audio-director.js | 1079 | 891 | audio-mastering.js (205), pure stereo mastering and loudness analysis |
| games/marble-lab/engine/simulation.js | 1644 | 945 | collision-solver.js (727), collision/integration routines |
| games/marble-lab/rendering/renderer.js | 1567 | 570 | arena-art.js (496), obstacle-art.js (544) |
| index.html | 1532 | 335 before removal of six no-op script tags | studio/studio.js and studio/studio.css (478) |
| games/knife-hit/game-adapter.js | 1110 | 703 | rendering/game-art.js (431) |
| games/suika-game/game-adapter.js | 1019 | 641 | rendering/game-art.js (399) |

HUD outcome-meter methods were defined FOUR times with identical bodies. Only the final pair was reachable under JavaScript method semantics. Removed the earlier three pairs (about 360 lines); keep the final pair for historical presentation. The mobile HUD remains owned by HUDRenderer through explicit composition. Public imports and static entry points are retained. Collision and art functions receive the existing simulation/renderer instance explicitly and shared helper dependencies once, preserving call order and existing test hooks without duplicated implementations. Browser manifests and index script order include the extracted modules ahead of their consumers. Studio assets preserve relative font URLs. Six Node compatibility shims that were no-ops in the browser are no longer loaded by index.html; Node aliases are retained. Studio no longer invents a six-beat timeline or 80 replay score when no events exist; it builds the actual plan using the running concept, not the selected next concept. The audit now records line counts and reachability from known roots; isolated import cycles do not imply reachability. Aggregate tests include the previously omitted audio, visual, physics, editorial, analytics, narrative, concept, E2E and benchmark suites, with separable commands.

### Size exception

Remote inspection of all selected large source candidates (over 15 KB) found one remaining oversized file: games/multiplying-ball-race/engine/simulation.js (1127 lines). That entire game is explicitly locked by games/multiplying-ball-race/LOCK.json. It is intentionally unchanged, including lock data; refactoring it requires controlled golden-race requalification in a native checkout. Vendored/minified code and external game sources are outside this policy. This is not an exhaustive line-by-line proof for all source files below the selection threshold; run the complete tracked-source audit in the checkout.

### Executed equivalence checks

Against pre-refactor commit 3b4ae12, nine scenarios (all eight Marble Lab modes plus Factory Run) were simulated with actual fetched JS modules at 60 Hz, comparing sampled observations each second, complete event history, competition trace, final state and scores. All nine matched; no physics changes. Eight synthetic 360x640 Canvas drawing-command fixtures (one per mode) matched their pre-refactor commands exactly. Audio mastering matched sample-for-sample with the original implementation on 0, 4800 and 48000 stereo-sample inputs. Knife Hit seed 1337 (840 ticks, 8 mock-render samples) and Suika seed 1337 (672 ticks, 7 mock-render samples) matched previous observations, event histories, final results and mock drawing commands. Twenty browser-style scripts loaded in order without exceptions using isolated globals; no actual DOM/Chromium or encoded-media validation. These equivalence results verify targeted extraction behavior, not visual quality or universal execution coverage.

Native checkout remains blocked by DNS (git ls-remote retested). Full aggregate suites, repository-wide audit output, browser pixel playback, encoded video/audio checks and performance benchmarks are still release blockers. No new modes or mechanical capabilities. Keep draft until native qualification.

## Native V6 Qualification & Certification Results

Executed in the repository checkout on branch `review/marble-lab-v6-refinement` (Node `v22.23.2`, npm `10.9.8`, FFmpeg `7.1`, GPU `h264_nvenc`):

- **Fixes landed in `8e9984a`**:
  - `studio/studio.js`: wired `rec.rationale` from `ExperimentTracker.recommendNextExperiment()` and fixed `stepBtn` frame stepping (`mlSimTime`, `__mlOnFrame`, `__mlOnFinish`).
  - `index.html`: added `<link rel="icon" href="data:,">` so Chromium Studio loads with 0 console errors and 0 HTTP 404s.
  - `scripts/sync-studio-games.js`: preserved `index.html` EOL (`\r\n` vs `\n`) so `games:sync -- --check` passes on Windows and Linux.
  - `games/marble-lab/engine/collision-solver.js`, `games/knife-hit/`, `games/suika-game/`: added missing-factory/dependency guards, `totalKnives > 0` accuracy guard, and removed 2 dead locals (`dark`, `targetConfig`).
  - `test/marble_lab_content_quality.test.js`: aligned HUD winner assertion to `winner + ' — WINNER'`.
  - `test/v6_deterministic_equivalence.test.js`: added 22-case deterministic equivalence suite against pre-refactor `3b4ae12` (all 8 Marble Lab modes x2, Factory Run x2, Knife Hit x2, Suika x2) — **22/22 bit-exact pass**.
- **Native test & Studio gates**:
  - `npm run games:sync -- --check`: PASS
  - `npm run lock:verify`: PASS (`multiplying-ball-race v1.0.0`, 35 files + 3 golden races)
  - `npm run qualify`: PASS (12/12 gates)
  - `npm run test:games`, `npm run test:marble-lab`, `npm run test:subsystems`, `npm run test:core` (split part 1 + part 2): PASS
  - Chromium Studio verification (`studio/studio.js`, `studio/studio.css`, concept regen, 2x playback, 6 beats, 61 markers, 0 console/page/HTTP errors): PASS
- **8 Strict-Quality V6 Renders (`1080x1920 @ 60fps`, `cinematic`, `music: subtle`, `0` black intervals)**:
  - `01_multiplication_vs_speed` (`1027`, arena): `14.8s`, `1x CLONER` `197-139`, `-12.9 LUFS`, `-6.6 dBTP`, `10.3 fps`
  - `02_giant_vs_swarm` (`2003`, arena): `14.8s`, `COLOSSUS` `623.8-605.7`, `-13.7 LUFS`, `-2.8 dBTP`, `10.8 fps`
  - `03_gravity_vs_chaos` (`4021`, arena): `13.9s`, `STEADY` `37-33`, `-13.4 LUFS`, `-3.3 dBTP`, `10.6 fps`
  - `04_last_marble_standing` (`3006`, arena): `12.2s`, `SHADOWS` `1-0`, `-14.0 LUFS`, `-3.3 dBTP`, `10.6 fps`
  - `05_comeback_machine` (`5024`, arena): `13.8s`, `COMEBACK` `98-97`, `-12.7 LUFS`, `-4.1 dBTP`, `10.1 fps`
  - `06_multiplication_vs_speed_factory_run` (`1031`, `factory_run`): `16.4s`, `SPEED SWARM` `57-55`, `-12.8 LUFS`, `-3.8 dBTP`, `10.8 fps`
  - `07_impossible_gate` (`7011`, arena): `16.3s`, `LASER` `7-3`, `-14.1 LUFS`, `-4.2 dBTP`, `11.2 fps`
  - `08_split_vs_shield` (`6002`, arena): `14.5s`, `FRACTAL` `4-2`, `-13.9 LUFS`, `-3.5 dBTP`, `10.8 fps`
- **Review Package**: `output/review/marble_lab_v6_refinement_review.zip` (8 verified samples, contact sheets, `mobile_360x640_grid.jpg`, `AUDIO_AUDIT.md`, `seed_qualification`, `test_results`, `benchmarks`).
- **Remaining Visual Notes**: Mobile `360x640` grid and `factory_run` contact sheet show 0 black frames and crisp top/bottom HUDs; minor transient marble-over-micro-label overlap occurs on dense playfields (e.g. `POWER CHAMBER` / `FINAL DESCENT` dividers, brick HP, `px` gate width).
