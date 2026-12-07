# Burstpoint — automated physics Shorts factory

Burstpoint makes vertical 1080×1920 / 60 fps physics-race videos for YouTube Shorts and Instagram Reels
with no one at the keyboard. Gemini invents the matchups, a balancer makes the real physics produce
the planned winner and drama, every video gets its own look, and finished videos and post text go
to Google Drive.

The flagship game, **[Multiplying Ball Race](games/multiplying-ball-race/README.md)**, is finished and
**locked at v1.0.0**.

---

## Quick start

Needs Node 22+, ffmpeg and Chrome/Chromium, or just Docker.

```bash
npm install
cp .env.example .env            # set GEMINI_API_KEY (and the Google Drive keys to upload)

npm run produce:plan            # plan 3 videos without rendering — a 1-minute sanity check
npm run produce:local           # make videos into output/production/ (no upload)
npm run produce                 # run forever with Drive upload; Ctrl+C finishes the current video

docker compose up -d --build    # the same worker, unattended, on any Linux machine
```

Full runbook (setup, Drive auth, cloud, failures, growth advice):
**[docs/operations/PRODUCTION.md](docs/operations/PRODUCTION.md)**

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
games/                  one self-contained folder per game (manifest.js + adapter + engine + rendering)
  multiplying-ball-race/   🔒 flagship, locked v1.0.0 — README, CHANGELOG, LOCK.json
core/                   shared engine code
  ai-director/             Gemini client, idea history, content policy, variation (winner/look)
  production/              render manager (headless Chrome → ffmpeg), media checks
  audio/                   procedural sound mixer and mastering
  publishing/              Google Drive upload, scheduler
  contracts/  engine/      GameAdapter contract, game registry
scripts/                production-worker.js (the factory), game-lock.js, drive-auth.js, healthcheck.js
  legacy/                  older daily/batch pipelines (npm run daily / batch / generate)
configs/                scenario files for manual renders and tests (gameType picks the game)
test/                   test suites and the 12-point render qualification
docs/                   operations runbook, architecture, future games, history
index.html              studio page and headless render page (game scripts synced from manifests)
render.js               render one scenario: node render.js --config configs/<file>.json
orchestrator/  src/     older pipeline and backward-compatibility shims (used by the studio and tests)
external/               third-party upstream code used by prototype games
assets/fonts/           bundled Inter font (OFL) so text renders identically everywhere
output/                 generated only, git-ignored: production/, samples/, archive/
data/                   factory memory, git-ignored: history.jsonl, idea-queue.jsonl, heartbeat
```

`config/` holds settings you edit; `configs/` holds scenario files.

## Games

| Game | Folder | Status |
|---|---|---|
| Multiplying Ball Race | `games/multiplying-ball-race/` | 🔒 **Locked v1.0.0**, runs the factory |
| The Marble Lab | `games/marble-lab/` | **BETA**, 8-mode deterministic Shorts lab ([guide](docs/evolution/MARBLE_LAB_GUIDE.md)) |
| Mob Multiplier Rush | `games/mob-multiplier-rush/` | Active (manual renders) |
| Suika Fruit Merge, Knife Hit | `games/suika-game/`, `games/knife-hit/` | Adapted |
| Canvas Arcade Tetris | `games/canvas-arcade/` | Shelved |
| Mega Plinko, Sumo, Neon Brick Breaker, Marble Run | `games/*` | Prototypes |

- Adding a game: [docs/architecture/GAME_PLUGINS.md](docs/architecture/GAME_PLUGINS.md).
- Next game ideas on the same engine: [docs/architecture/FUTURE_GAMES.md](docs/architecture/FUTURE_GAMES.md). Game #2 design: [docs/games/RING_ESCAPE.md](docs/games/RING_ESCAPE.md).

## The Marble Lab

8-mode deterministic physics Shorts pipeline (`ConceptGenerator` → `MarbleLabSimulation` → `NarrativeDirector` → `EditorialEngine` → Headless Chrome + FFmpeg + `AudioDirector` → `MediaValidator`). Full developer & operator reference: **[docs/evolution/MARBLE_LAB_GUIDE.md](docs/evolution/MARBLE_LAB_GUIDE.md)**.

```bash
npm run test:marble-lab-v3                                              # Marble Lab V3 integration & evidence gates
npm run test:marble-lab-quality                                         # Marble Lab quality & contract tests
npm run qualify:marble-lab -- --mode giant_vs_swarm --seed 2018 --count 20 --profile QUICK
node scripts/render-marble-lab.js --mode multiplication_vs_speed --seed 1003 --profile QUICK --strict-quality
npm run package:marble-lab-review -- output/review/v3 <evidence1.json> ... <evidence5.json>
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
| `npm run render -- --config configs/<file>.json` | Render one scenario by hand |
| `npm start` | Studio in the browser at http://127.0.0.1:8080 |
| `npm run games:list` / `games:sync` | List registered games / resync the studio page |

## Locked games

A locked game has a `LOCK.json` with a fingerprint of every file in its folder and the exact results
of its golden races. `npm run test:all` fails if anything drifts. To change a locked game on purpose,
see the **Lock** section of [its README](games/multiplying-ball-race/README.md#lock).


### Marble Lab V4 reactive machines

Production render/qualification defaults to arena revision 4. See [V4 mechanical arena architecture, gameplay rules and qualification](docs/evolution/MARBLE_LAB_V4_REACTIVE_MACHINES.md). Use `--arena-revision 3` to reproduce V3 behavior.
