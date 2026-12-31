# Production system checklist

Status of the 23-item plan (identity, Omnipost, analytics, unlimited generation,
quality). Updated in every PR that changes an item.

**Done** means implemented, tested and merged. **Pending** means not done yet.
**Blocked** means it needs something only a person or an outside system can provide.

## A. Finish what's open

| # | Item | Status | Where |
|---|---|---|---|
| 1 | Merge #22, retarget and merge #23, merge #25 and #24 | Done, in that order | GitHub |
| 2 | Remove the extra worktrees and `H:\hyg-val.txt` | Worktrees and merged branches removed. `hyg-val.txt` is blocked: the owner deletes it by hand | |
| 3 | Decide on `scripts/legacy/` and `configs/generated/` | Done: retired, because they made videos outside the register | `scripts/README.md` |
| 4 | Decide on production step enforcement | Done: the register enforces the step order for every path | [VIDEO_IDENTITY.md](VIDEO_IDENTITY.md#step-order) |

## B. Permanent video identity

| # | Item | Status | Where |
|---|---|---|---|
| 5 | Unique, sortable, readable video ID | Done | `core/production/video-identity.js` |
| 6 | ID in the file name, MP4 metadata, kit, cover, captions and post text | Done | `core/production/video-stamp.js`, `withVideoIdentity()` |
| 7 | Permanent register of every video | Done | `core/production/video-register.js`, `npm run video` |
| 8 | One genre label set | Done | `core/production/genre-taxonomy.js` |
| 9 | Content fingerprint | Done | `contentFingerprint()` |

## C. Omnipost handoff

| # | Item | Status | Where |
|---|---|---|---|
| 10 | Handoff format | Done: `burstpoint.omnipost.handoff/v1` outbox folders, plus an API send once credentials exist. Live send is **blocked** on Omnipost credentials | [OMNIPOST_HANDOFF.md](OMNIPOST_HANDOFF.md) |
| 11 | Store each post against the video ID | Done: receipts and `sync` write the register's `posts` table; one idempotency key per video and platform | `npm run omnipost -- sync`, `receipts` |
| 12 | Import post statistics by video ID | Done for files, YouTube Studio CSV and the Omnipost analytics API. No real statistics exist yet | `npm run omnipost -- stats` |

## D. Analytics

| # | Item | Status | Where |
|---|---|---|---|
| 13 | Dashboard by genre label | Done: HTML, CSV and JSON by every genre dimension, with sample counts and verdicts. It shows "no data" until real statistics are imported | `npm run analytics:genres`, [CONTINUOUS_PRODUCTION.md](CONTINUOUS_PRODUCTION.md#genre-analytics) |
| 14 | Feed results back into generation | Done: `--weights auto` turns measured results into bounded format weights (0.5×–2×, uniform until 3 measured videos per format), saved with the batch so a resume replays it | `core/analytics/genre-weights.js` |

## E. Unlimited generation

| # | Item | Status | Where |
|---|---|---|---|
| 15 | Continuous mode with resume, disk guard and daily/genre caps | Done: chunked batches, resume of an unfinished chunk, daily and per-game caps, free-disk guard, temp cleanup, stale-lock recovery | `npm run produce:continuous`, [CONTINUOUS_PRODUCTION.md](CONTINUOUS_PRODUCTION.md) |
| 16 | Cross-batch duplicate prevention | Done for seeds and content; hooks rotate on a cooldown | [VIDEO_IDENTITY.md](VIDEO_IDENTITY.md#duplicate-prevention) |
| 17 | One shared engine for all production paths | Done for the lifecycle: all three paths share the ID, register, genre labels, stamp, dedup, locks, review gate and release checks. Each keeps its own planner on purpose, because they plan different content | [CONTINUOUS_PRODUCTION.md](CONTINUOUS_PRODUCTION.md#one-engine-three-entry-points) |
| 18 | Automatic checks before anything is queued for posting | Done: file hash, MP4 stamp, cover, captions, text limits, template leftovers and loudness, on top of the review gate | `core/publishing/release-checks.js` |

## F. Video quality

| # | Item | Status | Where |
|---|---|---|---|
| 19 | Giant vs Swarm audio peak failure | Done: reproduced on old `main` (+0.9 dBTP, from AAC overshoot); the same mix now measures -2.2 dBTP, and every rendered encode (immersive and classic) is re-measured and corrected above -1.5 dBTP | [MIXED_DURATION_PRODUCTION.md](MIXED_DURATION_PRODUCTION.md#mastering-and-the-true-peak-guard) |
| 20 | Music build and Giant vs Swarm opening drop | Done by measurement: the build is fixed (Marble Lab's immersive master keeps it: +3.2 / +5.7 LU build / finish instead of +1.4 / +2.3), and the opening hit is stronger through the master. The score's own drop is still a minor part of that hit. Not listened to yet (item 23) | [MIXED_DURATION_PRODUCTION.md](MIXED_DURATION_PRODUCTION.md#musical-shape-count-in-build-and-win-stinger) |
| 21 | "Ready… GO" pause | Decided: no hold, to keep action in the first 3 seconds | [MIXED_DURATION_PRODUCTION.md](MIXED_DURATION_PRODUCTION.md#opening-and-narration-decisions) |
| 22 | Narration decision | Decided: off by default; `--voice piper` turns it on where a local Piper model is installed | [MIXED_DURATION_PRODUCTION.md](MIXED_DURATION_PRODUCTION.md#opening-and-narration-decisions) |
| 23 | Human audio review before release | Done in the register and the YouTube publisher; listening itself is a person's job | [VIDEO_IDENTITY.md](VIDEO_IDENTITY.md#human-audio-review) |

## Needs a person or an outside system

- Listening to the audio of each video (item 23). No video has been listened to yet. The new master and drop (items 19 and 20) change how Marble Lab videos with immersive music (the mixed batch) sound, so they need a listen first.
- Deleting `H:\hyg-val.txt` (item 2).
- Omnipost credentials (`OMNIPOST_API_URL`, `OMNIPOST_API_KEY`, `OMNIPOST_WORKSPACE_ID`) for a live send (item 10). The Omnipost connection in Claude also needs authorizing (`/mcp`) before its tools can be checked against the live API.
