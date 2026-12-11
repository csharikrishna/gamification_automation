# Marble Lab V6 — Release closure (follow-up to PR #5)

This branch is stacked on PR #5 at `a8dc9d5881d8dba03af12f9f7a3c12ec54b40cd6`.
No merge or publishing is authorized. This is a refinement and evidence pass, not a new engine or game mode.

## Scope and decisions

- Factory Run uses COMPLETED RUNS consistently; ordinary arena lap modes remain unchanged.
- Reuse the existing HUD's event captions for genuine narrow-gate near misses. Do not add fictional events or change scores to improve pacing.
- Reuse CameraDirector for bounded multiplication/comeback close-ups only when all active marbles fit. Retain survival framing and course accounting. Evaluate entry/exit motion and machine visibility in actual playback; no claim of cinematic improvement until rendered.
- Reuse the existing press renderer: recessed chamber, guide rails and real clone-pulse ram motion, with no simulation geometry or additional colliders.
- FFmpeg low-motion detection is a creative-review signal (noise -50 dB; minimum 0.7 s), not proof of a frozen renderer. Preserve strict black-frame, frame-count, decoding and audio checks.
- Strict release packaging regenerates nine-frame 3x3 contact sheets directly from the verified MP4s, each cell 360x640, including frame 0 and frameCount-1. Older technical packaging remains compatible.
- Add existing deterministic-equivalence self-test to the aggregate Marble Lab suite and add release-contract regression tests. A self-test is not proof of pre-refactor equivalence.
- No changes to locked Multiplying Ball Race implementation or physics, scoring, golden results, or publishing behavior.

## Native execution

Use Node 22 and the existing supported Chromium/FFmpeg environment. From a clean checkout of this branch, place the evidence root outside the repository (or in a git-ignored directory).

```sh
npm run verify:marble-lab-release -- /path/to/v6-release-artifacts
```

This runs npm ci, registry sync check, lock verification, core, games, qualification, Marble Lab, subsystems and component audit. It preserves separate raw stdout/stderr logs, exit codes, durations, command arguments, source/tree IDs and log hashes in test_results/native-verification.json. It exits nonzero on failure or dirty end state. No fabricated results and no golden regeneration.

Run the existing `test/v6_deterministic_equivalence.test.js` against a snapshot from pre-refactor `3b4ae1250b1da1695d942d0dbd3921805e7cca5e` using its --root/--snapshot/--compare options as implemented; inspect its CLI before executing. Preserve raw logs and snapshot comparison evidence in test_results. Extend cases if needed for edge behavior. Self-replay checks alone are insufficient.

## Flagship creative review

Use the V5 reference runtime `28ed20160eb922357102ddb4c48f811cf90693cc`, actual V5 MP4s or rerender the exact same configs. Requalify seeds and generate the three V6 candidates first:

| Mode | Seed |
| --- | --- |
| multiplication_vs_speed | 1027 |
| last_marble_standing | 3006 |
| comeback_machine | 5024 |

Use canonical render commands with QUICK, cinematic, subtle music, 1080x1920, 60 FPS and strict quality. Keep same theme, hook, normalized config, encoder and environment when comparing. Inspect continuous playback, exact frame sequences, listening, mechanical action, HUD clarity and camera motion. Score each of the 9 creative rubric dimensions separately; target >=85/100 without inventing ratings. If framing still hides important machines or action, refine existing code and re-render. If source changes, repeat the native checks and render all eight from one clean revision.

Impossible Gate seed 7011: the earlier media audit flagged approximately 7.90–8.60, 9.87–10.78 and 11.23–11.97 s as low motion. The prior event trace contains motor boosts, true gate passes and near misses in/around those intervals, so a frozen renderer was not established. Inspect actual trajectories, rendered motion and camera/attention during new output. Do not fix this by adding noise, weakening the detector or changing physics without evidence. Report remaining intervals, their overlap with gameplay vs payoff, and whether the experience is engaging. 
Factory Run 1031: inspect stage occupancy, backward oscillation at recycling, camera composition and truthful offscreen accounting. 
Survival: preserve visibility-safe tracking and assess final survivor emphasis. 
Comeback: inspect latch unlock and reinforcement reveal, synchronization and music/FX balance.
Multiplication: verify mechanical press is recognizable and the ram only responds to actual clone events.

## Evidence layout and strict package command

The existing technical `--experience-review` mode is not release certification. Use `--release-review` for the full eight-slot evidence contract:

```sh
npm run package:marble-lab-review -- DEST EVIDENCE1 EVIDENCE2 EVIDENCE3 EVIDENCE4 EVIDENCE5 EVIDENCE6 EVIDENCE7 EVIDENCE8 --artifacts-dir ARTIFACTS_DIR --release-review
```

DEST must not exist. The strict packager regenerates individual contact sheets, so do not rely on externally assembled sheets. It keeps legacy technical mode available and clearly labels the review status; evidence presence is not human certification.

In ARTIFACTS_DIR, populate:
- `test_results/`: native runner output, equivalence logs and other actual test logs.
- `before_after/`: for each flagship, MODE-v5.mp4 and MODE-comparison.mp4; a JSON array `flagship-comparisons.json` with mode, seed, beforeRevision, afterRevision, beforeVideo, beforeSha256, afterSha256 (matching current final video), comparisonFile, comparisonSha256. Comparison media must show genuine same-seed before/after, with readable labels and no misleading speed edits.
- `benchmarks/baseline-comparison.json`: beforeRevision, afterRevision, environment, workloads array with mode, seed, resolution ("1080x1920"), fps (60), presentation ("cinematic"), musicPolicy, beforeMs and afterMs (at least three positive measured total timings each). Alternate runs where practical; record encoder, hardware, versions, warmup and per-stage metrics in supporting reports. Distinguish extra diagnostic scan cost from rendering performance; do not fabricate improvements.
- `seed_qualification/`: actual qualification outputs for eight samples.
- `code_review/`: component-audit.json from the runner, component-classification.md, runtime-coverage.md, studio-chromium.md, creative-review.md, engineering-report.md, pr.diff and AUDIO_AUDIT.md. Include complete first-party LOC inventory, reasons for retained optional paths, removal log, source IDs, raw coverage artifacts where available, screenshots/console and interaction evidence, independent audiovisual notes, and baseline/equivalence methodology. Review actual contents; file presence is not proof.
- Native runner and all final render evidence must match exact clean source commit and tree. A later docs-only commit may be documented separately.

Use the original eight V6 samples and seeds (1027, 2003, 4021, 3006, 5024, Factory Run 1031, 7011, 6002). Confirm final score, event/trace hashes, output frame count, audio loudness and peak, and zero black intervals. Check newly generated contact sheets, all review entries and artifact hashes, then ZIP the portable directory. No empty required evidence directories. No publishing or merging.

## Component audit and Studio

Classify every unreachable module using actual entry points, tests and runtime coverage. Preserve legitimate external/publishing entry points and the protected locked game. Do not delete by static reachability alone. Verify both browser globals and Node contracts. Run Studio in Chromium against the clean branch; test every control, start/pause/reset/step, active vs selected concept, theme, errors, event log, timeline and export settings. Record browser versions, console and request errors, screenshots and raw results. No broad refactor unless there is a concrete defect.

## Release decision

Strict packaging validates artifact presence, hashes, source/seed consistency and native command outcomes. The status is EVIDENCE_PRESENT_PENDING_INDEPENDENT_REVIEW, not "100% certified". Inspect reports, actual before/after media, all eight playback outputs and subjective rubric before acceptance. Current implementation is unqualified until native execution and independent review. No merge of the stacked PRs without explicit approval.
