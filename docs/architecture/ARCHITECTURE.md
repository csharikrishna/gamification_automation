# Burstpoint Architecture & Modularization Specification

## 1. Architectural Overview & Modular Structure

Burstpoint is an AI-guided deterministic physics simulation and automated short-form video production engine. The repository is organized into cleanly decoupled subsystems with strict separation of concerns, eliminating circular dependencies, monolithic files, and parallel code duplication:

```
burstpoint/
├── core/                         # Shared core engine contracts, utilities & infrastructure (see core/README.md)
│   ├── ai-director/              # AI Director model, Gemini client, content policy, idea history & variation
│   ├── analytics/                # Telemetry, A/B experiment tracking & YouTube CSV import
│   ├── audio/                    # AudioDirector, waveform synthesis, multi-track mixing, ducking & EBU R128 prep
│   ├── content/                  # ConceptGenerator, schemas & series catalog
│   ├── contracts/                # Universal contracts & schemas (GameAdapter, ScenarioSchema, Candidate, Lifecycle)
│   ├── engine/                   # Canonical GameRegistry (games/*/manifest.js discovery)
│   ├── narrative/                # NarrativeDirector & BeatDetector (6-beat arc extraction)
│   ├── production/               # VideoVault, RenderManager, EditorialEngine, TimelineExporter & MediaValidator
│   ├── publishing/               # QueueRepository, Scheduler, PostKit, Google Drive & YouTubePublisher
│   ├── simulation/               # Deterministic Mulberry32 PRNG, deterministic runtime & replay parity
│   ├── utilities/                # .env loader & safe math AST evaluator
│   └── visual/                   # CameraDirector, FXEngine & HUDRenderer
│
├── games/                        # Autonomous simulation games adhering to GameAdapter (see games/README.md)
│   ├── multiplying-ball-race/    # 🔒 Flagship multiplying marble race (locked v1.0.0)
│   ├── marble-lab/               # The Marble Lab (8-mode V3/V4 physics Shorts engine; see games/marble-lab/README.md)
│   ├── mob-multiplier-rush/      # Crowd-multiplier lane game
│   ├── mega-plinko/              # 1,000x jackpot plinko physics environment
│   ├── neon-brick-breaker/       # High-speed brick destruction swarm
│   └── suika-game/               # Adapted Suika fruit-merge game
│
├── orchestrator/                 # Multi-game CLI & staged proof-of-work pipeline (see orchestrator/README.md)
├── scripts/                      # Active production-worker, Marble Lab CLI, game-lock & studio sync (see scripts/README.md)
├── src/                          # Studio GameManager facade (browser + Node) and the legacy ClipFactory
├── test/                         # Regression, Marble Lab V3/V4 & 12-gate qualification harnesses (see test/README.md)
├── config/                       # Channel settings (creative brief, policy, palettes, branding)
├── configs/                      # Scenario JSONs for manual renders & tests (see configs/README.md)
├── docs/                         # Architecture, operations runbook, evolution reports & history
├── storage/                      # Persistent VideoVault indices, hash catalog & backups
└── output/                       # Generated media, qualification reports & review packages (git-ignored)
```

---

## 2. Important Module Boundaries

1. **Simulation vs. Rendering:**
   Physical simulation state (`step`, `observe`) is completely detached from rendering (`render(ctx)`). In the audited adapters, a terminal gameplay result freezes scoring while the outro advances presentation-only effects. Simulators advance deterministically with fixed delta-time (`dt = 1 / 60`) independent of display frame rate, screen dimensions, or canvas availability.
2. **Deterministic Replay vs. Production Orchestration:**
   Every game emits a bit-exact Replay package (`getReplay()`) containing initial seed, configuration, and chronological events. The Candidate Scorer and Video Renderer replay simulation outcomes offline with byte-level parity without re-running random numbers.
3. **Approval Security & Zero Credential Leakage:**
   Approval tokens use cryptographic HMAC-SHA256 signatures evaluated in constant-time (`crypto.timingSafeEqual`). Unapproved clips fail closed in `PENDING_HUMAN_REVIEW` and never enter the publishing queue. Validation logs redact sensitive secrets.
4. **Authoritative Queue Repository vs. Platform Publisher:**
   `QueueRepository` enforces transactional file locking, corruption isolation (`.corrupt.<timestamp>.json`), monotonic backoff, and duplicate prevention. `YouTubePublisher` performs strictly verified DRY_RUN and LIVE uploads with real SHA-256 and media dimension validation.

---

## 3. Main Application Entry Points

- **Mixed local batch:** `npm run batch:mixed -- --count 90 --out output/monthly-shorts` — five games in eight default formats. `scripts/lib/mixed-duration-plan.js` owns selection, `core/narrative/episode-premise.js` supplies shared facts and `scripts/lib/episode-cover.js` crops a verified frame. The runner handles bounded candidate windows, source-bound round evidence, Chrome reuse, encoded video concatenation, replay-grounded script/SRT, optional bounded AI phrasing and local speech-stem mixing, and local posting kit. The existing factory and production approval pipeline remain independent.
- **CLI Production Orchestrator:** `node orchestrator/index.js [command]`
  - `games:list` — Inspect registered game adapters and statuses
  - `game:run --game <type>` — Run autonomous simulation match
  - `production:generate --count <n>` — Run multi-game batch production
  - `publishing:dry-run` — Pre-flight next queued item with real media verification
  - `report` — Output system status, vault metrics, and qualification logs
- **Offline Video Renderer:** `node render.js --config <path> --output <path>`
  - Headless Puppeteer browser renderer streaming canvas video through FFmpeg to MP4.
- **Interactive Browser Studio:** `npm start` / `npm run studio`
  - Local HTTP server hosting `index.html` for real-time visual playback, game switching, and theme auditioning.
- **Release Qualification Harness:** `npm run qualify`
  - 12-gate deep qualification audit covering schema validation, float bit-exact determinism, spatial grid stress, memory leaks, and browser-node parity.

---

## 4. How to Add a New Game

Adding a new game to Burstpoint requires zero modifications to the core orchestrator or publishing pipelines:

1. **Create Game Directory:**
   Create `games/<new-game-name>/game-adapter.js` inheriting from `_GameAdapter` (found in `core/contracts/game-adapter.js`).
2. **Implement Universal GameAdapter Contract:**
   ```javascript
   const { GameAdapter } = require('../../core/contracts/game-adapter');
   const { PRNG } = require('../../core/simulation/prng');

   class MyNewGame extends GameAdapter {
     constructor(config = {}, seed = null) {
       super(config, seed);
       this.gameType = 'my_new_game';
       this.initialize(config, seed);
     }
     initialize(config, seed) { /* Initialize state & seeded PRNG */ }
     step(deltaTime = 1 / 60) { /* Advance physical simulation */ }
     observe() { return { simTime: this.simTime, isFinished: this.isFinished, result: this.getResult() }; }
     getEvents() { return this.events; }
     getResult() { return { winner: this.winner?.name, score: this.winner?.score, isFinished: this.isFinished }; }
     getReplay() { return { gameType: this.gameType, seed: this.seed, events: this.events, result: this.getResult() }; }
     render(ctx) { /* Draw 1080x1920 frame to HTML5 Canvas context */ }
   }
   ```
3. **Register in GameRegistry:**
   Create `games/<new-game-name>/manifest.js`; the canonical registry discovers it automatically. Do not edit the compatibility shim `orchestrator/registry.js`:
   ```javascript
   // Use the dual-runtime manifest pattern from GAME_PLUGINS.md.
   const manifest = {
     id: 'my_new_game', displayName: 'My New Game',
     aliases: ['my-new-game'], status: 'ADAPTED',
     adapter: { file: 'game-adapter.js', export: 'MyNewGame' },
     browserScripts: ['game-adapter.js']
   };
   if (typeof module === 'object' && module.exports) module.exports = manifest;
   else window.BurstpointRegistry.register(manifest);
   ```
4. **Verify Seeded Determinism:**
   Run `npm run games:sync`, then `npm run check:repo`, `npm run test:registry` and `npm run test:adapters` to check the plugin contract and ensure two independent executions with identical seeds produce bit-exact replay outputs.

---

## 5. How to Extend Rendering, Physics, and Production Modules

- **Extending Rendering:**
  For Marble Lab (`games/marble-lab/rendering/`), arena art, machine art, obstacles, materials, and HUD live in focused UMD modules composed by `renderer.js`. For the locked flagship (`games/multiplying-ball-race/rendering/layers/`), each layer exports a dedicated draw function (`renderBackground`, `renderHeader`, `renderTracks`, etc.) operating on `(ctx, engine, theme, director, w, h)`.
  Mixed episode cue and poster typography share the measured two-line layout in `core/visual/episode-typography.js`; the separate poster page loads the same local font as the replay canvas.
  Color palettes and visual styles are decoupled in `games/multiplying-ball-race/rendering/themes.js`.
- **Extending Physics:**
  Simulation algorithms reside in `games/<game>/engine/`. To customize ball interactions, spatial grid neighbor searches, or restitution parameters, extend `CollisionSolver` in `collisions.js` and `PhysicsWorld` in `physics.js`.
- **Extending Production Pipeline:**
  Pipeline lifecycle stages reside in `orchestrator/stages/`. To add a new proof-of-work or analysis stage (e.g., OCR verification, speech-to-text validation), implement a dedicated stage module and mount it within `ProductionProofPipeline` in `orchestrator/pipeline.js`.
