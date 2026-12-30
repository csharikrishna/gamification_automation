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
| 10 | Handoff format | Pending | |
| 11 | Store each post against the video ID | Pending (the register's `posts` table exists) | |
| 12 | Import post statistics by video ID | Pending (the register's `metrics` table exists) | |

## D. Analytics

| # | Item | Status | Where |
|---|---|---|---|
| 13 | Dashboard by genre label | Pending | |
| 14 | Feed results back into generation | Pending | |

## E. Unlimited generation

| # | Item | Status | Where |
|---|---|---|---|
| 15 | Continuous mode with resume, disk guard and daily/genre caps | Pending | |
| 16 | Cross-batch duplicate prevention | Done for seeds and content; hooks rotate on a cooldown | [VIDEO_IDENTITY.md](VIDEO_IDENTITY.md#duplicate-prevention) |
| 17 | One shared engine for all production paths | Partly done: all three paths share the ID, register, genre labels, stamp and dedup | |
| 18 | Automatic checks before anything is queued for posting | Pending | |

## F. Video quality

| # | Item | Status | Where |
|---|---|---|---|
| 19 | Giant vs Swarm audio peak failure | Done: reproduced on old `main` (+0.9 dBTP, from AAC overshoot); the same mix now measures -2.2 dBTP, and every immersive encode is re-measured and corrected above -1.5 dBTP | [MIXED_DURATION_PRODUCTION.md](MIXED_DURATION_PRODUCTION.md#mastering-and-the-true-peak-guard) |
| 20 | Music build and Giant vs Swarm opening drop | Done by measurement: Marble Lab's master keeps the score's build and finish (+3.2 / +5.7 LU instead of +1.4 / +2.3), and the drop lands on the intro hit. Not listened to yet (item 23) | [MIXED_DURATION_PRODUCTION.md](MIXED_DURATION_PRODUCTION.md#musical-shape-count-in-build-and-win-stinger) |
| 21 | "Ready… GO" pause | Decided: no hold, to keep action in the first 3 seconds | [MIXED_DURATION_PRODUCTION.md](MIXED_DURATION_PRODUCTION.md#opening-and-narration-decisions) |
| 22 | Narration decision | Decided: off by default; `--voice piper` turns it on where a local Piper model is installed | [MIXED_DURATION_PRODUCTION.md](MIXED_DURATION_PRODUCTION.md#opening-and-narration-decisions) |
| 23 | Human audio review before release | Done in the register and the YouTube publisher; listening itself is a person's job | [VIDEO_IDENTITY.md](VIDEO_IDENTITY.md#human-audio-review) |

## Needs a person or an outside system

- Listening to the audio of each video (item 23). No video has been listened to yet. The new Marble Lab master and drop (items 19 and 20) change how every Marble Lab video sounds, so they need a listen first.
- Deleting `H:\hyg-val.txt` (item 2).
