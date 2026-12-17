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


## Second-pass integration and evidence audit

- Fixed cross-mode JSON output (literal escaped newline), require V4 for all-mode discovery, reject completed-output reuse and distinguish low-ranked qualified candidates from failures. Draw rejection is recorded once.
- Shared composition validator recomputes the weighted score from every bounded component and enforces deterministic tie-breaking; renderer and semantic benchmark both reject inconsistent evidence. Decode explicitly maps the first video stream.
- Local batch verifies the opening image's SHA-256, selection proof and timeline timestamp on initial completion, recovery and resume. Publish index retains the actual cover file; posting kit uses encoded video time (not simulation time) and includes source commit, mode, experience, seed, hook and story/cover policy. JSON index retains creative identity for future manual analytics correlation. Native fixture tests cover tamper rejection, index and timestamp behavior; no publication.
- Ran the exact opening-cover.js blob b4703b1ba2bb83f1664234b04575fb3269b10f46 locally with Node/FFmpeg: two independent selections per each of eight archived clips, all 16 validated, both selections identical on all eight. No newly rendered PR13 video.
- 20/20 focused story regressions passed in isolated JS with mocked dependencies. The discovery CLI wrapper produced ten parseable JSON reports with a mocked planner/filesystem, and the posting kit used the actual 0.95s video timestamp rather than the 0.65s simulated timestamp in the isolated fixture.
- Executed the actual committed concept, simulation, narrative, timeline and quality logic from 18 fetched modules on all eight qualified seeds. All eight passed strict preflight and reproduced the archived winner scores (197–139, 1–0, 98–97, 623.8–605.7, 37–33, 57–55, 7–3, 4–2).
- Ran 108 real headless candidate simulations (seeds 1337–1348 per configuration, QUICK/60fps/natural hooks) using the same fetched modules and candidate selection. 54 qualified. Every workload had a qualified candidate; no need to weaken strict criteria. Gate and factory have low qualification yield. The following table is observed for this fixed sample, not a population pass-rate guarantee.

| Workload | Passed /12 | Recommended seed | Heuristic score |
|---|---:|---:|---:|
| Multiplication | 11 | 1343 | 88.34 |
| Giant | 5 | 1341 | 79.48 |
| Gravity | 9 | 1342 | 78.15 |
| Survival | 6 | 1344 | 82.97 |
| Comeback | 8 | 1348 | 85.96 |
| Impossible Gate | 1 | 1340 | 59.75 |
| Split vs Shield | 4 | 1340 | 77.98 |
| One Life | 7 | 1338 | 69.76 |
| Factory | 3 | 1338 | 84.51 |

This execution preceded the draw-issue deduplication; qualification decisions and valid candidate rankings are unaffected by that change. Treat sparse gate qualification as a reason for larger bounded seed discovery and actual footage inspection. Do not relax the qualification rules or change physics. A later native run is still required for actual filesystem, SQLite batch/resume, Chromium, complete audio/video and release packaging. Git DNS resolution in the assistant container remains unavailable. No verified real audience data.

## Integration with the qualified maintenance baseline

PR #18 merged at `eb8e3ceb5393625db897c1ab0ba09d8589be1a8f` (tree `333564f5ffb11c31371b620e4b5bf6868203a4be`). PR #13 now preserves its repository structure checks, source identity, isolated fixtures, portable qualification and registry/HTTP boundaries. No physics or dependency changes. Historical PR11 comparison remains supported, but use the new maintained comparison for current qualification: both checkouts must use the exact maintained dependency lock blob `4597b6f780bf6bc8b66be5fcd1bb6c1394206524`. This avoids conflating the Puppeteer update with the creative change.

    git worktree add --detach ../marble-pr18-base eb8e3ceb5393625db897c1ab0ba09d8589be1a8f
    npm --prefix ../marble-pr18-base ci
    npm run benchmark:marble-render -- --base ../marble-pr18-base --out output/pr13-maintained-matched --runs 3 --comparison semantic-maintained

The maintained release contract is DIRECT_PR18_SEMANTIC_MATCHED. Use the original eight fixtures, all 28 alternating renders, strict evidence and actual subjective review. This is not new native render evidence. Keep the branch draft until acceptance.
