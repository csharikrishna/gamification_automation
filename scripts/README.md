# `scripts/` — CLI Workers, Renderers & Maintenance Tools

Executable Node scripts invoked directly or via `npm run ...` in `package.json`.

## Active Scripts

| Script | Purpose |
|---|---|
| `production-worker.js` | Unattended factory loop (`npm run produce`, `produce:local`, `produce:plan`, `batch:month`) for `multi_race` |
| `lib/planner-thread.js` | Worker-thread helper used by `production-worker.js` for lookahead planning |
| `render-marble-lab.js` | Renders a Marble Lab Short (Headless Chrome + FFmpeg + `AudioDirector` + `MediaValidator` + `render-evidence`) |
| `qualify-marble-lab.js` | Runs multi-seed headless Marble Lab preflight (`npm run qualify:marble-lab`) before rendering |
| `package-marble-lab-review.js` | Bundles verified render evidence, videos, configs, timelines, and diagnostics into a review folder |
| `find-vs-seeds.js` | Searches competitive seeds for Mob Multiplier Rush VS mode |
| `sync-studio-games.js` | Regenerates or checks (`--check`) the `GAMES` script block in `index.html` from `games/*/manifest.js` |
| `game-lock.js` | Verifies, updates, or inspects `LOCK.json` for locked games (`npm run lock:verify`, `lock:status`) |
| `drive-auth.js` | One-time Google Drive OAuth helper (`npm run drive:auth`) |
| `healthcheck.js` | Docker/runtime health probe |
| `inspect_videos.js` | Inspects generated MP4 streams with `ffprobe` / `MediaValidator` |
| `batch-mixed.js` | Mixed-duration vertical Shorts batch runner (`npm run batch:mixed`) with resume, covers, scripts & posting kits |
| `batch-marble-lab.js` | Local Marble Lab batch qualifier and renderer (`npm run batch:marble-lab`) |
| `video-register.js` | CLI for permanent video ID register lookup/status (`npm run video`) |
| `omnipost.js` | Hands approved videos to Omnipost and imports receipts/stats (`npm run omnipost`) |
| `analytics-report.js` | Computes genre analytics and rotation weight summaries (`npm run analytics:genres`) |
| `produce-continuous.js` | Bounded unattended continuous production loop (`npm run produce:continuous`) |
| `creative-memory.js` | Inspects/backs up/imports persistent creative memory SQLite DB (`npm run ideas:status`) |
| `benchmark-marble-render.js` | Matched baseline vs candidate Marble Lab render benchmark (`npm run benchmark:marble-render`) |
| `compare-marble-lab.js` | Side-by-side Marble Lab render artifact comparison (`npm run compare:marble-lab`) |
| `verify-marble-lab-release.js` | 10-gate native Marble Lab release verifier (`npm run verify:marble-lab-release`) |
| `analyze-marble-lab-experiment.js` | Summarizes Marble Lab A/B experiment JSON telemetry |
| `archive-marble-review.py` | Packages/verifies portable Marble Lab review archives (Python 3) |
| `audit-components.js` | Read-only static module reference & oversized-file inventory (`npm run audit:components`) |
| `serve-studio.js` | Launches local-only browser Studio HTTP server (`npm start` / `npm run studio`) |

## Retired: `generate`, `batch`, `daily`
The old standalone generate/batch/daily pipelines and their generated configs were
removed. They rendered videos with no permanent ID, no register entry and no
review gate. Use `npm run batch:mixed`, `npm run batch:marble-lab` or
`npm run produce`, which all share the video register
([VIDEO_IDENTITY.md](../docs/operations/VIDEO_IDENTITY.md)).

- `render:marble-lab` — canonical Marble Lab editorial export (not the legacy generic clip renderer).
- `audit:components` — read-only static reference inventory, including legacy CLI, Docker healthcheck, worker entry points, literal registered production policies and documented compatibility shims. Prints named unresolved modules; never deletes code.
- `package:marble-lab-review -- ... --experience-review` — eight-slot same-revision review with measured render evidence; see V6 documentation.
