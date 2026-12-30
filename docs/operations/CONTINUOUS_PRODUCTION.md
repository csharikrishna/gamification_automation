# Continuous production and genre analytics

## Continuous production

```bash
npm run produce:continuous
npm run produce:continuous -- --chunk 10 --daily-limit 30 --game-daily-limit 12 --min-free-gb 15 --weights auto
npm run produce:continuous -- --once          # one chunk (or one wait check), then exit
```

The runner makes ordinary mixed batches (`scripts/batch-mixed.js`) one after
another, each in `output/continuous/<UTC date-time>-<commit>/`. Every video goes
through the same ID, register, stamp, duplicate checks and review gate as a
manual batch. There is no 90-video ceiling: chunks of up to 90 follow each other
for as long as the runner runs.

| Safeguard | Behaviour |
|---|---|
| Resume | On start, the newest unfinished chunk for the current commit resumes with its saved settings. A new commit starts a new chunk instead of failing. |
| Daily limit | At most `--daily-limit` videos per UTC day, counted in the register across every path. At the limit the runner waits for the next day. |
| Genre limit | A game that reached `--game-daily-limit` today gets weight 0 in the next chunk. When every game is at its limit, the runner waits. |
| Disk | Below `--min-free-gb` free, it waits and checks again every 10 minutes. |
| Clean-up | After a chunk, the per-round intermediate renders of finished videos are deleted. The delivered `<ID>.mp4`, cover, captions, script and evidence stay. Pass `--keep-rounds` to keep everything. Unfinished videos are never touched. |
| Locks | A lock left by a killed process (dead PID) is reclaimed. A lock held by a running process is respected. This applies to the mixed batch, the Marble Lab batch, the worker and this runner. |
| Failures | Backoff between failed chunks. After three chunks in a row that make no videos, it stops for inspection. |
| Stop | SIGINT/SIGTERM finishes the current round, saves progress and exits. |

`output/continuous/heartbeat.json` shows the current stage. Limits can also be
set in `.env` (`CONTINUOUS_*`).

Nothing is posted automatically. Each video waits in `awaiting_review` until a
person listens to it ([VIDEO_IDENTITY.md](VIDEO_IDENTITY.md#human-audio-review)),
then goes out through `npm run omnipost -- handoff`
([OMNIPOST_HANDOFF.md](OMNIPOST_HANDOFF.md)).

### One engine, three entry points

All production shares one core lifecycle: mint an ID, save it, claim the
content (seed and fingerprint), stamp, validate, register, review and hand off.
`core/production/` holds the identity, register, genre labels, stamp and locks;
`core/publishing/` holds the kit identity, release checks and Omnipost handoff.
The entry points differ only in what they plan:

| Entry point | Plans | Notes |
|---|---|---|
| `produce:continuous`, `batch:mixed` | the five-game rotation, including Marble Lab modes | the unattended default |
| `batch:marble-lab` | Marble Lab with AI-chosen directions | durable creative claims, motion review |
| `produce` | Multiplying Ball Race through the locked game's producer, optionally uploaded to Drive | Drive is storage, not release |

## Genre analytics

```bash
npm run omnipost -- stats …            # import statistics first
npm run analytics:genres               # output/analytics/genre-report.{html,csv,json}
```

For every genre label (game, mode, format, length, rounds, hook style, music,
finish type, production path, full genre key), the report shows how many videos
were made and measured, the median views, the median average percentage viewed,
the mean stayed-to-watch, and the mean view duration. Each group gets an
Omnipost-style verdict against the median of all measured videos: Do more at
1.5× or more, Rethink at 0.5× or less, Keep testing under 3 measured videos.
The report uses each post's latest snapshot, sums views across platforms and
weights retention by views. It never estimates a missing number.

### Feeding results back

`--weights auto` (the default for `produce:continuous`, optional for
`batch:mixed`) sets each format's share of the next chunk from real results:

- A format is a game, or Marble Lab plus a mode.
- Its score is the mean of its median views and its median average percentage
  viewed, each relative to the median of all measured videos.
- The weight is clamped to 0.5–2. It stays 1 until the format has 3 measured
  videos, and never drops below 0.5, so weak formats keep being tested and can
  recover.
- The weights are saved in the batch settings when the batch starts, so a resume
  replays the same schedule. With every weight 1, the schedule is exactly the
  old fixed rotation.

There are no real statistics yet, so every weight is 1 today. The loop starts
working once posts and statistics are imported.
