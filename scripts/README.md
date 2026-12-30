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

## Retired: `generate`, `batch`, `daily`
The old standalone generate/batch/daily pipelines and their generated configs were
removed. They rendered videos with no permanent ID, no register entry and no
review gate. Use `npm run batch:mixed`, `npm run batch:marble-lab` or
`npm run produce`, which all share the video register
([VIDEO_IDENTITY.md](../docs/operations/VIDEO_IDENTITY.md)).

- `render:marble-lab` — canonical Marble Lab editorial export (not the legacy generic clip renderer).
- `audit:components` — read-only static reference inventory, including legacy CLI, Docker healthcheck, worker entry points, literal registered production policies and documented compatibility shims. Prints named unresolved modules; never deletes code.
- `package:marble-lab-review -- ... --experience-review` — eight-slot same-revision review with measured render evidence; see V6 documentation.
