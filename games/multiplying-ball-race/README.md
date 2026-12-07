# Multiplying Ball Race — v1.0.0 🔒 locked

The flagship game. Two teams of marbles race down side-by-side lanes through 8 breakable gates.
Each gate changes a team's marble count (`×2`, `+10`, …), and more marbles break gates faster, so
the lead can swing back and forth. The first team to clear its last gate wins.

Every marble on screen is real and physically simulated (1 vs 100 included). Nothing is scripted
frame by frame: the production balancer finds gate strengths at which the chosen winner and race
shape happen naturally.

**Status:** finished and locked. Run it with the factory (`npm run produce`). The game code
doesn't change; content, colours, wording and branding are all steered from `config/` (see
[PRODUCTION.md](../../docs/operations/PRODUCTION.md)).

---

## A video, second by second

| Time | What happens |
|---|---|
| 0–1.2 s | Opening card: **VS** with both names and starting marbles, or the question. Marbles already falling; impact sound. |
| race | Team names over each lane, live marble counts, a gate tracker, and each gate's effect with a draining strength bar. Lead changes flip the header to **"X TAKES THE LEAD"**. |
| last gate | **LAST GATE!**, the camera pushes in, slow motion and a heartbeat. |
| finish | **WINNER** over the winning lane, the losing lane dims, the header gives the reason. |
| last ~2 s | End card: question, follow call-to-action, channel handle (from `config/branding.json`). |

Typical length 30–35 s at 1080×1920, 60 fps, about 17 MB.

## How it works

```
idea ──► decisions ──► balance ──► render ──► check ──► deliver
(Gemini / queue /   (winner, shape,  (≈46 headless   (Chrome draws  (decode, winner  (Drive +
 procedural)         theme, colours)  physics sims)   frames, ffmpeg) guard, loudness) history)
```

- **Determinism.** The physics uses only `+ − × ÷` and `sqrt` (`DetMath` in `engine/simulation.js`),
  never `Math.sin/cos/pow/exp/log/atan2`. Node and Chrome compute those differently in the last
  bit, which once flipped a winner between the plan and the render. A test bans them from the
  engine, and the worker discards any video whose rendered winner differs from the plan.
- **Two clocks.** Physics runs on `simTime`; events, slow motion and the video length run on
  `videoTime`. Slow motion (0.4×, at most 3.2 s) only stretches the climax.
- **Balancing.** `production/balancer.js` derives gate strengths from the expected marble counts,
  then searches gate-strength factors, comeback tilts and extra seeds until the requested winner
  wins with the requested shape (photo finish, comeback, back-and-forth). If a shape can't land
  for an idea, the best achievable one is used.
- **Variety.** Winners rotate across rematches; themes are generated per video (any hue, dark or
  light) from the audited base themes; team colours come from 16 colours with spacing rules.

## Files

| Path | What it is |
|---|---|
| `manifest.js` | Registers the game: id `multi_race`, browser scripts in load order, production module, version. |
| `game-adapter.js` | The `GameAdapter` contract (step / render / audio events) used by the renderer and tests. |
| `engine/simulation.js` | Deterministic physics: marbles, pegs, gates, multiplication, lead tracking, slow motion. |
| `engine/collisions.js`, `physics.js`, `population.js`, `scoring.js` | Spatial grid collisions, integration helpers, the three marble counts, result scoring. |
| `rendering/renderer.js` | Draws a frame: world, lane names, header, intro card, celebration, end card. |
| `rendering/themes.js` | 6 named themes plus generated tints (`dark_h###`, `light_h###`). |
| `rendering/director.js` | Camera: follows the action, push-in and slow-motion framing. |
| `rendering/layers/*.js` | Background, tracks, gates, marbles, particles, header, celebration, story (intro / lane names / end card). |
| `audio/` | Event → sound mapping for the procedural mixer in `core/audio/`. |
| `production/concept.js` | Idea format: cleaning, repair, Gemini prompt and schema, procedural ideas. |
| `production/balancer.js` | Headless simulation and the winner/shape search. |
| `production/producer.js` | Plans one complete video (idea → decisions → balance → post text) and verifies it replays. |
| `scenarios/` | Scenario service for the studio and older pipelines. |
| `configs/*.json` | Hand-made demo scenarios (`npm run render`). |
| `configs/golden/*.json` | Three production races replayed by the lock: a light rivalry, a dark comeback, 1 vs 100. |
| `LOCK.json` | Fingerprints of every file here plus the golden race results. |

Shared code the game relies on lives in `core/` (render manager, audio mixer, Gemini client,
variation, history, content policy) and `scripts/production-worker.js`.

## Tests

```
npm run test:production   # the factory: ideas, policy, history, variation, balancer, engine, Gemini (mocked), Drive
npm run lock:verify       # this folder matches LOCK.json and the golden races replay identically
npm run test:all          # everything, including the 12-point render qualification
```

## Lock

The game is frozen at v1.0.0. `LOCK.json` holds a SHA-256 of every file in this folder and the
exact outcome of each golden race. `npm run lock:verify` (also part of `npm run test:all`) fails if:

- any file here is changed, added or removed, or
- a golden race replays with a different winner, finish time or marble count, even when the
  cause is shared code outside this folder.

Not locked, on purpose: `config/` (brief, policy, palettes, branding) and `.env`. Those are how you
steer the channel day to day.

**To change the game deliberately:**

1. Make the change and run `npm run test:all`.
2. Bump `version` in `manifest.js` (e.g. `1.0.0` → `1.1.0`) and add a line to `CHANGELOG.md`.
3. Re-lock: `npm run lock:update -- multiplying-ball-race`, then commit together with a git tag
   such as `multiplying-ball-race-v1.1.0`.

Changing the physics changes every race. Golden races will then legitimately replay differently,
and old configs in `data/history.jsonl` won't reproduce, which is expected after a version bump.
