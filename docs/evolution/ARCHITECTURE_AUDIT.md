# Marble Lab Architecture Audit

**Scope:** Marble Lab end-to-end pipeline (`review/marble-lab-content-quality-v2`)  
**Auditor:** Agent 06 (`arch-quality`)

---

## 1. End-to-End Pipeline & Module Ownership

```
ConceptGenerator (core/content/concept-generator.js)
  └─▶ ConceptSpec
        │
        ▼
MarbleLabAdapter (games/marble-lab/game-adapter.js)
  ├─▶ MarbleLabSimulation (games/marble-lab/engine/simulation.js + mechanics.js)
  │     └─▶ SimulationEvent[] + Authoritative Result (physics-only, deterministic PRNG)
  │
  └─▶ MarbleLabRenderer (games/marble-lab/rendering/renderer.js + materials.js)
        ├─▶ CameraDirector (core/visual/camera-director.js)   [isolated fxRng]
        ├─▶ FXEngine (core/visual/fx-engine.js)               [isolated fxRng]
        └─▶ HUDRenderer (core/visual/hud-renderer.js)         [1080x1920 Shorts safe area]
        │
        ▼
NarrativeDirector (core/narrative/narrative-director.js + beat-detector.js)
  └─▶ NarrativePlan (6 beats, deadZones, leadChanges, verified winner)
        │
        ▼
EditorialEngine (core/production/editorial-engine.js)
  └─▶ EditorialTimeline (segments, cameraMarkers, audioCues, captionOverlays, coverFrame)
        │
        ▼
TimelineExporter (core/production/timeline-exporter.js)
  └─▶ Monotonic invertible simTime <-> videoTime mapping + JSON export
        │
        ├─▶ AudioDirector (core/audio/audio-director.js + sound-profiles.js) -> WAV
        ├─▶ render-marble-lab.js (Chrome + FFmpeg 1080x1920 @ 60fps + MediaValidator) -> MP4
        └─▶ quality.js + candidate-selector.js + qualify-marble-lab.js -> Preflight & Seed Selection
```

---

## 2. Architecture Boundaries & Invariants

| Boundary | Rule | Enforcement |
| --- | --- | --- |
| **Physics != Rendering** | `MarbleLabSimulation` must never depend on canvas, DOM, `CameraDirector`, `FXEngine`, or `HUDRenderer`. `MarbleLabRenderer` must never mutate simulation state. | `MarbleLabAdapter.observe()` returns a fresh snapshot object (`{ ...state, concept, competitors, finished, winner }`); `MarbleLabRenderer` consumes read-only state and `events`. |
| **Sim PRNG != Visual PRNG** | Visual micro-shake and particle jitter must never consume simulation `PRNG` state. | `CameraDirector` and `FXEngine` use isolated `fxRng` seeded independently of `MarbleLabSimulation.rng`. |
| **Editorial != Physics Outcomes** | `EditorialEngine`, `NarrativeDirector`, `quality.js`, and `candidate-selector.js` must never alter physics `dt`, fabricate reversals, or override outcomes. | `EditorialEngine` only remaps presentation `videoTime` via `segments[].playbackRate`; `render-marble-lab.js` steps physics at fixed `dt = 1 / fps` and aborts if browser replay `SHA-256(events)` or `result` differs from the planning pass. |
| **Adapter Contract** | `MarbleLabAdapter` conforms to `core/contracts/game-adapter.js` and `docs/evolution/INTERFACE_CONTRACTS.md`. | Exposes `init`, `reset`, `step`, `observe`, `getState`, `getEvents`, `getAudioEvents`, `getResult`, `getReplay`, `isFinished`, `render`, `destroy`. |
| **Audio Backward Compatibility** | `GameAdapter.AUDIO_EVENT_TYPES` is preserved for legacy mixers while rich semantic events are supported by `AudioDirector`. | `MarbleLabAdapter.getAudioEvents()` maps `barrier_hit`, `shield_block`, `elimination`, `comeback_trigger`, `gravity_shift`, `barrier_break`, and `near_miss` onto core audio types. |

---

## 3. Audit Findings & Actions Taken

### 3.1 Eliminated Duplication
1. **`EditorialEngine` segment time-remapping (`core/production/editorial-engine.js`)**:
   - *Finding:* `computeVideoTimeFromSegments()` duplicated `TimelineExporter.simTimeToVideoTime()`.
   - *Fix:* `EditorialEngine` now resolves `TimelineExporter` (UMD global or Node `require('./timeline-exporter')`) and delegates `computeVideoTimeFromSegments()` to `TimelineExporter.simTimeToVideoTime({ segments }, simTime)`.
2. **`render-marble-lab.js` browser replay time-remapping (`scripts/render-marble-lab.js`)**:
   - *Finding:* `page.evaluate(...)` contained an inline `videoToSim()` loop duplicating `TimelineExporter.videoTimeToSimTime()`.
   - *Fix:* Replaced inline loop with `window.TimelineExporter.videoTimeToSimTime(tl, videoTime)` (clamped to `tl.totalSimSeconds`), leveraging `timeline-exporter.js` already loaded by `index.html`.

### 3.2 Magic Numbers & Completeness Fixes
1. **`games/marble-lab/game-adapter.js`**:
   - Extracted `DEFAULT_ARENA_WIDTH`, `DEFAULT_ARENA_HEIGHT`, and `FALLBACK_COLORS`.
   - Added `barrier_hit: 'bounce'` to `RICH_TO_AUDIO_MAP` so barrier impacts map cleanly for legacy audio consumers.
   - Changed `observe()` to return a shallow clone `{ ...state, ... }` instead of mutating `state` via `Object.assign(state, ...)`.
   - Updated `destroy()` to call `this.renderer.reset()` before clearing `this.renderer`.
2. **`core/production/editorial-engine.js`**:
   - Extracted `CANVAS_WIDTH`, `CANVAS_HEIGHT`, `CANVAS_CENTER_X`, `CANVAS_CENTER_Y`, `DEFAULT_SEED`, `CLIMAX_FALLBACK_RATIO`, `CAMERA_MARKER_MIN_GAP_SEC`, `COVER_DENSITY_WINDOW_SEC`, and `TIME_EPSILON`.
   - Added `barrier_hit` to `EVENT_TO_AUDIO_CUE` and `COVER_EVENT_WEIGHTS` to align with `games/marble-lab/production/quality.js`.
3. **`core/production/timeline-exporter.js`**:
   - Simplified directory creation in `exportToFile()` by removing the redundant `fs.existsSync(dir)` guard before `fs.mkdirSync(dir, { recursive: true })`.
4. **`scripts/render-marble-lab.js`**:
   - Extracted `OUTPUT_WIDTH`, `OUTPUT_HEIGHT`, `DEFAULT_FPS`, `DEFAULT_JPEG_QUALITY`, `POST_FINISH_HOLD_SECONDS`, `REPLAY_TICK_EPSILON`, and `MATERIALS_REL_PATH`.
   - Added conditional browser loading of `games/marble-lab/rendering/materials.js` via `page.addScriptTag({ url: '/games/marble-lab/rendering/materials.js' })` when the file exists on disk and `window.MarbleLabMaterials` is not already loaded.
   - Moved `ffmpegProc` spawn inside the `try` block and hardened `finally` cleanup: awaits `ffmpegProc` exit (up to 3s) after `SIGKILL` before unlinking temp files (preventing Windows `EBUSY` file-lock leaks) and calls `server.closeAllConnections?.()` before awaiting `server.close()`.
5. **`scripts/qualify-marble-lab.js`**:
   - Extracted `DEFAULT_CANDIDATE_COUNT = 12`.

---

## 4. Cross-Module Consolidation Backlog (Outside Current File Ownership)

The following duplications span modules owned by other agents and are recorded here for coordinated follow-up:

1. **Visual canvas helpers (`clamp`, `hexToRgba`, `drawRoundedRect`)**:
   - Currently duplicated across `games/marble-lab/rendering/renderer.js`, `core/visual/fx-engine.js`, `core/visual/hud-renderer.js`, and `core/visual/camera-director.js`.
   - *Recommendation:* Extract a small UMD utility `core/visual/canvas-utils.js`.
2. **Audio time-mapper (`core/audio/audio-director.js`)**:
   - `AudioDirector.buildTimeMapper()` reimplements `simTimeToVideoTime` / `playbackRateAt` locally when `editorialTimeline` is a plain object instead of delegating to `TimelineExporter.simTimeToVideoTime` / `TimelineExporter.getPlaybackRateAtSimTime`.
   - *Recommendation:* Delegate to `TimelineExporter` in `AudioDirector.buildTimeMapper()`.
3. **FFmpeg master filter & static server (`core/production/render-manager.js` vs `scripts/render-marble-lab.js`)**:
   - `AUDIO_MASTER_FILTER` and the loopback HTTP static server with path-traversal protection are defined in both files because `render-manager.js` does not export them.
   - *Recommendation:* Export `AUDIO_MASTER_FILTER` and `createLoopbackStaticServer` from `core/production/render-manager.js` and import them in `scripts/render-marble-lab.js`.
