# Running the video factory

The production worker makes Multiplying Ball Race videos continuously and uploads each one to Google
Drive. It needs no supervision. Run it locally with `npm run produce` or in the cloud with Docker.

## What happens per video

About 4–5 minutes per video on an 8-core machine, so roughly 12–15 videos an hour: far more than any
channel should post.

1. **Idea.** Taken from the first of these that has one:
   1. the durable creative queue (manual legacy entries are imported)
   2. Gemini, which proposes up to 8 ideas per refill; accepted ideas are persisted in SQLite
   3. the procedural number generator

   An idea is two teams, any names at all, plus each team's starting marbles (1–100) and 8 gates (`×2`–`×4`, `+1`–`+60`), an on-screen question, and post text (YouTube title, description, hashtags, pinned comment).

   Every idea is cleaned and checked:
   - on-screen text is uppercase Latin with no emoji
   - gate counts are fixed, and gates are softened if the marble count would pass 190; every count on screen is a real, simulated marble
   - the content policy screens every text field
   - an idea is rejected if the same pair raced in the last `REMATCH_GAP` videos or the title was used before
2. **Decisions** the idea never makes:
   - **Winner.** A rematch leans toward whichever side has won fewer of their previous meetings, so rivalries swing both ways. A new pair is 50/50, or leans slightly toward the underdog when the teams start unequal, with a correction if recent videos drift too far either way.
   - **Race shape.** Photo finish, comeback or back-and-forth, never the same three times running.
   - **Look.**
     - Background: usually a freshly generated colour scheme (any hue, dark or light, derived from the audited themes so contrast holds), otherwise one of 6 named themes. Never the same one twice in a row, never a similar hue within 3 videos, never three of the same brightness in a row.
     - Team colours come from 16 colours. An idea's colour hints, like a team's kit colours, are kept when they work together; otherwise a fresh pair is chosen that is well apart on the colour wheel, never red with green, and clear of the background's hue.
     - The opening card is either "VS" or the question.
3. **Balance.** About 46 headless simulations of the real physics find the gate strengths at which the chosen winner and shape happen naturally, in a 24–34 s race. Nothing is scripted frame by frame. The exact config is replayed once more to prove it reproduces.
4. **Render.**
   - 1080×1920 at 60 fps
   - bundled Inter font, so text is identical on every machine
   - audio mastered to about -14 LUFS with a -1.5 dBTP ceiling (Shorts and Reels loudness)
5. **Quality check.** The whole file is decoded. Duration, resolution and the audio track are verified.
6. **Deliver.**
   - `<id>.json` (post text, result, teams, look, full config) is uploaded first, then `<id>.mp4`.
   - Drive only shows a file once its upload completes, so a trigger on "new .mp4 in folder" never sees a partial file.
   - The video's Drive description holds the YouTube title and description.
7. **Remember.** One line is appended to `data/history.jsonl` with the teams, winner, plan, look, timings and file ids.

### What viewers see

| Time | Moment |
|---|---|
| 0–1.2 s | Opening card: both names huge with **VS** and each team's starting marbles, or the question. Marbles are already falling underneath, and an impact sound plays. This frame is also the default Reels cover. |
| race | Team names above their lanes. Live marble counts, a gate tracker, and each gate's effect (`×2`, `+10`) with a draining strength bar. Every lead change flips the header to **"X TAKES THE LEAD"** with a two-note sound. |
| last gate | The header calls **LAST GATE!**, the camera pushes in, and the race drops into slow motion with a heartbeat. |
| finish | **WINNER** appears over the winning lane, the losing lane dims, and the header gives the reason. |
| last ~2 s | End card: a question that starts comments ("WHO SHOULD RACE NEXT?"), a follow call-to-action, and your channel handle once it is set in `config/branding.json`. |

## Setup (once)

1. Copy `.env.example` to `.env`, then set `GEMINI_API_KEY`.
2. In Google Cloud Console:
   - enable the **Google Drive API**
   - create an **OAuth client → Desktop app**
   - put `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env`
3. Run `npm run drive:auth` on a machine with a browser, approve, and put `GOOGLE_REFRESH_TOKEN` in `.env`. Publish the OAuth consent screen; in **Testing** mode Google expires the token after 7 days.

## Run

Locally:

```
npm run produce:plan      # plan 3 videos (idea → winner → look → balance), no rendering — fast sanity check
npm run produce:local     # make videos, keep them in output/production/, no upload
npm run produce           # forever, with Drive upload; Ctrl+C finishes the current video, then exits
```

In the cloud (any Linux VM with Docker; 4+ vCPU and 4 GB RAM recommended; no GPU needed):

```
git clone … && cd …
cp .env.example .env      # fill in the keys
docker compose up -d --build
docker compose logs -f factory
UPLOAD=off docker compose up -d   # trial run: videos stay in the factory-videos volume, no Drive needed
```

- The container restarts on failure and reports unhealthy if its heartbeat stops.
- On `docker compose down` it finishes the current video first (8-minute grace period).
- History and the queue live in the `factory-data` volume, so they survive rebuilds.
- `config/` is mounted read-only, so you can edit the brief, policy or palettes on the host without rebuilding.

For the current production novelty, SQLite backup/import, quota controls and lifecycle, read [CREATIVE_PRODUCTION.md](CREATIVE_PRODUCTION.md). It supersedes the earlier JSONL-only idea queue and model fallback behavior.

## Monthly batches (60 videos → Drive → your posting automation)

```
npm run batch:month -- 2026-12          # 60 videos for December, uploaded to Drive
npm run batch:local -- 2026-12          # same, but keep everything local (trial)
npm run batch:month -- 2026-12 --count 30   # a smaller batch
```

- About 4–5 minutes per video, so 60 videos take roughly 4–5 hours. Run it overnight, or let Docker run it.
- **Resumable.** If it stops (power cut, Ctrl+C), run the same command again: it continues from video N.
- **Rematches stay in order.** Rivalries return as series inside a batch, and creation order is posting
  order, so rematch #2 is always posted after the first race.

**What lands in Drive**, in `Burstpoint Videos/2026-12/`:

| File | For |
|---|---|
| `race_<date>_<n>.mp4` | The video. Uploaded **last**, so when your automation sees it, everything below already exists. |
| `race_<date>_<n>.json` | The post kit: `post.youtube` (title, description, tags, pinned comment, category, madeForKids), `post.instagram` (caption, first comment), teams, series, watch score, and the result (spoiler; don't post it). |
| `race_<date>_<n>.txt` | The same post text, ready to copy and paste. |
| `race_<date>_<n>.jpg` | Cover: the opening VS/question card (Reels cover, thumbnail). |
| `2026-12_index.csv` / `.json` | One row per video: order, **suggested post time**, Drive file ids, every caption field. Updated in place after each video, so your automation can read a single file. Opens cleanly in Google Sheets. |

The video's Drive file also carries `appProperties` (`raceId`, `metadataFileId`, `textFileId`,
`coverFileId`), so an automation holding the video can find its kit without searching.

**Suggested post times.** 2 a day at 12:30 and 19:30 IST, starting on the 1st of the batch month,
so 60 videos fill the month. Change `BATCH_POST_TIMES` / `BATCH_TZ` in `.env`. Your automation can
use these times, or its own; the videos don't depend on them.

**Post text rules** (`core/publishing/post-kit.js`):
- Text never reveals the winner; viewers have to watch.
- YouTube: one `#shorts` in the title, the idea's hashtags plus yours, keyword tags under 450 characters.
- Instagram: 3–5 hashtags, no `#shorts`, the question as the first comment.
- Real-people videos get the disclaimer.
- Your channel handle, always-on hashtags and keywords come from `config/branding.json`.

## Video size and quality

Each 30 s video is about **17 MB** (≈4.5 Mbps video + 160 kbps AAC), down from ~42 MB, with no visible loss.
This was measured against a lossless master: VMAF 95.5, against 96.9 for the old GPU encode.

- Encoder: x264 `medium`, CRF 20, `tune animation` (suits flat graphics), High profile, keyframe every 2 s, capped at 12 Mbps.
- Colour: converted to standard limited-range BT.709 with full tags, so YouTube/Instagram and phones show the exact colours.
- `+faststart`: the file starts playing before it has fully downloaded (Drive previews, uploads).
- Knobs (`.env`): `VIDEO_CRF` (18 = crisper/bigger, 23 = smaller), `VIDEO_PRESET` (`faster` on weak CPUs, `slow` saves ~15% more),
  `VIDEO_ENCODER=nvenc` for GPU speed (files ~1.6× bigger).
- 60 fps and 1080×1920 are kept on purpose: Shorts and Reels both play 60 fps, and fast marbles look smoother.

## Steering the content without touching code

| File | What it controls |
|---|---|
| `config/idea-instructions.md` | The creative brief Gemini follows: audience mix, tone, what makes a great matchup, title styles. Edit freely. The hard technical rules are added by code, so edits can't break the format. |
| `config/content-policy.json` | Whether real people are allowed, the rules for them, blocked topics and words, and the disclaimers added to post text. Re-read for every video. |
| `config/palettes.json` | Team colours (a dark-theme and a light-theme shade each), colour-name aliases, minimum colour spacing, and colour pairs to avoid. |
| `config/branding.json` | Channel handle and end-card wording; set `"enabled": false` to drop the card. |
| `data/idea-queue.jsonl` | Add your own ideas, one JSON object per line, in the same shape Gemini returns. They are made next. |
| `.env` | `RACE_GATES` (8 ≈ 30–40 s videos), `RACE_SECONDS`, `REMATCH_GAP`, `KEEP_LOCAL`, `UPLOAD=off` (local only). |

### Real people

Names appear as text only: never photos or likenesses, and nothing implies endorsement. The Gemini brief and `content-policy.json` forbid:
- politicians and religious figures
- minors and private individuals
- anyone famous mainly for a tragedy or scandal
- comparing communities

Post text for those videos gets the `disclaimerRealPeople` line, and the sidecar marks `realPeople: true` so your posting automation can treat them differently. Set `"allowRealPeople": false` to turn them off entirely.

## Files

- `data/history.jsonl`: every video made (permanent, append-only)
- `data/idea-queue.jsonl`: ideas waiting to be made
- `data/state.json`: counters
- `data/heartbeat.json`: the worker's last step (used by the healthcheck)
- `output/production/`: the last `KEEP_LOCAL` videos with their `.json`, plus `worker.log`

## Failures

| Problem | What happens |
|---|---|
| Gemini model retired for new keys, overloaded or slow | The client uses the newest stable Flash model, skips models closed to your key, cools down overloaded or slow ones for 10 minutes, and keeps whichever answers (live: 3.8 and 3.7 were overloaded, so 3.6 was used). Pin one with `GEMINI_MODEL` if you prefer. |
| Gemini down, rate-limited, or returning bad JSON | The queue or the procedural generator is used; the loop never stalls. A rejected key turns Gemini off for that run. |
| Transient render, network or Drive 5xx errors | Retried with backoff from 15 s to 10 min. |
| Revoked or invalid Drive refresh token | The worker exits with code 3 (`Fatal error` in the log), because a person has to run `npm run drive:auth` again. |

## Growing the channel (read before posting)

The factory can make 300+ videos a day. **Posting that many would hurt you.**
- YouTube's Partner Program rejects or demonetises channels that look mass-produced and repetitive (the "inauthentic content" rules).
- Shorts feeds also test each video on a small audience first, so weak videos drag a channel down.

How to use what the factory gives you:
- **Post the best, not everything.**
  - Start with 2–4 Shorts a day per channel; raise it only when retention holds.
  - Every sidecar has a `watchScore` (0–100) combining how close the finish was, lead swings, whether the planned drama landed, and upsets. Have your automation post the highest-scoring unposted video and skip anything below ~60.
- **Rivalries are series.**
  - Rematches happen automatically after `REMATCH_GAP` videos, carry the series record on the opening card and in the post, and lean toward the trailing side.
  - Pin the `pinnedComment`; the comment arguments are the point.
- **Keep the look recognisable.** The layout, typography, gate design and sound stay constant; only the theme, colours and opening card rotate. That consistency is the channel's identity, so don't add random styles.
- **Audio.**
  - The track is original and copyright-safe (needed for monetisation), mastered for Shorts and Reels loudness.
  - On Instagram you may also add trending audio in-app for reach; keep the race sound underneath.
- **Real people.** Names only, with neutral framing and the disclaimer in the post. If a person or their representatives object, block the name in `content-policy.json`; it takes effect on the next video.
- **Watch the numbers.** After a week, compare `category`, `audience`, `shape` and `intro` in `data/history.jsonl` against your analytics. Then steer Gemini by editing `config/idea-instructions.md`, for example "more cricket and Bollywood, fewer number puzzles".
