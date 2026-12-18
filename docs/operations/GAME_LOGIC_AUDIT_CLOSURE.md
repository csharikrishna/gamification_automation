# Game logic audit closure

Maintenance-only change against main `126d7fffa07c90166238aa73db181b3fb5e5d8d6`. No new games, no dependency or locked flagship edits. PR #13 and PR #18 are already merged; this is a distinct correctness follow-up.

## Audit traceability

| Finding | Correction | Regression |
| --- | --- | --- |
| P1-01 shared gate fairness | Process narrowing crossings by swept time; identical-time groups use one opening snapshot, then shrink for later crossings. | Forward/reversed ball arrays, same-time and later crossing. |
| P1-02 shield contact | Separate in the radial or hazard contact normal, suppress sustained overlap and repeated same-frame hits, clear contact only after leaving. Recycled pool entries reset contact history. | Three-shield lateral contact, persistent contact over substeps/frames, fresh re-entry, recycled ball. |
| P1-03 unsupported third competitor | Schema and actual merged simulation require exactly two distinct competitors. | Three, one, duplicate IDs and envelope overrides. |
| P1-04 terminal evidence | V4 production requires one chronological final finish whose authoritative fields match the result and final trace; selector independently rejects invalid evidence even when handed a stale passing report. | Alter winner/draw, duplicate finish, post-finish event, changed trace, missing evidence. |
| P1-05 Mob VS result | Winner, score, loser, side and draw use both final lane populations. Classic unchanged. | Right wins 12–7; exact draw. |
| P2-01 boundary tunneling | Validate production-compatible radius (6–48), positive finite speed multiplier (at most 3), population and bounded substep limits; cap displacement per substep; swept AABB face entry prevents exit-face tunneling. | Unsafe custom config rejected; fast marble hits thin barrier on entrance face. |
| P2-02 blocked spawn | Return null, not obstructed best effort; no RNG, population or charge on failed spawn. Include active safe ring and hazards in clearance. | Fully obstructed bounded search; pool/accounting unchanged. |
| P2-03 legacy ties | Actual ties draw by default. Explicit pre-V4 scoring version 1 retains old tie behavior for compatibility; V4 requires v2. | Default draw, v2 draw, explicitly selected legacy result. |
| P2-04 initial cap | Reject insufficient cap before allocation in every revision, deterministic nonoverlapping initial placement or explicit rejection. | 6+6 under cap 10 across V2/V3/V4. |
| P2-05 Sumo zero/stale survivors | No survivor means draw; timeout selects only current survivors. Exact distance tie draws. Truthful result banner. | Double knockout, timeout after knockout. |
| P2-06 Marble Run crossing order | Sweep each crossing, choose earliest, exact-time draw. Deadline fallback is furthest progress; banner distinguishes actual crossing. | Reversed array, earlier distinct crossing and equal crossing. |
| P2-07 Plinko | Freeze gameplay and payout at authoritative finish while advancing banner/particles. | Capture at finish, compare after outro and repeated terminal steps. |
| P2-08 Brick Breaker | Freeze clear percentage/HP and terminal timestamp while advancing presentation. | Capture at finish, compare after outro and repeated terminal steps. |
| P3-01 stale leader | Current leader is null at tie; separate last non-tied leader maintains genuine lead-change count. | Left → tie → left → right. |
| P3-02 editorial fit | Fit only unprotected segments; split merged segments at window boundaries. Impossible fit returns best effort rather than accelerating protected windows. | Extreme target fit preserves all protected durations. |
| P3-03 Tetris nondeterministic particles | Separate seeded FX stream; does not shift piece-generation RNG. | Identical/different seeds and independent gameplay stream. |

Additional correction: Tetris and Suika achieved-target precedence is consistent through subsequent lockout/overflow and result art. Suika's danger timer uses the supplied time step. Unknown raw Marble Lab mode and invalid physics time step fail closed. Legacy weighted scoreboard values are labelled as points, not surviving marbles or completed runs. The Mob legacy LCG seed mapping is unchanged for replay compatibility.

## Acceptance

Run `node --test test/game_logic_audit.test.js` (also part of `npm run test:marble-lab`), all existing integrity/core/game/Marble Lab/subsystem suites, dependency audit, and native qualification. `npm run qualify` additionally runs the new production-shell Chrome parity and Canvas smoke gate on nine workloads at 30/60 FPS plus the adverse gate/shield probes. Existing V4 preflight qualification seed expectations and warnings remain unchanged. Seven of eight exact QUICK reference outcomes also remain unchanged. The corrected split-vs-shield seed 6002 changes from left 4–2 to right 6–0; the exact-score test now freezes the corrected outcome and additionally checks the terminal trace and independent replay. The old release archive remains evidence for the previous revision.

The new physics fixes can legitimately change historical Marble Lab trajectories, event hashes, and winning scores. Previous media acceptance remains evidence for its own revision, not for this PR. For a creative release, repeat all-mode discovery, matched native output renders, audiovisual review and strict release packaging on the new commit. Never infer retention from simulation qualification. The solver remains discrete, bounded and tick-based; these tests are not a formal proof of arbitrary continuous-body collisions or all possible input combinations.

Do not bypass required checks or merge on an unverified native/visual result.
