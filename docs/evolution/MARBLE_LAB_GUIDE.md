# The Marble Lab — Developer & Operator Guide

**Status:** Single Source of Truth (Branch `review/marble-lab-v3-cinematic-integration`)  
**Game ID:** `marble_lab` (aliases: `marble-lab`, `marble_lab`, `marblelab`)  
**Resolution & Frame Rate:** `1080×1920` (9:16 vertical), `30` or `60` fps (default `60`)

---

## 1. Architecture & End-to-End Pipeline

The Marble Lab is a deterministic, seed-driven physics Shorts engine built on top of `core/` shared subsystems and `games/marble-lab/` game-specific modules. Every module shared between Node.js and the browser (`index.html`) uses the repository UMD pattern (`window.<Symbol>` + `module.exports = { <Symbol> }`).

```
ConceptGenerator (core/content/concept-generator.js)
  └─► ConceptSpec (validated by core/content/concept-schema.js)
        └─► MarbleLabAdapter (games/marble-lab/game-adapter.js)
              └─► MarbleLabSimulation (games/marble-lab/engine/simulation.js)
                    ├─► SimulationEvent[] + GameResult
                    ├─► NarrativeDirector + BeatDetector (core/narrative/*)
                    │     └─► NarrativePlan (6-beat arc, deadZones, replayScore)
                    └─► EditorialEngine (core/production/editorial-engine.js)
                          └─► EditorialTimeline (segments, coverFrameSeconds, markers)
                                ├─► evaluateQuality() (games/marble-lab/production/quality.js)
                                ├─► Headless Chrome + MarbleLabRenderer (games/marble-lab/rendering/renderer.js)
                                │     ├─► CameraDirector (core/visual/camera-director.js)
                                │     ├─► FXEngine (core/visual/fx-engine.js)
                                │     └─► HUDRenderer (core/visual/hud-renderer.js)
                                ├─► AudioDirector (core/audio/audio-director.js) + SoundProfiles
                                └─► FFmpeg Mux + MediaValidator (core/production/media-validator.js)
```

### Strict Layer Boundaries
- **Simulation (`games/marble-lab/engine/`)**: Pure deterministic physics and scoring. Never touches Canvas, DOM, `Math.random()`, or audio synthesis.
- **Visuals (`games/marble-lab/rendering/`, `core/visual/`)**: Read-only consumers of `observe()` state and `SimulationEvent[]`. Must never mutate simulation state or simulation `PRNG`; camera/FX randomness uses isolated `fxRng` instances.
- **Narrative & Editorial (`core/narrative/`, `core/production/`)**: Derive `NarrativePlan` and `EditorialTimeline` strictly from actual `SimulationEvent[]` (`verifiedTruth: true`). Speed ramps (`playbackRate`) alter presentation time (`videoTime`), never physics `dt`.
- **Audio (`core/audio/`)**: Remaps `SimulationEvent[]` through `TimelineExporter` so audio cues stay synchronized with speed-ramped video frames.

---

## 2. Interface Contracts

All contracts are defined in [INTERFACE_CONTRACTS.md](INTERFACE_CONTRACTS.md):

| Contract | Producer | Key Fields |
|---|---|---|
| `ConceptSpec` | `ConceptGenerator` | `id`, `version`, `series`, `mode`, `premise`, `curiosityQuestion`, `openingHook`, `competitors[]`, `rules`, `payoff`, `seed` |
| `SimulationEvent` | `MarbleLabSimulation` | `id` (`evt_000001`), `type`, `time` (simTime), `frame`, `teamId`, `x`, `y`, `intensity` (`0..1`), `lane` (`left`\|`right`\|`center`), `data` |
| `NarrativePlan` | `NarrativeDirector` | `conceptId`, `durationSeconds`, `beats[]`, `deadZones[]`, `leadChanges`, `winner`, `replayScore` (`0..100`), `verifiedTruth` |
| `CameraDirective` | `CameraDirector` | `time`, `panX`, `panY`, `zoom` (`1.0..1.25`), `shake` (`0..1`), `focusTeam`, `reason` |
| `VisualFXDirective` | `FXEngine` | `type` (`burst`\|`flash`\|`shockwave`\|`trail`\|`shield_pulse`\|`floating_text`), `x`, `y`, `color`, `intensity`, `text` |
| `AudioDirective` | `AudioDirector` | `time`, `cue`, `lane`, `intensity`, `pitchSemitones`, `duckMusicDb` |
| `EditorialTimeline` | `EditorialEngine` | `conceptId`, `seed`, `totalSimSeconds`, `targetOutputSeconds`, `coverFrameSeconds`, `coverFrameVideoSeconds`, `segments[]`, `cameraMarkers[]`, `audioCues[]`, `captionOverlays[]`, `loopTransition` (`enabled`, `type`, `fadeSeconds`, `startVideoTime`, `endVideoTime`) |

### Event & Audio Mapping
`MarbleLabAdapter.getAudioEvents()` preserves standard `GameAdapter.AUDIO_EVENT_TYPES` (`bounce`, `gate`, `multiplication`, `tally`, `finish`, `tension`, `intro`, `lead`) and maps rich semantic events for backward compatibility:
- `shield_block` → `bounce`
- `elimination` → `tally`
- `comeback_trigger` → `multiplication`
- `gravity_shift` → `tension`
- `barrier_break` → `gate`
- `near_miss` → `tension`

---

## 3. Physics Configuration & Simulation Engine

Implemented in [mechanics.js](../../games/marble-lab/engine/mechanics.js) and [simulation.js](../../games/marble-lab/engine/simulation.js):

- **Determinism**: Uses `PRNG` (`core/simulation/prng.js`) and `DetMath` (cross-runtime polynomial `sin`/`cos`, `clamp`, `abs`, `min`, `max`, `distSq`, `dist` using only `+`, `-`, `*`, `/`, `Math.sqrt`) so Node.js planning and Headless Chrome rendering produce identical SHA-256 event hashes.
- **Broadphase & Pooling**:
  - `SpatialHashGrid(1080, 1920, 64)` for O(N) collision queries with zero per-frame allocations.
  - `BallPool(maxEntities)` pre-allocates marble objects (default `maxEntities = 240`, resets `_lastGateId` and state on `release()`/`reset()`).
- **Substepping & Gravity**:
  - Default `substeps = 2` per `step(1 / fps)`.
  - `baseGravity`: `780` (or `560` when `scoringVersion === 2 && winCondition === 'last_standing'`).
  - `gravityMode`: `'normal' | 'alternating' | 'chaos'` (chaos shifts gravity periodically after `nextGravityShiftTime = 0.9s`).
- **Arena Bounds**: `1080×1920` (`leftX: 60`, `rightX: 1020`, `topY: 280`, `bottomY: 1740`, `centerX: 540`). Modes like `last_marble_standing` and `one_life_challenge` activate a shrinking circular `safeZone` (`x: 540, y: 1010, radius: 620, minRadius: 180`).

---

## 4. Rendering, Materials, Camera & FX

### MarbleLabRenderer (`games/marble-lab/rendering/renderer.js`) & Materials (`games/marble-lab/rendering/materials.js`)
- Supports two themes via `ARENA_THEMES`: `dark_arcade` (default) and `light_clean` (alias `light`).
- Composes `MarbleLabMaterials` (loaded before `renderer.js` in `games/marble-lab/manifest.js` and `index.html`), `CameraDirector`, `FXEngine`, and `HUDRenderer`.
- Production rendering (`requirePremium: true`) fails closed if `MarbleLabMaterials` is missing or `fallbackDraws > 0`, and exposes `getDiagnostics()` / `getStats()` (`MarbleLabAdapter.getRenderDiagnostics()`).
- Note: `MarbleLabAdapter.render(ctx, opts)` falls back to a minimal deterministic canvas renderer only when `requirePremium` is false and `MarbleLabRenderer` is not loaded.

### CameraDirector (`core/visual/camera-director.js`)
- Smooth-damped `panX` (`±90px`), `panY` (`±140px`), and `zoom` (`1.0..1.25`).
- Controlled micro-shake (`maxShakePx: 9`, `shakeDecay: 0.86`) driven by an isolated Mulberry32 `fxRng` (default `fxSeed: 42197`).

### FXEngine (`core/visual/fx-engine.js`)
- Hard-capped object pools: `maxParticles: 180`, `maxFlashes: 16`, `maxPulses: 24`, `maxTrails: 120`, `maxCallouts: 20`.
- Driven by isolated `fxRng` (default `fxSeed: 918273`) and deduplicates events via `_seenEventIds`.

### HUDRenderer (`core/visual/hud-renderer.js`)
- Renders mobile-readable dynamic scoreboard counters, opening hook banner (`t = 0..2.5s`), curiosity question badge, and final winner/loop card in `dark_arcade` or `light_clean`.

---

## 5. Game Modes & Scoring

All 8 modes are registered in [manifest.js](../../games/marble-lab/manifest.js) and defined in `MODE_DEFINITIONS` ([mechanics.js](../../games/marble-lab/engine/mechanics.js)) and `MODES` ([series-catalog.js](../../core/content/series-catalog.js)):

| Mode ID | Series | Split Lanes | Win Condition (`mechanics.js`) | Gate Mode | Gravity |
|---|---|---|---|---|---|
| `multiplication_vs_speed` | `impossible_races` | Yes | `highest_count` | `standard` | `normal` |
| `giant_vs_swarm` | `physics_experiments` | No | `score_threshold` | `breakable` | `normal` |
| `split_vs_shield` | `physics_experiments` | No | `last_standing` | `standard` | `normal` |
| `gravity_vs_chaos` | `impossible_races` | Yes | `first_to_finish` | `standard` | `chaos` |
| `last_marble_standing` | `last_one_standing` | No | `last_standing` | `standard` | `normal` |
| `comeback_machine` | `impossible_races` | Yes | `highest_count` | `standard` | `normal` |
| `impossible_gate` | `impossible_races` | No | `first_to_finish` | `narrowing` | `normal` |
| `one_life_challenge` | `last_one_standing` | No | `last_standing` | `standard` | `normal` |

The win condition that actually runs comes from `rules.winCondition`. For generated concepts that is the `series-catalog.js` value; `Simulation` falls back to the `mechanics.js` value above only for raw configs without concept rules. Catalog values: `most_laps` for `multiplication_vs_speed`, `gravity_vs_chaos` and `comeback_machine`; `barrier_damage` for `giant_vs_swarm`; `last_standing` for `split_vs_shield`, `last_marble_standing` and `one_life_challenge`; `first_to_finish` for `impossible_gate`.

### Scoring Rules (`_getTeamMetric` in `simulation.js`)
- `most_laps`: `team.finishedCount`
- `barrier_damage`: `Math.round(team.score * 10) / 10`
- `last_standing`: `team.activeCount` (when `scoringVersion === 2`) or `team.activeCount * 100 + team.score` (v1)
- `first_to_finish`: `team.finishedCount` in V4; legacy weighted count in V2/V3. Outcomes resolve at the completed simulation tick.
- `score_threshold` / `highest_count`: `team.score + team.activeCount`
- **Ties**: Equal metrics resolve as a draw, except explicitly selected pre-V4 `scoringVersion: 1` historical tie rules. Tied live leader is null. V4 requires scoring version 2.

### Stated target finishes (`finishRule: 'target'`)
The `most_laps` and `barrier_damage` modes have no natural ending, so by default they stop when a clock the viewer never sees runs out. Opting in with `finishRule: 'target'` gives them a finish line the viewer is told about, such as "First to 35 laps wins" or "First to 650 damage wins":
- `ConceptGenerator.generate({ ..., finishRule: 'target' })` sets `rules.targetScore`. `scripts/render-marble-lab.js` takes `--finish-rule target`; its default is `timer`. Mixed batches always use `target`.
- The target comes from the `TARGET_FIT` table in `concept-generator.js`: a coefficient × duration, multiplied by the starting ball count where scoring speed tracks ball count, then rounded to a readable number.
  - The coefficients were fitted once over 60 seeds per mode and profile, never from the seed being generated.
  - No PRNG draw is made, so layouts and counts match the timer-only concept.
- `Simulation._checkWinCondition` ends the round when a side reaches the target. The clock remains as a backstop. The result records `targetScore` and `finishReason` (`target`, `time_limit` or `all_broken`).
- `candidate-selector.js` rejects a target concept whose `finishReason` is not `target` (`TARGET_NOT_REACHED`). Clock endings are never relabelled as target wins.
- The HUD shows the goal and `x / N` per side, with a progress bar, from the first frame. The hook names the target, so no separate rule cue plays.
- Coverage:
  - Fitted: Copying vs Fast (`multiplication_vs_speed`), Gravity vs Chaos, Comeback Machine and the Factory Run layout, in all profiles.
  - Giant vs Swarm in QUICK only. In longer profiles its finite blocks usually all break first (`all_broken`), which is already a real ending.
  - `last_standing` and `first_to_finish` modes already end for real. The generator assigns them no target, and `Simulation` throws a `RangeError` if one is supplied.
- Without `targetScore` the engine is bit-identical to before, so timer-only replays still verify.

---

## 6. Concept Generation & Seed Qualification

### ConceptGenerator (`core/content/concept-generator.js`)
- Generates seeded `ConceptSpec` objects across the 3 series (`impossible_races`, `physics_experiments`, `last_one_standing`), 8 modes, and 3 hook styles (`simple_competition`, `unexpected_mechanics`, `direct_prediction`).
- Selects WCAG/color-blind-safe high-contrast team colors from `SAFE_PALETTE_PAIRS` (never red+green).
- Validates and normalizes output through `ConceptSchema.normalize()`.

### Preflight Quality Gate (`games/marble-lab/production/quality.js`)
`evaluateQuality()` checks every simulated candidate against format and pacing thresholds:
- **Duration bounds**: `QUICK` (`8–22s`), `STANDARD` (`12–42s`), `EXTENDED` (`20–75s`) → `TOO_SHORT` / `TOO_LONG` / `INVALID_DURATION`
- **Resolution & Matchup**: `NO_RESOLUTION` (missing `finish` event or `!result.isFinished`), `NO_MATCHUP` (not exactly 2 competitors); V4 also validates the unique terminal event, result, and final competition trace
- **Pacing**: `LATE_FIRST_PAYOFF` (no payoff event within first `3s` of videoTime), `LONG_INACTIVITY` (`> 4s` gap between meaningful events)
- **Outro**: `LONG_OUTRO` (`> 1.35s` after finish), `UNREADABLE_RESULT` (`< 0.35s` after finish, severity `error`)
- **Competitiveness**: `ONE_SIDED` (`marginRatio > 0.85` on non-`last_standing` modes)

### Candidate Selector (`games/marble-lab/production/candidate-selector.js`)
- `qualifyCandidates(options, planner)` sequentially dry-runs `count` consecutive seeds (`1..100`) starting at `seed`.
- `scoreCandidate(report)` scores passing candidates `0–100` (`durationFit * 20 + earlyReward * 30 + continuity * 25 + closeness * 25`).
- Draws (`isDraw === true` or `winnerId == null`) are flagged with `DRAW` and excluded from `recommendedSeed`.

---

## 7. CLI Usage, Rendering & Audio Pipeline

### Render CLI (`scripts/render-marble-lab.js`)
```bash
node scripts/render-marble-lab.js [options]
```
| Flag | Default | Description |
|---|---|---|
| `--mode <id>` | `multiplication_vs_speed` | One of the 8 Marble Lab modes |
| `--seed <uint32>` | `1337` | Unsigned 32-bit integer seed |
| `--out <dir>` | `output/marble-lab` | Output directory |
| `--profile <name>` | `STANDARD` | `QUICK`, `STANDARD`, or `EXTENDED` |
| `--theme <name>` | `dark_arcade` | `dark_arcade` or `light_clean` |
| `--fps <30\|60>` | `60` | Output frame rate |
| `--quality <0..1>` | `0.84` | JPEG canvas frame quality |
| `--no-audio` | `false` | Skip audio synthesis and muxing |
| `--dry-run` | `false` | Run planning + quality preflight only (no Chrome/FFmpeg) |
| `--strict-quality` | `false` | Throw if `evaluateQuality()` reports any issues |

**Pipeline Steps:**
1. Generate `ConceptSpec` (`ConceptGenerator`).
2. Run headless `MarbleLabAdapter` simulation at `1/fps` steps (`+0.75s` post-finish hold).
3. Build `NarrativePlan` (`NarrativeDirector`).
4. Build `EditorialTimeline` (`EditorialEngine`) and export `<baseName>_timeline.json` + `<baseName>_quality.json`.
5. Launch Headless Chrome (`1080×1920`), load `index.html`, step simulation at fixed `1/fps` aligned to `TimelineExporter.videoToSim`, pipe JPEG frames to FFmpeg (`h264_nvenc` if available, else `libx264`, BT.709 `yuv420p`). Verify browser `eventHash` (SHA-256) and `result` match the planning pass.
6. Synthesize WAV via `AudioDirector` (with `PremiumAudio` fallback), master with FFmpeg (`AUDIO_MASTER_FILTER`: compressor + `-13 LUFS` loudnorm + limiter), mux AAC `160k`, validate with `MediaValidator.validateVideoFile()`, and write `<baseName>_evidence.json` (`games/marble-lab/production/render-evidence.js`) + `<baseName>_report.json`.

### Seed Qualification CLI (`scripts/qualify-marble-lab.js`)
```bash
npm run qualify:marble-lab -- --mode giant_vs_swarm --seed 2002 --count 12 --profile QUICK
# Or directly:
node scripts/qualify-marble-lab.js --mode giant_vs_swarm --seed 2002 --count 12 --profile QUICK
```
Writes `qualification_<seed>_<count>.json` to `--out` and prints `recommendedSeed` (exits with code `2` if no candidate passes).

### Review Packaging CLI (`scripts/package-marble-lab-review.js`)
```bash
npm run package:marble-lab-review -- output/review/v3 <evidence1.json> ... <evidence5.json>
```
Validates `schemaVersion: 3` evidence files across all 5 flagship modes (`multiplication_vs_speed`, `giant_vs_swarm`, `gravity_vs_chaos`, `last_marble_standing`, `comeback_machine`), verifies matching clean git `commit`/`tree`, event hashes, media SHA-256/loudness/true-peak, and material/camera diagnostics, and assembles a portable review directory without overwriting existing destinations.

### Audio Profiles (`core/audio/sound-profiles.js`)
Three built-in profiles: `marble_lab_arcade` (default), `marble_lab_tension`, and `marble_lab_clean` (music disabled).

---

## 8. Testing

Verified commands from `package.json` and `test/`:

| Command | Scope |
|---|---|
| `npm run test:marble-lab-v3` | V3 integration, materials, camera safe layout, fortress, survival & evidence gates (`test/marble_lab_v3.test.js`) |
| `npm run test:marble-lab-quality` | Marble Lab concept nesting, pool reuse, safe zone, HUD, editorial remapping, quality preflight (`test/marble_lab_content_quality.test.js`) |
| `node test/marble_lab_physics.test.js` | Physics collisions, cloning separation, mass-weighted impulse & numerical invariants |
| `node test/visual_camera.test.js` | `CameraDirector`, `FXEngine`, `HUDRenderer`, `MarbleLabRenderer` |
| `node test/audio_director.test.js` | `SoundProfiles`, `AudioDirector` sync & WAV rendering |
| `node test/integration_e2e.test.js` | Full pipeline across all 8 modes, contracts, replay determinism |
| `node --expose-gc test/performance_benchmark.test.js` | Step throughput, entity caps, memory stability |
| `npm test` | Core simulation & scenario service tests |
| `npm run test:all` | Lock check + core/legacy/game suites + `qualification_harness.js` + `npm run test:marble-lab-v3` |
| `node scripts/sync-studio-games.js --check` | Verifies `index.html` script block matches `games/*/manifest.js` |

---

## 9. Adding a New Mode or Theme

### Adding a New Mode
1. **Simulation mechanics**: Add the mode definition to `MODE_DEFINITIONS` and scenario logic in `buildScenario()` in `games/marble-lab/engine/mechanics.js`.
2. **Manifest**: Add the mode ID to `modes` in `games/marble-lab/manifest.js`.
3. **Catalog & Schema**: Add mode archetypes, premise templates, and curiosity questions to `MODES` in `core/content/series-catalog.js`, and add the mode ID to `VALID_MODES` in `core/content/concept-schema.js`.
4. **Concept headlines**: Add `unexpected_mechanics` and `direct_prediction` headline templates to `HOOK_HEADLINES_BY_MODE` in `core/content/concept-generator.js`.
5. **Sync & Test**: Run `npm run games:sync` if scripts changed, then verify with `npm run test:marble-lab-quality` and `node test/integration_e2e.test.js`.

### Adding a New Theme
1. Add the theme palette object to `ARENA_THEMES` in `games/marble-lab/rendering/renderer.js`.
2. Add the matching HUD palette to `HUD_THEMES` in `core/visual/hud-renderer.js` and update `_resolveThemeName()`.
3. Pass `--theme <your_theme>` to `scripts/render-marble-lab.js`.

---

## 10. Troubleshooting & Known Limitations

### Troubleshooting
- **`FFmpeg is required for MP4 rendering`**: Install `ffmpeg` and `ffprobe` on `PATH`. Use `--dry-run` to test planning/quality without FFmpeg or Chrome.
- **`index.html GAMES block is out of date`**: Run `npm run games:sync` after modifying `games/marble-lab/manifest.js`.
- **`Browser replay differs from planning simulation`**: A nondeterministic operation (`Math.random()`, unseeded state, or `DetMath` violation) occurred in simulation code, or `index.html` loaded stale scripts.
- **`Simulation did not finish within its time budget`**: Check `durationSeconds` and `_checkWinCondition()` in `simulation.js`; `runHeadlessSimulation` aborts after `max(10, targetDurationSeconds + 5)` seconds.
- **`Creative preflight failed` (`--strict-quality`)**: Inspect `<baseName>_quality.json` or run `npm run qualify:marble-lab` to find a passing seed.

### Known Limitations
- `npm run test:all` covers the Marble Lab files through `test:marble-lab` (content quality, physics, V3–V6, release, target finishes) and `test:subsystems` (camera, audio director, end-to-end, performance benchmark). The benchmark's p99 frame-budget check is timing-sensitive; run it on an idle machine, not alongside renders.
- Use `npm run render:marble-lab` (`scripts/render-marble-lab.js`) for Marble Lab. The `render:*` scripts that call `render.js` drive the older config-based renderer.
- `qualifyCandidates` is capped at `MAX_CANDIDATES = 100` per invocation and evaluates seeds sequentially.
- `evaluateQuality` is a heuristic preflight check, not a guarantee of viewer retention or visual quality; always inspect rendered MP4s before publishing.
