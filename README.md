# Burstpoint — automated physics Shorts factory

Burstpoint renders vertical 1080×1920, 60 fps games. For a local batch, use
**[mixed Shorts production](docs/operations/MIXED_DURATION_PRODUCTION.md)**. Each episode
gets a replay-based script, captions, a cover, original audio and a posting kit.
The single-game factory has separate controls for Gemini, planning and Drive delivery.

The flagship game, **[Multiplying Ball Race](games/multiplying-ball-race/README.md)**, is finished and
**locked at v1.0.0**.

---

## Quick start

Needs Node 22.16+ (latest patched Node 22 recommended), ffmpeg/ffprobe and Chrome/Chromium, or just Docker. Python 3 is used only for portable review ZIP creation.

Final production handover: **[docs/operations/FINAL_PRODUCTION_HANDOVER.md](docs/operations/FINAL_PRODUCTION_HANDOVER.md)**. Publishing and adaptive audio: **[docs/operations/PUBLISHING_AND_AUDIO.md](docs/operations/PUBLISHING_AND_AUDIO.md)**. Persistent creative memory and operating controls: **[docs/operations/CREATIVE_PRODUCTION.md](docs/operations/CREATIVE_PRODUCTION.md)**. The factory remembers prior matchups, titles, and physical growth plans in SQLite and refills automatically; use `npm run ideas:status` to inspect the inventory. The existing unattended factory defaults to Multiplying Ball Race; Marble Lab uses its own strict renderer and local batch command.

```bash
npm ci
npm run batch:mixed -- --count 75 --out output/monthly-shorts --plan-only
npm run batch:mixed -- --count 75 --out output/monthly-shorts

# Separate single-game factory
cp .env.example .env            # set GEMINI_API_KEY (and the Google Drive keys to upload)

npm run produce:plan            # plan 3 videos without rendering — a 1-minute sanity check
npm run produce:local -- --count 1  # one existing factory video, no upload
npm run batch:marble-lab -- --count 3 --seed 10000 --out output/marble-first-batch --plan-only # local qualification
# Resume the same batch without --plan-only to render qualified candidates. Add --ai on both runs only for optional Gemini direction.
npm run produce                 # run forever with Drive upload; Ctrl+C finishes the current video

docker compose up -d --build    # the same worker, unattended, on any Linux machine
```

Full runbook (setup, Drive auth, cloud, failures, growth advice):
**[docs/operations/PRODUCTION.md](docs/operations/PRODUCTION.md)** | Documentation index: **[docs/README.md](docs/README.md)** | Contributing: **[CONTRIBUTING.md](CONTRIBUTING.md)**

## Steering the channel (no code)

| File | Controls |
|---|---|
| [config/idea-instructions.md](config/idea-instructions.md) | The creative brief Gemini follows: audience, tone, matchup styles |
| [config/content-policy.json](config/content-policy.json) | Real-people rules, blocked topics and words, disclaimers |
| [config/palettes.json](config/palettes.json) | Team colours and colour-spacing rules |
| [config/branding.json](config/branding.json) | Channel handle and end-card wording |
| `.env` | Keys, race length, rematch gap, upload on/off, video quality (see [.env.example](.env.example)) |

## Repository map

```
config/                 settings you edit (brief, policy, palettes, branding) — read every video
games/                  one self-contained folder per game (see games/README.md)
  multiplying-ball-race/   🔒 flagship, locked v1.0.0 — README, CHANGELOG, LOCK.json
  marble-lab/              8-mode V3/V4 physics Shorts engine (see games/marble-lab/README.md)
core/                   shared engine code (see core/README.md)
  ai-director/             Gemini client, idea history, content policy, variation (winner/look)
  analytics/               telemetry, experiment tracking, YouTube CSV import
  audio/                   procedural sound mixer, AudioDirector, and mastering
  content/                 ConceptGenerator, schemas, series catalog
  contracts/  engine/      GameAdapter contract, GameRegistry
  narrative/               6-beat NarrativeDirector and BeatDetector
  production/              render manager (headless Chrome → ffmpeg), EditorialEngine, MediaValidator
  publishing/              Google Drive upload, scheduler, queue, post-kit
  simulation/  utilities/  PRNG, deterministic runtime, replay, env, math evaluator
  visual/                  CameraDirector, FXEngine, HUDRenderer
scripts/                production-worker.js, render-marble-lab.js, game-lock.js (see scripts/README.md)
configs/                scenario files for manual renders and tests (see configs/README.md)
test/                   test suites and the 12-point render qualification (see test/README.md)
docs/                   operations runbook, architecture, evolution reports, history
index.html              studio page and headless render page (game scripts synced from manifests)
render.js               render one scenario: node render.js --config configs/<file>.json
orchestrator/           multi-game CLI and staged proof pipeline (see orchestrator/README.md)
src/                    studio GameManager facade and the legacy ClipFactory (see src/README.md)
external/               third-party upstream code used by prototype games
assets/fonts/           bundled Inter font (OFL) so text renders identically everywhere
output/                 generated only, git-ignored: production/, marble-lab/, review/, samples/
data/                   factory memory, git-ignored: history.jsonl, idea-queue.jsonl, heartbeat
```

`config/` holds settings you edit; `configs/` holds scenario files.

## Games

| Game | Folder | Status |
|---|---|---|
| Multiplying Ball Race | `games/multiplying-ball-race/` | 🔒 **Locked v1.0.0**, runs the factory |
| The Marble Lab | `games/marble-lab/` | **Active (Story-First V4 / PR #11 qualified)**, 8-mode / 9-experience deterministic Shorts engine (`factory_run` runs on `multiplication_vs_speed`; [README](games/marble-lab/README.md), [Story-First docs](docs/evolution/MARBLE_LAB_STORY_FIRST.md), [V4 docs](docs/evolution/MARBLE_LAB_V4_REACTIVE_MACHINES.md)) |
| Mob Multiplier Rush | `games/mob-multiplier-rush/` | Active (manual renders) |
| Fruit Merge | `games/suika-game/` | Adapted, in mixed batches |
| Plinko | `games/mega-plinko/` | Prototype, in mixed batches |
| Brick Breaker | `games/neon-brick-breaker/` | Prototype, in mixed batches |

The mixed schedule uses five games. It alternates four Marble Lab matchups with the four other titles. Mob Rush and specialist Marble Lab runs remain available by explicit request. See the [migration notes](docs/operations/MIXED_DURATION_PRODUCTION.md) before resuming a previous batch.

- Adding a game: [docs/architecture/GAME_PLUGINS.md](docs/architecture/GAME_PLUGINS.md).

## The Marble Lab

8-mode deterministic physics Shorts pipeline (`ConceptGenerator` → `MarbleLabSimulation` → `NarrativeDirector` → `EditorialEngine` → Headless Chrome + FFmpeg + `AudioDirector` → `MediaValidator`). Full developer & operator reference: **[docs/evolution/MARBLE_LAB_GUIDE.md](docs/evolution/MARBLE_LAB_GUIDE.md)**.

```bash
npm run test:marble-lab-v4                                              # Marble Lab V4 reactive machine & presentation tests
npm run test:marble-lab-v3                                              # Marble Lab V3 integration & evidence gates
npm run test:marble-lab-quality                                         # Marble Lab quality & contract tests
npm run qualify:marble-lab -- --mode giant_vs_swarm --seed 2000 --count 15 --profile QUICK --arena-revision 4
node scripts/render-marble-lab.js --mode multiplication_vs_speed --seed 1027 --profile QUICK --arena-revision 4 --strict-quality
npm run package:marble-lab-review -- output/review/v4 <evidence1.json> ... <evidence5.json>
```

## Commands

| Command | Does |
|---|---|
| `npm run produce` / `produce:local` / `produce:plan` | The factory: forever with upload / local only / plan without rendering |
| `npm run batch:month -- 2026-12` | A monthly batch: 60 videos + post kits + covers + a CSV index in Drive folder `2026-12` (resumable) |
| `npm run drive:auth` | One-time Google Drive authorisation |
| `npm run docker:up` / `docker:logs` | Run or watch the container |
| `npm test` / `npm run test:production` | Core tests / factory tests |
| `npm run test:marble-lab-v3` | Marble Lab V3 integration, materials, camera, fortress, survival & evidence tests |
| `npm run test:marble-lab-quality` | Marble Lab concept, HUD, timeline, and quality preflight tests |
| `npm run qualify:marble-lab` | Qualify candidate seeds for Marble Lab (`scripts/qualify-marble-lab.js`) |
| `npm run package:marble-lab-review` | Package verified V3 render evidence into a portable review directory |
| `npm run test:all` | Everything: lock check, all suites, render qualification |
| `npm run lock:status` / `lock:verify` | Which games are locked / prove locked games are unchanged |
| `npm run check:repo` | Verify repository boundaries, game sync, locked-game integrity and component inventory |
| `npm run batch:100` | *(Legacy)* Unregistered `ClipFactory` runner (`src/clip_factory.js`, no video IDs); prefer `npm run batch:mixed` |
| `npm run verify:marble-lab-release` | Full 10-gate native Marble Lab release verification |
| `npm run benchmark:marble-render` | Matched PR baseline vs candidate render benchmark |
| `npm run render -- --config configs/<file>.json` | Render one scenario by hand |
| `npm start` | Studio in the browser at http://127.0.0.1:8080 |
| `npm run games:list` / `games:sync` | List registered games / resync the studio page |

## Locked games

A locked game has a `LOCK.json` with a fingerprint of every file in its folder and the exact results
of its golden races. `npm run test:all` fails if anything drifts. To change a locked game on purpose,
see the **Lock** section of [its README](games/multiplying-ball-race/README.md#lock).


### Marble Lab V4 reactive machines

Production render/qualification defaults to arena revision 4. See [V4 mechanical arena architecture, gameplay rules and qualification](docs/evolution/MARBLE_LAB_V4_REACTIVE_MACHINES.md). Use `--arena-revision 3` to reproduce V3 behavior.


### Marble Lab refinement workflow

Use `npm run qualify:marble-lab -- --mode comeback_machine --seed 5024 --count 15 --profile QUICK`, then `npm run render:marble-lab -- --mode comeback_machine --seed 5024 --profile QUICK --strict-quality` with a qualified seed. `npm run audit:components -- output/component-audit.json` inventories static component references without deleting code. See [V6 refinement audit](docs/evolution/MARBLE_LAB_V6_REFINEMENT.md).

For logic regression coverage and simulation result contracts, see [Game logic audit closure](docs/operations/GAME_LOGIC_AUDIT_CLOSURE.md).

### Unattended mixed-duration vertical batch

```bash
npm run batch:mixed -- --count 75 --out output/monthly-shorts
```

Produces a deterministic plan for 10–22s, 22–40s and 42–60s **1080×1920 / 60 FPS** local review videos across eight formats in the five-game rotation. A longer episode is either one qualified match or several distinct qualified rounds; no idle padding or false combined winner. Use `--count 60` or `--count 90`, `--plan-only` to qualify before rendering, and repeat the same command to resume. Existing game certification status is preserved. No upload or automatic posting. See [mixed batch production](docs/operations/MIXED_DURATION_PRODUCTION.md) for configuration, audio, verification and limits.

Mixed batches also produce replay-grounded script.json and script.srt; use optional --script ai for bounded Gemini phrase direction or --voice piper with an installed local model. See [mixed production runbook](docs/operations/MIXED_DURATION_PRODUCTION.md) for prerequisites and verification.
