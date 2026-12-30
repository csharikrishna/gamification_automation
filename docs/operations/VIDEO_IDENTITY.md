# Video identity and the video register

Every video Burstpoint makes gets one permanent ID. The ID ties together the
file, its post text, its genre labels, every platform post made from it and
every statistic read back about it.

## The ID

```
BP-20261230-143015-ML-GVS-7Q3K9X
   date     time   game mode random
```

| Part | Meaning |
|---|---|
| `BP` | Burstpoint |
| `20261230-143015` | UTC date and time the ID was minted. IDs sort by time as plain text. |
| `ML` | Game: `ML` Marble Lab, `BB` Brick Breaker, `SG` Suika, `MR` Multiplying Ball Race, `MP` Mega Plinko, `MM` Mob Multiplier Rush |
| `GVS` | Marble Lab mode (`GVS`, `GVC`, `MVS`, `CBM`, `LMS`, `IGT`, `SVS`, `FRN`, `OLC`), or `STD` for single-mode games |
| `7Q3K9X` | Six random Crockford base32 characters |

An unknown game or mode is an error, so a new mode must be given a code in
[`core/production/video-identity.js`](../../core/production/video-identity.js).

An ID is minted once, just before a piece of content is first rendered, and is
saved in the batch state before anything else happens. A resumed batch reuses
it. If the content is replaced (a motion hold, a duplicate), the ID is retired
as `abandoned` and the replacement gets a new one. A plan-only run never mints.

## Where the ID appears

| Place | Form |
|---|---|
| Video file | `<ID>.mp4` |
| Inside the MP4 | `comment` tag `burstpoint-video-id:<ID>` (stream copy, no re-encode), read back after writing |
| Cover and captions | `<ID>.jpg`, `<ID>.srt` |
| `post-kit.json` | `id`, `videoId`, `genre`, `contentFingerprint`, `review`, `batch` |
| Post text | Last line of the YouTube description and Instagram caption: `Ref <ID>` |
| Batch index CSV/JSON | `id`, `video_id` and the `genre_*` columns |
| Drive (worker) | file name and `appProperties.videoId` |
| Omnipost | `labels.burstpointVideoId` and the idempotency key (handoff added in the next PR) |

Platforms re-encode uploads and may drop container tags. After posting, the
reliable link is the platform post ID stored in the register, with the `Ref`
line as a fallback.

## The register

`DATA_DIR/video-register.sqlite` (default `data/`, git-ignored), using Node's
built-in SQLite. Tables:

| Table | Holds |
|---|---|
| `videos` | One row per ID: status, path, batch, commit, genre columns, fingerprint, file SHA-256, files and folder, kit, loudness, audio review |
| `seed_claims` | `(game, mode, seed)` → ID. A seed is never planned twice for the same game and mode. |
| `aliases` | Old batch IDs (`<uuid>-<n>`, `race_…`) → ID |
| `events` | Every status change, with who made it |
| `posts` | One row per platform post: platform, platform post ID, URL, Omnipost job and content IDs, idempotency key |
| `metrics` | Timestamped snapshots per post: views, average view duration, average percentage viewed, stayed-to-watch, likes, comments, shares, subscribers, impressions. Never overwritten. |

### Step order

```
minted → planned → awaiting_review → approved → handed_off → posted
                ↘ failed ↗        ↘ rejected (reopen → awaiting_review)
minted / planned / failed → abandoned
```

The register refuses any other move. This is the production step order for
every path; the unused `LifecycleManager` removed in #25 is not coming back.

### Duplicate prevention

- **Seeds**: a seed claimed by a video is never planned again for that game and
  mode, across all batches. Abandoned videos release their seeds. The race
  worker records seeds without claiming them, because its balancer pairs one
  seed with many different team setups.
- **Content fingerprint**: `bpfp1:<sha256>` of the game, mode and each round's
  seed, setup hash and result hash. It does not include the ID, the commit or
  the file bytes, so a re-render of the same rounds has the same fingerprint.
  Two live videos can never share one.
- **Hooks**: the last 60 hooks in the register feed the script writer's
  cooldown. Hooks and matchups are finite templates, so they rotate on a
  cooldown instead of being banned forever; a permanent ban would eventually
  stop production.

## Genre labels

Fixed vocabulary in [`core/production/genre-taxonomy.js`](../../core/production/genre-taxonomy.js),
schema `burstpoint.genre/v1`:

| Label | Values |
|---|---|
| `game` | the six game IDs |
| `mode` | Marble Lab mode, or `standard` |
| `format` | `head_to_head`, `solo_challenge` |
| `durationProfile` | `QUICK`, `STANDARD`, `EXTENDED`, `FIXED` (worker) |
| `durationBand` | `s10_22`, `s22_40`, `s42_60`, `s60_plus` |
| `rounds` | `single`, `multi` |
| `hookStyle` | `simple_competition`, `unexpected_mechanics`, `direct_prediction`, `scripted`, `none` |
| `musicStyle` | the procedural score style |
| `finishType` | Marble Lab from the planned `winCondition` (`target_laps`, `target_damage`, `last_standing`, `first_to_finish`, `highest_count`, `score_threshold`); `wall_demolition`, `target_score`, `pocket_target`, `first_to_finish`, `army_clash` for the other games; `unrecorded` for imported Marble Lab videos |
| `path` | `mixed_batch`, `marble_batch`, `production_worker`, `legacy_import` |
| `key` | `game/mode/durationProfile/finishType` |

## Human audio review

A finished video is `awaiting_review`. Nothing in the pipeline approves a video.
A person listens to the whole file and runs:

```bash
npm run video -- pending
npm run video -- review BP-20261230-143015-ML-GVS-7Q3K9X --approve --listened --reviewer "Your name"
npm run video -- review BP-… --reject --reviewer "Your name" --listened --note "clipping at 12s"
```

Approval needs `--listened` and a reviewer name. Every release path calls
`assertReleasable()` and refuses a video until it is approved: a live upload
through the YouTube publisher (which the publishing scheduler also uses) must
match an approved register entry by ID or file hash, and records the post.
Uploading to Drive in the worker is storage, not release.

## Commands

```bash
npm run video -- list [--status awaiting_review]
npm run video -- show <ID or old ID>
npm run video -- stats
npm run video -- backfill output/            # register videos made before IDs existed
npm run video -- backfill output/ --stamp    # …and write a stamped <ID>.mp4 copy next to each
```

Backfill reads every `*_index.json` under the folder, gives each old entry a new
ID with its old ID as an alias, and is safe to run again.

Tests and experiments must set `DATA_DIR` to a temporary folder so they never
write to the real register.
