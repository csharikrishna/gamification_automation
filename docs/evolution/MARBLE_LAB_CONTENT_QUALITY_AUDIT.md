# Marble Lab content quality audit — fc080ec

## Scope and evidence

The supplied archive contains five rendered MP4s, five editorial timelines, and five media validation reports. It contains no repository source. GitHub source was inspected at fc080ec. The local environment could decode the supplied videos but could not clone GitHub; the new code therefore requires execution in a checkout before merging. This is a focused Marble Lab production-path change, not certification of all unrelated games, publishing, or vendor code.

All five supplied MP4s are 1080×1920, 60fps, with an audio stream. Sampled frames at 0s, 1s, 5s (where available), midpoint and near the end reveal a generic branded opening, missing matchup cards and results, and large areas of empty or overcrowded arena. The reports' valid flag describes media conformance, not editorial quality.

| Mode | Actual duration | Observed issue |
| --- | ---: | --- |
| Multiplication vs speed | 14.02s | Generic opener, crowded lane, unclear result |
| Giant vs swarm | 14.42s | Small sparse marbles, no barrier health or outcome |
| Gravity vs chaos | 5.67s | Extremely short, dominant swarm obscures rule |
| Last marble standing | 5.17s | Early elimination, no visible safe-circle rule or winner |
| Comeback machine | 15.42s | Dense single-lane swarm and unreadable progression |

## Findings and implementation

1. **P0 — Concept envelope dropped:** CLI wraps generated ConceptSpec under concept/conceptSpec, but simulation reads top-level competitors and rules. Flatten with explicit overrides, preserve the actual concept in observed state.
2. **P0 — HUD mismatch:** simulation emits teams/isFinished/result; generic HUD expects competitors/finished/winner. Normalize adapter and provide a Marble Lab HUD that shows actual metrics without covering the spawn.
3. **P0 — Replay drift:** browser advances variable physics dt during editorial speed changes; audio uses headless fixed-dt event history. Browser now advances fixed ticks according to inverse editorial timeline and compares full event digest and result before export.
4. **P0 — Audio remap wrong option:** AudioDirector accepts editorialTimeline, not timeline. Pass the correct option and do not double-remap events.
5. **P1 — Visual/physical mismatch:** rotating bars drawn horizontally; broken barriers drawn permanently; survival zone not drawn; split lanes not drawn. Render authoritative geometry, show barrier HP and safe circle, reserve safe screen space.
6. **P1 — Spawn outside safe circle:** move survival start positions inside circle; no artificial extension or fabricated winner.
7. **P1 — False feedback under entity cap:** gate multiplication/addition previously emitted successful events even when spawn failed. Report actual successful additions, correct team colors, and clear recycled gate identity.
8. **P1 — FX overload:** bounded per-type/team visual event cadence; suppress dense trails, preserve full event history for analytics and sound.
9. **P1 — Media validation insufficient:** add deterministic editorial preflight report with duration, payoff time, inactivity, margin and result-hold checks. Strict mode is opt-in; thresholds are hypotheses, not retention guarantees.
10. **P1 — Output integrity:** validate staged video before replacing the final output, require exact frame count, avoid shell interpolation in mux command.

## Remaining work before production approval

- Run all existing tests, the new quality tests, browser render smoke tests and five full-quality renders. Inspect contact sheets and listen to new audio; verify actual platform UI safe area on a phone.
- Confirm the game rule copy and mode-specific balancing. Current score formulas are retained for compatibility; first-to-finish and survival metrics include internal weighting, and score-threshold mode does not currently terminate on a configured threshold. Some generated concept text still overstates mechanics (e.g. every hit doubles versus every third peg hit). Fix the concept catalog, win conditions, threshold semantics and ability names in a separately validated change; do not manufacture competition.
- Improve seed qualification and per-team population budgets, especially highly one-sided modes. Strict preflight may reject many seeds; do not interpret rejection as a render error.
- Implement meaningful event captions and actual selective camera choreography only after safe-area tests. The current change uses stable full-arena framing rather than cropping critical objects. No claim of a seamless loop.
- Compare real stayed-to-watch and retention at 48h and 7d. No guaranteed lift, no invented audience metrics.
- Audit the rest of the repository separately (publishing, credentials, dependency/runtime compatibility, lock-protected legacy game and external assets).

## Validation commands

```sh
npm ci
npm run test:marble-lab-quality
node test/marble_lab_physics.test.js
node test/visual_camera.test.js
node test/editorial_engine.test.js
node test/audio_director.test.js
node test/integration_e2e.test.js
node scripts/render-marble-lab.js --mode multiplication_vs_speed --seed 1001 --profile QUICK --dry-run
node scripts/render-marble-lab.js --mode multiplication_vs_speed --seed 1001 --profile QUICK --out output/quality-review
```

Repeat full renders for giant_vs_swarm/2002, last_marble_standing/3003, gravity_vs_chaos/4004 and comeback_machine/5005. Inspect the quality reports and actual frames. Do not publish or merge until the review is complete.


## Generated-concept scoring v2

Newly generated concepts opt into scoringVersion 2. Multiplication, gravity and comeback race for completed laps, giant/swarm earns actual barrier HP removed, and survival uses surviving marble counts. Legacy preset rules are retained. Equal v2 scores are draws. Gravity ability naming is aligned with the simulation. The comeback threshold is relative to the leader's lap count; the leading side does not receive accidental cloning gates. A per-team spawn cap limits visual congestion. These are design changes, not claims of measured audience impact. Impossible Gate still requires physical crossing and balance review.

### Isolated JavaScript checks

Executed actual fetched modules with an in-memory CommonJS loader, not the full Node or Chromium render environment. Results below are deterministic sample seeds, not audience analytics.

```json
[
  {
    "mode": "multiplication_vs_speed",
    "seed": 1001,
    "duration": 13.964285714285715,
    "score": [
      95,
      80
    ],
    "rule": "most_laps",
    "replay": true,
    "issues": [],
    "finished": true
  },
  {
    "mode": "giant_vs_swarm",
    "seed": 2002,
    "duration": 9.397618714285713,
    "score": [
      360,
      0
    ],
    "rule": "barrier_damage",
    "replay": true,
    "issues": [
      "ONE_SIDED"
    ],
    "finished": true
  },
  {
    "mode": "last_marble_standing",
    "seed": 3003,
    "duration": 9.447618714285715,
    "score": [
      6,
      0
    ],
    "rule": "last_standing",
    "replay": true,
    "issues": [],
    "finished": true
  },
  {
    "mode": "gravity_vs_chaos",
    "seed": 4004,
    "duration": 16.16428571428571,
    "score": [
      93,
      22
    ],
    "rule": "most_laps",
    "replay": true,
    "issues": [],
    "finished": true
  },
  {
    "mode": "comeback_machine",
    "seed": 5005,
    "duration": 15.364285714285714,
    "score": [
      138,
      56
    ],
    "rule": "most_laps",
    "replay": true,
    "issues": [],
    "finished": true
  },
  {
    "mode": "split_vs_shield",
    "seed": 6006,
    "duration": 7.147618714285714,
    "score": [
      5,
      0
    ],
    "rule": "last_standing",
    "replay": true,
    "issues": [
      "TOO_SHORT"
    ],
    "finished": true
  },
  {
    "mode": "impossible_gate",
    "seed": 7007,
    "duration": 9.914285714285715,
    "score": [
      765,
      185
    ],
    "rule": "first_to_finish",
    "replay": true,
    "issues": [],
    "finished": true
  },
  {
    "mode": "one_life_challenge",
    "seed": 8008,
    "duration": 3.896176,
    "score": [
      1,
      0
    ],
    "rule": "last_standing",
    "replay": true,
    "issues": [
      "TOO_SHORT"
    ],
    "finished": true
  }
]
```

## Candidate qualification before encoding

Run `npm run qualify:marble-lab -- --mode giant_vs_swarm --seed 2002 --count 12 --profile QUICK`. This runs the existing pipeline in dry-run mode for a bounded seed range, records failures, excludes draws and recommends only a passing candidate. A report with no passing candidate is a real failure (exit 2), not a request to invent a winner. Render the selected seed with `--strict-quality`, inspect frames and audio, then publish manually. Scores are transparent editorial heuristics, not a viewer-retention model.
