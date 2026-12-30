# Omnipost handoff

How an approved video leaves Burstpoint for Omnipost, and how its posts and
statistics come back, all keyed by the permanent video ID
([VIDEO_IDENTITY.md](VIDEO_IDENTITY.md)).

```
awaiting_review ──(a person listens: npm run video -- review)──▶ approved
approved ──(npm run omnipost -- handoff)──▶ handed_off ──(receipt / sync)──▶ posted
posted ──(npm run omnipost -- stats)──▶ metric snapshots ──▶ npm run analytics:genres
```

## 1. Hand off

```bash
npm run omnipost -- handoff                       # outbox folders only
npm run omnipost -- handoff --send                # also upload and schedule through the Omnipost API
npm run omnipost -- handoff --send --schedule-from 2027-01-05T12:30:00+05:30 --every-hours 12 --timezone Asia/Kolkata
```

Only `approved` videos are handed off. Each one first passes the release checks
(`core/publishing/release-checks.js`). A video that fails a check is held and
listed, and nothing is sent. The checks are:

- the file is still the registered file (SHA-256), and its ID stamp reads back
- the cover is a real JPEG, at least 320 px
- the captions are valid SRT, every cue has text and none runs past the end of the video
- the YouTube title (≤100), description (≤5000) and tags (≤500 characters) fit, and so do the Instagram caption (≤2200) and its hashtags (≤30)
- no `undefined`, `null`, `NaN` or template braces appear in the post text
- the kit belongs to this video, and the description ends with its `Ref` line
- the true peak is at most −1 dBTP and the loudness is within −19…−10 LUFS

### The outbox package

`output/omnipost-outbox/<ID>/` (or `OMNIPOST_OUTBOX`), written atomically:

| File | |
|---|---|
| `<ID>.mp4`, `<ID>.jpg`, `<ID>.srt` | hard links (or copies) of the delivered files |
| `handoff.json` | schema `burstpoint.omnipost.handoff/v1` |
| `SHA256SUMS` | checksums of the media files |

`handoff.json` holds the media list with checksums, sizes and duration; the
genre; the content fingerprint; the audio review (who approved it and when); the
optional schedule; and one entry per platform with its text and an idempotency
key `<ID>:<platform>`. It also carries Omnipost **labels**:
`burstpointVideoId`, `concept` (genre key), `topic` (game), `format`, `series`
(mode), `hook` (hook style), `generator: burstpoint`, plus `game`, `mode`,
`durationProfile`, `durationBand`, `rounds`, `musicStyle`, `finishType` and
`productionPath`.

### Through the API (`--send`)

Set `OMNIPOST_API_URL` (https), `OMNIPOST_API_KEY` and `OMNIPOST_WORKSPACE_ID`
in `.env`. The client follows Omnipost's documented agent API, as in its
repository's `docs/API_CONTRACT.md` and `integration-kit/omnipost.js`:

1. `POST /api/v2/media/stage` uploads the video and the cover (multipart: `file`, `title`, `workspaceId`) and returns a media URL.
2. `POST /api/v2/agent/execute` runs the tool `schedule_distribution` once per
   platform, with `platforms: [platform]`, the text, `mediaUrl`,
   `thumbnailUrl` (YouTube), `labels`, `idempotencyKey`, and the optional
   `scheduledTime`, `timezone` and `campaignId`.
3. Each scheduled platform is recorded in the register's `posts` table with its
   Omnipost `jobId` and `contentId`. If Omnipost's "Require my approval"
   setting is on, the post waits in Omnipost's own approvals and is recorded as
   `approval:<id>`. If no platform was scheduled, the video returns to `approved`
   so it can be retried. The idempotency keys stop a retry from posting twice.

The headers are `Authorization: Bearer <key>`, `x-api-key` and
`x-workspace-id`. Plain `http` is accepted only for localhost.

## 2. Posts come back

```bash
npm run omnipost -- sync                    # API: get_publishing_status for each scheduled post
npm run omnipost -- receipts receipts.csv   # or JSON: video_id, platform, platform_post_id, url, posted_at
```

`sync` reads `job.platformStates[platform]` and takes the platform post ID from
the common field names (`platformPostId`, `postId`, `externalId`, `videoId`, …)
once the state is `published`/`completed`. If none is present, the post keeps
its job ID until a later sync. A receipt file works without the API. The first
post with a platform ID moves the video to `posted`, and one video can have
posts on several platforms.

## 3. Statistics come back

```bash
npm run omnipost -- stats stats.csv --source studio
npm run omnipost -- stats --youtube-csv "Table data.csv"   # YouTube Studio export, joined by YouTube video ID
npm run omnipost -- stats --from-omnipost [--refresh]      # Omnipost analytics, groupBy=burstpointVideoId
```

A stats file has one row per post, keyed by `video_id` or by `platform` +
`platform_post_id`, with any of these columns: `captured_at`, `views`,
`avg_view_duration_s`, `avg_percentage_viewed`, `stayed_to_watch_pct`,
`likes`, `comments`, `shares`, `subscribers_gained` and `impressions`.
Percentages are 0–100. Every import is a new timestamped snapshot; earlier ones
are never overwritten, and the same snapshot imported twice counts once. Rows
that match no video are listed, not guessed.

Omnipost's grouped analytics give total views per label value across
platforms. They are stored as platform `other`, source
`omnipost_analytics_all_platforms`. Use per-platform CSVs for retention.

## What is not verified

The client has not been run against a live Omnipost workspace: this machine
has no Omnipost credentials, and the Omnipost MCP connection here needs
authorization. Its request shapes come from Omnipost's documentation and SDK,
and the tests check them against a fake server. Two response fields are not in
the documented schema, and are read from the SDK's names and the common
alternatives: the platform post ID inside `platformStates`, and the group fields
of `contentBreakdown`. Run one `handoff --send` against a test workspace with
`OMNIPOST_*` set and check that `npm run omnipost -- sync` fills in the platform
post IDs.
