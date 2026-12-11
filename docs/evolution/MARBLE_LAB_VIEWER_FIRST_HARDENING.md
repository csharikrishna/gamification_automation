# Marble Lab — viewer-first hardening (V6.1)

Base: main at 2e2b21a4c440fec64a789a2cbb2e9c955e6b49f1. This is a small correction pass, not a new simulation engine.

## Observations from final V6 archive

Review of opening, middle and ending frames of all eight 1080x1920 videos and the previous comparison media: tiny machinery, dark low-contrast lane separation, technical labels, and the same small-world framing across many modes. The opening numbers in Multiplication are both coloured like the left team despite different competitors. The final result omits its score unit. A young or first-time viewer should immediately identify the two teams, the goal, the physical turning point and the winner. These are design hypotheses, not measured child reactions. Do not target compulsive engagement or misrepresent outcomes.

The archive's creative review used nine /10 dimensions but labelled their sum 85/100. Use the original weighted rubric, below. The final V6 log also reports one high npm vulnerability without identifying its package. The lockfile has ws 8.22.1, in the affected 8.x range for GHSA-37g9-w4hg-h9qr / CVE-2026-140009. The patched version is 8.23.0. The lock update retains Puppeteer's compatible ^8.22.0 dependency range. Advisory: https://github.com/advisories/GHSA-37g9-w4hg-h9qr. Native npm install and audit must verify the exact tarball integrity and absence of high/critical findings; the prior log alone does not identify its advisory. Never bypass integrity verification.

## Changes

- Team-specific opening colour accents; stronger scoreboard identity, readable objective and final score units. True reinforcement, shield and gate-passage cues only from recorded events. Do not claim a gate shrinks when already at minimum width.
- Increase v4 lane colour separation and recessed floor shading; existing collider geometry and simulation remain untouched.
- Smooth camera focus entry and exit only if all live marbles fit; snap to the visibility-safe target if interpolation would clip. Keep course accounting intact.
- Review comparison labels occupy a separate 64px header band, not the original frame. Canonical helper: `npm run compare:marble-lab -- BEFORE.mp4 AFTER.mp4 OUTPUT.mp4`. It preserves both complete panels and uses the after audio; review baseline audio separately. Requires FFmpeg with drawtext and fonts available.
- Black-frame and low-motion filters share one decode pass when both requested. Individual scan APIs remain available. The combined FFmpeg command reproduced every interval exactly on all eight archived V6 production videos; no threshold changes. Full render performance remains to be measured.
- Strict release verification now includes `npm audit --audit-level=high --json` (10 groups instead of 9). A high or critical finding or audit execution failure blocks the new release.
- Strict packaging requires a structured weighted creative rubric per flagship. Previous V6 evidence remains historical; regenerate current evidence rather than claiming the old archive satisfies this new contract.

## Structured creative rubric

Place code_review/creative-rubric.json alongside creative-review.md, with sourceCommit matching the render revision and exactly three flagship records with matching mode and seed, scores, total and notes. Maxima: premise 15, gameplay 15, materials 15, typography 12, animation 10, camera 10, mechanics 8, sound 8, payoff 7. Total possible 100. Each score is in its stated range; total must equal sum. Record separate honest observations for every flagship. Target 85, not an automatic pass. If listening is unavailable, do not fabricate a completed rubric: report the blocker. The package verifies arithmetic and identity, not subjective quality.

## Native release acceptance before merge

1. Fresh clean checkout: run npm ci, npm ls ws, npm audit --json and npm run verify:marble-lab-release -- FRESH_ARTIFACT_DIR. Verify registry integrity; if 8.23.0 is no longer safe, update only within compatible range using native npm resolution. Do not force major upgrades or alter lock-protected games.
2. Run deterministic equivalence against V6 release candidate 3c6c989 and the pre-refactor baseline 3b4ae12, registry/lock verification, full tests, Studio Chromium smoke tests and actual frame validation. Investigate real component audit findings; preserve legitimate optional paths.
3. Render same seeds from one clean revision, including Comeback Machine 5024, Survival 3006, Multiplication 1027, Factory 1031, Giant 2003, Gravity 4021, Impossible Gate 7011, Split 6002. Inspect actual playback at phone size with and without audio. Check instant premise, distinguishable teams, machine readability, goal, motion and payoff. Compare final result and event/trace hashes against V6. Do not optimize by faking motion or shortening real decisive events.
4. Impossible Gate: old low-motion intervals 7.90–9.35 and 9.98–10.83 s overlap genuine passes/boosts and a near miss. New captions improve explanation, but are not proof of improved pacing. Inspect trajectories and rendered footage. If still unsatisfying, use the existing editorial timeline to shorten genuinely low-action periods while protecting meaningful events; never weaken the detector or change physics solely for pacing. Split vs Shield final hold is intentional; retain a readable winner reveal.
5. Evaluate actual visible projection (renderer scale and focusFrames), not only CameraDirector requested zoom. If cameras still look static, prefer safe composition and clearly visible machine activity over forced crops. Keep original safe HUD margins.
6. Benchmark same machine/encoder/configuration, report medians and ranges, separate diagnostic cost from render cost. Prior three-run medians were mixed, not evidence of universal speed-up. Do not claim a speedup without measurements.
7. Generate three V5 comparisons with the new header-band helper; inspect actual labels and video alignment. Include updated rubric, dependency audit log, raw native tests, full eight-video package, source IDs, comparison checksums and all mandatory files. Preserve historical V5 baseline contract, and include additional V6-to-V6.1 visual comparisons where useful. No automatic publishing.
8. Update the final engineering report with observed limitations and concrete resolutions. Keep PR draft until native tests, audit, rendering and manual review pass. Do not claim zero defects or measured audience retention.

