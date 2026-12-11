# Persistent creative production — PR #8 final scope

The previous factory had a JSONL history and a finite recent novelty window. It also had an unconditional duplicate fallback. The production planner now uses one durable local SQLite creative registry and a bounded creative director. No new npm dependencies, paid service, vector database, or change inside the locked Multiplying Ball Race folder.

## Operating contract

- Runtime: latest patched Node 22 (minimum 22.16 for tested SQLite/backup commands), FFmpeg, Chromium. Node 22's built-in SQLite is experimental; the exact version was tested at 22.16.0. Use one persistent local filesystem volume for DATA_DIR, not independent copies across servers.
- Database: DATA_DIR/creative-memory.sqlite, WAL mode, FULL synchronous, transactional unique idea keys, busy timeout, foreign keys and schema version. Existing Docker factory-data volume persists it across rebuilds. Never delete the database simply to reset a batch.
- Factory imports old history.jsonl on planner start, idempotently. Old queue entries are admitted through validation and drained into the durable queue; rejected/duplicate entries are not rendered. JSONL still supplies legacy rivalry/look history and Studio export, SQLite owns production novelty/claims.
- Race novelty: permanent normalized title, unordered team pair, and unordered starting populations + exact growth sequences. Side swap, title rewrite and renamed mechanically identical races are blocked. This deliberately disallows automatic rematches in the new production path; future intentional series/rematches need an explicit policy change. The standalone locked producer's behavior is preserved for its historical tests. Approximate semantic synonyms and perceptually similar races are not guaranteed to be detected.
- Marble novelty: same mode/layout/seed and exact physical concept fingerprint (counts, radii, masses, speeds, abilities, duration, arena revision, win condition) independent of cosmetic labels and colors. Known gameplay modes can recur with genuinely different conditions; this is not an infinite guarantee of visually unique footage. Prior review archive evidence can be imported as seen concepts using the CLI below.
- Lifecycle: queued -> claimed -> qualified -> completed, or rejected/preview. Claims and keys survive restart. Failed/abandoned factory ideas are not automatically recycled; inspect states and reconcile partial external uploads before retrying manually. Plan-only factory previews consume novelty keys intentionally. Marble plan-only retains its batch manifest and qualified claims so the same batch can render later; a different output directory cannot claim the same selected seed or mechanics. Same directory can recover incomplete attempts and verified orphaned renders.
- Gemini creates up to eight fictional factory proposals per refill when inventory is low. A strict pre-admission validator enforces real start counts, gate operations and maximum population without silently clamping automated proposals. AI labels and mechanics are its creative contribution; final headlines/metadata use actual numbers, no promised outcome, fake statistics, or arbitrary generated executable code. Policy/novelty checks and source provenance are mandatory. Local generator creates six creative families and varied starting disparities/gate sequences; if bounded search exhausts the space, stop safely rather than repeat.
- Existing locked race engine supports 1–100 initial balls per team and maximum 190 after growth under its production concept contract. The literal 1 versus 1000 example cannot be truthfully rendered by this locked configuration. The labels identify marbles, not newly implemented physical characters. The existing balancer designs dramatic races by selecting difficulty/seed; it does not alter final scores after simulation. Do not represent it as an unbiased real-world experiment.
- Existing factory planner verifies replay and rejects a plan below CREATIVE_MIN_WATCH_SCORE (default 35/100). This is a configurable simulation-derived screening heuristic, not viewer retention or proof of creative quality; tune only after actual production/analytics. Strong candidates still need media validation and viewer review.
- Marble Lab prefers under-represented formats, uses optional Gemini to order them and select allowed hook and search preference (underdog_win, close_finish, any), picks only passed candidates, and checks the actual winner for an underdog preference. If no upset qualifies, it may use another qualified novel candidate, never fabricate the result. New batches choose a random seed window when --seed is omitted; resume reads the persisted seed and source revision. Fixed-seed explicit qualification/render commands remain unchanged for reproducibility.
- Shared daily Gemini generation POST budget defaults to 6 per UTC day, persisted in SQLite across factory and Marble Lab. GEMINI_DAILY_REQUESTS=0 disables AI generation in those production paths. A configured GEMINI_MODEL or comma-separated GEMINI_ALLOWED_MODELS restricts production failover to those approved models. Existing API key stays in environment. This local request budget does not guarantee free-tier billing; verify your project's actual model/limits, no paid upgrade required. No actual key or live API was used in assistant audit.

## Operator commands

    npm run ideas:status
    npm run ideas:backup -- output/backup/creative-memory-2026-12-11.sqlite
    npm run ideas:import-marble -- PATH_TO_EXTRACTED_REVIEW/evidence

Backup uses the SQLite online backup API and verifies integrity before reporting success; destination must not exist. Import is idempotent for the same keys and marks historical concepts as seen, not fresh media-certified. Make a backup before migration; retain the original history files.

Existing factory bounded offline (set GEMINI_DAILY_REQUESTS=0 in env for local-only creative generation):

    npm run produce:plan
    npm run produce:local -- --count 1

New Marble Lab batch with automatic seed (same output and other arguments on resume):

    npm run batch:marble-lab -- --count 3 --candidates 6 --out output/creative-smoke --plan-only
    npm run batch:marble-lab -- --count 3 --candidates 6 --out output/creative-smoke

Use --ai on both commands to opt into Gemini. For a new batch use a new output directory; avoid reuse of the same explicit seed range. No live publishing or upload is requested by these commands.

## Native acceptance additions

The existing final release verification automatically runs test:production, now including test/creative_memory.test.js and updated production_closure.test.js. Run the single native verification once. Require real SQLite persistence, duplicate/side-swap/mechanical rejection, import/reopen, API budget across clients, approved model rejection, 1,000 valid procedural concepts, a 60-idea offline director loop and batch resumption with durable claims. The last two are test fixtures, not 60 real renders. Native local smoke: check one factory plan or one factory video, ensure actual replay/watch score, inspect ideas:status; plan Marble Lab batch, render a passed candidate if available, rerun to confirm no duplicated output. Verify live Gemini once only with user-authorized free-tier model and record actual outcome, or explicitly report unverified key/fallback. Do not spend API calls just to test retries; mocks cover those. Continue all prior fixed-eight-video media qualification and post-merge requirements.

Actual assistant evidence: native SQLite 22.16.0 tests ran with exact Git blob of the committed creative-memory.js (38a713c3606e874550d77d28e684bff4c8645b67), exact normalization helper, real disk reopen, two connections, duplicate/legacy invalidation, shared budget, and integrity-checked backup. Isolated generator execution used real committed creative-director/locked concept/variation sources with mocked nonessential imports; 1,000 concepts passed syntax/gate/population sanitation, 1,000 distinct growth configurations, 958 distinct unordered matchups, six families, 101 literal 1-versus-100 ideas after resolving a label collision. Database rejects repeated pair/title/mechanics during admission. This does not establish that every idea qualifies physically or appeals to viewers. Final rerun after varying title structures again produced the same 1,000/1,000 valid concepts and 101 extreme challenges. The mocked approved-model rejection made zero generation POSTs, and 12 relevant JavaScript files passed syntax compilation. Full native repo checkout was unavailable due DNS; new full native suite, actual factory/Marble production and live key are required before merge.

Do not open PR #9 for this work. Finish remaining demonstrated release blockers within PR #8. No guaranteed virality, exact-once remote publishing, infinite semantic novelty, or mathematically lossless encoding claims. Freeze after qualification.
