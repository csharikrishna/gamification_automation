# Marble Lab Architecture Audit (V3)

**Scope:** Marble Lab end-to-end V3 pipeline (`review/marble-lab-v3-cinematic-integration`)  
**Auditor:** Agent 09 (`arch-docs-v3`)

---

## 1. End-to-End Pipeline & Separation of Concerns

```
ConceptGenerator (core/content/concept-generator.js) + ConceptSchema (core/content/concept-schema.js)
  └─▶ ConceptSpec (validated, seeded matchup & rules)
        │
        ▼
MarbleLabAdapter (games/marble-lab/game-adapter.js)
  ├─▶ MarbleLabSimulation (games/marble-lab/engine/simulation.js + mechanics.js)
  │     └─▶ SimulationEvent[] + Authoritative Result (pure physics, deterministic PRNG + DetMath)
  │
  └─▶ MarbleLabRenderer (games/marble-lab/rendering/renderer.js)
        ├─▶ MarbleLabMaterials (games/marble-lab/rendering/materials.js)  [sprite cache + diagnostics]
        ├─▶ CameraDirector (core/visual/camera-director.js)               [isolated fxRng + markers]
        ├─▶ FXEngine (core/visual/fx-engine.js)                           [isolated fxRng + pools]
        └─▶ HUDRenderer (core/visual/hud-renderer.js)                     [1080x1920 Shorts safe area]
        │
        ▼
NarrativeDirector (core/narrative/narrative-director.js + beat-detector.js)
  └─▶ NarrativePlan (6 beats, deadZones, leadChanges, verified winner)
        │
        ▼
EditorialEngine (core/production/editorial-engine.js)
  └─▶ EditorialTimeline (segments, cameraMarkers, audioCues, captionOverlays, coverFrame, loopTransition)
        │
        ▼
TimelineExporter (core/production/timeline-exporter.js)
  └─▶ Monotonic invertible simTime <-> videoTime mapping, directive queries & JSON export
        │
        ├─▶ AudioDirector (core/audio/audio-director.js + sound-profiles.js) -> WAV
        ├─▶ render-marble-lab.js (Chrome + FFmpeg 1080x1920 @ 60fps + MediaValidator) -> MP4
        ├─▶ render-evidence.js (games/marble-lab/production/render-evidence.js) -> schemaVersion 3 evidence
        ├─▶ quality.js + candidate-selector.js + qualify-marble-lab.js -> Preflight & Seed Selection
        └─▶ package-marble-lab-review.js (scripts/package-marble-lab-review.js) -> Verified Review Bundle
```

---

## 2. Architecture Boundaries & Invariants

| Layer | Modules | Boundary Rule | Enforcement |
|---|---|---|---|
| **Simulation** | `games/marble-lab/engine/simulation.js`, `mechanics.js` | Pure deterministic physics and scoring; never touches Canvas, DOM, `Math.random()`, or audio synthesis. | Uses `PRNG` (`core/simulation/prng.js`), `DetMath`, `SpatialHashGrid`, and `BallPool`. |
| **Adapter** | `games/marble-lab/game-adapter.js` | Conforms to `core/contracts/game-adapter.js` and `docs/evolution/INTERFACE_CONTRACTS.md`. | `observe()` returns a shallow snapshot (`{ ...state, concept, competitors, finished, winner }`); exposes `getAudioEvents()`, `getReplay()`, `getRenderDiagnostics()`. |
| **Narrative** | `core/narrative/narrative-director.js`, `beat-detector.js` | Derives beats and dead zones strictly from observed `SimulationEvent[]` (`verifiedTruth: true`). | Never fabricates reversals or overrides simulation outcomes. |
| **Editorial** | `core/production/editorial-engine.js`, `timeline-exporter.js` | Remaps presentation `videoTime` via `segments[].playbackRate`; emits `cameraMarkers`, `captionOverlays`, `coverFrameSeconds`, `coverFrameVideoSeconds`, `audioCues`, and `loopTransition`. | `render-marble-lab.js` steps physics at fixed `dt = 1 / fps` and aborts if browser replay `SHA-256(events)` or `result` differs from planning. |
| **Materials** | `games/marble-lab/rendering/materials.js` | Loaded before `renderer.js` via `games/marble-lab/manifest.js` (`index.html` synced by `npm run games:sync`). | Production mode (`requirePremium: true`) fails closed if `MarbleLabMaterials` is missing or `fallbackDraws > 0`. |
| **Rendering & Camera** | `games/marble-lab/rendering/renderer.js`, `core/visual/camera-director.js`, `fx-engine.js`, `hud-renderer.js` | Read-only consumers of `observe()` state, `events`, and `EditorialTimeline`. | Isolated `fxRng` prevents visual/camera jitter from touching physics PRNG; `computeSafeWorldLayout` preserves HUD & Shorts safe areas. |
| **Audio** | `core/audio/audio-director.js`, `sound-profiles.js` | Synchronizes cues to editorial speed ramps via `TimelineExporter` and masters to `-13 LUFS` / `<= -1 dBTP`. | Verified by `MediaValidator` loudness/true-peak checks and `test/audio_director.test.js`. |
| **Evidence & Packaging** | `games/marble-lab/production/render-evidence.js`, `core/production/media-validator.js`, `scripts/package-marble-lab-review.js` | Certifies clean git `commit`/`tree`, deterministic replay hashes, media bitstream/loudness, and material/camera diagnostics. | `package-marble-lab-review.js` fails closed on dirty repos, mixed revisions, or missing diagnostics. |

---

## 3. V3 Audit Findings & Actions Taken

### 3.1 Actionable Editorial Directives (`EditorialEngine` & `TimelineExporter`)
- **`core/production/editorial-engine.js`**:
  - Enriched `cameraMarkers[]` with `simTime`, `duration` (`0.7..1.15s`), and world focal coordinates (`x`, `y`) alongside `time` (videoTime), `panX`, `panY`, `zoom`, `shake`, `focusTeam`, and `reason`; added `gravity_shift` major-event coverage.
  - Added `coverFrameVideoSeconds` directly to the returned `EditorialTimeline` object.
  - Enriched `captionOverlays[]` with `kind` (`'hook'`, beat `beatType`, or `'replay_prompt'`) so HUD/renderers can style or avoid collisions without guessing.
  - Enriched `loopTransition` with `type` (`'fade'` | `'none'`), `startVideoTime`, and `endVideoTime` alongside `enabled` and `fadeSeconds`.
- **`core/production/timeline-exporter.js`**:
  - Added canonical static query helpers `getCameraMarkerAtVideoTime(timeline, videoTime)`, `getCaptionOverlaysAtVideoTime(timeline, videoTime)`, and `getLoopTransitionState(timeline, videoTime)` so `CameraDirector`, `HUDRenderer`, and `scripts/render-marble-lab.js` share one authoritative timeline evaluation path.

### 3.2 Adapter Diagnostics (`MarbleLabAdapter`)
- **`games/marble-lab/game-adapter.js`**:
  - Added `getRenderDiagnostics()` delegating to `this.renderer.getDiagnostics()` / `this.renderer.getStats()` so render-evidence callers do not reach into private renderer fields.

### 3.3 Previous V2 Consolidation (Retained)
- `EditorialEngine` delegates `computeVideoTimeFromSegments()` to `TimelineExporter.simTimeToVideoTime()`.
- `scripts/render-marble-lab.js` delegates browser `videoToSim()` to `window.TimelineExporter.videoTimeToSimTime()`.
- `MarbleLabAdapter.observe()` returns a fresh snapshot rather than mutating simulation state, and `destroy()` resets `this.renderer` and `this.engine.pool`.

---

## 4. Cross-Module Consolidation Backlog

1. **Visual canvas helpers (`clamp`, `hexToRgba`, `drawRoundedRect`)**: Still duplicated across `games/marble-lab/rendering/renderer.js`, `core/visual/fx-engine.js`, `core/visual/hud-renderer.js`, and `core/visual/camera-director.js`. Extracting `core/visual/canvas-utils.js` remains a clean follow-up.
2. **Audio time-mapper (`core/audio/audio-director.js`)**: `buildTimeMapper()` can delegate directly to `TimelineExporter.simTimeToVideoTime` / `getPlaybackRateAtSimTime` when `editorialTimeline` is a plain object.
3. **FFmpeg master filter & loopback static server (`core/production/render-manager.js` vs `scripts/render-marble-lab.js`)**: Exporting `AUDIO_MASTER_FILTER` and `createLoopbackStaticServer` from `render-manager.js` would remove the remaining duplication in `render-marble-lab.js`.
