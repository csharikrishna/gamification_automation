# Story-first cinematic refinement — PR #11

## Scope and qualified baseline

PR #10 is merged at 3f25d7c625b7627808a512c38e9592be2edf46ed (tree ca8617f24b123d1165f5beab2435a971c0fa4340). PR #11 is the consolidated creative upgrade. Do not merge a second creative PR on top of it. No physics, new games, dependencies, paid services or automatic publishing. Favor enjoyable, understandable and satisfying competition, not sensory overload or manipulative viewing tactics.

## PR #10 review findings

The supplied marble_lab_pr10_review.zip has SHA-256 6c1cda29d0521777c00a99df54a8df8e7c86076eb019a90e771641bd3201d8c8. Its eight episode evidence records show that seven selected cover timestamps coincide with the finish. Multiplication has 959 scheduled audio cues; routine contacts can compete with distinctive mechanic cues. Gate 7011 has two low-motion intervals totaling approximately 1.6 seconds. The archived flagship review covers only three episodes and audio was not listened to; its visual scores are not measured audience retention.

Native FFmpeg extraction on the eight archived PR #10 videos produced 16 full-resolution JPEG frames (early live frame and old cover). This confirms the extraction method and illustrates the baseline spoiler risk, not the appearance of the new PR #11 renderer.

## Implemented creative work

- Live opening cover from the actual encoded video, selected at approximately 0.45 simulation seconds (or earlier for very short competitions), never at/after the finish. Export JPEG, actual encoded frame index, video time and SHA-256; validate and package the image with the chosen render.
- Opening camera frames actual competitors with visibility-safe bounds; sparse survival focus increases readability; major events receive restrained framing anticipation, not premature impact shake.
- Opening HUD shows mode-specific questions, genuine population counts, relative configured radius and explicit overflow counts. Late stakes remain factual. Winner margin appears only after the authoritative finish.
- Distinct arena floor palettes, stronger actual gravity arrows, visible gate apertures, real machine charge meters and activation halos; sensor reactions cannot precede actual activation.
- Editorial pacing protects the opening, first actual mechanical payoff, meaningful events and final result. Routine crossings do not displace significant mechanical windows. All audio, captions, cover and camera timing share the existing timeline. Explicit caller-provided target duration fitting remains supported.
- Story heuristic v2 measures actual mode premise fulfillment, score progression, meaningful beats, competitive uncertainty and sustained recovery. Ordinary lap spam does not earn mechanic reward. Existing 55% story /45% creative score blend is a proposed policy, not a calibrated retention prediction. Strict qualification remains mandatory.
- Audio render mix groups dense routine sounds, prioritizes meaningful mechanical cues and keeps real cue timestamps, intro and finish. Records raw and selected directive counts and actual payoff count. Existing raw synchronization verification is unchanged. Actual listening is still necessary.
- Existing sprite cache uses LRU eviction and both entry and estimated RGBA byte budgets (64 MiB default). This is not actual GPU memory measurement. No broad material redesign, new cache framework or persistent bitmap store; only pursue those if matched footage and measurements demonstrate a benefit.
- Existing benchmark now supports explicit --comparison story. It pins qualified PR #10, requires identical simulation concept/config/result/event/trace hashes and encoder, permits only listed intentional editorial fields to differ, validates frame count against each timeline and checks cover/audio proof. Exact comparison remains the default.
- Story release requires eight matched episodes: three alternating pairs for each flagship and one pair for each other episode. The existing packager verifies artifact hashes and selected-cover identity. It reports elapsed wall-time ratio and milliseconds per frame separately; different editorial durations cannot establish pure render speedup.

## Verification performed remotely

Earlier isolated planning reproduced all eight original QUICK outcomes and strict preflight passes before the subsequent pacing refinements. In this update 12 focused regression callbacks passed in isolated JS using mocked Node/Canvas/audio dependencies; a further comparator regression passed in isolation. Changed sources were syntax checked. These are not native suite results. No candidate MP4s, WAV listening, desktop/mobile browser verification, or audience metrics were produced. DNS prevented a native checkout here.

## Native IDE release gate

From a clean checkout, fetch origin, switch to review/marble-lab-story-first and pull --ff-only. Integrate origin/main if not an ancestor; keep qualified baseline untouched and do not force rewrite. Verify source tree and run:

    git worktree add --detach ../marble-pr10-base 3f25d7c625b7627808a512c38e9592be2edf46ed
    npm --prefix ../marble-pr10-base ci
    npm ci
    npm run verify:marble-lab-release -- output/pr11-release-artifacts
    npm run benchmark:marble-render -- --base ../marble-pr10-base --out output/pr11-matched --runs 3 --comparison story

Inspect actual original and new 1080x1920/60fps videos (comparison wall-clock split screen is not simulation-time synchronized when pacing changes). All eight original seeds must retain exact results and event/trace hashes. Check the 22 deterministic equivalence cases, browser playback, mobile UI, frame transport, audio peaks/loudness, no black intervals, low-motion review, cover truth and readability, real event/caption/sound timing and final winner hold. Review the three flagship rubric and all other episodes; 90/100 is an aspirational human review target, never an automatic score. Mark audio NOT_LISTENED if unavailable. Fix actual defects in PR #11; repeat qualification on the final clean commit.

Reuse the first matched after render for each episode in the existing strict review packaging workflow, with --matched-benchmark-dir output/pr11-matched --release-review. Archive and verify the package using the existing project command. Preserve real review records and never fabricate a pass. Do not merge while mandatory gates or material creative regressions remain unresolved.

After publication only, reuse existing analytics to compare equivalent 48-hour/7-day observation windows, stayed-to-watch, engaged views, average view duration and average percentage viewed. Heuristic scores, fixture renders and reviews do not prove retention improvements.
