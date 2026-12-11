# Marble Lab — final closure (PR #8)

Base main: de14b509f7a1257517346f339629d810592be312. Previous qualified runtime: e048624c3e2835c1e7de3ec0955696fba71e45c4. This is the final targeted closure pass, not a new engine or mode. Keep the locked games and authoritative simulation unchanged.

## Implemented corrections

- Studio and Marble Lab renderer use a shared loopback HTTP server. Only browser scripts/styles declared in index.html, the two known font assets, index.html and the intentional history.jsonl endpoint are served. Invalid encodings/traversal are rejected; unlisted files, symlinks, foreign hosts and cross-site rendering POSTs are denied. The CLI prints the local URL rather than invoking Windows-only shell commands. Open http://127.0.0.1:8080 after npm start. Verify native HTTP tests and actual Chromium font/script loading.
- Comeback opening copy derives the configured deficit (35% in the certified concept), rather than implying any deficit unlocks the presses. Legacy scoring receives a neutral boost description if a percentage is not authoritative. Survival final result returns to full arena framing; focus crop is constrained to the arena. Preserve active-marble visibility; do not force close-ups in dense races merely to increase focusFrames.
- Impossible Gate: archived trace shows real congestion (at 9.0–10.5s, at least half of 22 active balls are stalled, score unchanged 4–3). Derive additional conservative 1.4x editorial zones from adjacent trace samples with identical scores, protecting non-bounce event windows and the last 1.25s before finish. No physics, score or event changes; the CLI dry-run qualifier and renderer use the same timeline path. New render and exact media qualification are mandatory; a shorter timeline is not proof of improved pacing.
- Package paths reject nonportable names, device names and nonregular files. SHA-256 hashing uses bounded 1 MiB chunks; copied video checksum is reverified. New optional Python 3.8+ standard-library archive tool emits standard forward-slash entry names, checks the full manifest, CRC, sizes and hashes, rejects symlinks/duplicates/unlisted files, and publishes a verified new ZIP without overwriting. No pip package or service required. Output filesystem must support hard links; fail safely otherwise.
- Strict release validation checks actual npm audit JSON, not only successful exit code; zero high/critical required. Keep all native logs.
- Strict evidence requires both historical V5 and immediate V6.1 comparisons and matching benchmarks. The new structured creative review distinguishes listened audio from merely technically validated streams. No fabricated subjective sound score.

## Final artifact contract

Keep the existing ten native checks and V5 comparison contract. Add:

- before_after/recent-comparisons.json: same schema as flagship-comparisons.json, beforeRevision e048624c3e2835c1e7de3ec0955696fba71e45c4. Exactly three flagship records; beforeVideo MODE-v61.mp4, comparisonFile MODE-v61-comparison.mp4. Match seed, source, after SHA, before/comparison SHA. Include those six media files.
- benchmarks/recent-baseline-comparison.json: same schema as baseline-comparison.json, beforeRevision above, same settings/hardware, three measured before and after timings per flagship. Record range, median, diagnostic cost separately. Prior noisy render times do not justify universal speedup claims.
- creative-rubric.json each flagship record requires audioReview LISTENED or NOT_LISTENED. LISTENED: all nine scores and total /100. NOT_LISTENED: sound null, total null, visualSubtotal equal to other eight scores /92, notes describing limitation. Technical audio validation still required in either case.

Package the complete eight-video directory using the existing --release-review flag. Then:

    python scripts/archive-marble-review.py REVIEW_DIR output/review/marble_lab_final_closure.zip
    python scripts/archive-marble-review.py --verify output/review/marble_lab_final_closure.zip

Windows users may use py -3 instead of python. Do not use an archive command that writes backslashes into ZIP names. Previous archives remain historical and need not meet the new contract.

## Native qualification before merge

1. Fetch actual main and PR #8, use fresh clean worktree. npm ci, npm audit --audit-level=high --json, npm run test:all, npm run verify:marble-lab-release -- FRESH_ARTIFACT_DIR. New HTTP regression tests are part of test:core. Inspect logs and test new archive helper on a real package and failure cases. Never overwrite previous evidence.
2. Verify locked game, registry, 22-case deterministic equivalence vs pre-refactor 3b4ae1250b1da1695d942d0dbd3921805e7cca5e and V6.1. Confirm no protected or physics files changed. Inspect remaining manual component classifications, preserve legitimate compatibility paths.
3. Studio Chromium desktop/mobile, actual local fonts, history, renderer POST transport, error paths, repeated play/reset/export. Verify allowed resources and denied sensitive paths.
4. Requalify and render the eight known seeds at 1080x1920/60, cinematic, subtle music, strict-quality: multiplication 1027, giant 2003, gravity 4021, survival 3006, comeback 5024, factory 1031, gate 7011, split 6002. Review actual opening, action and winner frames at phone size. Check survival arena border, actual threshold, pacing zone placement, timeline/audio sync, correct scores and event/trace hashes. Compare true renderer scale and composition, not requested zoom. Do not weaken diagnostics or fake motion.
5. Run additional diverse-seed dry-run qualification for all eight modes and factory, e.g. 12 candidates per mode. Record failures and reject unsuitable seeds; one_life challenge is not part of the fixed eight-video batch. Do not force every seed to qualify. Select any new promising candidate for one additional production smoke render if native resources permit, outside the fixed eight-entry release package. No publishing.
6. Run matched V6.1 and V5 benchmarks for three flagships, include actual direct comparisons and honest audiovisual review. If no listening available, use NOT_LISTENED rather than scoring sound. Document non-blocking limitations separately.
7. Strict package and portable ZIP validation. Final report with clean source commit/tree, raw logs, regression and coverage, measurements, archive size/SHA, actual creative findings, remaining limitations. Do not claim all possible bugs eliminated.
8. Merge only after actual required native tests, security checks and complete technical production/evidence pass. If blocked, report exact blocker instead of bypassing or opening unnecessary PRs. Verify final main tree equals qualified candidate, post-merge checks and clean state; remove only completed branch. Freeze infrastructure after acceptance. Future improvements should be content-driven or address verified defects.

No merge or publishing has been performed by the assistant. Native checkout is blocked by DNS in the assistant environment, so the IDE must perform full native verification and new production renders.
