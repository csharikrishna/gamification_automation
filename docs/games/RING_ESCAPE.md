# Ring Escape: game #2 design

**Status:** design approved, not started. Built after Multiplying Ball Race v1.0.0 was locked.
**Folder (when built):** `games/ring-escape/`  ·  **Game id:** `ring_escape`

---

## 1. Why this game

Chosen from three candidates: ring escape, colour war (territory paint) and fill race (jars). The
choice is about viewer psychology, not engineering. A viewer decides to stay in this order:

| Step | Time | Question | How Ring Escape answers |
|---|---|---|---|
| Stop | 0.3 s | Does the frame grab my eye mid-scroll? | Bright neon on near-black, glowing ring, sparks. The highest-contrast look of the three. |
| Understand | 1 s | What's happening, what is winning? | Balls are trapped in a circle and want out. Needs no language. |
| Pick a side | 2–3 s | Which team am I? | Two named teams, two colours. Once a viewer silently picks, they stay to see if they were right. |
| Tension | race | Is something closing in? | The ring shrinks: visible danger that tightens and promises an ending. |
| Reward | race | Do I keep getting small "yes" moments? | Every escape is a spark and a ball flying free, and they come at unpredictable moments, which is what keeps people watching. |
| Payoff | end | Was I right? Again? | One decisive last escape in slow motion, the WINNER, the end card, then a loop. |

**Why not the others:**
- **Colour war:** great for picking a side, but the busy tile mosaic gives the eye no single focus,
  and the ending is a timer, not a moment. Kept as game #3, with the fixes in §9.
- **Fill race:** very satisfying, but two lanes with ×2 gates is the marble race in a different
  skin. The channel would look repetitive, which YouTube penalises, and the pastel background
  stops fewer thumbs. Its best idea, a jar filling at the finish, can become a v1.1 ending for the
  marble race instead.

It also differs from the flagship in shape (a circle, not two lanes), so the channel feed alternates
between two clearly different looks.

## 2. The rule (one sentence)

> Two teams' marbles bounce inside a spinning ring with a gap. Every marble that escapes counts
> for its team, and the first team to get **N** marbles out wins.

- **One rule, one counter, one finish line.** The concept mock-up mixed "1 vs 100" in the title
  with "7 vs 12" in the counter. Two sets of numbers the viewer can't reconcile cause confusion,
  and confusion makes people scroll. The title, the counter and the finish must all use the same number.
- **N** is 10 by default, set per video by the balancer (8–15).
- Teams can start unequal ("1 vs 100" means 1 marble against 100). Then the escape target is
  per team ("1 ball needs 1 escape, 100 balls need 30") or the 1-marble team splits on every
  bounce. **Decide during build:** pick the variant that reads instantly in the mock-up test (§8).

## 3. What viewers see, second by second (≈30 s)

| Time | Moment | Notes |
|---|---|---|
| 0–1.2 s | Opening card: **TEAM A vs TEAM B**, "FIRST TO 10 ESCAPES", balls already moving underneath, impact sound | Reuse `story.js` intro; the frame doubles as the Reels cover |
| 1–8 s | Ring spins, gap sweeps, first escapes | First escape must happen by ~3 s (an early reward) |
| 8–22 s | Lead swings. Header: **"LIME TAKES THE LEAD"**. Counters tick toward N. | Reuse header narration and lead cue |
| ~22 s | **"RING SHRINKING!"**: ring contracts, spin speeds up, red warning chevrons | The tension ramp; heartbeat starts |
| final escape | Slow motion (0.4×) + camera push-in on the gap as the deciding ball slips out | Reuse the video clock and slow-mo budget |
| finish | **WINNER**, losing team's balls dim/freeze, header gives the score (10–8) | |
| last ~2 s | End card from `config/branding.json` | Already shared |

## 4. Physics and mechanics

- **Arena:** a circle about 860 px across, centred at y≈1000, clear of the header (top 360 px) and
  the platform UI zones (right edge, bottom 300 px).
- **Ring:** one thick neon ring with one gap (default 28°) rotating at ω (default 0.6 rad/s).
  Optional second phase: the gap widens or the ring shrinks to raise the escape rate late.
- **Spinners (optional, from the mock-up):** 0–3 rotating bars inside. They add chaos and
  near-misses. Off for the first build; add one only if the race feels predictable.
- **Balls:** the same elastic marble model as the flagship (circle–circle and circle–arc
  collisions), constant gentle gravity toward the bottom **or** zero gravity with a speed floor.
  Test both; zero-g looks more "space", while gravity makes escapes cluster at the bottom of the gap's sweep.
- **Escape:** a ball whose centre passes the ring radius inside the gap angle leaves the arena,
  flies off with a trail and a spark, and increments its team counter. It is then removed
  (keeping counts readable) or respawns at the centre (keeping the arena full); decide in the mock-up test.
- **Determinism (non-negotiable):** reuse `DetMath` from the flagship. Arc collisions and the
  gap-angle test need `atan2`, so use a **polynomial atan2** (or compare dot/cross products against
  the gap's unit vectors, which needs no trigonometry). The flagship's ban on `Math.sin/cos/pow/exp/log/atan2`
  applies to this engine too.
- **Ball cap:** about 200 simulated balls for performance and readability.

## 5. Balancing (how the planned winner happens naturally)

Same principle as the flagship: never script frames; search parameters until the real physics
produces the chosen outcome.

- **Knobs:** each team's starting count and spawn positions, the seed, gap width, spin speed,
  shrink start time, and N.
- **Target shapes:** `photo_finish` (ends 10–9), `comeback` (the loser led by ≥3 at 60%),
  `back_and_forth` (≥3 lead changes).
- **Fit function:** reuse `scoreRace` / `shapeFit` from `production/balancer.js`, with escape counts in
  place of gate progress.
- **Budget:** about 50 headless sims per video. Escape sims are cheap (one arena), so this fits
  well under a minute.

## 6. Ideas, look and post text

- **Ideas:** same Gemini path as the flagship, with a new brief section in
  `config/idea-instructions.md` (or a sibling file `config/ring-escape-instructions.md`). Teams,
  colour hints, title and question are as before; there are no gates, so the schema replaces `gates` with
  an optional `twist` ("ring shrinks at 20 s", "two gaps").
- **Look:** reuse `variation.js`: generated dark themes only (neon needs a dark background),
  team colours from `palettes.json`, glow strength tuned per hue.
- **Post text, history, policy, Drive, Docker:** unchanged; the worker is generic
  (`node scripts/production-worker.js --game ring_escape`).

## 7. Build plan

1. **Mock-up test first, before code.** Render 3 still frames and one 10 s rough clip. Show them
   to 3–5 people for one second each and ask "what's happening and who's winning?" Proceed only
   if everyone answers correctly.
2. `games/ring-escape/`: `manifest.js`, `game-adapter.js`, `engine/arena.js` (DetMath only),
   `rendering/` (neon ring, trails, sparks, counters).
3. Lift shared parts into `core/render-kit/` as they're needed: marble shading, particles,
   story layer (intro / lane names / end card), header narration, slow-motion clock. **Copy into
   core and leave the locked flagship untouched**; the flagship keeps its own copies.
4. `production/producer.js` + `balancer.js` + `concept.js` following the flagship's pattern.
5. Tests: determinism (Node vs Chrome replay), DetMath source scan, balancer hits both sides,
   ball cap, render qualification.
6. Validate 5 real renders; then lock as `ring-escape v1.0.0` with its own `LOCK.json`.

## 8. Success criteria (measure after a week of posting)

| Metric | Target |
|---|---|
| Viewed vs swiped (Shorts) | ≥ 70% |
| Average percentage viewed | ≥ 90% (loops count) |
| Comments per 1k views | higher than the marble race median |
| Repeat-video drop-off | under 15% across a week (format fatigue check) |

If it underperforms the marble race, change one knob at a time (gap width, shrink timing, spinners
on) rather than redesigning.

## 9. Parked candidates

- **Colour war (game #3):** add a large visible countdown, a final-5-seconds speed-up or shrinking
  arena, and slow motion on the last tiles, so the ending becomes a moment rather than a timeout. Bigger
  tiles (fewer, chunkier cells) give the eye somewhere to rest.
- **Fill race:** not a separate game. Consider a jar-fill finish as a Multiplying Ball Race v1.1
  ending (requires a version bump and re-lock).
