# PR #13 — Semantic direction

## Baseline and goal

Use merged PR #11 (4400aa02a3303a01af3e407ef4d4026d02daf35a), same qualified tree as archived PR #11 head 2b556ef9cefbea3a6ae4897d1880e2e878674209 (8d4fc7745f561d2b24a585b9e2dfd7ba7c494549). No physics, game outcomes, dependencies, resolution or FPS changes. No publication or retention claims.

The supplied PR #11 archive had eight fixed frame-27 covers, eight largely early uniform highlight treatments, a gate low-motion signal, and a discovery experiment in only one mode. These are concrete shortcomings, not reasons to rewrite the engine.

## Implemented

- Sample six actual encoded opening frames (0/.20/.45/.70/.95/1.15 seconds at 60fps), excluding the finish. Use bounded 135x240 RGB composition analysis with visible color balance, occupancy, center placement, edge and contrast proxies. Export only the winning full-resolution frame with candidate scores and checksum. The proxy can mistake tinted artwork for marbles; manually review covers. Do not equate this score with viewer preference. Planning cover time remains provisional until the encoded selection.
- Rank real turning points using mechanic relevance, rarity, local score-gap changes, phase and intensity. Different mechanical types get different bounded window lengths and playback caps. Actual selected event drives camera arbitration (finish remains highest) and survives audio grouping at the original mapped time. Preserve the visible event position alongside active marbles and during smoothing. Stronger sparse survivor framing includes the real final result hold.
- Recognize recovery as an alternative evidence-backed competitive arc rather than a hardcoded bonus for Comeback Machine. Recovery needs measured deficit, pre-finish narrowing, score progression and demonstrated premise. Version 3 is an uncalibrated heuristic.
- Gate congestion: compress stable-score stalled trace stretches at 1.7x, avoid fragmenting them around narrative tension notifications or ordinary low-intensity contacts, protect real gate crossings, near misses and consequential mechanics.
- Cross-mode candidate discovery via --all-modes covers eight arena modes plus factory_run, bounded count per workload. It does not render the candidates or compare scores across modes.
- Explicit --comparison semantic uses PR #11 baseline, permits intentional congestion/editorial fields to differ while retaining exact simulation inputs/outcomes/hashes and same encoder/settings. Validate individual frame counts, actual cover selection and retained turning-point sound. Existing historical comparisons remain available.

## Offline evidence (not new video qualification)

Native FFmpeg extraction of six RGB frames succeeded for every archived PR #11 video. Equivalent Python composition calculation chose these covers on the existing footage (old selection 0.45s in every case):

| Episode | New selected second |
|---|---:|
| Multiplication | 1.15 |
| Giant | 0.95 |
| Gravity | 0.95 |
| Survival | 0.95 |
| Comeback | 0.95 |
| Factory | 0.95 |
| Gate | 0.45 |
| Split | 0.45 |

Equivalent Python ranking on archived events/traces chose later genuine highlights for Giant (2.1167 -> 12.4333s), Gravity (2.6667 -> 9.7167), Survival (tile break 2.6333 -> elimination 9.8333), Split (3.15 -> 10.1167), Factory (tile break 2.1333 -> course stage 2.8833), Gate (1.7833 -> 2.3167). Multiplication and Comeback retained their earlier genuine highlights. Gate's trace-confirmed compression zone expands from 9.2333–9.9167 at 1.4x to 9.2333–10.7 at 1.7x. These are calculations from the original evidence, not proof of improved motion or actual new render output.

19 focused regression callbacks passed in isolated JavaScript with mocked dependencies; native checkout failed due to DNS. Full native tests, browser checks, new candidate discovery, actual generated videos and listening remain mandatory.

## Native next steps

From a clean PR #13 checkout:

    npm run verify:marble-lab-release -- output/pr13-release-artifacts
    npm run qualify:marble-lab -- --all-modes --seed 1337 --count 12 --profile QUICK --out output/pr13-discovery
    git worktree add --detach ../marble-pr11-base 4400aa02a3303a01af3e407ef4d4026d02daf35a
    npm --prefix ../marble-pr11-base ci
    npm run benchmark:marble-render -- --base ../marble-pr11-base --out output/pr13-matched --runs 3 --comparison semantic

Use the eight fixed qualified configurations for matching, three alternating pairs per flagship and one per other episode. Also inspect at least one high- and low-ranked new candidate per relevant mode, and report the actual candidate pass distribution and chosen seeds. Do not substitute cherry-picked seeds in the matched comparison.

Critically review actual encoded footage at mobile size: first frame and thumbnail, subject size, camera visibility including interpolated event bounds, fortress destruction, clone and shield cause/effect, comeback unlock, gravity distinction, stage differentiation, gate motion, final survivor/result and sound. Improve actual mode-specific art and music if comparison justifies it. The current changes do not amount to a full art/music redesign. Verify the new sound telemetry and all sidecars on the actual clean revision. Use the existing strict packager with --matched-benchmark-dir output/pr13-matched --release-review, archive and verify. Do not merge until actual native and creative acceptance. Real audience data is needed to calibrate the heuristic; existing analytics should be used after manual publication, not a fabricated feedback loop.

